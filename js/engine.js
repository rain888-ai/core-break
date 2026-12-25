// ============================================================================
// 《CORE / BREAK》 — O(1) Spatial-Grid 260-Ball Substepped CCD Physics Engine
// Zero per-frame allocations · Exact circular containment · Golden Gate boost · Anti-stuck finish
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
  buildStageGrid,
} from './stages.js?v=13';

export const MAX_BALLS = 360;
export const BALL_R = 3.9;
export const TRAIL_LEN = 7;

const MAX_STEP_DIST = 2.6; // CCD guarantee: never tunnels through micro-bricks or thin steel ring

export class CoreBreakEngine {
  constructor(stage, callbacks = {}) {
    this.cb = callbacks;
    this.stage = stage;

    // Pre-allocated fixed ball pool (zero GC stutter even at 260 simultaneous balls!)
    this.balls = Array.from({ length: MAX_BALLS }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      speed: 420,
      inside: false,
      gateCooldown: 0,
      idleSec: 0,
      tx: new Float32Array(TRAIL_LEN),
      ty: new Float32Array(TRAIL_LEN),
      tHead: 0,
      tCount: 0,
    }));

    this.activeBalls = 0;
    this.peakBalls = 1;
    this.totalSpawned = 1;
    this.gateEntries = 0;
    this.paddleHits = 0;
    this.cleared = 0;
    this.totalBricks = 0;
    this.elapsedSec = 0;
    this.gateAngle = Math.PI * 0.5; // 6 o'clock (PI/2)
    this.gateFlash = 0;
    this.paddleFlash = 0;

    this.paddleX = WORLD_W / 2;
    this.paddleW = stage.paddleW;
    this.aimAngle = -Math.PI / 2 + 0.14; // slight stylish angle right toward the golden gate!
    this.launched = false;
    this.finished = false;
    this.won = false;

    this.grid = null;
    this.checkpoints = [];
    this.nextCheckpointCleared = 250;

    this.loadStage(stage);
  }

  loadStage(stage) {
    this.stage = stage;
    this.grid = buildStageGrid(stage);
    this.totalBricks = this.grid.totalBricks;
    this.cleared = 0;
    this.elapsedSec = 0;
    this.gateAngle = Math.PI * 0.5;
    this.gateFlash = 0;
    this.paddleFlash = 0;
    this.paddleX = WORLD_W / 2;
    this.paddleW = stage.paddleW;
    this.aimAngle = -Math.PI / 2 + 0.08;
    this.launched = false;
    this.finished = false;
    this.won = false;
    this.gateEntries = 0;
    this.paddleHits = 0;
    this.peakBalls = 1;
    this.totalSpawned = 1;
    this.checkpoints = [];
    this.nextCheckpointCleared = 250;

    for (let i = 0; i < MAX_BALLS; i++) this.balls[i].active = false;
    this.activeBalls = 0;

    // Ready ball perched right above paddle awaiting launch
    this.spawnBall(this.paddleX, PADDLE_Y - PADDLE_H / 2 - BALL_R - 2, 0, -stage.baseSpeed, false);
    this.cb.onStageReady?.(this.grid);
  }

  spawnBall(x, y, vx, vy, inside = false) {
    if (this.activeBalls >= MAX_BALLS) return null;
    for (let i = 0; i < MAX_BALLS; i++) {
      const b = this.balls[i];
      if (b.active) continue;
      b.active = true;
      b.x = x;
      b.y = y;
      const spd = Math.hypot(vx, vy) || this.stage.baseSpeed;
      b.speed = this.stage.baseSpeed;
      b.vx = (vx / spd) * b.speed;
      b.vy = (vy / spd) * b.speed;
      b.inside = inside;
      b.gateCooldown = 0.25;
      b.idleSec = 0;
      b.tHead = 0;
      b.tCount = 1;
      b.tx[0] = x;
      b.ty[0] = y;
      this.activeBalls++;
      this.totalSpawned++;
      if (this.activeBalls > this.peakBalls) this.peakBalls = this.activeBalls;
      return b;
    }
    return null;
  }

  setPaddleX(rawX) {
    const half = this.paddleW * 0.5;
    this.paddleX = Math.max(half + 6, Math.min(WORLD_W - half - 6, rawX));

    if (!this.launched && !this.finished) {
      // Keep waiting ball centered on paddle and subtly steer aim vector toward the 6 o'clock golden gate!
      const b = this.balls[0];
      if (b && b.active) {
        b.x = this.paddleX;
        b.y = PADDLE_Y - PADDLE_H / 2 - BALL_R - 2;
        b.tx[0] = b.x;
        b.ty[0] = b.y;
        const gateX = RING_CX + Math.cos(this.gateAngle) * RING_R;
        const gateY = RING_CY + Math.sin(this.gateAngle) * RING_R;
        const dx = gateX - b.x;
        const dy = gateY - b.y;
        // Blend direct aim toward gate with gentle player offset feel
        let ang = Math.atan2(dy, dx);
        ang = Math.max(-Math.PI + 0.35, Math.min(-0.35, ang));
        this.aimAngle = ang;
      }
    }
  }

  launch() {
    if (this.launched || this.finished) return false;
    this.launched = true;
    const b = this.balls[0];
    if (b && b.active) {
      b.vx = Math.cos(this.aimAngle) * this.stage.baseSpeed;
      b.vy = Math.sin(this.aimAngle) * this.stage.baseSpeed;
      b.tCount = 1;
      b.tx[0] = b.x;
      b.ty[0] = b.y;
    }
    this.cb.onLaunch?.();
    return true;
  }

  getGateHalfAngle() {
    return GATE_HALF_W / RING_R;
  }

  normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  isAngleInGate(ang) {
    const diff = Math.abs(this.normalizeAngle(ang - this.gateAngle));
    return diff <= this.getGateHalfAngle();
  }

  step(frameDt) {
    if (this.finished) return;
    const dt = Math.min(frameDt, 0.04);

    if (this.gateFlash > 0) this.gateFlash = Math.max(0, this.gateFlash - dt * 3.4);
    if (this.paddleFlash > 0) this.paddleFlash = Math.max(0, this.paddleFlash - dt * 4.5);

    if (!this.launched) return;

    this.elapsedSec += dt;

    // Optional gentle oscillating gate sweep on Stage 15 (stays reachable from bottom paddle!)
    if (this.stage.rotateSpeed > 0) {
      this.gateAngle = Math.PI * 0.5 + Math.sin(this.elapsedSec * this.stage.rotateSpeed * 3.2) * 0.42;
    }

    // Dynamic speed boost up to +25% as you tear through the core for blistering clearing pace
    const progress = this.cleared / Math.max(1, this.totalBricks);
    const targetSpeed = this.stage.baseSpeed * (1 + progress * 0.25);
    const idleLimit = progress > 0.72 ? 0.9 : 2.2;

    // Substepped CCD loop so zero balls ever tunnel through bricks or walls
    const substeps = Math.max(1, Math.ceil((targetSpeed * dt) / MAX_STEP_DIST));
    const subDt = dt / substeps;

    const balls = this.balls;
    const bumpers = this.stage.bumpers;

    for (let s = 0; s < substeps; s++) {
      for (let i = 0; i < MAX_BALLS; i++) {
        const b = balls[i];
        if (!b.active) continue;

        if (b.gateCooldown > 0) b.gateCooldown -= subDt;
        b.idleSec += subDt;

        // Maintain crisp constant speed
        const curSpd = Math.hypot(b.vx, b.vy);
        if (curSpd > 0.01 && Math.abs(curSpd - targetSpeed) > 2) {
          const k = targetSpeed / curSpd;
          b.vx *= k;
          b.vy *= k;
        }

        const prevX = b.x;
        const prevY = b.y;
        b.x += b.vx * subDt;
        b.y += b.vy * subDt;

        // 1. Outer Screen Walls (Left / Right / Top)
        if (b.x - BALL_R < 4) {
          b.x = 4 + BALL_R;
          if (b.vx < 0) b.vx = -b.vx;
        } else if (b.x + BALL_R > WORLD_W - 4) {
          b.x = WORLD_W - 4 - BALL_R;
          if (b.vx > 0) b.vx = -b.vx;
        }
        if (b.y - BALL_R < 4) {
          b.y = 4 + BALL_R;
          if (b.vy < 0) b.vy = -b.vy;
        }

        // 2. Golden Chute Side Rails (only active when gate is centered at 6 o'clock)
        if (this.stage.rotateSpeed === 0) {
          this.resolveGoldenChuteRails(b);
        }

        // 3. Circular Containment Ring + Golden Gate Entry Boost!
        this.resolveContainmentRing(b, prevX, prevY);

        // 4. Internal Steel Bumper Bars (indestructible gray shield bar(s))
        for (let k = 0; k < bumpers.length; k++) {
          this.resolveBumper(b, bumpers[k]);
        }

        // 5. O(1) Spatial Brick Grid Collision (only checks 1..4 cells under ball!)
        if (b.inside) {
          this.resolveBrickGrid(b);
        }

        // 6. Bottom Coral Paddle Collision
        this.resolvePaddle(b, prevY);

        // 7. Fast anti-stuck steering so final bricks melt away smoothly
        if (b.inside && b.idleSec > idleLimit) {
          this.nudgeTowardRemainingBrick(b);
          b.idleSec = idleLimit * 0.4;
        }

        // 8. Lost Ball Below Floor
        if (b.y - BALL_R > WORLD_H + 14) {
          b.active = false;
          this.activeBalls--;
          if (this.activeBalls <= 0) {
            this.finishRun(false);
            return;
          }
        }
      }

      if (this.cleared >= this.totalBricks) {
        this.finishRun(true);
        return;
      }
    }

    // Record ring-buffer comet trails ONCE per visual frame (zero allocations!)
    for (let i = 0; i < MAX_BALLS; i++) {
      const b = balls[i];
      if (!b.active) continue;
      b.tHead = (b.tHead + 1) % TRAIL_LEN;
      b.tx[b.tHead] = b.x;
      b.ty[b.tHead] = b.y;
      if (b.tCount < TRAIL_LEN) b.tCount++;
    }
  }

  resolveGoldenChuteRails(b) {
    const chuteTop = RING_CY + RING_R - 4;
    const chuteBot = RING_CY + RING_R + GATE_CHUTE_DEPTH;
    if (b.y + BALL_R < chuteTop || b.y - BALL_R > chuteBot) return;

    const leftRailX = RING_CX - GATE_HALF_W;
    const rightRailX = RING_CX + GATE_HALF_W;
    const railHalfT = 2.2;

    // Left golden post
    if (b.x + BALL_R > leftRailX - railHalfT && b.x - BALL_R < leftRailX + railHalfT) {
      if (b.x < leftRailX) {
        b.x = leftRailX - railHalfT - BALL_R;
        if (b.vx > 0) b.vx = -b.vx;
      } else {
        b.x = leftRailX + railHalfT + BALL_R;
        if (b.vx < 0) b.vx = -b.vx;
      }
      this.cb.onWallHit?.(b.x, b.y, true);
    }

    // Right golden post
    if (b.x + BALL_R > rightRailX - railHalfT && b.x - BALL_R < rightRailX + railHalfT) {
      if (b.x < rightRailX) {
        b.x = rightRailX - railHalfT - BALL_R;
        if (b.vx > 0) b.vx = -b.vx;
      } else {
        b.x = rightRailX + railHalfT + BALL_R;
        if (b.vx < 0) b.vx = -b.vx;
      }
      this.cb.onWallHit?.(b.x, b.y, true);
    }
  }

  resolveContainmentRing(b, prevX, prevY) {
    const pdx = prevX - RING_CX;
    const pdy = prevY - RING_CY;
    const prevDist = Math.hypot(pdx, pdy);

    const dx = b.x - RING_CX;
    const dy = b.y - RING_CY;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.001) return;

    const ang = Math.atan2(dy, dx);
    const inGate = this.isAngleInGate(ang);

    const innerLimit = RING_R - BALL_R - 1.4;
    const outerLimit = RING_R + BALL_R + 1.4;

    if (inGate) {
      // Ball crossing INWARD through the golden gate!
      if (prevDist >= RING_R - 2 && dist < RING_R - 2 && b.gateCooldown <= 0) {
        b.inside = true;
        b.gateCooldown = 0.42;
        this.gateEntries++;
        this.gateFlash = 1;
        this.cb.onGateBoost?.(b.x, b.y);
        // Reward gate entry with +2 fanning clone balls for rapid swarm ramp-up!
        const baseAng = Math.atan2(b.vy, b.vx);
        for (const offset of [-0.24, 0.24]) {
          if (this.activeBalls >= MAX_BALLS) break;
          this.spawnBall(
            b.x,
            b.y - 2,
            Math.cos(baseAng + offset) * b.speed,
            Math.sin(baseAng + offset) * b.speed,
            true
          );
        }
      } else if (prevDist <= RING_R + 2 && dist > RING_R + 2) {
        b.inside = false;
      }
      return;
    }

    // Solid circular steel ring wall collision
    const nx = dx / dist;
    const ny = dy / dist;

    if (b.inside) {
      if (dist > innerLimit) {
        b.x = RING_CX + nx * innerLimit;
        b.y = RING_CY + ny * innerLimit;
        const dot = b.vx * nx + b.vy * ny;
        if (dot > 0) {
          b.vx -= 2 * dot * nx;
          b.vy -= 2 * dot * ny;
          this.enforceMinVerticalAngle(b);
          this.cb.onWallHit?.(b.x, b.y, false);
        }
      }
    } else {
      // Outside the circle hitting the exterior dome shell
      if (dist < outerLimit) {
        b.x = RING_CX + nx * outerLimit;
        b.y = RING_CY + ny * outerLimit;
        const dot = b.vx * nx + b.vy * ny;
        if (dot < 0) {
          b.vx -= 2 * dot * nx;
          b.vy -= 2 * dot * ny;
          this.cb.onWallHit?.(b.x, b.y, false);
        }
      }
    }
  }

  resolveBumper(b, bar) {
    const halfW = bar.w * 0.5;
    const halfH = bar.h * 0.5;
    const cx = Math.max(bar.x - halfW, Math.min(bar.x + halfW, b.x));
    const cy = Math.max(bar.y - halfH, Math.min(bar.y + halfH, b.y));
    const dx = b.x - cx;
    const dy = b.y - cy;
    const distSq = dx * dx + dy * dy;
    if (distSq >= BALL_R * BALL_R) return;

    const dist = Math.sqrt(distSq);
    if (dist > 0.001) {
      const nx = dx / dist;
      const ny = dy / dist;
      b.x = cx + nx * (BALL_R + 0.3);
      b.y = cy + ny * (BALL_R + 0.3);
      const dot = b.vx * nx + b.vy * ny;
      if (dot < 0) {
        b.vx -= 2 * dot * nx;
        b.vy -= 2 * dot * ny;
        // Skate-bowl steel deflector on underside hits: glides balls along the concave inner ring around the bar into the brick core!
        if (ny > 0.65) {
          const spd = Math.hypot(b.vx, b.vy) || this.stage.baseSpeed;
          if (Math.abs(b.vx) < spd * 0.78) {
            const dir = b.x >= bar.x ? 1 : -1;
            const outVx = dir * spd * 0.86;
            const outVy = Math.sqrt(Math.max(400, spd * spd - outVx * outVx));
            b.vx = outVx;
            b.vy = outVy;
          }
        }
        this.enforceMinVerticalAngle(b);
        this.cb.onWallHit?.(cx, cy, true);
      }
    } else {
      // Ball center embedded inside thin bar: push cleanly out along vertical axis
      b.y = b.vy > 0 ? bar.y - halfH - BALL_R - 0.5 : bar.y + halfH + BALL_R + 0.5;
      b.vy = -b.vy;
    }
  }

  // Micro shockwave crater blast when shattering +5 or x2 power nodes — shreds clusters fast!
  clearShockwaveCrater(centerRow, centerCol, radiusCells, ballSpeed) {
    const g = this.grid;
    const states = g.states;
    const rCeil = Math.ceil(radiusCells);
    const rSq = radiusCells * radiusCells;
    const r0 = Math.max(0, centerRow - rCeil);
    const r1 = Math.min(g.rows - 1, centerRow + rCeil);
    const c0 = Math.max(0, centerCol - rCeil);
    const c1 = Math.min(g.cols - 1, centerCol + rCeil);

    for (let r = r0; r <= r1; r++) {
      const dr = r - centerRow;
      const rowOff = r * g.cols;
      for (let c = c0; c <= c1; c++) {
        const dc = c - centerCol;
        if (dr * dr + dc * dc > rSq) continue;
        const idx = rowOff + c;
        const st = states[idx];
        if (st === 0) continue;
        states[idx] = 0;
        this.cleared++;
        const bx = g.gridX0 + (c + 0.5) * g.cell;
        const by = g.gridY0 + (r + 0.5) * g.cell;
        this.cb.onBrickBreak?.(r, c, idx, st, bx, by);
        // Chain-detonate any caught power node inside the crater!
        if (st === 2) {
          this.triggerSplitBurst(bx, by, 4, ballSpeed);
          this.cb.onPowerNode?.('split', bx, by, 4);
        } else if (st === 3) {
          const add = Math.min(64, Math.max(6, Math.min(this.activeBalls, MAX_BALLS - this.activeBalls)));
          this.triggerSplitBurst(bx, by, add, ballSpeed);
          this.cb.onPowerNode?.('double', bx, by, add);
        }
      }
    }
  }

  resolveBrickGrid(b) {
    const g = this.grid;
    const cMin = Math.max(0, Math.floor((b.x - BALL_R - g.gridX0) / g.cell));
    const cMax = Math.min(g.cols - 1, Math.floor((b.x + BALL_R - g.gridX0) / g.cell));
    const rMin = Math.max(0, Math.floor((b.y - BALL_R - g.gridY0) / g.cell));
    const rMax = Math.min(g.rows - 1, Math.floor((b.y + BALL_R - g.gridY0) / g.cell));

    if (cMin > cMax || rMin > rMax) return;

    const states = g.states;
    const rSq = BALL_R * BALL_R;
    let reflected = false;

    for (let row = rMin; row <= rMax; row++) {
      const by0 = g.gridY0 + row * g.cell;
      const by1 = by0 + g.cell;
      const rowOffset = row * g.cols;

      for (let col = cMin; col <= cMax; col++) {
        const idx = rowOffset + col;
        const st = states[idx];
        if (st === 0) continue;

        const bx0 = g.gridX0 + col * g.cell;
        const bx1 = bx0 + g.cell;
        const cx = Math.max(bx0, Math.min(bx1, b.x));
        const cy = Math.max(by0, Math.min(by1, b.y));
        const dx = b.x - cx;
        const dy = b.y - cy;

        if (dx * dx + dy * dy <= rSq) {
          states[idx] = 0;
          this.cleared++;
          b.idleSec = 0;

          if (!reflected) {
            if (Math.abs(dx) > Math.abs(dy)) {
              b.vx = dx >= 0 ? Math.abs(b.vx) : -Math.abs(b.vx);
            } else {
              b.vy = dy >= 0 ? Math.abs(b.vy) : -Math.abs(b.vy);
            }
            this.enforceMinVerticalAngle(b);
            reflected = true;
          }

          const brickCx = bx0 + g.cell * 0.5;
          const brickCy = by0 + g.cell * 0.5;
          this.cb.onBrickBreak?.(row, col, idx, st, brickCx, brickCy);

          // Special glowing +4 Splitter Node (state=2) or true x2 Multiplier Core (state=3)!
          if (st === 2) {
            this.triggerSplitBurst(brickCx, brickCy, 4, b.speed);
            this.clearShockwaveCrater(row, col, 1.5, b.speed);
            this.cb.onPowerNode?.('split', brickCx, brickCy, 4);
          } else if (st === 3) {
            const addCount = Math.min(64, Math.max(6, Math.min(this.activeBalls, MAX_BALLS - this.activeBalls)));
            this.triggerSplitBurst(brickCx, brickCy, addCount, b.speed);
            this.clearShockwaveCrater(row, col, 2.1, b.speed);
            this.cb.onPowerNode?.('double', brickCx, brickCy, addCount);
          }

          if (this.cleared >= this.nextCheckpointCleared) {
            this.checkpoints.push({
              c: this.cleared,
              b: this.peakBalls,
              t: Number(this.elapsedSec.toFixed(1)),
            });
            this.nextCheckpointCleared += 250;
          }
        }
      }
    }
  }

  triggerSplitBurst(x, y, count, speed) {
    const base = Math.random() * Math.PI * 2;
    for (let k = 0; k < count && this.activeBalls < MAX_BALLS; k++) {
      const ang = base + (Math.PI * 2 * k) / Math.max(1, count) + (Math.random() - 0.5) * 0.25;
      this.spawnBall(x, y, Math.cos(ang) * speed, Math.sin(ang) * speed, true);
    }
  }

  resolvePaddle(b, prevY) {
    if (b.vy <= 0) return;
    const topY = PADDLE_Y - PADDLE_H * 0.5;
    const botY = PADDLE_Y + PADDLE_H * 0.5;
    if (b.y + BALL_R < topY || prevY - BALL_R > botY) return;

    const halfW = this.paddleW * 0.5 + BALL_R * 1.1;
    const offset = b.x - this.paddleX;
    if (Math.abs(offset) > halfW) return;

    // Clean responsive angle mapping: center fires crisp straight-up toward golden gate!
    const norm = Math.max(-1, Math.min(1, offset / halfW));
    const maxAngle = 1.02; // ~58 degrees
    const bounceAngle = -Math.PI * 0.5 + norm * maxAngle;
    const spd = Math.hypot(b.vx, b.vy) || this.stage.baseSpeed;
    b.vx = Math.cos(bounceAngle) * spd;
    b.vy = Math.sin(bounceAngle) * spd;
    b.y = topY - BALL_R - 0.5;
    b.inside = false;
    b.idleSec = 0;

    this.paddleHits++;
    this.paddleFlash = 1;
    this.cb.onPaddleHit?.(b.x, topY);
  }

  enforceMinVerticalAngle(b) {
    const spd = Math.hypot(b.vx, b.vy) || this.stage.baseSpeed;
    const minVy = spd * 0.16;
    if (Math.abs(b.vy) < minVy) {
      const signY = b.vy >= 0 ? 1 : -1;
      const signX = b.vx >= 0 ? 1 : -1;
      b.vy = signY * minVy;
      b.vx = signX * Math.sqrt(Math.max(1, spd * spd - b.vy * b.vy));
    }
  }

  // Anti-softlock magnetic finish: gently steers idle inside balls toward remaining bricks!
  nudgeTowardRemainingBrick(b) {
    const g = this.grid;
    const states = g.states;
    let bestIdx = -1;
    let bestDistSq = Infinity;
    // Sample up to 64 stride probes so cost stays strictly O(1)
    const stride = Math.max(1, Math.floor(states.length / 72));
    const offset = Math.floor(Math.random() * stride);
    for (let i = offset; i < states.length; i += stride) {
      if (states[i] === 0) continue;
      const r = Math.floor(i / g.cols);
      const c = i % g.cols;
      const bx = g.gridX0 + (c + 0.5) * g.cell;
      const by = g.gridY0 + (r + 0.5) * g.cell;
      const d2 = (bx - b.x) ** 2 + (by - b.y) ** 2;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) {
      // Fallback exact scan when very few bricks remain
      for (let i = 0; i < states.length; i++) {
        if (states[i] !== 0) {
          bestIdx = i;
          break;
        }
      }
    }
    if (bestIdx !== -1) {
      const r = Math.floor(bestIdx / g.cols);
      const c = bestIdx % g.cols;
      const tx = g.gridX0 + (c + 0.5) * g.cell;
      const ty = g.gridY0 + (r + 0.5) * g.cell;
      const curAng = Math.atan2(b.vy, b.vx);
      const tgtAng = Math.atan2(ty - b.y, tx - b.x);
      const diff = this.normalizeAngle(tgtAng - curAng);
      const steer = curAng + Math.max(-0.28, Math.min(0.28, diff));
      const spd = Math.hypot(b.vx, b.vy) || this.stage.baseSpeed;
      b.vx = Math.cos(steer) * spd;
      b.vy = Math.sin(steer) * spd;
    }
  }

  finishRun(won) {
    if (this.finished) return;
    this.finished = true;
    this.won = won;
    this.cb.onFinish?.(this.getRunSummary());
  }

  getRunSummary() {
    const timeMs = Math.max(500, Math.round(this.elapsedSec * 1000));
    const progressPct = Number(((this.cleared / Math.max(1, this.totalBricks)) * 100).toFixed(1));
    return {
      stageId: this.stage.id,
      stageCode: this.stage.code,
      ranked: Boolean(this.stage.ranked),
      won: this.won,
      cleared: this.cleared,
      totalBricks: this.totalBricks,
      progressPct,
      timeMs,
      peakBalls: this.peakBalls,
      gateEntries: this.gateEntries,
      paddleHits: this.paddleHits,
      checkpoints: [
        ...this.checkpoints,
        {
          c: this.cleared,
          b: this.peakBalls,
          t: Number(this.elapsedSec.toFixed(1)),
        },
      ].slice(0, 64),
    };
  }
}
