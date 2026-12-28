/**
 * PulseTrack HUD, Controls, Results Overlay & Read-Only Verification Probe
 */

import { CHARTS } from '../charts/catalog.js';
import { LANE_KEYS } from '../core/judge_engine.js';

const SPEED_OPTIONS = [1.0, 1.5, 2.0, 2.5];

export class HudController {
  constructor(root, handlers) {
    this.root = root;
    this.handlers = handlers;
    this.dom = {};
    this._mount();
    this._bindEvents();
  }

  _mount() {
    this.root.innerHTML = `
      <div class="app-shell">
        <header class="topbar">
          <div class="brand">
            <span class="brand-dot"></span>
            <span class="brand-title">脉律光轨 PulseTrack</span>
            <span class="brand-sub">4-LANE WEBAUDIO RHYTHM ENGINE · ±35ms / ±80ms / ±130ms</span>
          </div>
          <div class="topbar-badges">
            <span class="badge-pill is-live" id="badge-status">IDLE</span>
            <span class="badge-pill" id="badge-bpm">105 BPM</span>
            <span class="badge-pill" id="badge-audio">SYNTH READY</span>
          </div>
        </header>

        <main class="workspace">
          <!-- Left Column: Chart Select & Calibration -->
          <section class="panel" aria-label="选曲与校准">
            <div class="panel-heading">
              <span>1. 谱面选择</span>
              <span>3 ORIGINAL</span>
            </div>
            <div class="chart-list" id="chart-list">
              ${CHARTS.map(
                (c, idx) => `
                <button
                  type="button"
                  class="chart-card ${idx === 0 ? 'is-active' : ''}"
                  data-chart-id="${c.id}"
                  aria-pressed="${idx === 0 ? 'true' : 'false'}"
                >
                  <div class="chart-card-top">
                    <span class="chart-name">${c.title}</span>
                    <span class="chart-bpm">${c.bpm} BPM</span>
                  </div>
                  <div class="chart-meta">
                    <span class="diff-${c.difficulty.toLowerCase()}">${c.difficulty}</span>
                    <span>${c.stats.totalNotes} NOTES · ${(c.durationMs / 1000).toFixed(1)}s</span>
                  </div>
                </button>`
              ).join('')}
            </div>

            <div class="panel-heading">
              <span>2. 下落流速</span>
              <span id="speed-readout">1.5x</span>
            </div>
            <div class="speed-group" id="speed-group">
              ${SPEED_OPTIONS.map(
                (spd) => `
                <button
                  type="button"
                  class="speed-btn ${spd === 1.5 ? 'is-active' : ''}"
                  data-speed="${spd}"
                  aria-pressed="${spd === 1.5 ? 'true' : 'false'}"
                >${spd.toFixed(1)}x</button>`
              ).join('')}
            </div>

            <div class="panel-heading">
              <span>3. 音频偏移校准</span>
              <button type="button" class="offset-reset-btn" id="btn-offset-reset">归零</button>
            </div>
            <div class="calibration-box">
              <div class="cal-row">
                <span>判定偏移 (Offset)</span>
                <span class="offset-readout" id="offset-readout">0 ms</span>
              </div>
              <input
                id="offset-slider"
                class="offset-slider"
                type="range"
                min="-100"
                max="100"
                step="5"
                value="0"
                aria-label="音频偏移校准毫秒"
              />
              <div class="cal-scale">
                <span>-100ms (提前)</span>
                <span>0ms</span>
                <span>+100ms (延后)</span>
              </div>
            </div>

            <div class="legend-box">
              <div class="legend-item"><span class="swatch swatch-tap"></span><span>Tap 单点（外青 D/K · 内粉 F/J）</span></div>
              <div class="legend-item"><span class="swatch swatch-hold"></span><span>Hold 长按（按下持续加分至尾）</span></div>
              <div class="legend-item"><span class="swatch swatch-chord"></span><span>Chord 双押（金色光桥同步触发）</span></div>
            </div>
          </section>

          <!-- Center Stage Column -->
          <section class="stage-column" aria-label="音游演奏舞台">
            <div class="canvas-frame">
              <canvas id="rhythm-canvas"></canvas>

              <!-- Results Overlay -->
              <div class="results-overlay hidden" id="results-overlay" role="dialog" aria-label="演奏结算复盘">
                <div class="results-card">
                  <div class="results-header">
                    <div>
                      <div class="results-title" id="res-title">霓虹脉搏 Neon Pulse</div>
                      <div class="results-sub" id="res-sub">105 BPM · STANDARD · COMPLETED</div>
                    </div>
                    <div class="results-grade" id="res-grade">S</div>
                  </div>

                  <div class="results-metrics">
                    <div class="metric-tile">
                      <div class="metric-k">FINAL SCORE</div>
                      <div class="metric-v" id="res-score">0</div>
                    </div>
                    <div class="metric-tile">
                      <div class="metric-k">ACCURACY</div>
                      <div class="metric-v" id="res-acc">100.00%</div>
                    </div>
                    <div class="metric-tile">
                      <div class="metric-k">MAX COMBO</div>
                      <div class="metric-v" id="res-max-combo">0</div>
                    </div>
                    <div class="metric-tile">
                      <div class="metric-k">MEAN OFFSET</div>
                      <div class="metric-v" id="res-mean-offset">0.0 ms</div>
                    </div>
                  </div>

                  <div class="results-bars" id="res-bars"></div>

                  <div class="results-actions">
                    <button type="button" class="btn btn-primary" id="btn-res-replay">再来一局</button>
                    <button type="button" class="btn" id="btn-res-close">返回舞台</button>
                  </div>
                </div>
              </div>
            </div>

            <div class="keypad-row" id="keypad-row">
              ${LANE_KEYS.map(
                (key, lane) => `
                <button type="button" class="lane-key" data-lane="${lane}" aria-label="轨道 ${lane + 1} 按键 ${key}">
                  <span>${key}</span>
                </button>`
              ).join('')}
            </div>

            <div class="timing-meter-wrap" aria-label="Early Late 偏移分布条">
              <span class="timing-label early">EARLY -130ms</span>
              <div class="timing-track" id="timing-track">
                <div class="timing-zone-good"></div>
                <div class="timing-zone-perfect"></div>
                <div class="timing-center-line"></div>
                <div class="timing-ticks" id="timing-ticks"></div>
              </div>
              <span class="timing-label late">LATE +130ms</span>
            </div>
          </section>

          <!-- Right Column: Telemetry & Controls -->
          <section class="panel" aria-label="实时遥测与控制">
            <div class="panel-heading">
              <span>实时遥测 HUD</span>
              <span id="notes-progress">0 / 46</span>
            </div>

            <div class="score-card">
              <div class="score-top">
                <span class="score-label">SCORE</span>
                <span class="grade-chip grade-S" id="hud-grade">S</span>
              </div>
              <div class="score-value" id="hud-score">000,000</div>
              <div class="score-sub">
                <span>ACC <strong id="hud-acc">100.00%</strong></span>
                <span>MAX <strong id="hud-max-combo">0</strong></span>
              </div>
            </div>

            <div class="judge-card">
              <div class="judge-row j-perfect"><span>PERFECT (±35ms)</span><span id="cnt-perfect">0</span></div>
              <div class="judge-row j-good"><span>GOOD (±80ms)</span><span id="cnt-good">0</span></div>
              <div class="judge-row j-bad"><span>BAD (±130ms)</span><span id="cnt-bad">0</span></div>
              <div class="judge-row j-miss"><span>MISS (&gt;130ms)</span><span id="cnt-miss">0</span></div>
              <div class="judge-footer">
                <span>平均偏移 Mean</span>
                <span id="hud-mean-offset">0.0 ms</span>
              </div>
            </div>

            <div class="panel-heading">
              <span>演奏控制</span>
              <span>TRANSPORT</span>
            </div>
            <div class="controls-stack">
              <button type="button" class="btn btn-primary" id="btn-start">开始演奏 · START</button>
              <div class="btn-row-2">
                <button type="button" class="btn btn-pause" id="btn-pause" aria-pressed="false" disabled>暂停</button>
                <button type="button" class="btn" id="btn-restart">重新开始</button>
              </div>
              <button type="button" class="btn btn-autoplay" id="btn-autoplay" aria-pressed="false">
                AutoPlay 自动演示：关
              </button>
              <button type="button" class="btn btn-mute" id="btn-mute" aria-pressed="false">
                合成器音效：开
              </button>
            </div>

            <div class="shortcut-box">
              <div><strong>键盘操控：</strong>D / F / J / K 四轨打击</div>
              <div><strong>快捷控制：</strong>Space 暂停 · R 重开</div>
              <div><strong>时钟基准：</strong>WebAudio currentTime</div>
            </div>
          </section>
        </main>
      </div>
    `;

    this.dom = {
      canvas: this.root.querySelector('#rhythm-canvas'),
      badgeStatus: this.root.querySelector('#badge-status'),
      badgeBpm: this.root.querySelector('#badge-bpm'),
      badgeAudio: this.root.querySelector('#badge-audio'),
      chartButtons: [...this.root.querySelectorAll('.chart-card')],
      speedButtons: [...this.root.querySelectorAll('.speed-btn')],
      speedReadout: this.root.querySelector('#speed-readout'),
      offsetSlider: this.root.querySelector('#offset-slider'),
      offsetReadout: this.root.querySelector('#offset-readout'),
      btnOffsetReset: this.root.querySelector('#btn-offset-reset'),
      laneKeys: [...this.root.querySelectorAll('.lane-key')],
      timingTicks: this.root.querySelector('#timing-ticks'),
      notesProgress: this.root.querySelector('#notes-progress'),
      hudScore: this.root.querySelector('#hud-score'),
      hudAcc: this.root.querySelector('#hud-acc'),
      hudMaxCombo: this.root.querySelector('#hud-max-combo'),
      hudGrade: this.root.querySelector('#hud-grade'),
      hudMeanOffset: this.root.querySelector('#hud-mean-offset'),
      cntPerfect: this.root.querySelector('#cnt-perfect'),
      cntGood: this.root.querySelector('#cnt-good'),
      cntBad: this.root.querySelector('#cnt-bad'),
      cntMiss: this.root.querySelector('#cnt-miss'),
      btnStart: this.root.querySelector('#btn-start'),
      btnPause: this.root.querySelector('#btn-pause'),
      btnRestart: this.root.querySelector('#btn-restart'),
      btnAutoplay: this.root.querySelector('#btn-autoplay'),
      btnMute: this.root.querySelector('#btn-mute'),
      resultsOverlay: this.root.querySelector('#results-overlay'),
      resTitle: this.root.querySelector('#res-title'),
      resSub: this.root.querySelector('#res-sub'),
      resGrade: this.root.querySelector('#res-grade'),
      resScore: this.root.querySelector('#res-score'),
      resAcc: this.root.querySelector('#res-acc'),
      resMaxCombo: this.root.querySelector('#res-max-combo'),
      resMeanOffset: this.root.querySelector('#res-mean-offset'),
      resBars: this.root.querySelector('#res-bars'),
      btnResReplay: this.root.querySelector('#btn-res-replay'),
      btnResClose: this.root.querySelector('#btn-res-close')
    };
  }

  _bindEvents() {
    for (const btn of this.dom.chartButtons) {
      btn.addEventListener('click', () => {
        this.handlers.onSelectChart(btn.dataset.chartId);
      });
    }

    for (const btn of this.dom.speedButtons) {
      btn.addEventListener('click', () => {
        this.handlers.onSelectSpeed(Number(btn.dataset.speed));
      });
    }

    this.dom.offsetSlider.addEventListener('input', (e) => {
      this.handlers.onOffsetChange(Number(e.target.value));
    });

    this.dom.btnOffsetReset.addEventListener('click', () => {
      this.handlers.onOffsetChange(0);
    });

    this.dom.btnStart.addEventListener('click', () => this.handlers.onStart());
    this.dom.btnPause.addEventListener('click', () => this.handlers.onTogglePause());
    this.dom.btnRestart.addEventListener('click', () => this.handlers.onRestart());
    this.dom.btnAutoplay.addEventListener('click', () => this.handlers.onToggleAutoPlay());
    this.dom.btnMute.addEventListener('click', () => this.handlers.onToggleMute());

    this.dom.btnResReplay.addEventListener('click', () => this.handlers.onRestart());
    this.dom.btnResClose.addEventListener('click', () => {
      this.dom.resultsOverlay.classList.add('hidden');
    });

    for (const keyBtn of this.dom.laneKeys) {
      const lane = Number(keyBtn.dataset.lane);
      keyBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.handlers.onLaneDown(lane);
      });
      const release = () => this.handlers.onLaneUp(lane);
      keyBtn.addEventListener('pointerup', release);
      keyBtn.addEventListener('pointerleave', release);
      keyBtn.addEventListener('pointercancel', release);
    }
  }

  sync(snapshot, muted) {
    // Badges
    this.dom.badgeStatus.textContent = snapshot.status.toUpperCase();
    this.dom.badgeBpm.textContent = `${snapshot.bpm} BPM`;
    this.dom.badgeAudio.textContent = muted ? 'AUDIO MUTED' : 'WEBAUDIO SYNTH';

    // Chart cards active highlight
    for (const btn of this.dom.chartButtons) {
      const active = btn.dataset.chartId === snapshot.chartId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    // Speed buttons active highlight
    this.dom.speedReadout.textContent = `${snapshot.scrollSpeed.toFixed(1)}x`;
    for (const btn of this.dom.speedButtons) {
      const active = Math.abs(Number(btn.dataset.speed) - snapshot.scrollSpeed) < 0.01;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    // Audio offset readout & slider
    const sign = snapshot.audioOffsetMs > 0 ? '+' : '';
    this.dom.offsetReadout.textContent = `${sign}${snapshot.audioOffsetMs} ms`;
    if (Number(this.dom.offsetSlider.value) !== snapshot.audioOffsetMs) {
      this.dom.offsetSlider.value = String(snapshot.audioOffsetMs);
    }

    // Score & counters
    this.dom.notesProgress.textContent = `${snapshot.resolvedNotes} / ${snapshot.totalNotes}`;
    this.dom.hudScore.textContent = String(snapshot.score).padStart(6, '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    this.dom.hudAcc.textContent = `${snapshot.accuracy.toFixed(2)}%`;
    this.dom.hudMaxCombo.textContent = String(snapshot.maxCombo);
    this.dom.hudGrade.textContent = snapshot.grade;
    this.dom.hudGrade.className = `grade-chip grade-${snapshot.grade}`;

    const meanSign = snapshot.meanOffsetMs > 0 ? '+' : '';
    this.dom.hudMeanOffset.textContent = `${meanSign}${snapshot.meanOffsetMs.toFixed(1)} ms`;

    this.dom.cntPerfect.textContent = String(snapshot.judgements.perfect);
    this.dom.cntGood.textContent = String(snapshot.judgements.good);
    this.dom.cntBad.textContent = String(snapshot.judgements.bad);
    this.dom.cntMiss.textContent = String(snapshot.judgements.miss);

    // Transport button states
    const isPaused = snapshot.status === 'paused';
    const isPlaying = snapshot.status === 'playing';
    this.dom.btnStart.textContent =
      isPlaying ? '演奏进行中…' : isPaused ? '继续演奏 · RESUME' : '开始演奏 · START';
    this.dom.btnStart.disabled = isPlaying;

    this.dom.btnPause.disabled = !(isPlaying || isPaused);
    this.dom.btnPause.textContent = isPaused ? '继续' : '暂停';
    this.dom.btnPause.classList.toggle('is-active', isPaused);
    this.dom.btnPause.setAttribute('aria-pressed', isPaused ? 'true' : 'false');

    // AutoPlay button active state
    this.dom.btnAutoplay.classList.toggle('is-active', snapshot.autoPlay);
    this.dom.btnAutoplay.setAttribute('aria-pressed', snapshot.autoPlay ? 'true' : 'false');
    this.dom.btnAutoplay.textContent = snapshot.autoPlay
      ? 'AutoPlay 自动演示：开'
      : 'AutoPlay 自动演示：关';

    // Mute button active state
    this.dom.btnMute.classList.toggle('is-active', muted);
    this.dom.btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
    this.dom.btnMute.textContent = muted ? '合成器音效：静音' : '合成器音效：开';

    // Lane key press highlight
    for (let lane = 0; lane < 4; lane++) {
      this.dom.laneKeys[lane].classList.toggle('is-pressed', Boolean(snapshot.pressedLanes[lane]));
    }

    // Early/Late timing ticks
    this._renderTimingTicks(snapshot.recentOffsets);

    // Expose read-only probe for automated verification
    const activeButtons = {
      chartId: snapshot.chartId,
      scrollSpeed: snapshot.scrollSpeed,
      autoPlay: snapshot.autoPlay,
      paused: isPaused,
      muted: Boolean(muted)
    };
    window.__RHYTHM_STATE__ = Object.freeze({
      ...snapshot,
      activeButtons: Object.freeze(activeButtons)
    });
  }

  _renderTimingTicks(recentOffsets) {
    const colorMap = {
      perfect: '#34d399',
      good: '#38bdf8',
      bad: '#fbbf24'
    };
    const html = recentOffsets
      .map((item, idx) => {
        const clamped = Math.max(-130, Math.min(130, item.deltaMs));
        const pct = ((clamped + 130) / 260) * 100;
        const isLatest = idx === recentOffsets.length - 1;
        const opacity = isLatest ? 1 : 0.35 + (idx / Math.max(1, recentOffsets.length)) * 0.45;
        const color = colorMap[item.judgement] || '#e2e8f0';
        return `<span class="timing-tick ${isLatest ? 'is-latest' : ''}" style="left:${pct.toFixed(1)}%;background:${color};opacity:${opacity.toFixed(2)}"></span>`;
      })
      .join('');
    this.dom.timingTicks.innerHTML = html;
  }

  showResults(snapshot) {
    this.dom.resTitle.textContent = snapshot.chartTitle;
    this.dom.resSub.textContent = `${snapshot.bpm} BPM · ${snapshot.difficulty} · ${snapshot.autoPlay ? 'AUTOPLAY DEMO' : 'LIVE PLAY'}`;
    this.dom.resGrade.textContent = snapshot.grade;
    this.dom.resScore.textContent = snapshot.score.toLocaleString('en-US');
    this.dom.resAcc.textContent = `${snapshot.accuracy.toFixed(2)}%`;
    this.dom.resMaxCombo.textContent = `${snapshot.maxCombo} / ${snapshot.totalNotes}`;
    const sign = snapshot.meanOffsetMs > 0 ? '+' : '';
    this.dom.resMeanOffset.textContent = `${sign}${snapshot.meanOffsetMs.toFixed(1)} ms`;

    const total = Math.max(
      1,
      snapshot.judgements.perfect +
        snapshot.judgements.good +
        snapshot.judgements.bad +
        snapshot.judgements.miss
    );
    const rows = [
      { label: 'PERFECT', count: snapshot.judgements.perfect, color: '#22d3ee' },
      { label: 'GOOD', count: snapshot.judgements.good, color: '#34d399' },
      { label: 'BAD', count: snapshot.judgements.bad, color: '#fbbf24' },
      { label: 'MISS', count: snapshot.judgements.miss, color: '#fb7185' }
    ];
    this.dom.resBars.innerHTML = rows
      .map((r) => {
        const pct = ((r.count / total) * 100).toFixed(1);
        return `
          <div class="bar-row">
            <span style="color:${r.color};font-weight:700">${r.label}</span>
            <div class="bar-bg"><div class="bar-fill" style="width:${pct}%;background:${r.color}"></div></div>
            <span style="text-align:right;color:#e2e8f0">${r.count}</span>
          </div>`;
      })
      .join('');

    this.dom.resultsOverlay.classList.remove('hidden');
  }

  hideResults() {
    this.dom.resultsOverlay.classList.add('hidden');
  }
}
