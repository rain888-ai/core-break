// ============================================================================
// 《CORE / BREAK》 — 60 FPS Dirty-Brick Offscreen Canvas Renderer
// 1x drawImage for all 3,379 bricks · Ring-buffer comet trails · Zero GC · Minimalist Dark Aesthetic
// ============================================================================

import {
  WORLD_W,
  WORLD_H,
  RING_CX,
  RING_CY,
  RING_R,
  GATE_HALF_W,
  GATE_CHUTE_DEPTH,
  PADDLE_Y,
  PADDLE_H,
  FLOOR_LINE_Y,
  sampleBrickColor,
} from './stages.js?v=6';
import { MAX_BALLS, BALL_R, TRAIL_LEN } from './engine.js?v=6';

const MAX_SPARKS = 180;
const MAX_PULSES = 24;
const MAX_CALLOUTS = 14;

export class CoreBreakRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Offscreen dirty-brick cache: drawn ONCE per stage, clearRect on each brick hit!
    this.brickCanvas = document.createElement('canvas');
    this.brickCtx = this.brickCanvas.getContext('2d');

    this.stage = null;
    this.grid = null;
    this.clock = 0;
    this.shakeTime = 0;
    this.shakeAmp = 0;

    // Pre-allocated zero-GC visual effect pools
    this.sparks = Array.from({ length: MAX_SPARKS }, () => ({ active: false }));
    this.pulses = Array.from({ length: MAX_PULSES }, () => ({ active: false }));
    this.callouts = Array.from({ length: MAX_CALLOUTS }, () => ({ active: false }));
    this.activeSparks = 0;
    this.activePulses = 0;
    this.activeCallouts = 0;

    this.resize();
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(WORLD_W * this.dpr);
    this.canvas.height = Math.round(WORLD_H * this.dpr);
    this.brickCanvas.width = this.canvas.width;
    this.brickCanvas.height = this.canvas.height;
    if (this.grid && this.stage) {
      this.redrawEntireBrickLayer();
    }
  }

  initStage(stage, grid) {
    this.stage = stage;
    this.grid = grid;
    this.clearFx();
    this.redrawEntireBrickLayer();
  }

  redrawEntireBrickLayer() {
    const g = this.grid;
    const pal = this.stage.palette;
    const bctx = this.brickCtx;
    const dpr = this.dpr;

    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bctx.clearRect(0, 0, WORLD_W, WORLD_H);

    const cell = g.cell;
    const gap = Math.max(0.75, cell * 0.16);
    const drawS = cell - gap;
    const halfGap = gap * 0.5;
    const denomR = Math.max(1, g.rows - 1);
    const denomC = Math.max(1, g.cols - 1);

    for (let row = 0; row < g.rows; row++) {
      const y = g.gridY0 + row * cell + halfGap;
      const normY = row / denomR;
      const rowOffset = row * g.cols;

      for (let col = 0; col < g.cols; col++) {
        const st = g.states[rowOffset + col];
        if (st === 0) continue;
        const x = g.gridX0 + col * cell + halfGap;

        if (st === 2) {
          bctx.fillStyle = '#fbbf24'; // amber gold +3 splitter
        } else if (st === 3) {
          bctx.fillStyle = '#38bdf8'; // ice cyan x2 multiplier core
        } else {
          bctx.fillStyle = sampleBrickColor(pal, normY, col / denomC);
        }
        bctx.fillRect(x, y, drawS, drawS);
      }
    }
  }

  // O(1) incremental erase when a brick shatters!
  eraseBrick(row, col, state, cx, cy) {
    const g = this.grid;
    const bctx = this.brickCtx;
    bctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const x = g.gridX0 + col * g.cell;
    const y = g.gridY0 + row * g.cell;
    bctx.clearRect(x - 0.2, y - 0.2, g.cell + 0.4, g.cell + 0.4);

    // Spawn crisp micro-debris spark(s) — throttled gracefully when > 60 balls active
    const normY = row / Math.max(1, g.rows - 1);
    const color =
      state === 2
        ? '#fde047'
        : state === 3
          ? '#7dd3fc'
          : sampleBrickColor(this.stage.palette, normY, 0.5);
    const sparkCount = state > 1 ? 10 : this.activeSparks > 110 ? 1 : 2;
    this.spawnSparks(cx, cy, color, sparkCount, state > 1 ? 165 : 95);
  }

  spawnSparks(x, y, color, count, maxSpd) {
    let spawned = 0;
    for (let i = 0; i < MAX_SPARKS && spawned < count; i++) {
      const p = this.sparks[i];
      if (p.active) continue;
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.75) * maxSpd;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.size = 1.8 + Math.random() * 2.0;
      p.color = color;
      p.life = 0;
      p.maxLife = 0.22 + Math.random() * 0.22;
      this.activeSparks++;
      spawned++;
    }
  }

  spawnPulse(x, y, color, startR, endR, dur = 0.36) {
    for (let i = 0; i < MAX_PULSES; i++) {
      const ring = this.pulses[i];
      if (ring.active) continue;
      ring.active = true;
      ring.x = x;
      ring.y = y;
      ring.color = color;
      ring.startR = startR;
      ring.endR = endR;
      ring.life = 0;
      ring.maxLife = dur;
      this.activePulses++;
      break;
    }
  }

  spawnCallout(x, y, text, color) {
    for (let i = 0; i < MAX_CALLOUTS; i++) {
      const f = this.callouts[i];
      if (f.active) continue;
      f.active = true;
      f.x = Math.max(46, Math.min(WORLD_W - 46, x));
      f.y = y;
      f.text = text;
      f.color = color;
      f.life = 0;
      f.maxLife = 0.75;
      this.activeCallouts++;
      break;
    }
  }

  triggerShake(amp, dur = 0.14) {
    if (amp >= this.shakeAmp || this.shakeTime <= 0) {
      this.shakeAmp = amp;
      this.shakeTime = dur;
    }
  }

  clearFx() {
    for (const p of this.sparks) p.active = false;
    for (const r of this.pulses) r.active = false;
    for (const f of this.callouts) f.active = false;
    this.activeSparks = 0;
    this.activePulses = 0;
    this.activeCallouts = 0;
    this.shakeTime = 0;
    this.shakeAmp = 0;
  }

  updateFx(dt) {
    this.clock += dt;
    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);

    if (this.activeSparks > 0) {
      let alive = 0;
      for (let i = 0; i < MAX_SPARKS; i++) {
        const p = this.sparks[i];
        if (!p.active) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy = p.vy * 0.94 + 120 * dt;
        alive++;
      }
      this.activeSparks = alive;
    }

    if (this.activePulses > 0) {
      let alive = 0;
      for (let i = 0; i < MAX_PULSES; i++) {
        const ring = this.pulses[i];
        if (!ring.active) continue;
        ring.life += dt;
        if (ring.life >= ring.maxLife) ring.active = false;
        else alive++;
      }
      this.activePulses = alive;
    }

    if (this.activeCallouts > 0) {
      let alive = 0;
      for (let i = 0; i < MAX_CALLOUTS; i++) {
        const f = this.callouts[i];
        if (!f.active) continue;
        f.life += dt;
        if (f.life >= f.maxLife) f.active = false;
        else {
          f.y -= 34 * dt;
          alive++;
        }
      }
      this.activeCallouts = alive;
    }
  }

  render(engine) {
    const ctx = this.ctx;
    const dpr = this.dpr;
    const pal = engine.stage.palette;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Deep Midnight Slate Void Backdrop (exact match to reference)
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Micro screen shake on x2 / clear bursts
    if (this.shakeTime > 0) {
      const mag = this.shakeAmp * (this.shakeTime / 0.18);
      ctx.translate((Math.random() - 0.5) * 2 * mag, (Math.random() - 0.5) * 2 * mag);
    }

    // 2. Single-pass Blit of ALL Remaining Bricks (up to 3,379 bricks in 1 drawImage!)
    ctx.drawImage(this.brickCanvas, 0, 0, WORLD_W, WORLD_H);

    // 3. Subtle Breathing Shimmer on Unbroken +3 (gold) & x2 (cyan) Power Nodes
    this.drawPowerNodeGlows(ctx, engine);

    // 4. Ice-Blue Circular Containment Ring & Golden 6-o'clock Chute Gate
    this.drawContainmentRing(ctx, engine, pal);

    // 5. Internal Segmented Metallic Steel Bumper Bar(s)
    this.drawBumpers(ctx, engine.stage.bumpers);

    // 6. Subtle Dotted Aim Trajectory Before Opening Launch
    if (!engine.launched && !engine.finished) {
      this.drawLaunchAim(ctx, engine);
    }

    // 7. Shockwave Pulses & Micro Debris Sparks
    if (this.activePulses > 0 || this.activeSparks > 0) {
      this.drawFx(ctx);
    }

    // 8. Pure-White Glowing Balls & Tapered Comet Trails
    this.drawBalls(ctx, engine);

    // 9. Beveled Coral-Orange Bottom Paddle + Horizon Floor Line
    this.drawPaddleAndFloor(ctx, engine, pal);

    // 10. Crisp Minimal Floating Callouts (+3 / x2 / GATE +1)
    if (this.activeCallouts > 0) {
      this.drawCallouts(ctx);
    }

    ctx.restore();
  }

  drawPowerNodeGlows(ctx, engine) {
    const g = engine.grid;
    const list = g.powerIndices;
    if (!list || list.length === 0) return;

    const pulse = 0.45 + 0.55 * Math.sin(this.clock * 5.2);
    const cell = g.cell;

    ctx.save();
    for (let i = 0; i < list.length; i++) {
      const idx = list[i];
      const st = g.states[idx];
      if (st === 0) continue;

      const row = Math.floor(idx / g.cols);
      const col = idx % g.cols;
      const cx = g.gridX0 + (col + 0.5) * cell;
      const cy = g.gridY0 + (row + 0.5) * cell;

      if (st === 2) {
        // Warm amber +3 splitter beacon
        ctx.fillStyle = `rgba(253, 224, 71, ${0.22 + 0.25 * pulse})`;
        ctx.beginPath();
        ctx.arc(cx, cy, cell * (0.95 + 0.25 * pulse), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fffbeb';
        ctx.fillRect(cx - cell * 0.26, cy - cell * 0.26, cell * 0.52, cell * 0.52);
      } else if (st === 3) {
        // Luminous ice-cyan x2 multiplier core
        ctx.fillStyle = `rgba(56, 189, 248, ${0.28 + 0.3 * pulse})`;
        ctx.beginPath();
        ctx.arc(cx, cy, cell * (1.2 + 0.3 * pulse), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(cx - cell * 0.32, cy - cell * 0.32, cell * 0.64, cell * 0.64);
      }
    }
    ctx.restore();
  }

  drawContainmentRing(ctx, engine, pal) {
    const ga = engine.gateAngle;
    const halfA = engine.getGateHalfAngle();

    // Subtle soft atmospheric ring sheen
    ctx.save();
    ctx.beginPath();
    ctx.arc(RING_CX, RING_CY, RING_R, ga + halfA, ga + Math.PI * 2 - halfA);
    ctx.strokeStyle = 'rgba(149, 173, 197, 0.22)';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Main crisp ice-blue steel containment ring
    ctx.beginPath();
    ctx.arc(RING_CX, RING_CY, RING_R, ga + halfA, ga + Math.PI * 2 - halfA);
    ctx.strokeStyle = pal.ring;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'butt';
    ctx.stroke();

    // Golden double-pillar entry chute ||
    const flash = engine.gateFlash;
    const gateCol = flash > 0.05 ? '#fef08a' : pal.gate;

    if (engine.stage.rotateSpeed === 0) {
      const topY = RING_CY + RING_R - 4;
      const botY = RING_CY + RING_R + GATE_CHUTE_DEPTH;
      const lx = RING_CX - GATE_HALF_W;
      const rx = RING_CX + GATE_HALF_W;

      if (flash > 0.05) {
        ctx.fillStyle = `rgba(250, 204, 21, ${0.26 * flash})`;
        ctx.fillRect(lx, topY, GATE_HALF_W * 2, botY - topY);
      }

      ctx.strokeStyle = gateCol;
      ctx.lineWidth = 2.6 + flash * 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(lx, topY);
      ctx.lineTo(lx, botY);
      ctx.moveTo(rx, topY);
      ctx.lineTo(rx, botY);
      ctx.stroke();
    } else {
      // Rotating orbital gate pillars aligned radially to gateAngle
      for (const side of [-1, 1]) {
        const a = ga + side * halfA;
        const c = Math.cos(a);
        const s = Math.sin(a);
        ctx.strokeStyle = gateCol;
        ctx.lineWidth = 2.8 + flash * 1.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(RING_CX + c * (RING_R - 4), RING_CY + s * (RING_R - 4));
        ctx.lineTo(RING_CX + c * (RING_R + 14), RING_CY + s * (RING_R + 14));
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  drawBumpers(ctx, bumpers) {
    ctx.save();
    for (let i = 0; i < bumpers.length; i++) {
      const b = bumpers[i];
      const x = b.x - b.w * 0.5;
      const y = b.y - b.h * 0.5;

      // Metallic steel bar fill
      ctx.fillStyle = '#4e5b6e';
      ctx.fillRect(x, y, b.w, b.h);

      // Top & bottom subtle steel bevel highlight
      ctx.fillStyle = '#7e8fa6';
      ctx.fillRect(x, y, b.w, 1.3);
      ctx.fillStyle = '#263040';
      ctx.fillRect(x, y + b.h - 1.3, b.w, 1.3);

      // Segmented steel micro-grooves matching the screenshot's signature segmented bar!
      ctx.fillStyle = '#18202c';
      if (b.w >= b.h) {
        const seg = 5.5;
        for (let sx = x + seg; sx < x + b.w - 2; sx += seg) {
          ctx.fillRect(sx, y + 1, 1, b.h - 2);
        }
      } else {
        const seg = 6;
        for (let sy = y + seg; sy < y + b.h - 2; sy += seg) {
          ctx.fillRect(x + 1, sy, b.w - 2, 1);
        }
      }
    }
    ctx.restore();
  }

  drawLaunchAim(ctx, engine) {
    const b = engine.balls[0];
    if (!b || !b.active) return;

    const dx = Math.cos(engine.aimAngle);
    const dy = Math.sin(engine.aimAngle);
    const len = 135;

    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = 'rgba(234, 182, 104, 0.52)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x + dx * len, b.y + dy * len);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  drawBalls(ctx, engine) {
    const balls = engine.balls;

    // 1. Sleek tapered white comet trails
    ctx.lineCap = 'round';
    for (let i = 0; i < MAX_BALLS; i++) {
      const b = balls[i];
      if (!b.active || b.tCount < 2) continue;

      const count = b.tCount;
      // Draw crisp segmented comet tail from oldest to newest
      for (let k = count - 1; k >= 1; k--) {
        const idx0 = (b.tHead - k + TRAIL_LEN) % TRAIL_LEN;
        const idx1 = (b.tHead - k + 1 + TRAIL_LEN) % TRAIL_LEN;
        const frac = 1 - k / count;
        ctx.strokeStyle = `rgba(226, 236, 248, ${frac * 0.42})`;
        ctx.lineWidth = Math.max(0.8, BALL_R * 1.1 * frac);
        ctx.beginPath();
        ctx.moveTo(b.tx[idx0], b.ty[idx0]);
        ctx.lineTo(b.tx[idx1], b.ty[idx1]);
        ctx.stroke();
      }
    }

    // 2. Crisp pure-white glowing orb cores
    // Subtle soft halo pass (lightweight single arc, zero shadowBlur tax!)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    for (let i = 0; i < MAX_BALLS; i++) {
      const b = balls[i];
      if (!b.active) continue;
      ctx.moveTo(b.x + BALL_R * 1.75, b.y);
      ctx.arc(b.x, b.y, BALL_R * 1.75, 0, Math.PI * 2);
    }
    ctx.fill();

    // Pure bright white cores batched in ONE single fill() call!
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (let i = 0; i < MAX_BALLS; i++) {
      const b = balls[i];
      if (!b.active) continue;
      ctx.moveTo(b.x + BALL_R, b.y);
      ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  drawPaddleAndFloor(ctx, engine, pal) {
    // Crisp dark floor horizon line matching screenshot
    ctx.fillStyle = '#1b2434';
    ctx.fillRect(10, FLOOR_LINE_Y, WORLD_W - 20, 1.2);

    const w = engine.paddleW;
    const h = PADDLE_H;
    const x = engine.paddleX - w * 0.5;
    const y = PADDLE_Y - h * 0.5;
    const bevel = 4.2;

    ctx.save();
    // Subtle warm under-glow when catching a ball
    if (engine.paddleFlash > 0.05) {
      ctx.fillStyle = `rgba(242, 155, 94, ${0.28 * engine.paddleFlash})`;
      ctx.fillRect(x - 6, y - 4, w + 12, h + 8);
    }

    // Chamfered 6-sided sleek coral-orange paddle (1:1 reference shape!)
    ctx.beginPath();
    ctx.moveTo(x + bevel, y);
    ctx.lineTo(x + w - bevel, y);
    ctx.lineTo(x + w, y + h * 0.5);
    ctx.lineTo(x + w - bevel, y + h);
    ctx.lineTo(x + bevel, y + h);
    ctx.lineTo(x, y + h * 0.5);
    ctx.closePath();

    ctx.fillStyle = engine.paddleFlash > 0.25 ? '#ffc28f' : pal.paddle;
    ctx.fill();

    // Subtle crisp top specular edge
    ctx.strokeStyle = 'rgba(255, 232, 210, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + bevel + 1, y + 1);
    ctx.lineTo(x + w - bevel - 1, y + 1);
    ctx.stroke();
    ctx.restore();
  }

  drawFx(ctx) {
    if (this.activePulses > 0) {
      for (let i = 0; i < MAX_PULSES; i++) {
        const ring = this.pulses[i];
        if (!ring.active) continue;
        const t = ring.life / ring.maxLife;
        const eased = 1 - Math.pow(1 - t, 3);
        const r = ring.startR + (ring.endR - ring.startR) * eased;
        ctx.save();
        ctx.globalAlpha = (1 - t) * 0.85;
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = Math.max(1, 3.2 * (1 - t));
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (this.activeSparks > 0) {
      for (let i = 0; i < MAX_SPARKS; i++) {
        const p = this.sparks[i];
        if (!p.active) continue;
        const t = p.life / p.maxLife;
        ctx.globalAlpha = Math.max(0, 1 - t);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      }
      ctx.globalAlpha = 1;
    }
  }

  drawCallouts(ctx) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 12px "JetBrains Mono", "SF Mono", Menlo, monospace';
    for (let i = 0; i < MAX_CALLOUTS; i++) {
      const f = this.callouts[i];
      if (!f.active) continue;
      const t = f.life / f.maxLife;
      ctx.globalAlpha = Math.max(0, 1 - t * t);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }

  captureSnapshotDataUrl() {
    try {
      return this.canvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }
}
