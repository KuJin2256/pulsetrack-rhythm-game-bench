/**
 * PulseTrack Procedural WebAudio Synthesizer & Deterministic Clock
 * Zero external audio assets: synthesizes kick, snare, hi-hat, bass, lead, and hit SFX.
 * Anchors playback timeline on AudioContext.currentTime with smooth performance.now()
 * fallback so headless/suspended audio environments never stall.
 */

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class PulseSynth {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.muted = false;

    this.chart = null;
    this.isPlaying = false;
    this.isPaused = false;

    // Dual-clock anchor
    this.clockMode = 'perf'; // 'audio' | 'perf'
    this.anchorAudioSec = 0;
    this.anchorPerfMs = 0;
    this.baseElapsedMs = 0;

    // Lookahead scheduler state
    this.nextBeatIndex = 0;
    this.nextNoteIndex = 0;
    this.lookaheadMs = 140;
  }

  _ensureContext() {
    if (this.ctx) return this.ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.42;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.masterGain = master;
      this.noiseBuffer = this._createNoiseBuffer(ctx);
      return ctx;
    } catch {
      return null;
    }
  }

  _createNoiseBuffer(ctx) {
    const length = Math.floor(ctx.sampleRate * 0.25);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Deterministic LCG noise (no Math.random inconsistency)
    let seed = 0x5f3759df;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 0xffffffff) * 2 - 1;
    }
    return buffer;
  }

  unlock() {
    const ctx = this._ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.015);
    }
  }

  start(chart, startAtMs = 0) {
    this.chart = chart;
    this.isPlaying = true;
    this.isPaused = false;
    this.baseElapsedMs = startAtMs;
    this.anchorPerfMs = performance.now();

    const ctx = this._ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (ctx && ctx.state === 'running') {
      this.clockMode = 'audio';
      this.anchorAudioSec = ctx.currentTime;
    } else {
      this.clockMode = 'perf';
    }

    const beatMs = 60000 / chart.bpm;
    this.nextBeatIndex = Math.max(0, Math.floor(startAtMs / (beatMs / 2)));
    this.nextNoteIndex = 0;
    while (
      this.nextNoteIndex < chart.notes.length &&
      chart.notes[this.nextNoteIndex].timeMs < startAtMs - 20
    ) {
      this.nextNoteIndex++;
    }
  }

  pause() {
    if (!this.isPlaying || this.isPaused) return;
    this.baseElapsedMs = this.getTimeMs();
    this.isPaused = true;
  }

  resume() {
    if (!this.isPlaying || !this.isPaused) return;
    this.isPaused = false;
    this.anchorPerfMs = performance.now();
    if (this.ctx && this.ctx.state === 'running') {
      this.clockMode = 'audio';
      this.anchorAudioSec = this.ctx.currentTime;
    } else {
      this.clockMode = 'perf';
    }
  }

  stop() {
    this.isPlaying = false;
    this.isPaused = false;
    this.baseElapsedMs = 0;
  }

  getTimeMs() {
    if (!this.isPlaying) return 0;
    if (this.isPaused) return this.baseElapsedMs;

    // Seamless promotion from perf clock to AudioContext.currentTime once unlocked
    if (this.clockMode === 'perf' && this.ctx && this.ctx.state === 'running') {
      const currentPerfElapsed = this.baseElapsedMs + (performance.now() - this.anchorPerfMs);
      this.baseElapsedMs = currentPerfElapsed;
      this.anchorAudioSec = this.ctx.currentTime;
      this.clockMode = 'audio';
      return currentPerfElapsed;
    }

    if (this.clockMode === 'audio' && this.ctx && this.ctx.state === 'running') {
      return this.baseElapsedMs + (this.ctx.currentTime - this.anchorAudioSec) * 1000;
    }

    return this.baseElapsedMs + (performance.now() - this.anchorPerfMs);
  }

  scheduleAhead(currentTimeMs) {
    if (!this.isPlaying || this.isPaused || !this.chart) return;
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;

    const horizonMs = currentTimeMs + this.lookaheadMs;
    const nowSec = this.ctx.currentTime;
    const halfBeatMs = 30000 / this.chart.bpm;
    const profile = this.chart.synthProfile || {};
    const prog = profile.chordProgression || [45, 41, 48, 43];

    // Schedule drum + bass pulse grid on eighth-note subdivisions
    while (this.nextBeatIndex * halfBeatMs <= horizonMs) {
      const stepTimeMs = this.nextBeatIndex * halfBeatMs;
      if (stepTimeMs > this.chart.durationMs - 400) break;
      const offsetSec = Math.max(0.004, (stepTimeMs - currentTimeMs) / 1000);
      const t = nowSec + offsetSec;
      const stepInBar = this.nextBeatIndex % 8;
      const barIdx = Math.floor(this.nextBeatIndex / 8);

      if (stepInBar === 0 || stepInBar === 4) {
        this._playKick(t);
      }
      if (stepInBar === 2 || stepInBar === 6) {
        this._playSnare(t);
      }
      if (stepInBar % 2 === 1) {
        this._playHiHat(t, 0.08);
      } else {
        this._playHiHat(t, 0.035);
      }

      if (stepInBar === 0 || stepInBar === 3 || stepInBar === 6) {
        const rootMidi = prog[barIdx % prog.length];
        this._playBass(t, midiToFreq(rootMidi), halfBeatMs * 0.0014, profile.bassWave || 'sawtooth');
      }

      this.nextBeatIndex++;
    }

    // Schedule backing lead melody synced to chart notes
    while (
      this.nextNoteIndex < this.chart.notes.length &&
      this.chart.notes[this.nextNoteIndex].timeMs <= horizonMs
    ) {
      const note = this.chart.notes[this.nextNoteIndex];
      const offsetSec = Math.max(0.004, (note.timeMs - currentTimeMs) / 1000);
      const t = nowSec + offsetSec;
      const durSec = note.type === 'hold' ? Math.max(0.22, note.durationMs / 1000) : 0.16;
      this._playLead(t, midiToFreq(note.midi || 69), durSec, profile.leadWave || 'triangle');
      this.nextNoteIndex++;
    }
  }

  playHitSfx(judgement, midi = 76) {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    if (judgement === 'miss') return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    if (judgement === 'perfect') {
      osc.type = 'sine';
      const baseFreq = midiToFreq(midi + 12);
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.12, now + 0.06);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    } else if (judgement === 'good') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midi), now);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.07);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    }

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  _playKick(t) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    gain.gain.setValueAtTime(0.45, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  _playSnare(t) {
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1600, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      noise.start(t);
      noise.stop(t + 0.12);
    }
    const osc = this.ctx.createOscillator();
    const g2 = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.07);
    g2.gain.setValueAtTime(0.16, t);
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(g2);
    g2.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  _playHiHat(t, amp) {
    if (!this.noiseBuffer) return;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(7200, t);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(amp, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(t);
    noise.stop(t + 0.05);
  }

  _playBass(t, freq, durSec, wave) {
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, t);
    filter.frequency.exponentialRampToValueAtTime(180, t + durSec);
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + durSec);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + durSec + 0.02);
  }

  _playLead(t, freq, durSec, wave) {
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, t);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.11, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t + durSec);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + durSec + 0.02);
  }
}
