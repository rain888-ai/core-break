// ============================================================================
// 《CORE / BREAK》 — High-Clarity Web Audio Engine (iOS/Mobile Auto-Unlock + Limiter)
// Crisp Lydian crystal-marimba brick cascade · Punchy SFX · Subtle dark sci-fi pulse BGM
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

// Minimalist dark-ambient sci-fi pulse progression (MIDI notes: C2 -> A1 -> F1 -> G1)
const BGM_BASS_MIDI = [
  36, 0, 48, 0, 36, 0, 43, 0,
  33, 0, 45, 0, 33, 0, 40, 0,
  29, 0, 41, 0, 29, 0, 36, 0,
  31, 0, 43, 0, 31, 38, 43, 0,
];

const BGM_ARP_MIDI = [
  60, 0, 67, 0, 64, 0, 71, 0,
  57, 0, 64, 0, 60, 0, 67, 0,
  53, 0, 60, 0, 57, 0, 64, 0,
  55, 0, 62, 0, 59, 0, 67, 0,
];

function midiToHz(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

class CoreAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.compressor = null;
    this.unlocked = false;
    this.muted = localStorage.getItem('cb_muted') === '1';
    this.pageHidden = false;

    this.lastBrickMs = 0;
    this.lastWallMs = 0;
    this.noteCursor = 0;

    this.bgmRunning = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.swarmIntensity = 0; // 0..1 based on active balls

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this.pageHidden = document.hidden;
        if (!this.ctx) return;
        if (document.hidden) {
          this.ctx.suspend().catch(() => {});
        } else if (!this.muted) {
          this.ctx.resume().catch(() => {});
        }
      });

      // Global first-gesture hardware unlock across iOS Safari, X WKWebView, Android & Desktop
      const onGesture = () => this.unlock();
      for (const evt of ['touchstart', 'touchend', 'mousedown', 'pointerdown', 'click', 'keydown']) {
        window.addEventListener(evt, onGesture, { capture: true, passive: true });
      }
    }
  }

  // Must be invoked synchronously inside user interaction events (touchstart/touchend/click/keydown)
  unlock() {
    // Allow sound on iOS Safari 17+ even when physical Ring/Silent switch is muted
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession) {
        navigator.audioSession.type = 'playback';
      }
    } catch {}

    const ctx = this.ensureContext();
    if (!ctx) return null;

    if (ctx.state !== 'running' && !this.pageHidden) {
      ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') this.unlocked = true;
        })
        .catch(() => {});
    }

    // Play a 1-sample silent buffer on gesture until iOS WebKit audio hardware reaches 'running'
    if (!this.unlocked || ctx.state !== 'running') {
      try {
        const buf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
        if (ctx.state === 'running') this.unlocked = true;
      } catch {}
    }

    return ctx;
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();

      // Master dynamics limiter keeps volume loud & crisp with ZERO clipping at 360 balls!
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -10;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 8;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.12;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.92;

      this.master.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);
    }
    if (this.ctx.state !== 'running' && !this.pageHidden) {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('cb_muted', this.muted ? '1' : '0');
    this.unlock();
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.92, this.ctx.currentTime, 0.02);
    }
    if (!this.muted) {
      this.playPaddle();
      if (this.bgmRunning && !this.bgmTimer) this.scheduleBgmTick();
    }
    return this.muted;
  }

  setSwarmIntensity(balls) {
    this.swarmIntensity = Math.max(0, Math.min(1, (balls - 1) / 60));
  }

  startBgm() {
    this.unlock();
    if (this.bgmRunning) return;
    this.bgmRunning = true;
    this.bgmStep = 0;
    this.scheduleBgmTick();
  }

  stopBgm() {
    this.bgmRunning = false;
    this.bgmStep = 0;
    if (this.bgmTimer) {
      clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  scheduleBgmTick() {
    if (!this.bgmRunning) return;
    const stepMs = Math.round(210 - this.swarmIntensity * 34);
    this.bgmTimer = setTimeout(() => {
      this.bgmTimer = null;
      if (!this.bgmRunning) return;
      if (!this.muted && !this.pageHidden && this.ctx && this.ctx.state === 'running') {
        this.playBgmStep(this.bgmStep);
      }
      this.bgmStep = (this.bgmStep + 1) % 32;
      this.scheduleBgmTick();
    }, stepMs);
  }

  playBgmStep(step) {
    const t = this.ctx.currentTime;
    const bMidi = BGM_BASS_MIDI[step];
    if (bMidi) {
      const f = midiToHz(bMidi);
      this.tone(f, 'triangle', t, 0.16, 0.095);
      this.tone(f * 2, 'sine', t, 0.09, 0.04);
    }

    const aMidi = BGM_ARP_MIDI[step];
    if (aMidi && (step % 4 === 0 || this.swarmIntensity > 0.15)) {
      const f = midiToHz(aMidi);
      this.tone(f, 'sine', t, 0.11, 0.042 + this.swarmIntensity * 0.02);
    }
  }

  tone(freq, type, startTime, dur, peakGain, endFreq = null) {
    if (!this.ctx || !this.master || this.muted || this.pageHidden) return;
    if (this.ctx.state !== 'running') return;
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
    osc.stop(startTime + dur + 0.02);
  }

  // Loud, crisp ASMR crystalline marimba chime — smooth even during 360-ball storms!
  playBrick(normY = 0.5, activeBalls = 1) {
    if (this.muted || this.pageHidden) return;
    const now = performance.now();
    const minInterval = activeBalls > 30 ? 34 : 26;
    if (now - this.lastBrickMs < minInterval) return;
    this.lastBrickMs = now;

    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;

    const heightIdx = Math.floor((1 - Math.max(0, Math.min(1, normY))) * (LYDIAN_SCALE_HZ.length - 1));
    const idx = (heightIdx + (this.noteCursor++ % 3)) % LYDIAN_SCALE_HZ.length;
    const freq = LYDIAN_SCALE_HZ[idx];
    const gain = activeBalls > 40 ? 0.16 : activeBalls > 12 ? 0.20 : 0.24;

    this.tone(freq, 'triangle', t, 0.11, gain);
    this.tone(freq * 2, 'sine', t, 0.055, gain * 0.38);
  }

  playWall(isSteel = false) {
    if (this.muted || this.pageHidden) return;
    const now = performance.now();
    if (now - this.lastWallMs < 55) return;
    this.lastWallMs = now;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    this.tone(isSteel ? 340 : 230, 'triangle', t, 0.055, 0.16, isSteel ? 235 : 165);
  }

  playPaddle() {
    if (this.muted || this.pageHidden) return;
    const ctx = this.unlock();
    if (!ctx) return;
    const fire = () => {
      const t = ctx.currentTime;
      this.tone(360, 'triangle', t, 0.085, 0.30, 560);
      this.tone(720, 'sine', t, 0.055, 0.14);
    };
    if (ctx.state === 'running') fire();
    else ctx.resume().then(fire).catch(() => {});
  }

  playGateBoost() {
    if (this.muted || this.pageHidden) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    this.tone(659.25, 'triangle', t, 0.10, 0.26);
    this.tone(987.77, 'triangle', t + 0.045, 0.16, 0.28);
    this.tone(1318.51, 'sine', t + 0.09, 0.16, 0.16);
  }

  playPowerNode(kind) {
    if (this.muted || this.pageHidden) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const notes = kind === 'double' ? [523.25, 783.99, 1046.5, 1567.98] : [659.25, 880, 1318.5];
    notes.forEach((f, i) => {
      this.tone(f, 'triangle', t + i * 0.032, 0.20, 0.26);
      this.tone(f * 2, 'sine', t + i * 0.032, 0.09, 0.09);
    });
  }

  playWin() {
    if (this.muted || this.pageHidden) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
    chord.forEach((f, i) => {
      this.tone(f, 'triangle', t + i * 0.065, 0.44, 0.28);
      this.tone(f * 2, 'sine', t + i * 0.065, 0.26, 0.10);
    });
  }

  playLose() {
    if (this.muted || this.pageHidden) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    this.tone(330, 'triangle', t, 0.18, 0.24, 260);
    this.tone(246.94, 'sine', t + 0.17, 0.38, 0.24, 155);
  }
}

export const sound = new CoreAudio();
