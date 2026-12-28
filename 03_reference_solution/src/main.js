import './styles.css';
import { CHARTS, getChartById } from './charts/catalog.js';
import { RhythmEngine } from './core/judge_engine.js';
import { PulseSynth } from './audio/synth.js';
import { StageRenderer } from './game/renderer.js';
import { HudController } from './ui/hud.js';

const KEY_TO_LANE = {
  KeyD: 0,
  KeyF: 1,
  KeyJ: 2,
  KeyK: 3,
  d: 0,
  D: 0,
  f: 1,
  F: 1,
  j: 2,
  J: 2,
  k: 3,
  K: 3
};

function bootstrap() {
  const root = document.getElementById('app');
  const synth = new PulseSynth();

  let renderer = null;
  let hud = null;

  const engine = new RhythmEngine(CHARTS[0], {
    audioOffsetMs: 0,
    scrollSpeed: 1.5,
    autoPlay: false,
    onJudge: (event) => {
      if (renderer) renderer.spawnHitEffect(event);
      synth.playHitSfx(event.judgement, event.midi);
    },
    onHoldTick: (ev) => {
      if (renderer) renderer.spawnHoldSpark(ev.lane);
    },
    onFinish: (snapshot) => {
      synth.stop();
      if (hud) {
        hud.sync(snapshot, synth.muted);
        hud.showResults(snapshot);
      }
    }
  });

  const startOrResume = () => {
    synth.unlock();
    if (engine.status === 'paused') {
      engine.resume();
      synth.resume();
    } else {
      hud.hideResults();
      renderer.clearEffects();
      engine.start();
      synth.start(engine.chart, 0);
    }
    hud.sync(engine.getSnapshot(), synth.muted);
  };

  const restartCurrent = () => {
    synth.unlock();
    hud.hideResults();
    renderer.clearEffects();
    engine.restart();
    synth.start(engine.chart, 0);
    hud.sync(engine.getSnapshot(), synth.muted);
  };

  const togglePause = () => {
    if (engine.status === 'playing') {
      engine.pause();
      synth.pause();
    } else if (engine.status === 'paused') {
      synth.unlock();
      engine.resume();
      synth.resume();
    }
    hud.sync(engine.getSnapshot(), synth.muted);
  };

  const selectChart = (chartId) => {
    const nextChart = getChartById(chartId);
    synth.stop();
    hud.hideResults();
    renderer.clearEffects();
    engine.loadChart(nextChart);
    hud.sync(engine.getSnapshot(), synth.muted);
  };

  hud = new HudController(root, {
    onSelectChart: selectChart,
    onSelectSpeed: (speed) => {
      engine.setScrollSpeed(speed);
      hud.sync(engine.getSnapshot(), synth.muted);
    },
    onOffsetChange: (ms) => {
      engine.setAudioOffset(ms);
      hud.sync(engine.getSnapshot(), synth.muted);
    },
    onStart: startOrResume,
    onTogglePause: togglePause,
    onRestart: restartCurrent,
    onToggleAutoPlay: () => {
      engine.setAutoPlay(!engine.autoPlay);
      hud.sync(engine.getSnapshot(), synth.muted);
    },
    onToggleMute: () => {
      synth.setMuted(!synth.muted);
      hud.sync(engine.getSnapshot(), synth.muted);
    },
    onLaneDown: (lane) => {
      synth.unlock();
      const nowMs = engine.status === 'playing' ? synth.getTimeMs() : engine.rawTimeMs;
      engine.handleLaneDown(lane, nowMs);
      hud.sync(engine.getSnapshot(), synth.muted);
    },
    onLaneUp: (lane) => {
      const nowMs = engine.status === 'playing' ? synth.getTimeMs() : engine.rawTimeMs;
      engine.handleLaneUp(lane, nowMs);
      hud.sync(engine.getSnapshot(), synth.muted);
    }
  });

  renderer = new StageRenderer(hud.dom.canvas);
  window.addEventListener('resize', () => renderer.resize());

  const activeKeyboardCodes = new Set();
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (engine.status === 'playing' || engine.status === 'paused') {
        togglePause();
      } else {
        startOrResume();
      }
      return;
    }
    if (e.code === 'KeyR') {
      e.preventDefault();
      restartCurrent();
      return;
    }
    const lane = KEY_TO_LANE[e.code] ?? KEY_TO_LANE[e.key];
    if (lane === undefined || e.repeat || activeKeyboardCodes.has(e.code)) return;
    e.preventDefault();
    activeKeyboardCodes.add(e.code);
    synth.unlock();
    const nowMs = engine.status === 'playing' ? synth.getTimeMs() : engine.rawTimeMs;
    engine.handleLaneDown(lane, nowMs);
  });

  window.addEventListener('keyup', (e) => {
    const lane = KEY_TO_LANE[e.code] ?? KEY_TO_LANE[e.key];
    if (lane === undefined) return;
    activeKeyboardCodes.delete(e.code);
    const nowMs = engine.status === 'playing' ? synth.getTimeMs() : engine.rawTimeMs;
    engine.handleLaneUp(lane, nowMs);
  });

  // Initial HUD sync before first frame
  hud.sync(engine.getSnapshot(), synth.muted);

  function frame(nowPerfMs) {
    if (engine.status === 'playing') {
      const songTimeMs = synth.getTimeMs();
      synth.scheduleAhead(songTimeMs);
      engine.update(songTimeMs);
    }
    renderer.render(engine, nowPerfMs);
    hud.sync(engine.getSnapshot(), synth.muted);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

bootstrap();
