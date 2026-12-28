/**
 * PulseTrack Core Judging & Scoring Engine (Zero-DOM, deterministic)
 * Timing windows (|deltaMs| = |effectiveHitTimeMs - note.timeMs|):
 *   <= 35ms  -> perfect
 *   <= 80ms  -> good
 *   <= 130ms -> bad
 *   > 130ms  -> miss
 */

export const LANE_COUNT = 4;
export const LANE_KEYS = ['D', 'F', 'J', 'K'];

export const TIMING_WINDOWS = Object.freeze({
  PERFECT: 35,
  GOOD: 80,
  BAD: 130,
  MISS: 130,
  HOLD_RELEASE_TOLERANCE: 100,
  HOLD_TICK_MS: 120
});

export const SCORE_VALUES = Object.freeze({
  perfect: 1000,
  good: 650,
  bad: 200,
  miss: 0,
  holdTick: 50,
  holdComplete: 300
});

export const ACCURACY_WEIGHTS = Object.freeze({
  perfect: 1.0,
  good: 0.7,
  bad: 0.25,
  miss: 0.0
});

export function classifyHitOffset(deltaMs) {
  const abs = Math.abs(deltaMs);
  if (abs <= TIMING_WINDOWS.PERFECT) return 'perfect';
  if (abs <= TIMING_WINDOWS.GOOD) return 'good';
  if (abs <= TIMING_WINDOWS.BAD) return 'bad';
  return 'miss';
}

export function evaluateGrade(accuracy, missCount = 0) {
  if (accuracy >= 95 && (missCount === 0 || accuracy >= 98)) return 'S';
  if (accuracy >= 85) return 'A';
  if (accuracy >= 70) return 'B';
  return 'C';
}

export function clampAudioOffset(ms) {
  const num = Number(ms);
  if (!Number.isFinite(num)) return 0;
  return Math.max(-100, Math.min(100, Math.round(num)));
}

export function clampScrollSpeed(speed) {
  const num = Number(speed);
  if (!Number.isFinite(num)) return 1.5;
  return Math.max(1.0, Math.min(2.5, Number(num.toFixed(2))));
}

export function validateChart(chart) {
  const errors = [];
  if (!chart || typeof chart !== 'object') {
    return { valid: false, errors: ['Chart must be an object'], stats: null };
  }
  if (!chart.id || typeof chart.id !== 'string') errors.push('Missing chart.id');
  if (!chart.title || typeof chart.title !== 'string') errors.push('Missing chart.title');
  if (!(typeof chart.bpm === 'number' && chart.bpm > 0)) errors.push('Invalid chart.bpm');
  if (!(typeof chart.durationMs === 'number' && chart.durationMs > 0)) errors.push('Invalid chart.durationMs');
  if (!Array.isArray(chart.notes) || chart.notes.length === 0) {
    errors.push('chart.notes must be a non-empty array');
    return { valid: false, errors, stats: null };
  }

  const lastEndByLane = [-Infinity, -Infinity, -Infinity, -Infinity];
  let prevTime = -Infinity;
  let tapCount = 0;
  let holdCount = 0;
  const chordTimeBuckets = new Map();

  for (let i = 0; i < chart.notes.length; i++) {
    const n = chart.notes[i];
    if (!Number.isInteger(n.lane) || n.lane < 0 || n.lane >= LANE_COUNT) {
      errors.push(`Note[${i}] invalid lane: ${n.lane}`);
      continue;
    }
    if (typeof n.timeMs !== 'number' || !Number.isFinite(n.timeMs) || n.timeMs < 0) {
      errors.push(`Note[${i}] invalid timeMs: ${n.timeMs}`);
      continue;
    }
    if (n.timeMs < prevTime) {
      errors.push(`Note[${i}] is not sorted by timeMs (${n.timeMs} < ${prevTime})`);
    }
    prevTime = n.timeMs;

    if (n.type !== 'tap' && n.type !== 'hold') {
      errors.push(`Note[${i}] invalid type: ${n.type}`);
    }
    const dur = typeof n.durationMs === 'number' ? n.durationMs : 0;
    if (n.type === 'hold' && !(dur > 0)) {
      errors.push(`Note[${i}] hold note must have durationMs > 0`);
    }
    if (n.type === 'tap' && dur !== 0) {
      errors.push(`Note[${i}] tap note must have durationMs === 0`);
    }
    if (n.timeMs <= lastEndByLane[n.lane]) {
      errors.push(`Note[${i}] overlaps previous note on lane ${n.lane} at ${n.timeMs}ms`);
    }
    lastEndByLane[n.lane] = n.timeMs + dur;

    if (n.type === 'hold') holdCount++;
    else tapCount++;

    const bucket = Math.round(n.timeMs / 2) * 2;
    chordTimeBuckets.set(bucket, (chordTimeBuckets.get(bucket) || 0) + 1);
  }

  let chordGroups = 0;
  for (const count of chordTimeBuckets.values()) {
    if (count >= 2) chordGroups++;
  }

  return {
    valid: errors.length === 0,
    errors,
    stats: {
      totalNotes: chart.notes.length,
      tapNotes: tapCount,
      holdNotes: holdCount,
      chordGroups
    }
  };
}

export class RhythmEngine {
  constructor(chart, options = {}) {
    this.audioOffsetMs = clampAudioOffset(options.audioOffsetMs ?? 0);
    this.scrollSpeed = clampScrollSpeed(options.scrollSpeed ?? 1.5);
    this.autoPlay = Boolean(options.autoPlay ?? false);
    this.listeners = {
      judge: options.onJudge || null,
      holdTick: options.onHoldTick || null,
      finish: options.onFinish || null
    };
    this.loadChart(chart);
  }

  loadChart(chart) {
    const check = validateChart(chart);
    if (!check.valid) {
      throw new Error(`Invalid chart: ${check.errors.join('; ')}`);
    }
    this.chart = chart;
    this.resetState();
  }

  resetState() {
    this.status = 'idle'; // idle | playing | paused | finished
    this.rawTimeMs = 0;
    this.effectiveTimeMs = -this.audioOffsetMs;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.holdTickCount = 0;
    this.judgements = { perfect: 0, good: 0, bad: 0, miss: 0 };
    this.offsetSumMs = 0;
    this.offsetSamples = 0;
    this.recentOffsets = [];
    this.lastJudgement = null;
    this.pressedLanes = [false, false, false, false];
    this.autoKeyReleaseAt = [0, 0, 0, 0];

    const timeCounts = new Map();
    for (const n of this.chart.notes) {
      const k = Math.round(n.timeMs / 2) * 2;
      timeCounts.set(k, (timeCounts.get(k) || 0) + 1);
    }

    this.notes = this.chart.notes.map((n, index) => {
      const k = Math.round(n.timeMs / 2) * 2;
      const durationMs = n.type === 'hold' ? n.durationMs : 0;
      return {
        index,
        id: n.id || `note_${index}`,
        lane: n.lane,
        timeMs: n.timeMs,
        durationMs,
        endTimeMs: n.timeMs + durationMs,
        type: n.type,
        midi: n.midi ?? 69,
        chord: Boolean(n.chord || (timeCounts.get(k) || 0) >= 2),
        state: 'pending', // pending | holding | hit | completed | broken | missed
        headJudgement: null,
        nextTickAtMs: n.timeMs + TIMING_WINDOWS.HOLD_TICK_MS
      };
    });

    this.lastNoteEndMs = Math.max(...this.notes.map((n) => n.endTimeMs));
  }

  setAudioOffset(ms) {
    this.audioOffsetMs = clampAudioOffset(ms);
    this.effectiveTimeMs = this.rawTimeMs - this.audioOffsetMs;
  }

  setScrollSpeed(speed) {
    this.scrollSpeed = clampScrollSpeed(speed);
  }

  setAutoPlay(enabled) {
    this.autoPlay = Boolean(enabled);
    if (!this.autoPlay) {
      this.pressedLanes = [false, false, false, false];
    }
  }

  start() {
    this.resetState();
    this.status = 'playing';
  }

  pause() {
    if (this.status === 'playing') {
      this.status = 'paused';
    }
  }

  resume() {
    if (this.status === 'paused') {
      this.status = 'playing';
    }
  }

  restart() {
    this.start();
  }

  _recordJudgement(kind, deltaMs, note, isHoldRelease = false) {
    this.judgements[kind] += 1;

    if (kind === 'perfect' || kind === 'good') {
      this.combo += 1;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      const comboBonus = Math.min(this.combo, 50) * 10;
      this.score += SCORE_VALUES[kind] + comboBonus;
    } else {
      this.combo = 0;
      this.score += SCORE_VALUES[kind];
    }

    if (kind !== 'miss' && Number.isFinite(deltaMs)) {
      this.offsetSumMs += deltaMs;
      this.offsetSamples += 1;
      this.recentOffsets.push({
        deltaMs: Number(deltaMs.toFixed(1)),
        judgement: kind,
        lane: note.lane,
        timeMs: this.rawTimeMs
      });
      if (this.recentOffsets.length > 16) {
        this.recentOffsets.shift();
      }
    }

    const event = {
      judgement: kind,
      deltaMs: Number.isFinite(deltaMs) ? Number(deltaMs.toFixed(1)) : null,
      lane: note.lane,
      noteId: note.id,
      noteType: note.type,
      midi: note.midi,
      isHoldRelease,
      combo: this.combo,
      score: this.score,
      atTimeMs: this.rawTimeMs
    };
    this.lastJudgement = event;
    if (this.listeners.judge) this.listeners.judge(event);
    return event;
  }

  handleLaneDown(lane, rawTimeMs = this.rawTimeMs) {
    if (lane < 0 || lane >= LANE_COUNT) return null;
    this.pressedLanes[lane] = true;
    if (this.status !== 'playing') return null;

    this.rawTimeMs = rawTimeMs;
    this.effectiveTimeMs = rawTimeMs - this.audioOffsetMs;

    let candidate = null;
    let bestAbs = Infinity;
    for (const note of this.notes) {
      if (note.lane !== lane || note.state !== 'pending') continue;
      const diff = this.effectiveTimeMs - note.timeMs;
      const abs = Math.abs(diff);
      if (abs <= TIMING_WINDOWS.BAD && abs < bestAbs) {
        bestAbs = abs;
        candidate = { note, deltaMs: diff };
      }
      if (note.timeMs > this.effectiveTimeMs + TIMING_WINDOWS.BAD) break;
    }

    if (!candidate) return null;

    const { note, deltaMs } = candidate;
    const kind = classifyHitOffset(deltaMs);
    note.headJudgement = kind;

    if (note.type === 'tap') {
      note.state = 'hit';
      return this._recordJudgement(kind, deltaMs, note, false);
    }

    // Hold note head hit
    note.state = 'holding';
    note.nextTickAtMs = Math.max(this.effectiveTimeMs, note.timeMs) + TIMING_WINDOWS.HOLD_TICK_MS;
    return this._recordJudgement(kind, deltaMs, note, false);
  }

  handleLaneUp(lane, rawTimeMs = this.rawTimeMs) {
    if (lane < 0 || lane >= LANE_COUNT) return null;
    this.pressedLanes[lane] = false;
    if (this.status !== 'playing') return null;

    this.rawTimeMs = rawTimeMs;
    this.effectiveTimeMs = rawTimeMs - this.audioOffsetMs;

    const activeHold = this.notes.find((n) => n.lane === lane && n.state === 'holding');
    if (!activeHold) return null;

    const remainingMs = activeHold.endTimeMs - this.effectiveTimeMs;
    if (remainingMs <= TIMING_WINDOWS.HOLD_RELEASE_TOLERANCE) {
      activeHold.state = 'completed';
      this.score += SCORE_VALUES.holdComplete;
      return {
        judgement: 'perfect',
        lane,
        noteId: activeHold.id,
        noteType: 'hold',
        isHoldRelease: true,
        completed: true,
        deltaMs: Number((-remainingMs).toFixed(1))
      };
    }

    // Early release breaks hold & combo
    activeHold.state = 'broken';
    return this._recordJudgement('bad', -remainingMs, activeHold, true);
  }

  update(rawTimeMs) {
    if (this.status !== 'playing') return;

    this.rawTimeMs = rawTimeMs;
    this.effectiveTimeMs = rawTimeMs - this.audioOffsetMs;

    // AutoPlay visual key release for short taps
    if (this.autoPlay) {
      for (let lane = 0; lane < LANE_COUNT; lane++) {
        const holdingInLane = this.notes.some((n) => n.lane === lane && n.state === 'holding');
        if (!holdingInLane && this.pressedLanes[lane] && rawTimeMs >= this.autoKeyReleaseAt[lane]) {
          this.pressedLanes[lane] = false;
        }
      }
    }

    for (const note of this.notes) {
      if (note.state === 'pending') {
        if (this.autoPlay && this.effectiveTimeMs >= note.timeMs) {
          this.pressedLanes[note.lane] = true;
          note.headJudgement = 'perfect';
          if (note.type === 'tap') {
            note.state = 'hit';
            this.autoKeyReleaseAt[note.lane] = rawTimeMs + 95;
          } else {
            note.state = 'holding';
            note.nextTickAtMs = note.timeMs + TIMING_WINDOWS.HOLD_TICK_MS;
          }
          this._recordJudgement('perfect', 0, note, false);
        } else if (!this.autoPlay && this.effectiveTimeMs > note.timeMs + TIMING_WINDOWS.BAD) {
          note.state = 'missed';
          note.headJudgement = 'miss';
          this._recordJudgement('miss', this.effectiveTimeMs - note.timeMs, note, false);
        }
      } else if (note.state === 'holding') {
        while (
          note.nextTickAtMs < note.endTimeMs &&
          this.effectiveTimeMs >= note.nextTickAtMs
        ) {
          this.score += SCORE_VALUES.holdTick;
          this.holdTickCount += 1;
          note.nextTickAtMs += TIMING_WINDOWS.HOLD_TICK_MS;
          if (this.listeners.holdTick) {
            this.listeners.holdTick({
              lane: note.lane,
              noteId: note.id,
              atTimeMs: this.rawTimeMs
            });
          }
        }

        if (this.effectiveTimeMs >= note.endTimeMs) {
          note.state = 'completed';
          this.score += SCORE_VALUES.holdComplete;
          if (this.autoPlay) {
            this.pressedLanes[note.lane] = false;
          }
          if (this.listeners.holdTick) {
            this.listeners.holdTick({
              lane: note.lane,
              noteId: note.id,
              completed: true,
              atTimeMs: this.rawTimeMs
            });
          }
        }
      }
    }

    const allResolved = this.notes.every(
      (n) =>
        n.state === 'hit' ||
        n.state === 'completed' ||
        n.state === 'broken' ||
        n.state === 'missed'
    );

    const finishThresholdMs = Math.min(this.chart.durationMs, this.lastNoteEndMs + 950);
    if (allResolved && this.rawTimeMs >= finishThresholdMs) {
      this.status = 'finished';
      this.pressedLanes = [false, false, false, false];
      if (this.listeners.finish) {
        this.listeners.finish(this.getSnapshot());
      }
    }
  }

  getAccuracy() {
    const { perfect, good, bad, miss } = this.judgements;
    const total = perfect + good + bad + miss;
    if (total === 0) return 100;
    const weighted =
      perfect * ACCURACY_WEIGHTS.perfect +
      good * ACCURACY_WEIGHTS.good +
      bad * ACCURACY_WEIGHTS.bad +
      miss * ACCURACY_WEIGHTS.miss;
    return Number(((weighted / total) * 100).toFixed(2));
  }

  getMeanOffsetMs() {
    if (this.offsetSamples === 0) return 0;
    return Number((this.offsetSumMs / this.offsetSamples).toFixed(2));
  }

  getSnapshot() {
    const accuracy = this.getAccuracy();
    const grade = evaluateGrade(accuracy, this.judgements.miss);
    let resolvedNotes = 0;
    let activeNotesCount = 0;
    for (const n of this.notes) {
      if (n.state === 'pending' || n.state === 'holding') {
        activeNotesCount++;
      } else {
        resolvedNotes++;
      }
    }
    return {
      status: this.status,
      chartId: this.chart.id,
      chartTitle: this.chart.title,
      difficulty: this.chart.difficulty,
      bpm: this.chart.bpm,
      currentTimeMs: Math.round(this.rawTimeMs),
      effectiveTimeMs: Math.round(this.effectiveTimeMs),
      durationMs: this.chart.durationMs,
      audioOffsetMs: this.audioOffsetMs,
      scrollSpeed: this.scrollSpeed,
      autoPlay: this.autoPlay,
      score: this.score,
      combo: this.combo,
      maxCombo: this.maxCombo,
      holdTickCount: this.holdTickCount,
      accuracy,
      grade,
      meanOffsetMs: this.getMeanOffsetMs(),
      judgements: { ...this.judgements },
      totalNotes: this.notes.length,
      resolvedNotes,
      activeNotesCount,
      pressedLanes: [...this.pressedLanes],
      lastJudgement: this.lastJudgement ? { ...this.lastJudgement } : null,
      recentOffsets: this.recentOffsets.map((o) => ({ ...o }))
    };
  }
}
