// ============================================================================
// 《CORE / BREAK》 — 60 FPS Atmospheric Obsidian-Sapphire & Molten-Gold Renderer
// Pre-rendered offscreen sky/astrolabe cache · Tactile bevelled micro-bricks · Zero GC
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
} from './stages.js?v=13';
import { MAX_BALLS, BALL_R, TRAIL_LEN } from './engine.js?v=13';

const MAX_SPARKS = 180;
const MAX_PULSES = 24;
const MAX_CALLOUTS = 14;

// Deterministic celestial starlight dust outside the core chamber
const STAR_DUST = (() => {
  let seed = 99912;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const list = [];
  for (let i = 0; i < 52; i++) {
    const x = 14 + rand() * (WORLD_W - 28);
    const y = 14 + rand() * (FLOOR_LINE_Y - 38);
    if (Math.hypot(x - RING_CX, y - RING_CY) < RING_R + 18) continue;
    list.push({
      x,
      y,
      r: 0.65 + rand() * 1.15,
      a: 0.09 + rand() * 0.28,
      warm: rand() > 0.55,
    });
  }
  return list;
})();

export class CoreBreakRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Offscreen atmospheric sky/astrolabe cache (rendered ONCE per stage/resize = 0 FPS tax!)
    this.bgCanvas = document.createElement('canvas');
    this.bgCtx = this.bgCanvas.getContext('2d', { alpha: false });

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
    this.bgCanvas.width = this.canvas.width;
    this.bgCanvas.height = this.canvas.height;
    this.brickCanvas.width = this.canvas.width;
    this.brickCanvas.height = this.canvas.height;
    if (this.stage) {
      this.redrawBackgroundCache();
    }
    if (this.grid && this.stage) {
      this.redrawEntireBrickLayer();
    }
  }

  initStage(stage, grid) {
    this.stage = stage;
    this.grid = grid;
    this.clearFx();
    this.redrawBackgroundCache();
    this.redrawEntireBrickLayer();
  }

  // Pre-render deep sapphire-obsidian horizon sky, stage aura, astrolabe ring halo & starlight
  redrawBackgroundCache() {
    const bctx = this.bgCtx;
    const dpr = this.dpr;
    const pal = this.stage.palette;

    bctx.save();
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Rich Midnight Sapphire-Teal Horizon Gradient
    const sky = bctx.createLinearGradient(0, 0, 0, WORLD_H);
    sky.addColorStop(0.0, '#050d18');
    sky.addColorStop(0.38, '#0a192c');
    sky.addColorStop(0.76, '#0f233b');
    sky.addColorStop(1.0, '#07111e');
    bctx.fillStyle = sky;
    bctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // 2. Stage-tinted Luminous Ambient Aura behind the Core Reactor
    const auraA = bctx.createRadialGradient(RING_CX, RING_CY - 16, 24, RING_CX, RING_CY, RING_R + 135);
    auraA.addColorStop(0, pal.ambientA || 'rgba(255, 138, 76, 0.14)');
    auraA.addColorStop(0.55, pal.ambientB || 'rgba(56, 189, 248, 0.08)');
    auraA.addColorStop(1, 'rgba(5, 13, 24, 0)');
    bctx.fillStyle = auraA;
    bctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle warm horizon lift around the paddle lane
    const floorGlow = bctx.createRadialGradient(RING_CX, FLOOR_LINE_Y + 6, 12, RING_CX, FLOOR_LINE_Y, 210);
    floorGlow.addColorStop(0, 'rgba(247, 202, 89, 0.09)');
    floorGlow.addColorStop(0.6, 'rgba(56, 189, 248, 0.04)');
    floorGlow.addColorStop(1, 'rgba(7, 17, 30, 0)');
    bctx.fillStyle = floorGlow;
    bctx.fillRect(0, FLOOR_LINE_Y - 140, WORLD_W, 180);

    // 3. Delicate Distant Starlight Motes
    for (let i = 0; i < STAR_DUST.length; i++) {
      const s = STAR_DUST[i];
      bctx.fillStyle = s.warm
        ? `rgba(255, 232, 198, ${s.a})`
        : `rgba(192, 228, 255, ${s.a})`;
      bctx.beginPath();
      bctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      bctx.fill();
    }

    // 4. Precision Architectural Astrolabe Halo around Containment Ring
    bctx.strokeStyle = 'rgba(176, 214, 242, 0.075)';
    bctx.lineWidth = 1;
    bctx.beginPath();
    bctx.arc(RING_CX, RING_CY, RING_R + 13, 0, Math.PI * 2);
    bctx.stroke();

    bctx.save();
    bctx.setLineDash([2, 10]);
    bctx.strokeStyle = 'rgba(176, 214, 242, 0.09)';
    bctx.beginPath();
    bctx.arc(RING_CX, RING_CY, RING_R + 25, -Math.PI * 0.92, Math.PI * 0.42);
    bctx.stroke();
    bctx.restore();

    // 12 fine compass degree ticks on the outer orbital halo
    bctx.strokeStyle = 'rgba(190, 224, 248, 0.14)';
    bctx.lineWidth = 1;
    for (let k = 0; k < 12; k++) {
      if (k === 3) continue; // keep 6 o'clock golden chute clean
      const ang = (k / 12) * Math.PI * 2;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const r0 = RING_R + 8;
      const r1 = RING_R + (k % 3 === 0 ? 17 : 13);
      bctx.beginPath();
      bctx.moveTo(RING_CX + c * r0, RING_CY + s * r0);
      bctx.lineTo(RING_CX + c * r1, RING_CY + s * r1);
      bctx.stroke();
    }

    // 5. Deep Recessed Obsidian Core Chamber Basin (gives carved craters dramatic 3D contrast!)
    const basin = bctx.createRadialGradient(RING_CX, RING_CY - 22, 18, RING_CX, RING_CY, RING_R);
    basin.addColorStop(0, 'rgba(6, 15, 28, 0.72)');
    basin.addColorStop(0.75, 'rgba(4, 10, 20, 0.88)');
    basin.addColorStop(1, 'rgba(3, 8, 16, 0.95)');
    bctx.fillStyle = basin;
    bctx.beginPath();
    bctx.arc(RING_CX, RING_CY, RING_R - 1, 0, Math.PI * 2);
    bctx.fill();

    // Soft top rim light inside chamber
    bctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    bctx.lineWidth = 1.2;
    bctx.beginPath();
    bctx.arc(RING_CX, RING_CY, RING_R - 4, -Math.PI * 0.85, -Math.PI * 0.15);
    bctx.stroke();

    bctx.restore();
  }

  redrawEntireBrickLayer() {
    const g = this.grid;
    const pal = this.stage.palette;
    const bctx = this.brickCtx;
    const dpr = this.dpr;

    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bctx.clearRect(0, 0, WORLD_W, WORLD_H);

    const cell = g.cell;
    const gap = Math.max(0.75, cell * 0.15);
    const drawS = cell - gap;
    const halfGap = gap * 0.5;
    const denomR = Math.max(1, g.rows - 1);
    const denomC = Math.max(1, g.cols - 1);
    const hiH = Math.max(0.65, drawS * 0.22);

    for (let row = 0; row < g.rows; row++) {
      const y = g.gridY0 + row * cell + halfGap;
      const normY = row / denomR;
      const rowOffset = row * g.cols;

      for (let col = 0; col < g.cols; col++) {
        const st = g.states[rowOffset + col];
        if (st === 0) continue;
        const x = g.gridX0 + col * cell + halfGap;

        if (st === 2) {
          bctx.fillStyle = '#fde047'; // luminous solar gold +4 splitter
        } else if (st === 3) {
          bctx.fillStyle = '#22d3ee'; // electric aqua x2 doubler
        } else {
          bctx.fillStyle = sampleBrickColor(pal, normY, col / denomC);
        }
        bctx.fillRect(x, y, drawS, drawS);

        // Subtle precision enamel top specular edge (rendered ONCE per stage!)
        bctx.fillStyle = 'rgba(255, 255, 255, 0.20)';
        bctx.fillRect(x, y, drawS, hiH);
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
          ? '#67e8f9'
          : sampleBrickColor(this.stage.palette, normY, 0.5);
    const sparkCount = state > 1 ? 10 : this.activeSparks > 110 ? 1 : 2;
    this.spawnSparks(cx, cy, color, sparkCount, state > 1 ? 170 : 98);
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
      p.size = 1.8 + Math.random() * 2.1;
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
      f.maxLife = 0.78;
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

    // 1. Single-pass Blit of Rich Pre-rendered Sapphire-Obsidian Backdrop + Astrolabe Halo
    ctx.drawImage(this.bgCanvas, 0, 0, WORLD_W, WORLD_H);

    // Micro screen shake on x2 / clear bursts
    if (this.shakeTime > 0) {
      const mag = this.shakeAmp * (this.shakeTime / 0.18);
      ctx.translate((Math.random() - 0.5) * 2 * mag, (Math.random() - 0.5) * 2 * mag);
    }

    // 2. Single-pass Blit of ALL Remaining Bricks (up to 3,379 bricks in 1 drawImage!)
    ctx.drawImage(this.brickCanvas, 0, 0, WORLD_W, WORLD_H);

    // 3. Breathing Jewel Shimmer on Unbroken +4 (solar gold) & x2 (aqua) Power Nodes
    this.drawPowerNodeGlows(ctx, engine);

    // 4. Brushed Platinum-Ice Containment Ring & Molten Gold 6-o'clock Chute Gate
    this.drawContainmentRing(ctx, engine, pal);

    // 5. Machined Titanium Steel Bumper Bar(s)
    this.drawBumpers(ctx, engine.stage.bumpers);

    // 6. Luminous Dotted Aim Trajectory Before Opening Launch
    if (!engine.launched && !engine.finished) {
      this.drawLaunchAim(ctx, engine);
    }

    // 7. Shockwave Pulses & Micro Debris Sparks
    if (this.activePulses > 0 || this.activeSparks > 0) {
      this.drawFx(ctx);
    }

    // 8. Pure-White Luminous Balls & Tapered Comet Trails
    this.drawBalls(ctx, engine);

    // 9. Sculpted Molten Gold-Coral Paddle + Live Floor Horizon Reflection
    this.drawPaddleAndFloor(ctx, engine, pal);

    // 10. Crisp Minimal Floating Callouts (+4 / x2 / GATE +2)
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
        // Radiant solar-gold +4 splitter beacon
        ctx.fillStyle = `rgba(253, 224, 71, ${0.24 + 0.26 * pulse})`;
        ctx.beginPath();
        ctx.arc(cx, cy, cell * (1.02 + 0.25 * pulse), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fffbeb';
        ctx.fillRect(cx - cell * 0.26, cy - cell * 0.26, cell * 0.52, cell * 0.52);
      } else if (st === 3) {
        // Electric aqua x2 multiplier diamond beacon
        ctx.fillStyle = `rgba(34, 211, 238, ${0.3 + 0.3 * pulse})`;
        ctx.beginPath();
        ctx.arc(cx, cy, cell * (1.28 + 0.3 * pulse), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ecfeff';
        const d = cell * 0.44;
        ctx.beginPath();
        ctx.moveTo(cx, cy - d);
        ctx.lineTo(cx + d, cy);
        ctx.lineTo(cx, cy + d);
        ctx.lineTo(cx - d, cy);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawContainmentRing(ctx, engine, pal) {
    const ga = engine.gateAngle;
    const halfA = engine.getGateHalfAngle();

    ctx.save();
    // Soft atmospheric outer glow
    ctx.beginPath();
    ctx.arc(RING_CX, RING_CY, RING_R, ga + halfA, ga + Math.PI * 2 - halfA);
    ctx.strokeStyle = 'rgba(166, 210, 238, 0.18)';
    ctx.lineWidth = 8;
    ctx.stroke();

    // Brushed platinum-ice containment ring
    ctx.beginPath();
    ctx.arc(RING_CX, RING_CY, RING_R, ga + halfA, ga + Math.PI * 2 - halfA);
    ctx.strokeStyle = pal.ring;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'butt';
    ctx.stroke();

    // Delicate inner bright specular line
    ctx.beginPath();
    ctx.arc(RING_CX, RING_CY, RING_R - 1.5, ga + halfA, ga + Math.PI * 2 - halfA);
    ctx.strokeStyle = 'rgba(240, 249, 255, 0.35)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Molten gold double-pillar entry chute ||
    const flash = engine.gateFlash;
    const gateCol = flash > 0.05 ? '#fef08a' : pal.gate;

    if (engine.stage.rotateSpeed === 0) {
      const topY = RING_CY + RING_R - 4;
      const botY = RING_CY + RING_R + GATE_CHUTE_DEPTH;
      const lx = RING_CX - GATE_HALF_W;
      const rx = RING_CX + GATE_HALF_W;

      // Subtle perpetual warm golden lane sheen (brightens on ball entry!)
      const chuteGrad = ctx.createLinearGradient(0, topY, 0, botY);
      chuteGrad.addColorStop(0, `rgba(247, 202, 89, ${0.10 + 0.28 * flash})`);
      chuteGrad.addColorStop(1, `rgba(247, 202, 89, ${0.02 + 0.14 * flash})`);
      ctx.fillStyle = chuteGrad;
      ctx.fillRect(lx, topY, GATE_HALF_W * 2, botY - topY);

      // Soft rail glow
      ctx.strokeStyle = `rgba(247, 202, 89, ${0.32 + 0.35 * flash})`;
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(lx, topY);
      ctx.lineTo(lx, botY);
      ctx.moveTo(rx, topY);
      ctx.lineTo(rx, botY);
      ctx.stroke();

      // Crisp golden rails
      ctx.strokeStyle = gateCol;
      ctx.lineWidth = 2.6 + flash * 1.4;
      ctx.beginPath();
      ctx.moveTo(lx, topY);
      ctx.lineTo(lx, botY);
      ctx.moveTo(rx, topY);
      ctx.lineTo(rx, botY);
      ctx.stroke();
    } else {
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

      // Brushed titanium metallic fill
      const metal = ctx.createLinearGradient(x, y, x, y + b.h);
      metal.addColorStop(0, '#8ca8c4');
      metal.addColorStop(0.35, '#59708a');
      metal.addColorStop(1, '#2b3a4e');
      ctx.fillStyle = metal;
      ctx.fillRect(x, y, b.w, b.h);

      // Top bright brushed steel highlight
      ctx.fillStyle = 'rgba(235, 246, 255, 0.55)';
      ctx.fillRect(x, y, b.w, 1.2);

      // Precision machined grooves
      ctx.fillStyle = 'rgba(9, 17, 29, 0.62)';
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
    const len = 148;

    ctx.save();
    const grad = ctx.createLinearGradient(b.x, b.y, b.x + dx * len, b.y + dy * len);
    grad.addColorStop(0, 'rgba(247, 202, 89, 0.85)');
    grad.addColorStop(1, 'rgba(247, 202, 89, 0.05)');
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x + dx * len, b.y + dy * len);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  drawBalls(ctx, engine) {
    const balls = engine.balls;

    // 1. Sleek tapered luminous comet trails
    ctx.lineCap = 'round';
    for (let i = 0; i < MAX_BALLS; i++) {
      const b = balls[i];
      if (!b.active || b.tCount < 2) continue;

      const count = b.tCount;
      for (let k = count - 1; k >= 1; k--) {
        const idx0 = (b.tHead - k + TRAIL_LEN) % TRAIL_LEN;
        const idx1 = (b.tHead - k + 1 + TRAIL_LEN) % TRAIL_LEN;
        const frac = 1 - k / count;
        ctx.strokeStyle = `rgba(218, 240, 255, ${frac * 0.48})`;
        ctx.lineWidth = Math.max(0.9, BALL_R * 1.18 * frac);
        ctx.beginPath();
        ctx.moveTo(b.tx[idx0], b.ty[idx0]);
        ctx.lineTo(b.tx[idx1], b.ty[idx1]);
        ctx.stroke();
      }
    }

    // 2. Crisp pure-white glowing orb cores (batched in 2 fast fill() calls, 0 shadowBlur!)
    ctx.fillStyle = 'rgba(255, 244, 214, 0.22)';
    ctx.beginPath();
    for (let i = 0; i < MAX_BALLS; i++) {
      const b = balls[i];
      if (!b.active) continue;
      ctx.moveTo(b.x + BALL_R * 1.9, b.y);
      ctx.arc(b.x, b.y, BALL_R * 1.9, 0, Math.PI * 2);
    }
    ctx.fill();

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
    const w = engine.paddleW;
    const h = PADDLE_H;
    const x = engine.paddleX - w * 0.5;
    const y = PADDLE_Y - h * 0.5;
    const bevel = 4.6;

    ctx.save();
    // Sleek luminous horizon rail + live paddle reflection!
    const lineGrad = ctx.createLinearGradient(10, 0, WORLD_W - 10, 0);
    lineGrad.addColorStop(0, 'rgba(166, 210, 238, 0.04)');
    lineGrad.addColorStop(0.5, 'rgba(166, 210, 238, 0.24)');
    lineGrad.addColorStop(1, 'rgba(166, 210, 238, 0.04)');
    ctx.fillStyle = lineGrad;
    ctx.fillRect(10, FLOOR_LINE_Y, WORLD_W - 20, 1.3);

    // Subtle real-time warm specular reflection beneath paddle on horizon
    const refl = ctx.createLinearGradient(x - 16, 0, x + w + 16, 0);
    refl.addColorStop(0, 'rgba(255, 190, 110, 0)');
    refl.addColorStop(0.5, `rgba(255, 200, 124, ${0.34 + engine.paddleFlash * 0.35})`);
    refl.addColorStop(1, 'rgba(255, 190, 110, 0)');
    ctx.fillStyle = refl;
    ctx.fillRect(Math.max(10, x - 16), FLOOR_LINE_Y - 0.5, Math.min(WORLD_W - 20, w + 32), 2.4);

    // Soft ambient under-glow on paddle (amplifies smoothly on ball catch)
    const glowAlpha = 0.14 + 0.28 * engine.paddleFlash;
    ctx.fillStyle = `rgba(255, 174, 98, ${glowAlpha})`;
    ctx.beginPath();
    ctx.roundRect(x - 5, y - 3, w + 10, h + 6, 8);
    ctx.fill();

    // Sculpted 6-sided beveled molten-gold coral paddle
    ctx.beginPath();
    ctx.moveTo(x + bevel, y);
    ctx.lineTo(x + w - bevel, y);
    ctx.lineTo(x + w, y + h * 0.5);
    ctx.lineTo(x + w - bevel, y + h);
    ctx.lineTo(x + bevel, y + h);
    ctx.lineTo(x, y + h * 0.5);
    ctx.closePath();

    const pGrad = ctx.createLinearGradient(x, y, x + w, y + h);
    pGrad.addColorStop(0, pal.paddle);
    pGrad.addColorStop(0.5, engine.paddleFlash > 0.2 ? '#fff0c2' : pal.paddleHi || '#ffd384');
    pGrad.addColorStop(1, pal.paddle);
    ctx.fillStyle = pGrad;
    ctx.fill();

    // Crisp top metallic specular rim
    ctx.strokeStyle = 'rgba(255, 248, 232, 0.78)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(x + bevel + 1, y + 1.1);
    ctx.lineTo(x + w - bevel - 1, y + 1.1);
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
        ctx.globalAlpha = (1 - t) * 0.88;
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = Math.max(1, 3.4 * (1 - t));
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
    ctx.font = '800 12.5px "JetBrains Mono", "SF Mono", Menlo, monospace';
    for (let i = 0; i < MAX_CALLOUTS; i++) {
      const f = this.callouts[i];
      if (!f.active) continue;
      const t = f.life / f.maxLife;
      ctx.globalAlpha = Math.max(0, 1 - t * t);
      ctx.fillStyle = 'rgba(5, 13, 24, 0.72)';
      ctx.fillText(f.text, f.x + 1, f.y + 1);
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
