import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  RhythmEngine,
  classifyHitOffset,
  evaluateGrade,
  validateChart,
  TIMING_WINDOWS
} from '../03_reference_solution/src/core/judge_engine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const inputsChartDir = path.join(repoRoot, '02_inputs', 'charts');
const refChartDir = path.join(repoRoot, '03_reference_solution', 'src', 'charts');
const evidencePath = path.join(__dirname, 'evidence', 'judge_report.json');

const results = [];

function check(id, name, fn) {
  try {
    const detail = fn();
    results.push({ id, name, passed: true, detail: detail ?? 'ok' });
  } catch (err) {
    results.push({ id, name, passed: false, error: err.message });
  }
}

function assertEqual(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function assertTrue(cond, msg) {
  if (!cond) throw new Error(msg);
}

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

// 1. Timing window boundary tests (QUANT-01)
check('QUANT-01A', 'Perfect boundary (±35ms)', () => {
  assertEqual(classifyHitOffset(0), 'perfect', '0ms');
  assertEqual(classifyHitOffset(35), 'perfect', '+35ms');
  assertEqual(classifyHitOffset(-35), 'perfect', '-35ms');
  return { windows: TIMING_WINDOWS, tested: [0, 35, -35] };
});

check('QUANT-01B', 'Good boundary (±36ms..±80ms)', () => {
  assertEqual(classifyHitOffset(36), 'good', '+36ms');
  assertEqual(classifyHitOffset(-36), 'good', '-36ms');
  assertEqual(classifyHitOffset(80), 'good', '+80ms');
  assertEqual(classifyHitOffset(-80), 'good', '-80ms');
  return { tested: [36, -36, 80, -80] };
});

check('QUANT-01C', 'Bad boundary (±81ms..±130ms)', () => {
  assertEqual(classifyHitOffset(81), 'bad', '+81ms');
  assertEqual(classifyHitOffset(-81), 'bad', '-81ms');
  assertEqual(classifyHitOffset(130), 'bad', '+130ms');
  assertEqual(classifyHitOffset(-130), 'bad', '-130ms');
  return { tested: [81, -81, 130, -130] };
});

check('QUANT-01D', 'Miss boundary (±135ms)', () => {
  assertEqual(classifyHitOffset(131), 'miss', '+131ms');
  assertEqual(classifyHitOffset(135), 'miss', '+135ms');
  assertEqual(classifyHitOffset(-135), 'miss', '-135ms');
  return { tested: [131, 135, -135] };
});

// 2. Grade & Combo reset tests
check('QUANT-01E', 'Combo accumulation, break on Bad/Miss, and S/A/B/C grading', () => {
  const miniChart = {
    id: 'unit_mini',
    title: 'Unit Mini',
    difficulty: 'STANDARD',
    bpm: 120,
    durationMs: 4000,
    notes: [
      { id: 'n1', lane: 0, timeMs: 500, type: 'tap', durationMs: 0, midi: 69 },
      { id: 'n2', lane: 1, timeMs: 1000, type: 'tap', durationMs: 0, midi: 71 },
      { id: 'n3', lane: 2, timeMs: 1500, type: 'tap', durationMs: 0, midi: 72 },
      { id: 'n4', lane: 3, timeMs: 2000, type: 'tap', durationMs: 0, midi: 74 }
    ]
  };
  const eng = new RhythmEngine(miniChart);
  eng.start();
  eng.handleLaneDown(0, 510); // Perfect (+10ms) -> combo 1
  eng.handleLaneDown(1, 1060); // Good (+60ms) -> combo 2
  eng.handleLaneDown(2, 1610); // Bad (+110ms) -> combo 0, maxCombo 2
  eng.update(2200); // n4 missed (> 2130ms) -> combo 0
  const snap = eng.getSnapshot();
  assertEqual(snap.judgements.perfect, 1, 'perfect count');
  assertEqual(snap.judgements.good, 1, 'good count');
  assertEqual(snap.judgements.bad, 1, 'bad count');
  assertEqual(snap.judgements.miss, 1, 'miss count');
  assertEqual(snap.combo, 0, 'combo reset');
  assertEqual(snap.maxCombo, 2, 'maxCombo preserved');
  assertEqual(evaluateGrade(100, 0), 'S', 'grade S');
  assertEqual(evaluateGrade(88, 1), 'A', 'grade A');
  assertEqual(evaluateGrade(75, 2), 'B', 'grade B');
  assertEqual(evaluateGrade(62, 5), 'C', 'grade C');
  return { snapJudgements: snap.judgements, maxCombo: snap.maxCombo, accuracy: snap.accuracy };
});

// 3. Hold sustain + complete vs early release break (FUNC-03)
check('FUNC-03A', 'Hold note sustain ticking, completion, and early-release combo break', () => {
  const holdChart = {
    id: 'unit_hold',
    title: 'Unit Hold',
    difficulty: 'HARD',
    bpm: 120,
    durationMs: 4000,
    notes: [
      { id: 'h1', lane: 1, timeMs: 500, type: 'hold', durationMs: 600, midi: 72 },
      { id: 'h2', lane: 2, timeMs: 1800, type: 'hold', durationMs: 600, midi: 74 }
    ]
  };
  const eng = new RhythmEngine(holdChart);
  eng.start();
  const head1 = eng.handleLaneDown(1, 510);
  assertEqual(head1.judgement, 'perfect', 'h1 head perfect');
  for (let t = 550; t <= 1150; t += 50) eng.update(t);
  const snapMid = eng.getSnapshot();
  assertTrue(snapMid.holdTickCount >= 4, `expected >= 4 hold ticks, got ${snapMid.holdTickCount}`);
  assertEqual(eng.notes[0].state, 'completed', 'h1 completed');
  const scoreAfterH1 = snapMid.score;

  // Hit h2 head then release 350ms early -> broken + combo reset
  eng.handleLaneDown(2, 1800);
  eng.update(1950);
  const rel2 = eng.handleLaneUp(2, 2000);
  assertEqual(rel2.judgement, 'bad', 'early release judged bad');
  assertEqual(eng.notes[1].state, 'broken', 'h2 state broken');
  assertEqual(eng.combo, 0, 'combo broken on early release');
  return { holdTicks: snapMid.holdTickCount, scoreAfterH1, earlyReleaseJudgement: rel2.judgement };
});

// 4. Chord dual-lane simultaneous hit + audioOffset calibration
check('FUNC-03B', 'Chord simultaneous multi-lane hit & audioOffset shifting', () => {
  const chordChart = {
    id: 'unit_chord',
    title: 'Unit Chord',
    difficulty: 'EXPERT',
    bpm: 150,
    durationMs: 3000,
    notes: [
      { id: 'c1', lane: 0, timeMs: 1000, type: 'tap', durationMs: 0, midi: 64, chord: true },
      { id: 'c2', lane: 3, timeMs: 1000, type: 'tap', durationMs: 0, midi: 76, chord: true }
    ]
  };
  const eng = new RhythmEngine(chordChart, { audioOffsetMs: 30 });
  eng.start();
  // With +30ms audioOffset, pressing at rawTime=1030ms gives effectiveTime=1000ms (delta=0ms)
  const r0 = eng.handleLaneDown(0, 1030);
  const r3 = eng.handleLaneDown(3, 1030);
  assertEqual(r0.judgement, 'perfect', 'chord lane 0 perfect');
  assertEqual(r3.judgement, 'perfect', 'chord lane 3 perfect');
  assertEqual(r0.deltaMs, 0, 'offset calibrated delta 0ms on lane 0');
  assertEqual(r3.deltaMs, 0, 'offset calibrated delta 0ms on lane 3');
  assertEqual(eng.combo, 2, 'chord combo 2');
  return { lane0Delta: r0.deltaMs, lane3Delta: r3.deltaMs, combo: eng.combo };
});

// 5. All 3 original charts schema validation + byte-identical check + AutoPlay 100% simulation
const chartFiles = [
  '01_neon_pulse_105bpm.json',
  '02_cyber_drift_128bpm.json',
  '03_hyper_rail_152bpm.json'
];

check('QUANT-02', 'All 3 original charts valid, zero overlap, byte-identical to 02_inputs, AutoPlay 100% S', () => {
  const summaries = [];
  for (const file of chartFiles) {
    const inputPath = path.join(inputsChartDir, file);
    const refPath = path.join(refChartDir, file);
    assertTrue(fs.existsSync(inputPath), `missing ${inputPath}`);
    assertTrue(fs.existsSync(refPath), `missing ${refPath}`);
    assertEqual(sha256File(inputPath), sha256File(refPath), `chart hash mismatch for ${file}`);

    const chart = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
    const v = validateChart(chart);
    assertTrue(v.valid, `${file} invalid: ${v.errors.join('; ')}`);
    assertTrue(v.stats.tapNotes > 0 && v.stats.holdNotes > 0 && v.stats.chordGroups > 0, `${file} missing Tap/Hold/Chord`);

    // Deterministic AutoPlay simulation at 10ms steps
    const eng = new RhythmEngine(chart, { autoPlay: true });
    eng.start();
    for (let t = 0; t <= chart.durationMs + 1500 && eng.status === 'playing'; t += 10) {
      eng.update(t);
    }
    const snap = eng.getSnapshot();
    assertEqual(snap.status, 'finished', `${file} autoPlay did not finish`);
    assertEqual(snap.accuracy, 100, `${file} autoPlay accuracy`);
    assertEqual(snap.judgements.miss, 0, `${file} autoPlay miss`);
    assertEqual(snap.judgements.perfect, chart.notes.length, `${file} autoPlay all perfect`);
    assertEqual(snap.grade, 'S', `${file} autoPlay grade S`);

    summaries.push({
      file,
      bpm: chart.bpm,
      stats: v.stats,
      autoPlayScore: snap.score,
      autoPlayAccuracy: snap.accuracy,
      autoPlayGrade: snap.grade
    });
  }
  return summaries;
});

const passedCount = results.filter((r) => r.passed).length;
const failedCount = results.length - passedCount;

const report = {
  generated_at: new Date().toISOString(),
  problem_id: 10134,
  suite: 'pulsetrack_core_judge_and_charts',
  total: results.length,
  passed: passedCount,
  failed: failedCount,
  results
};

fs.mkdirSync(path.dirname(evidencePath), { recursive: true });
fs.writeFileSync(evidencePath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

console.log(`verify_rubric: ${passedCount}/${results.length} passed, ${failedCount} failed`);
for (const r of results) {
  console.log(`  [${r.passed ? 'PASS' : 'FAIL'}] ${r.id} - ${r.name}${r.error ? `: ${r.error}` : ''}`);
}

if (failedCount > 0) {
  process.exit(1);
}
