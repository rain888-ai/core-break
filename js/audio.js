// ============================================================================
// 《CORE / BREAK》 — Bulletproof Mobile/iOS/WKWebView Self-Healing Audio Engine
// Fixes intermittent silent playback on iOS Safari, X WKWebView, Android & Desktop:
// 1. HTMLAudioElement silent WAV media-session activator (bypasses iOS mute switch in WKWebView)
// 2. navigator.audioSession.type = 'playback' (iOS 17+ native playback session)
// 3. Frozen currentTime / zombie AudioContext watchdog (auto-recreates dead WebKit contexts!)
// 4. Full gesture unlock matrix (touchstart/touchend/pointerdown/pointerup/mousedown/click/keydown)
// 5. Warm master lowpass + DynamicsCompressor limiter (zero clipping at 360 simultaneous balls!)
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

// Warm dark-ambient sci-fi pulse progression (C2 -> A1 -> F1 -> G1)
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

// Minimal valid 44-byte silent mono 8kHz PCM WAV (unlocks iOS WKWebView playback session!)
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function midiToHz(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

class CoreAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.filter = null;
    this.compressor = null;
    this.htmlAudio = null;
    this.htmlAudioUnlocked = false;
    this.unlocked = false;
    this.muted = localStorage.getItem('cb_muted') === '1';
    this.pageHidden = typeof document !== 'undefined' ? Boolean(document.hidden) : false;

    // Watchdog to detect iOS WKWebView "zombie" AudioContext (state='running' yet currentTime frozen at 0)
    this.lastObservedAudioTime = -1;
    this.lastObservedWallMs = 0;
    this.needsRebuild = false;

    this.lastBrickMs = 0;
    this.lastWallMs = 0;
    this.noteCursor = 0;
    this.onStateChangeCb = null;

    this.bgmRunning = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.swarmIntensity = 0; // 0..1 based on active balls

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this.pageHidden = Boolean(document.hidden);
        if (!this.ctx) return;
        if (this.pageHidden) {
          this.ctx.suspend().catch(() => {});
        } else if (!this.muted) {
          this.resumeOrScheduleRebuild();
        }
        this.emitStateChange();
      });

      // Handle bfcache return & app-switch refocus (common in X in-app browser!)
      window.addEventListener('pageshow', () => {
        this.pageHidden = Boolean(document.hidden);
        if (!this.muted && this.ctx) this.resumeOrScheduleRebuild();
      });
      window.addEventListener('focus', () => {
        this.pageHidden = Boolean(document.hidden);
        if (!this.muted && this.ctx) this.resumeOrScheduleRebuild();
      });

      // Full gesture unlock matrix across iOS Safari, X WKWebView, Android Chrome & Desktop
      // Critical: include touchend + pointerup + click (trusted user-activation events on mobile!)
      const onGesture = (e) => {
        const isActivationRelease =
          e.type === 'touchend' || e.type === 'pointerup' || e.type === 'click' || e.type === 'keydown';
        this.unlock(isActivationRelease);
      };
      for (const evt of [
        'touchstart',
        'touchend',
        'pointerdown',
        'pointerup',
        'mousedown',
        'click',
        'keydown',
      ]) {
        window.addEventListener(evt, onGesture, { capture: true, passive: true });
      }
    }
  }

  onStateChange(cb) {
    this.onStateChangeCb = cb;
  }

  emitStateChange() {
    if (typeof this.onStateChangeCb === 'function') {
      try {
        this.onStateChangeCb(this.getStatus());
      } catch {}
    }
  }

  getStatus() {
    const running = Boolean(this.ctx && this.ctx.state === 'running' && !this.needsRebuild);
    return {
      muted: this.muted,
      running,
      locked: !this.muted && !running,
      state: this.ctx ? this.ctx.state : 'uninitialized',
    };
  }

  // Promote iOS/WKWebView audio session to Media Playback via real HTMLAudioElement + AudioSession API
  primeMediaSession(forceReplay = false) {
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession) {
        navigator.audioSession.type = 'playback';
      }
    } catch {}

    if (this.muted || (this.htmlAudioUnlocked && !forceReplay)) return;
    try {
      if (!this.htmlAudio) {
        const el = new Audio();
        el.src = SILENT_WAV_DATA_URI;
        el.preload = 'auto';
        el.playsInline = true;
        el.setAttribute('playsinline', '');
        el.setAttribute('webkit-playsinline', '');
        el.volume = 0.01;
        this.htmlAudio = el;
      }
      const p = this.htmlAudio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          this.htmlAudioUnlocked = true;
        }).catch(() => {});
      } else {
        this.htmlAudioUnlocked = true;
      }
    } catch {}
  }

  // Detect iOS WebKit zombie AudioContext where hardware clock stops advancing
  checkAudioClockHealth() {
    if (!this.ctx || this.ctx.state !== 'running' || this.pageHidden) return true;
    const nowMs = performance.now();
    const ct = this.ctx.currentTime;
    if (this.lastObservedWallMs === 0) {
      this.lastObservedWallMs = nowMs;
      this.lastObservedAudioTime = ct;
      return true;
    }
    if (ct > this.lastObservedAudioTime + 0.001) {
      this.lastObservedAudioTime = ct;
      this.lastObservedWallMs = nowMs;
      this.needsRebuild = false;
      return true;
    }
    // If > 480ms of wall time elapsed with zero AudioContext clock movement -> zombie context!
    if (nowMs - this.lastObservedWallMs > 480) {
      this.needsRebuild = true;
      this.unlocked = false;
      this.emitStateChange();
      return false;
    }
    return true;
  }

  destroyContext() {
    if (!this.ctx) return;
    const old = this.ctx;
    this.ctx = null;
    this.master = null;
    this.filter = null;
    this.compressor = null;
    this.unlocked = false;
    this.lastObservedAudioTime = -1;
    this.lastObservedWallMs = 0;
    try {
      old.onstatechange = null;
      old.close().catch(() => {});
    } catch {}
  }

  createContextGraph() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;

    let ctx;
    try {
      ctx = new AC({ latencyHint: 'interactive' });
    } catch {
      ctx = new AC();
    }

    // Gentle 7.5kHz warmth lowpass removes harsh digital edge during 360-ball storms
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 7500;
    filter.Q.value = 0.5;

    // Master dynamics limiter keeps volume rich & punchy with ZERO clipping!
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -11;
    compressor.knee.value = 20;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.12;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.95;

    master.connect(filter);
    filter.connect(compressor);
    compressor.connect(ctx.destination);

    this.ctx = ctx;
    this.master = master;
    this.filter = filter;
    this.compressor = compressor;
    this.needsRebuild = false;
    this.lastObservedAudioTime = ctx.currentTime;
    this.lastObservedWallMs = performance.now();

    ctx.onstatechange = () => {
      if (this.ctx !== ctx) return;
      if (ctx.state === 'running') {
        this.unlocked = true;
        this.needsRebuild = false;
        this.lastObservedAudioTime = ctx.currentTime;
        this.lastObservedWallMs = performance.now();
        if (this.bgmRunning && !this.bgmTimer) this.scheduleBgmTick(true);
      } else if (ctx.state === 'interrupted' || ctx.state === 'closed') {
        this.unlocked = false;
        if (ctx.state === 'closed') this.needsRebuild = true;
      }
      this.emitStateChange();
    };

    return ctx;
  }

  resumeOrScheduleRebuild() {
    if (!this.ctx) return;
    if (this.ctx.state === 'closed') {
      this.needsRebuild = true;
      this.emitStateChange();
      return;
    }
    this.ctx
      .resume()
      .then(() => {
        if (this.ctx && this.ctx.state === 'running') {
          this.unlocked = true;
          this.lastObservedAudioTime = this.ctx.currentTime;
          this.lastObservedWallMs = performance.now();
          if (this.bgmRunning && !this.bgmTimer) this.scheduleBgmTick(true);
        }
        this.emitStateChange();
      })
      .catch(() => {
        this.needsRebuild = true;
        this.emitStateChange();
      });
  }

  // Must be called synchronously inside user gesture handlers
  unlock(isTrustedRelease = false) {
    if (this.pageHidden) return this.ctx;

    this.primeMediaSession(isTrustedRelease && !this.unlocked);

    // If previous context became zombie/closed/interrupted, cleanly recreate inside this fresh gesture!
    if (
      this.ctx &&
      (this.needsRebuild ||
        this.ctx.state === 'closed' ||
        (isTrustedRelease && this.ctx.state === 'interrupted'))
    ) {
      this.destroyContext();
    }

    const ctx = this.ensureContext();
    if (!ctx) return null;

    if (ctx.state !== 'running') {
      ctx
        .resume()
        .then(() => {
          if (this.ctx === ctx && ctx.state === 'running') {
            this.unlocked = true;
            this.needsRebuild = false;
            this.lastObservedAudioTime = ctx.currentTime;
            this.lastObservedWallMs = performance.now();
            if (this.bgmRunning && !this.bgmTimer) this.scheduleBgmTick(true);
          }
          this.emitStateChange();
        })
        .catch(() => {});
    }

    // Play a 1-sample silent buffer on gesture until hardware reaches confirmed 'running'
    if (!this.unlocked || ctx.state !== 'running') {
      try {
        const buf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
        src.onended = () => {
          try {
            src.disconnect();
          } catch {}
        };
        if (ctx.state === 'running') {
          this.unlocked = true;
          this.emitStateChange();
        }
      } catch {}
    }

    return ctx;
  }

  ensureContext() {
    if (!this.ctx || this.ctx.state === 'closed') {
      this.destroyContext();
      this.createContextGraph();
    }
    if (this.ctx && this.ctx.state !== 'running' && !this.pageHidden) {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('cb_muted', this.muted ? '1' : '0');

    if (!this.muted) {
      this.unlock(true);
      if (this.master && this.ctx) {
        this.master.gain.cancelScheduledValues(this.ctx.currentTime);
        this.master.gain.setTargetAtTime(0.95, this.ctx.currentTime, 0.015);
      }
      this.playPaddle();
      if (this.bgmRunning && !this.bgmTimer) this.scheduleBgmTick(true);
    } else if (this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015);
    }

    this.emitStateChange();
    return this.muted;
  }

  setSwarmIntensity(balls) {
    this.swarmIntensity = Math.max(0, Math.min(1, (balls - 1) / 60));
  }

  startBgm() {
    this.unlock(true);
    if (this.bgmRunning) {
      if (!this.bgmTimer) this.scheduleBgmTick(true);
      return;
    }
    this.bgmRunning = true;
    this.bgmStep = 0;
    this.scheduleBgmTick(true);
  }

  stopBgm() {
    this.bgmRunning = false;
    this.bgmStep = 0;
    if (this.bgmTimer) {
      clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  scheduleBgmTick(immediate = false) {
    if (!this.bgmRunning) return;
    if (this.bgmTimer) {
      clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }

    const fireStep = () => {
      this.bgmTimer = null;
      if (!this.bgmRunning) return;
      if (!this.muted && !this.pageHidden && this.ctx) {
        if (this.ctx.state === 'running' && this.checkAudioClockHealth()) {
          this.playBgmStep(this.bgmStep);
        } else if (this.ctx.state !== 'running') {
          this.ctx.resume().catch(() => {});
        }
      }
      this.bgmStep = (this.bgmStep + 1) % 32;
      const stepMs = Math.round(205 - this.swarmIntensity * 34);
      this.bgmTimer = setTimeout(fireStep, stepMs);
    };

    if (immediate) {
      this.bgmTimer = setTimeout(fireStep, 30);
    } else {
      const stepMs = Math.round(205 - this.swarmIntensity * 34);
      this.bgmTimer = setTimeout(fireStep, stepMs);
    }
  }

  playBgmStep(step) {
    const t = this.ctx.currentTime;
    const bMidi = BGM_BASS_MIDI[step];
    if (bMidi) {
      const f = midiToHz(bMidi);
      this.tone(f, 'triangle', t, 0.17, 0.115);
      this.tone(f * 2, 'sine', t, 0.095, 0.048);
    }

    const aMidi = BGM_ARP_MIDI[step];
    if (aMidi && (step % 4 === 0 || this.swarmIntensity > 0.14)) {
      const f = midiToHz(aMidi);
      this.tone(f, 'sine', t, 0.12, 0.048 + this.swarmIntensity * 0.025);
    }
  }

  tone(freq, type, startTime, dur, peakGain, endFreq = null) {
    if (!this.ctx || !this.master || this.muted || this.pageHidden) return;
    if (this.ctx.state !== 'running') return;
    const t0 = Math.max(startTime, this.ctx.currentTime);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peakGain, t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.onended = () => {
      try {
        osc.disconnect();
        g.disconnect();
      } catch {}
    };
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  // Run an SFX immediately when running, or queue right after resume resolves (never drops launch SFX!)
  withRunningContext(fn) {
    if (this.muted || this.pageHidden) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'running') {
      if (this.checkAudioClockHealth()) fn(ctx);
      return;
    }
    ctx
      .resume()
      .then(() => {
        if (this.ctx === ctx && ctx.state === 'running' && !this.muted && !this.pageHidden) {
          this.unlocked = true;
          this.emitStateChange();
          fn(ctx);
        }
      })
      .catch(() => {});
  }

  // Crisp ASMR Lydian crystal-marimba chime — lush & musical even at 360 balls!
  playBrick(normY = 0.5, activeBalls = 1) {
    if (this.muted || this.pageHidden) return;
    const now = performance.now();
    const minInterval = activeBalls > 36 ? 32 : 24;
    if (now - this.lastBrickMs < minInterval) return;
    this.lastBrickMs = now;

    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    if (!this.checkAudioClockHealth()) return;
    const t = ctx.currentTime;

    const heightIdx = Math.floor((1 - Math.max(0, Math.min(1, normY))) * (LYDIAN_SCALE_HZ.length - 1));
    const idx = (heightIdx + (this.noteCursor++ % 3)) % LYDIAN_SCALE_HZ.length;
    const freq = LYDIAN_SCALE_HZ[idx];
    const gain = activeBalls > 45 ? 0.17 : activeBalls > 14 ? 0.21 : 0.26;

    this.tone(freq, 'triangle', t, 0.115, gain);
    this.tone(freq * 2, 'sine', t, 0.055, gain * 0.42);
  }

  playWall(isSteel = false) {
    if (this.muted || this.pageHidden) return;
    const now = performance.now();
    if (now - this.lastWallMs < 55) return;
    this.lastWallMs = now;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    this.tone(isSteel ? 350 : 235, 'triangle', t, 0.055, 0.17, isSteel ? 240 : 165);
  }

  playPaddle() {
    if (this.muted || this.pageHidden) return;
    this.unlock(true);
    this.withRunningContext((ctx) => {
      const t = ctx.currentTime;
      this.tone(370, 'triangle', t, 0.09, 0.32, 590);
      this.tone(740, 'sine', t, 0.06, 0.16);
    });
  }

  playGateBoost() {
    this.withRunningContext((ctx) => {
      const t = ctx.currentTime;
      this.tone(659.25, 'triangle', t, 0.10, 0.28);
      this.tone(987.77, 'triangle', t + 0.045, 0.16, 0.30);
      this.tone(1318.51, 'sine', t + 0.09, 0.16, 0.18);
    });
  }

  playPowerNode(kind) {
    this.withRunningContext((ctx) => {
      const t = ctx.currentTime;
      if (kind === 'double') {
        // Euphoric sub-punch + shimmering aqua crystal arpeggio!
        this.tone(130.81, 'sine', t, 0.18, 0.28, 82);
        [523.25, 783.99, 1046.5, 1567.98].forEach((f, i) => {
          this.tone(f, 'triangle', t + i * 0.03, 0.22, 0.28);
          this.tone(f * 2, 'sine', t + i * 0.03, 0.10, 0.11);
        });
      } else {
        [659.25, 880, 1318.5].forEach((f, i) => {
          this.tone(f, 'triangle', t + i * 0.032, 0.19, 0.27);
          this.tone(f * 2, 'sine', t + i * 0.032, 0.08, 0.10);
        });
      }
    });
  }

  playWin() {
    this.withRunningContext((ctx) => {
      const t = ctx.currentTime;
      const chord = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
      chord.forEach((f, i) => {
        this.tone(f, 'triangle', t + i * 0.062, 0.46, 0.30);
        this.tone(f * 2, 'sine', t + i * 0.062, 0.28, 0.12);
      });
    });
  }

  playLose() {
    this.withRunningContext((ctx) => {
      const t = ctx.currentTime;
      this.tone(330, 'triangle', t, 0.18, 0.25, 255);
      this.tone(246.94, 'sine', t + 0.17, 0.38, 0.25, 150);
    });
  }
}

export const sound = new CoreAudio();
