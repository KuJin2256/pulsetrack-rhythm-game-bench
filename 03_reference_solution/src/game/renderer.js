/**
 * PulseTrack High-DPI Canvas 2D Perspective 4-Lane Stage Renderer
 * Renders perspective highway, BPM beat bars, Tap/Hold/Chord notes,
 * lane key beams, hit bursts, combo feedback, and Early/Late timing meter.
 */

const LANE_PALETTE = [
  { main: '#22d3ee', light: '#cffafe', glow: 'rgba(34, 211, 238, 0.55)', beam: 'rgba(34, 211, 238, 0.24)' },
  { main: '#f472b6', light: '#fce7f3', glow: 'rgba(244, 114, 182, 0.55)', beam: 'rgba(244, 114, 182, 0.24)' },
  { main: '#f472b6', light: '#fce7f3', glow: 'rgba(244, 114, 182, 0.55)', beam: 'rgba(244, 114, 182, 0.24)' },
  { main: '#22d3ee', light: '#cffafe', glow: 'rgba(34, 211, 238, 0.55)', beam: 'rgba(34, 211, 238, 0.24)' }
];

const JUDGE_STYLE = {
  perfect: { label: 'PERFECT', color: '#67e8f9', stroke: '#083344' },
  good: { label: 'GOOD', color: '#34d399', stroke: '#064e3b' },
  bad: { label: 'BAD', color: '#fbbf24', stroke: '#451a03' },
  miss: { label: 'MISS', color: '#fb7185', stroke: '#4c0519' }
};

export class StageRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 640;
    this.height = 500;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.particles = [];
    this.ripples = [];
    this.popup = null;
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width));
    const h = Math.max(320, Math.round(rect.height));
    this.width = w;
    this.height = h;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  _geometry() {
    const w = this.width;
    const h = this.height;
    const cx = w / 2;
    const topY = 48;
    const receptorY = h - 54;
    const bottomY = h - 18;
    const topWidth = Math.min(w * 0.44, 276);
    const bottomWidth = Math.min(w * 0.88, 548);
    return { w, h, cx, topY, receptorY, bottomY, topWidth, bottomWidth };
  }

  /**
   * Maps normalized depth u in [0, 1.15] (0 = horizon top, 1 = receptor line)
   * with mild perspective foreshortening so notes accelerate naturally toward player.
   */
  _project(u, g) {
    const clamped = Math.max(-0.08, Math.min(1.18, u));
    const eased = Math.pow(Math.max(0, clamped), 1.38);
    const y = g.topY + (g.receptorY - g.topY) * (clamped < 0 ? clamped : eased);
    const halfW = (g.topWidth + (g.bottomWidth - g.topWidth) * (clamped < 0 ? 0 : eased)) / 2;
    return { y, halfW, left: g.cx - halfW, right: g.cx + halfW, width: halfW * 2 };
  }

  _laneSpanAt(u, lane, g) {
    const p = this._project(u, g);
    const laneW = p.width / 4;
    const x0 = p.left + lane * laneW;
    return { y: p.y, x0, x1: x0 + laneW, cx: x0 + laneW / 2, laneW };
  }

  spawnHitEffect(event) {
    const g = this._geometry();
    const span = this._laneSpanAt(1, event.lane, g);
    const pal = LANE_PALETTE[event.lane] || LANE_PALETTE[0];
    const jStyle = JUDGE_STYLE[event.judgement] || JUDGE_STYLE.perfect;

    this.popup = {
      label: jStyle.label,
      color: jStyle.color,
      deltaMs: event.deltaMs,
      combo: event.combo,
      bornAt: performance.now(),
      duration: 620
    };

    if (event.judgement === 'miss') return;

    this.ripples.push({
      x: span.cx,
      y: span.y,
      color: event.judgement === 'perfect' ? pal.main : jStyle.color,
      bornAt: performance.now(),
      duration: 340,
      maxR: event.judgement === 'perfect' ? 46 : 32
    });

    const count = event.judgement === 'perfect' ? 16 : 9;
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI + (Math.PI * (i + 0.5)) / count + ((i % 3) - 1) * 0.12;
      const speed = 1.8 + (i % 5) * 0.9;
      this.particles.push({
        x: span.cx + ((i % 4) - 1.5) * 8,
        y: span.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.2,
        size: 2.5 + (i % 3) * 1.4,
        color: i % 3 === 0 ? '#ffffff' : pal.main,
        life: 1,
        decay: 0.032 + (i % 3) * 0.008
      });
    }
  }

  spawnHoldSpark(lane) {
    const g = this._geometry();
    const span = this._laneSpanAt(1, lane, g);
    const pal = LANE_PALETTE[lane] || LANE_PALETTE[0];
    for (let i = 0; i < 4; i++) {
      const angle = -Math.PI * (0.2 + i * 0.2);
      this.particles.push({
        x: span.cx + (i - 1.5) * 10,
        y: span.y,
        vx: Math.cos(angle) * 1.6,
        vy: Math.sin(angle) * 2.2 - 0.8,
        size: 2.4,
        color: i % 2 === 0 ? '#fde68a' : pal.main,
        life: 1,
        decay: 0.055
      });
    }
  }

  clearEffects() {
    this.particles = [];
    this.ripples = [];
    this.popup = null;
  }

  render(engine, nowPerfMs = performance.now()) {
    const ctx = this.ctx;
    const g = this._geometry();
    const chart = engine.chart;

    // Preview scroll position when idle so stage immediately shows legible notes
    const displayTimeMs =
      engine.status === 'idle'
        ? Math.max(0, (chart.notes[0]?.timeMs || 1200) - 640)
        : engine.effectiveTimeMs;

    const approachMs = Math.round(1350 / engine.scrollSpeed);
    const beatMs = 60000 / chart.bpm;
    const beatPhase = ((Math.max(0, displayTimeMs) % beatMs) / beatMs);
    const beatPulse = Math.pow(1 - beatPhase, 3);

    // 1. Background
    const bgGrad = ctx.createLinearGradient(0, 0, 0, g.h);
    bgGrad.addColorStop(0, '#050914');
    bgGrad.addColorStop(0.6, '#091226');
    bgGrad.addColorStop(1, '#0c1830');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, g.w, g.h);

    // Ambient BPM radial pulse behind highway
    const radial = ctx.createRadialGradient(g.cx, g.receptorY - 80, 12, g.cx, g.receptorY - 80, g.w * 0.55);
    radial.addColorStop(0, `rgba(34, 211, 238, ${0.1 + beatPulse * 0.1})`);
    radial.addColorStop(0.5, `rgba(244, 114, 182, ${0.04 + beatPulse * 0.05})`);
    radial.addColorStop(1, 'rgba(5, 9, 20, 0)');
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, g.w, g.h);

    // 2. Perspective Highway Surface
    const topP = this._project(0, g);
    const botP = this._project(1.09, g);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(topP.left, topP.y);
    ctx.lineTo(topP.right, topP.y);
    ctx.lineTo(botP.right, botP.y);
    ctx.lineTo(botP.left, botP.y);
    ctx.closePath();

    const hwGrad = ctx.createLinearGradient(0, topP.y, 0, botP.y);
    hwGrad.addColorStop(0, 'rgba(9, 17, 36, 0.72)');
    hwGrad.addColorStop(0.85, 'rgba(14, 27, 56, 0.96)');
    hwGrad.addColorStop(1, 'rgba(18, 34, 68, 0.98)');
    ctx.fillStyle = hwGrad;
    ctx.fill();

    // Subtle alternating lane tint
    for (let lane = 0; lane < 4; lane++) {
      const tSpan = this._laneSpanAt(0, lane, g);
      const bSpan = this._laneSpanAt(1.09, lane, g);
      ctx.beginPath();
      ctx.moveTo(tSpan.x0, tSpan.y);
      ctx.lineTo(tSpan.x1, tSpan.y);
      ctx.lineTo(bSpan.x1, bSpan.y);
      ctx.lineTo(bSpan.x0, bSpan.y);
      ctx.closePath();
      ctx.fillStyle = lane % 2 === 0 ? 'rgba(34, 211, 238, 0.028)' : 'rgba(244, 114, 182, 0.028)';
      ctx.fill();
    }

    // Pressed Lane Beams
    for (let lane = 0; lane < 4; lane++) {
      if (!engine.pressedLanes[lane]) continue;
      const tSpan = this._laneSpanAt(0.18, lane, g);
      const bSpan = this._laneSpanAt(1.02, lane, g);
      const beamGrad = ctx.createLinearGradient(0, tSpan.y, 0, bSpan.y);
      beamGrad.addColorStop(0, 'rgba(255,255,255,0)');
      beamGrad.addColorStop(0.65, LANE_PALETTE[lane].beam);
      beamGrad.addColorStop(1, LANE_PALETTE[lane].glow);
      ctx.beginPath();
      ctx.moveTo(tSpan.x0, tSpan.y);
      ctx.lineTo(tSpan.x1, tSpan.y);
      ctx.lineTo(bSpan.x1, bSpan.y);
      ctx.lineTo(bSpan.x0, bSpan.y);
      ctx.closePath();
      ctx.fillStyle = beamGrad;
      ctx.fill();
    }

    // Lane Divider Rails
    for (let i = 0; i <= 4; i++) {
      const topX = topP.left + (topP.width * i) / 4;
      const botX = botP.left + (botP.width * i) / 4;
      ctx.beginPath();
      ctx.moveTo(topX, topP.y);
      ctx.lineTo(botX, botP.y);
      if (i === 0 || i === 4) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
        ctx.lineWidth = 2.2;
      } else if (i === 2) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
        ctx.lineWidth = 1.6;
      } else {
        ctx.strokeStyle = 'rgba(71, 85, 105, 0.35)';
        ctx.lineWidth = 1.1;
      }
      ctx.stroke();
    }

    // 3. BPM Measure & Beat Lines
    const firstBeat = Math.max(0, Math.floor((displayTimeMs - 150) / beatMs));
    const lastBeat = Math.ceil((displayTimeMs + approachMs) / beatMs);
    for (let b = firstBeat; b <= lastBeat; b++) {
      const bTime = b * beatMs;
      const u = 1 - (bTime - displayTimeMs) / approachMs;
      if (u < 0.01 || u > 1.04) continue;
      const p = this._project(u, g);
      const isMeasure = b % 4 === 0;
      ctx.beginPath();
      ctx.moveTo(p.left + 2, p.y);
      ctx.lineTo(p.right - 2, p.y);
      ctx.strokeStyle = isMeasure ? 'rgba(125, 211, 252, 0.32)' : 'rgba(51, 65, 85, 0.25)';
      ctx.lineWidth = isMeasure ? 1.5 : 1;
      ctx.stroke();
    }

    // 4. Receptor Judgment Line & Lane Pads
    const recP = this._project(1, g);
    const recGrad = ctx.createLinearGradient(recP.left, 0, recP.right, 0);
    recGrad.addColorStop(0, '#22d3ee');
    recGrad.addColorStop(0.5, '#f472b6');
    recGrad.addColorStop(1, '#22d3ee');

    ctx.save();
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 12 + beatPulse * 6;
    ctx.strokeStyle = recGrad;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(recP.left - 4, recP.y);
    ctx.lineTo(recP.right + 4, recP.y);
    ctx.stroke();
    ctx.restore();

    for (let lane = 0; lane < 4; lane++) {
      const span = this._laneSpanAt(1, lane, g);
      const pressed = engine.pressedLanes[lane];
      const pal = LANE_PALETTE[lane];
      ctx.fillStyle = pressed ? pal.glow : 'rgba(15, 23, 42, 0.72)';
      ctx.strokeStyle = pressed ? '#ffffff' : pal.main;
      ctx.lineWidth = pressed ? 2.2 : 1.4;
      const padH = 12;
      ctx.beginPath();
      ctx.roundRect(span.x0 + 8, span.y - padH / 2, span.laneW - 16, padH, 5);
      ctx.fill();
      ctx.stroke();
    }

    // 5. Collect visible notes & draw Chord Bridges first
    const visibleNotes = [];
    const chordGroups = new Map();
    for (const note of engine.notes) {
      if (note.state === 'hit' || note.state === 'completed') continue;
      if (note.state === 'missed' && displayTimeMs - note.timeMs > 260) continue;
      if (note.state === 'broken' && displayTimeMs - note.endTimeMs > 220) continue;

      const uHead = 1 - (note.timeMs - displayTimeMs) / approachMs;
      const uTail = 1 - (note.endTimeMs - displayTimeMs) / approachMs;
      if (uTail > 1.12 || uHead < -0.02) continue;

      visibleNotes.push({ note, uHead, uTail });
      if (note.chord && note.state === 'pending' && uHead >= 0 && uHead <= 1.06) {
        const key = Math.round(note.timeMs / 2) * 2;
        if (!chordGroups.has(key)) chordGroups.set(key, []);
        chordGroups.get(key).push({ note, uHead });
      }
    }

    // Draw golden horizontal chord connectors
    for (const group of chordGroups.values()) {
      if (group.length < 2) continue;
      group.sort((a, b) => a.note.lane - b.note.lane);
      const first = this._laneSpanAt(group[0].uHead, group[0].note.lane, g);
      const last = this._laneSpanAt(group[group.length - 1].uHead, group[group.length - 1].note.lane, g);
      ctx.save();
      ctx.strokeStyle = '#fbbf24';
      ctx.shadowColor = 'rgba(251, 191, 36, 0.85)';
      ctx.shadowBlur = 10;
      ctx.lineWidth = Math.max(2, 4.2 * Math.max(0.35, group[0].uHead));
      ctx.beginPath();
      ctx.moveTo(first.cx, first.y);
      ctx.lineTo(last.cx, last.y);
      ctx.stroke();
      ctx.restore();
    }

    // 6. Draw Hold Beams & Note Heads
    for (const { note, uHead, uTail } of visibleNotes) {
      const pal = LANE_PALETTE[note.lane];
      const isBroken = note.state === 'broken' || note.state === 'missed';
      const isHolding = note.state === 'holding';

      if (note.type === 'hold') {
        const headClamped = isHolding ? 1 : Math.min(1.06, Math.max(0, uHead));
        const tailClamped = Math.max(0, Math.min(1.06, uTail));
        if (headClamped > tailClamped) {
          const sTop = this._laneSpanAt(tailClamped, note.lane, g);
          const sBot = this._laneSpanAt(headClamped, note.lane, g);
          const insetTop = sTop.laneW * 0.23;
          const insetBot = sBot.laneW * 0.23;

          ctx.save();
          ctx.beginPath();
          ctx.moveTo(sTop.x0 + insetTop, sTop.y);
          ctx.lineTo(sTop.x1 - insetTop, sTop.y);
          ctx.lineTo(sBot.x1 - insetBot, sBot.y);
          ctx.lineTo(sBot.x0 + insetBot, sBot.y);
          ctx.closePath();

          const holdGrad = ctx.createLinearGradient(0, sTop.y, 0, sBot.y);
          if (isBroken) {
            holdGrad.addColorStop(0, 'rgba(100, 116, 139, 0.2)');
            holdGrad.addColorStop(1, 'rgba(100, 116, 139, 0.45)');
          } else if (isHolding) {
            holdGrad.addColorStop(0, pal.light);
            holdGrad.addColorStop(0.45, pal.main);
            holdGrad.addColorStop(1, '#ffffff');
          } else {
            holdGrad.addColorStop(0, 'rgba(15, 23, 42, 0.4)');
            holdGrad.addColorStop(0.25, pal.glow);
            holdGrad.addColorStop(1, pal.main);
          }
          ctx.fillStyle = holdGrad;
          ctx.fill();
          ctx.strokeStyle = isBroken ? '#64748b' : isHolding ? '#ffffff' : pal.light;
          ctx.lineWidth = isHolding ? 2.2 : 1.4;
          ctx.stroke();

          // Tail cap anchor
          if (uTail >= 0) {
            ctx.fillStyle = isBroken ? '#64748b' : pal.light;
            ctx.fillRect(sTop.x0 + insetTop, sTop.y - 3, sTop.laneW - insetTop * 2, 6);
          }
          ctx.restore();
        }
      }

      // Draw Note Head (pinned to receptor while holding)
      const headDrawU = isHolding ? 1 : uHead;
      if (headDrawU >= 0 && headDrawU <= 1.08) {
        const span = this._laneSpanAt(headDrawU, note.lane, g);
        const padX = Math.max(4, span.laneW * 0.1);
        const noteH = Math.max(7, 15 * (0.35 + 0.65 * Math.min(1, headDrawU)));
        const x = span.x0 + padX;
        const wNote = span.laneW - padX * 2;
        const y = span.y - noteH / 2;

        ctx.save();
        if (!isBroken) {
          ctx.shadowColor = note.chord ? '#fbbf24' : pal.main;
          ctx.shadowBlur = isHolding ? 16 : 10;
        }
        ctx.fillStyle = isBroken ? '#475569' : isHolding ? '#ffffff' : pal.main;
        ctx.strokeStyle = isBroken ? '#94a3b8' : note.chord ? '#fbbf24' : pal.light;
        ctx.lineWidth = note.chord ? 2.4 : 1.6;
        ctx.beginPath();
        ctx.roundRect(x, y, wNote, noteH, 5);
        ctx.fill();
        ctx.stroke();

        // Inner specular highlight stripe
        if (!isBroken) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
          ctx.fillRect(x + 4, y + 2, Math.max(4, wNote - 8), Math.max(2, noteH * 0.26));
        }
        ctx.restore();
      }
    }

    // 7. Ripples & Particles
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      const p = (nowPerfMs - r.bornAt) / r.duration;
      if (p >= 1) {
        this.ripples.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = 1 - p;
      ctx.lineWidth = 2.6 * (1 - p * 0.6);
      ctx.beginPath();
      ctx.arc(r.x, r.y, 10 + r.maxR * p, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx;
      pt.y += pt.vy;
      pt.vy += 0.08;
      pt.life -= pt.decay;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
      ctx.restore();
    }

    // 8. Center Judgement & Combo Overlay (mid-stage height for clean note separation)
    if (engine.combo >= 2 && engine.status !== 'idle') {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = '800 42px Consolas, "JetBrains Mono", monospace';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(5, 9, 20, 0.78)';
      ctx.strokeText(String(engine.combo), g.cx, g.topY + 188);
      ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
      ctx.shadowColor = 'rgba(34, 211, 238, 0.45)';
      ctx.shadowBlur = 12;
      ctx.fillText(String(engine.combo), g.cx, g.topY + 188);
      ctx.shadowBlur = 0;
      ctx.font = '700 11px Consolas, monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('COMBO', g.cx, g.topY + 206);
      ctx.restore();
    }

    if (this.popup) {
      const age = nowPerfMs - this.popup.bornAt;
      if (age >= this.popup.duration) {
        this.popup = null;
      } else {
        const t = age / this.popup.duration;
        const scale = t < 0.15 ? 0.85 + (t / 0.15) * 0.25 : 1.1 - t * 0.12;
        const alpha = t > 0.72 ? (1 - t) / 0.28 : 1;
        ctx.save();
        ctx.translate(g.cx, g.topY + 136 - t * 10);
        ctx.scale(scale, scale);
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.textAlign = 'center';
        ctx.font = '800 22px "Segoe UI", system-ui, sans-serif';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(5, 9, 20, 0.85)';
        ctx.strokeText(this.popup.label, 0, 0);
        ctx.fillStyle = this.popup.color;
        ctx.shadowColor = this.popup.color;
        ctx.shadowBlur = 10;
        ctx.fillText(this.popup.label, 0, 0);
        if (this.popup.deltaMs !== null && this.popup.label !== 'MISS') {
          const sign = this.popup.deltaMs > 0 ? '+' : '';
          ctx.shadowBlur = 0;
          ctx.font = '600 11px Consolas, monospace';
          ctx.fillStyle = '#cbd5e1';
          ctx.fillText(`${sign}${this.popup.deltaMs} ms`, 0, 17);
        }
        ctx.restore();
      }
    }

    // 9. Top Progress Bar & Stage Badge
    const progress = Math.max(0, Math.min(1, engine.rawTimeMs / chart.durationMs));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    ctx.fillRect(16, 12, g.w - 32, 22);
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.8)';
    ctx.lineWidth = 1;
    ctx.strokeRect(16, 12, g.w - 32, 22);

    const progGrad = ctx.createLinearGradient(18, 0, g.w - 18, 0);
    progGrad.addColorStop(0, '#22d3ee');
    progGrad.addColorStop(1, '#f472b6');
    ctx.fillStyle = progGrad;
    ctx.fillRect(18, 29, Math.max(0, (g.w - 36) * progress), 3);

    ctx.font = '700 11px Consolas, monospace';
    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'left';
    ctx.fillText(`${chart.title} · ${chart.bpm} BPM`, 24, 26);

    ctx.textAlign = 'right';
    ctx.fillStyle = engine.autoPlay ? '#34d399' : '#94a3b8';
    const secCur = (engine.rawTimeMs / 1000).toFixed(1);
    const secTot = (chart.durationMs / 1000).toFixed(1);
    const tag = engine.autoPlay ? 'AUTOPLAY · ' : '';
    ctx.fillText(`${tag}${secCur}s / ${secTot}s`, g.w - 24, 26);

    // 10. Idle or Paused Clean Banner
    if (engine.status === 'idle' || engine.status === 'paused') {
      ctx.save();
      ctx.fillStyle = 'rgba(6, 10, 22, 0.62)';
      ctx.fillRect(g.cx - 186, g.h * 0.42 - 42, 372, 84);
      ctx.strokeStyle = engine.status === 'paused' ? '#fbbf24' : '#22d3ee';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(g.cx - 186, g.h * 0.42 - 42, 372, 84);
      ctx.textAlign = 'center';
      ctx.font = '800 18px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = engine.status === 'paused' ? '#fde68a' : '#e0f2fe';
      ctx.fillText(
        engine.status === 'paused' ? '已暂停 · PAUSED' : '准备就绪 · READY TO PLAY',
        g.cx,
        g.h * 0.42 - 6
      );
      ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(
        engine.status === 'paused'
          ? '按 Space 或点击右侧「继续」恢复同步播放'
          : '点击右侧「开始演奏」 · 键位 D / F / J / K',
        g.cx,
        g.h * 0.42 + 20
      );
      ctx.restore();
    }

    ctx.restore();
  }
}
