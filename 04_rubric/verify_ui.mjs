import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const refDir = path.join(repoRoot, '03_reference_solution');
const evidenceDir = path.join(__dirname, 'evidence');
const shotsDir = path.join(evidenceDir, 'screenshots');
const reportPath = path.join(evidenceDir, 'ui_report.json');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      await new Promise((resolve, reject) => {
        const req = http.get(url, (res) => {
          res.resume();
          if (res.statusCode && res.statusCode < 500) resolve();
          else reject(new Error(`HTTP ${res.statusCode}`));
        });
        req.on('error', reject);
        req.setTimeout(1500, () => req.destroy(new Error('timeout')));
      });
      return;
    } catch {
      await sleep(250);
    }
  }
  throw new Error(`Preview server did not start within ${timeoutMs}ms at ${url}`);
}

function assertTrue(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function launchChromium() {
  try {
    return await chromium.launch({ headless: true });
  } catch (err) {
    const candidates = [
      process.env.PLAYWRIGHT_CHROME_PATH,
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/google-chrome'
    ].filter(Boolean);
    for (const exe of candidates) {
      if (fs.existsSync(exe)) {
        return await chromium.launch({ headless: true, executablePath: exe });
      }
    }
    throw err;
  }
}

async function main() {
  fs.mkdirSync(shotsDir, { recursive: true });

  const viteBin = path.join(refDir, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(viteBin)) {
    throw new Error(`Vite binary not found at ${viteBin}. Run npm ci && npm run build in 03_reference_solution first.`);
  }

  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}/`;

  const server = spawn(
    process.execPath,
    [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: refDir, stdio: ['ignore', 'pipe', 'pipe'] }
  );

  let serverLogs = '';
  server.stdout.on('data', (d) => { serverLogs += d.toString(); });
  server.stderr.on('data', (d) => { serverLogs += d.toString(); });

  const checks = [];
  const consoleErrors = [];
  const pageErrors = [];
  const screenshots = [];

  const record = (id, name, passed, detail) => {
    checks.push({ id, name, passed, detail });
    console.log(`  [${passed ? 'PASS' : 'FAIL'}] ${id} - ${name}`);
    if (!passed) console.log(`         detail: ${JSON.stringify(detail)}`);
  };

  let browser;
  try {
    await waitForServer(baseUrl);
    browser = await launchChromium();
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1
    });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__RHYTHM_STATE__), undefined, { timeout: 8000 });
    await sleep(300);

    // 1. VIS-01: Zero overflow at 1280x720 + Canvas geometry & non-blank pixels
    const layoutMetrics = await page.evaluate(() => {
      const doc = document.documentElement;
      const canvas = document.getElementById('rhythm-canvas');
      const rect = canvas.getBoundingClientRect();
      const ctx = canvas.getContext('2d');
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const uniqueColors = new Set();
      for (let i = 0; i < img.length; i += 4 * 97) {
        uniqueColors.add(`${img[i] >> 4},${img[i + 1] >> 4},${img[i + 2] >> 4}`);
      }
      return {
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        scrollWidth: doc.scrollWidth,
        scrollHeight: doc.scrollHeight,
        canvasW: Math.round(rect.width),
        canvasH: Math.round(rect.height),
        uniqueColorBuckets: uniqueColors.size
      };
    });
    const noOverflow =
      layoutMetrics.scrollWidth <= layoutMetrics.innerWidth &&
      layoutMetrics.scrollHeight <= layoutMetrics.innerHeight;
    const canvasOk =
      layoutMetrics.canvasW >= 500 &&
      layoutMetrics.canvasH >= 420 &&
      layoutMetrics.uniqueColorBuckets >= 12;
    record('VIS-01', '1280x720 zero overflow & non-blank stage canvas', noOverflow && canvasOk, layoutMetrics);

    // Screenshot 1: Title / Chart Select & Ready Stage
    const shot1 = path.join(shotsDir, '01_title_chart_select.png');
    await page.screenshot({ path: shot1 });
    screenshots.push('evidence/screenshots/01_title_chart_select.png');

    // 2. VIS-03 & FUNC-01 & FUNC-05: Chart switch, Speed active highlight, Offset slider
    await page.click('.chart-card[data-chart-id="cyber_drift_128"]');
    await sleep(120);
    const chartSwitchInfo = await page.evaluate(() => {
      const c1 = document.querySelector('.chart-card[data-chart-id="neon_pulse_105"]');
      const c2 = document.querySelector('.chart-card[data-chart-id="cyber_drift_128"]');
      return {
        stateChartId: window.__RHYTHM_STATE__.chartId,
        stateBpm: window.__RHYTHM_STATE__.bpm,
        c1Pressed: c1.getAttribute('aria-pressed'),
        c2Pressed: c2.getAttribute('aria-pressed'),
        c1Bg: getComputedStyle(c1).backgroundColor,
        c2Bg: getComputedStyle(c2).backgroundColor,
        c1Border: getComputedStyle(c1).borderColor,
        c2Border: getComputedStyle(c2).borderColor
      };
    });
    const chartSwitchPass =
      chartSwitchInfo.stateChartId === 'cyber_drift_128' &&
      chartSwitchInfo.stateBpm === 128 &&
      chartSwitchInfo.c1Pressed === 'false' &&
      chartSwitchInfo.c2Pressed === 'true' &&
      chartSwitchInfo.c1Bg !== chartSwitchInfo.c2Bg &&
      chartSwitchInfo.c1Border !== chartSwitchInfo.c2Border;
    record('FUNC-01', 'Chart switching updates BPM & active card highlight', chartSwitchPass, chartSwitchInfo);

    // Switch back to chart 1
    await page.click('.chart-card[data-chart-id="neon_pulse_105"]');
    await sleep(100);

    // Speed toggle active highlight test
    await page.click('.speed-btn[data-speed="2"]');
    await sleep(100);
    const speedInfo = await page.evaluate(() => {
      const s15 = document.querySelector('.speed-btn[data-speed="1.5"]');
      const s20 = document.querySelector('.speed-btn[data-speed="2"]');
      return {
        scrollSpeed: window.__RHYTHM_STATE__.scrollSpeed,
        s15Pressed: s15.getAttribute('aria-pressed'),
        s20Pressed: s20.getAttribute('aria-pressed'),
        s15Bg: getComputedStyle(s15).backgroundColor,
        s20Bg: getComputedStyle(s20).backgroundColor
      };
    });
    const speedPass =
      speedInfo.scrollSpeed === 2 &&
      speedInfo.s15Pressed === 'false' &&
      speedInfo.s20Pressed === 'true' &&
      speedInfo.s15Bg !== speedInfo.s20Bg;
    record('VIS-03A', 'Scroll speed button active highlight toggles visibly', speedPass, speedInfo);
    await page.click('.speed-btn[data-speed="1.5"]');

    // Audio offset slider & reset button test
    await page.evaluate(() => {
      const slider = document.getElementById('offset-slider');
      slider.value = '25';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await sleep(80);
    const offsetAfterSet = await page.evaluate(() => ({
      offsetMs: window.__RHYTHM_STATE__.audioOffsetMs,
      readout: document.getElementById('offset-readout').textContent
    }));
    await page.click('#btn-offset-reset');
    await sleep(80);
    const offsetAfterReset = await page.evaluate(() => ({
      offsetMs: window.__RHYTHM_STATE__.audioOffsetMs,
      readout: document.getElementById('offset-readout').textContent
    }));
    const offsetPass =
      offsetAfterSet.offsetMs === 25 &&
      offsetAfterSet.readout === '+25 ms' &&
      offsetAfterReset.offsetMs === 0 &&
      offsetAfterReset.readout === '0 ms';
    record('FUNC-05A', 'Audio offset calibration slider (-100..+100ms) and reset', offsetPass, {
      offsetAfterSet,
      offsetAfterReset
    });

    // 3. FUNC-02: Real keyboard D/F/J/K gameplay hits + timing bar ticks + Screenshot 2
    await page.click('#btn-start');
    // Hit first 4 notes of neon_pulse_105 (1143ms D, 1714ms F, 2286ms J, 2857ms K)
    const manualTargets = [
      { timeMs: 1143, key: 'KeyD' },
      { timeMs: 1714, key: 'KeyF' },
      { timeMs: 2286, key: 'KeyJ' },
      { timeMs: 2857, key: 'KeyK' }
    ];
    for (const target of manualTargets) {
      await page.waitForFunction(
        (ms) => window.__RHYTHM_STATE__ && window.__RHYTHM_STATE__.currentTimeMs >= ms - 12,
        target.timeMs,
        { timeout: 6000, polling: 10 }
      );
      await page.keyboard.down(target.key);
      await sleep(45);
      await page.keyboard.up(target.key);
    }
    await sleep(80);

    const manualState = await page.evaluate(() => ({
      status: window.__RHYTHM_STATE__.status,
      score: window.__RHYTHM_STATE__.score,
      combo: window.__RHYTHM_STATE__.combo,
      maxCombo: window.__RHYTHM_STATE__.maxCombo,
      judgements: window.__RHYTHM_STATE__.judgements,
      tickCount: document.querySelectorAll('#timing-ticks .timing-tick').length
    }));
    const manualHitTotal =
      manualState.judgements.perfect + manualState.judgements.good + manualState.judgements.bad;
    const manualPass =
      manualState.status === 'playing' &&
      manualHitTotal >= 3 &&
      manualState.score > 0 &&
      manualState.tickCount >= 3;
    record('FUNC-02', 'D/F/J/K keyboard input triggers real-time hits, score & timing ticks', manualPass, manualState);

    // Screenshot 2: Active Gameplay Combo & Timing Bar
    const shot2 = path.join(shotsDir, '02_gameplay_active_combo.png');
    await page.screenshot({ path: shot2 });
    screenshots.push('evidence/screenshots/02_gameplay_active_combo.png');

    // 4. FUNC-04: Pause freezes clock + Pause button highlight + Restart clears state
    const pauseBgBefore = await page.evaluate(() =>
      getComputedStyle(document.getElementById('btn-pause')).backgroundColor
    );
    await page.click('#btn-pause');
    await sleep(220);
    const tPaused1 = await page.evaluate(() => ({
      status: window.__RHYTHM_STATE__.status,
      timeMs: window.__RHYTHM_STATE__.currentTimeMs,
      pressed: document.getElementById('btn-pause').getAttribute('aria-pressed'),
      bg: getComputedStyle(document.getElementById('btn-pause')).backgroundColor
    }));
    await sleep(320);
    const tPaused2 = await page.evaluate(() => window.__RHYTHM_STATE__.currentTimeMs);

    await page.click('#btn-restart');
    await sleep(120);
    const afterRestart = await page.evaluate(() => ({
      status: window.__RHYTHM_STATE__.status,
      score: window.__RHYTHM_STATE__.score,
      combo: window.__RHYTHM_STATE__.combo,
      judgements: window.__RHYTHM_STATE__.judgements
    }));
    const pauseRestartPass =
      tPaused1.status === 'paused' &&
      tPaused1.pressed === 'true' &&
      tPaused1.bg !== pauseBgBefore &&
      tPaused1.bg.includes('217, 119, 6') &&
      tPaused1.timeMs === tPaused2 &&
      afterRestart.status === 'playing' &&
      afterRestart.score === 0 &&
      afterRestart.combo === 0 &&
      afterRestart.judgements.perfect === 0 &&
      afterRestart.judgements.miss === 0;
    record('FUNC-04', 'Pause freezes timeline with highlight & Restart resets all state', pauseRestartPass, {
      pauseBgBefore,
      tPaused1,
      tPaused2,
      afterRestart
    });

    // 5. VIS-02 / FUNC-03 / Screenshot 3: AutoPlay ON highlight + Cyber Drift Hold & Chord scene
    const autoBgBefore = await page.evaluate(() =>
      getComputedStyle(document.getElementById('btn-autoplay')).backgroundColor
    );
    await page.click('#btn-autoplay');
    await sleep(220);
    const autoHighlight = await page.evaluate(() => ({
      autoPlay: window.__RHYTHM_STATE__.autoPlay,
      pressed: document.getElementById('btn-autoplay').getAttribute('aria-pressed'),
      bg: getComputedStyle(document.getElementById('btn-autoplay')).backgroundColor
    }));
    record(
      'VIS-03B',
      'AutoPlay toggle button displays clear active highlight',
      autoHighlight.autoPlay === true &&
        autoHighlight.pressed === 'true' &&
        autoHighlight.bg !== autoBgBefore &&
        autoHighlight.bg.includes('5, 150, 105'),
      { autoBgBefore, autoHighlight }
    );

    // Showcase Chart 2 (Cyber Drift 128 BPM) with +15ms offset calibration during Hold + Chord section
    await page.click('.chart-card[data-chart-id="cyber_drift_128"]');
    await page.evaluate(() => {
      const slider = document.getElementById('offset-slider');
      slider.value = '15';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.click('#btn-start');
    await page.waitForFunction(
      () => window.__RHYTHM_STATE__ && window.__RHYTHM_STATE__.currentTimeMs >= 3550,
      undefined,
      { timeout: 8000 }
    );
    const holdSceneState = await page.evaluate(() => ({
      chartId: window.__RHYTHM_STATE__.chartId,
      audioOffsetMs: window.__RHYTHM_STATE__.audioOffsetMs,
      combo: window.__RHYTHM_STATE__.combo,
      holdTickCount: window.__RHYTHM_STATE__.holdTickCount,
      score: window.__RHYTHM_STATE__.score
    }));
    const shot3 = path.join(shotsDir, '03_hold_chord_calibration.png');
    await page.screenshot({ path: shot3 });
    screenshots.push('evidence/screenshots/03_hold_chord_calibration.png');
    record(
      'FUNC-03-UI',
      'Hold sustain ticks & Chord combo active in Cyber Drift',
      holdSceneState.combo >= 6 && holdSceneState.holdTickCount >= 1,
      holdSceneState
    );

    // 6. QUANT-03 & VIS-04: Full AutoPlay completion of Neon Pulse (100% accuracy, 0 miss, S grade)
    await page.click('#btn-offset-reset');
    await page.click('.chart-card[data-chart-id="neon_pulse_105"]');
    await sleep(100);
    await page.click('#btn-start');

    await page.waitForFunction(
      () => window.__RHYTHM_STATE__ && window.__RHYTHM_STATE__.status === 'finished',
      undefined,
      { timeout: 35000, polling: 150 }
    );
    await sleep(250);

    const finalState = await page.evaluate(() => {
      const overlay = document.getElementById('results-overlay');
      return {
        state: window.__RHYTHM_STATE__,
        isFrozen: Object.isFrozen(window.__RHYTHM_STATE__),
        overlayVisible: !overlay.classList.contains('hidden'),
        gradeText: document.getElementById('res-grade').textContent,
        accText: document.getElementById('res-acc').textContent
      };
    });

    const shot4 = path.join(shotsDir, '04_results_autoplay_s_rank.png');
    await page.screenshot({ path: shot4 });
    screenshots.push('evidence/screenshots/04_results_autoplay_s_rank.png');

    const autoFullPass =
      finalState.overlayVisible === true &&
      finalState.isFrozen === true &&
      finalState.state.accuracy === 100 &&
      finalState.state.judgements.miss === 0 &&
      finalState.state.judgements.perfect === finalState.state.totalNotes &&
      finalState.state.maxCombo === finalState.state.totalNotes &&
      finalState.state.grade === 'S' &&
      finalState.state.holdTickCount > 0;
    record('QUANT-03', 'Full AutoPlay run achieves 100% accuracy, 0 miss, S grade & results modal', autoFullPass, {
      accuracy: finalState.state.accuracy,
      grade: finalState.state.grade,
      score: finalState.state.score,
      maxCombo: finalState.state.maxCombo,
      totalNotes: finalState.state.totalNotes,
      holdTickCount: finalState.state.holdTickCount,
      judgements: finalState.state.judgements,
      overlayVisible: finalState.overlayVisible,
      isFrozen: finalState.isFrozen
    });

    // 7. QUANT-04: Zero console.error & zero pageerror
    record('QUANT-04', 'Zero console.error and zero pageerror across entire E2E run', consoleErrors.length === 0 && pageErrors.length === 0, {
      consoleErrors,
      pageErrors
    });
  } catch (err) {
    console.error('E2E failure diagnostics:', { consoleErrors, pageErrors, serverLogs });
    throw err;
  } finally {
    if (browser) await browser.close();
    server.kill();
  }

  const passed = checks.filter((c) => c.passed).length;
  const failed = checks.length - passed;
  const report = {
    generated_at: new Date().toISOString(),
    problem_id: 10134,
    suite: 'pulsetrack_playwright_e2e',
    viewport: '1280x720',
    total: checks.length,
    passed,
    failed,
    console_errors: consoleErrors,
    page_errors: pageErrors,
    screenshots,
    checks
  };

  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(`\nverify_ui summary: ${passed}/${checks.length} passed, ${failed} failed`);
  if (failed > 0) {
    console.error('Server logs:\n', serverLogs);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
