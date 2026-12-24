// ============================================================================
// 《CORE / BREAK》 — ASMR Polyphonic Lydian Marimba / Crystal Chime Audio Engine
// Smart rate-limiting & dynamic gain scaling so 200 simultaneous balls sound euphoric, never harsh!
// ============================================================================

const LYDIAN_SCALE_HZ = [
  523.25, // C5
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  783.99, // G5
  880.00, // A5
  987.77, // B5
  1046.50, // C6
  1174.66, // D6
  1318.51, // E6
  1479.98, // F#6
  1567.98, // G6
];

class CoreAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = localStorage.getItem('cb_muted') === '1';
    this.pageHidden = false;
    this.lastBrickMs = 0;
    this.lastWallMs = 0;
    this.noteCursor = 0;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this.pageHidden = document.hidden;
        if (!this.ctx) return;
        if (document.hidden) this.ctx.suspend().catch(() => {});
        else if (!this.muted) this.ctx.resume().catch(() => {});
      });
    }
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.65;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended' && !this.pageHidden) {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('cb_muted', this.muted ? '1' : '0');
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.65, this.ctx.currentTime, 0.02);
    }
    if (!this.muted) {
      this.ensureContext();
      this.playPaddle();
    }
    return this.muted;
  }

  tone(freq, type, startTime, dur, peakGain, endFreq = null) {
    if (!this.ctx || !this.master || this.muted || this.pageHidden) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), startTime + dur);
    }
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(peakGain, startTime + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.onended = () => {
      try {
        osc.disconnect();
        g.disconnect();
      } catch {}
    };
    osc.start(startTime);
    osc.stop(startTime + dur + 0.015);
  }

  // ASMR crystalline micro-brick chime: smooth pentatonic/Lydian cascade even at 200 balls!
  playBrick(normY = 0.5, activeBalls = 1) {
    if (this.muted || this.pageHidden) return;
    const now = performance.now();
    // Dynamic spacing: crisp 34ms–48ms waterfall rhythm regardless of ball swarm size
    const minInterval = activeBalls > 30 ? 34 : 28;
    if (now - this.lastBrickMs < minInterval) return;
    this.lastBrickMs = now;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    // Blend vertical row height + gentle ascending melodic walk
    const heightIdx = Math.floor((1 - Math.max(0, Math.min(1, normY))) * (LYDIAN_SCALE_HZ.length - 1));
    const idx = (heightIdx + (this.noteCursor++ % 3)) % LYDIAN_SCALE_HZ.length;
    const freq = LYDIAN_SCALE_HZ[idx];
    const gain = activeBalls > 40 ? 0.075 : activeBalls > 12 ? 0.095 : 0.125;

    this.tone(freq, 'sine', t, 0.095, gain);
    this.tone(freq * 2, 'triangle', t, 0.035, gain * 0.28);
  }

  playWall(isSteel = false) {
    if (this.muted || this.pageHidden) return;
    const now = performance.now();
    if (now - this.lastWallMs < 60) return;
    this.lastWallMs = now;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(isSteel ? 290 : 195, 'triangle', t, 0.04, 0.065, isSteel ? 210 : 140);
  }

  playPaddle() {
    if (this.muted || this.pageHidden) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(320, 'triangle', t, 0.07, 0.16, 480);
    this.tone(640, 'sine', t, 0.04, 0.06);
  }

  playGateBoost() {
    if (this.muted || this.pageHidden) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(659.25, 'sine', t, 0.09, 0.14);
    this.tone(987.77, 'triangle', t + 0.045, 0.14, 0.14);
  }

  playPowerNode(kind) {
    if (this.muted || this.pageHidden) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = kind === 'double' ? [523.25, 783.99, 1046.5, 1567.98] : [659.25, 880, 1318.5];
    notes.forEach((f, i) => {
      this.tone(f, 'sine', t + i * 0.035, 0.18, 0.13);
    });
  }

  playWin() {
    if (this.muted || this.pageHidden) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
    chord.forEach((f, i) => {
      this.tone(f, 'triangle', t + i * 0.065, 0.42, 0.15);
      this.tone(f * 2, 'sine', t + i * 0.065, 0.24, 0.05);
    });
  }

  playLose() {
    if (this.muted || this.pageHidden) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(330, 'triangle', t, 0.16, 0.12, 260);
    this.tone(246.94, 'sine', t + 0.16, 0.34, 0.12, 165);
  }
}

export const sound = new CoreAudio();
