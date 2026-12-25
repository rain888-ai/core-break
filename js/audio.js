// ============================================================================
// 《CORE / BREAK》 — Instant-On Self-Healing Audio Engine (v13)
// 1. Attempts zero-touch autoplay immediately on page open (Desktop & permissive WebViews)
// 2. On iOS Safari / X SFSafariViewController (where Apple blocks 0-touch autoplay):
//    ignites on the VERY FIRST millisecond of touchstart/pointerdown (before ball release!)
// 3. Bit-exact 0.5s looping silent PCM WAV keeps iOS AVAudioSession in Media Playback mode
//    so Web Audio plays loud & clear EVEN WHEN the iPhone side Ring/Silent switch is ON!
// 4. Zombie AudioContext clock watchdog auto-rebuilds stuck WebKit contexts cleanly
// 5. Continuous two-tier BGM: calm ambient pulse in lobby/aim -> energetic swarm pulse in play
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

// Minimalist warm sci-fi pulse progression (C2 -> A1 -> F1 -> G1)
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

// Build a bit-exact digital-silence 0.5s 8kHz mono 16-bit PCM WAV Blob URL in memory.
// Looping this silent HTMLAudioElement holds iOS AVAudioSessionCategoryPlayback open so
// Web Audio SFX & BGM play out loud even if the physical iPhone Silent Switch is turned ON!
function createSilentKeepAliveUrl() {
  try {
    const sampleRate = 8000;
    const numSamples = 4000; // 0.5s
    const dataSize = numSamples * 2; // 16-bit mono PCM (all zeros = pure silence)
    const buf = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buf);
    const writeStr = (off, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
    };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true);  // Linear PCM
    view.setUint16(22, 1, true);  // 1 channel (mono)
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);
    // Remaining bytes are already zero-initialized (bit-exact 0x0000 silence)
    const blob = new Blob([buf], { type: 'audio/wav' });
    return URL.createObjectURL(blob);
  } catch {
    return 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
  }
}

class CoreAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.filter = null;
    this.compressor = null;
    this.keepAliveEl = null;
    this.keepAliveUrl = null;
    this.unlocked = false;
    this.hasPlayedWelcome = false;
    this.muted = localStorage.getItem('cb_muted') === '1';
    this.pageHidden = typeof document !== 'undefined' ? Boolean(document.hidden) : false;

    // Watchdog to detect iOS WebKit "zombie" AudioContext (state='running' yet currentTime frozen)
    this.lastObservedAudioTime = -1;
    this.lastObservedWallMs = 0;
    this.needsRebuild = false;

    this.lastBrickMs = 0;
    this.lastWallMs = 0;
    this.noteCursor = 0;
    this.onStateChangeCb = null;

    // Continuous BGM engine: 'idle' (soft ambient groove on entry) vs 'play' (active swarm rhythm)
    this.bgmRunning = false;
    this.bgmMode = 'idle';
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.swarmIntensity = 0;

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this.pageHidden = Boolean(document.hidden);
        if (this.pageHidden) {
          this.pauseKeepAlive();
          if (this.ctx) this.ctx.suspend().catch(() => {});
        } else if (!this.muted) {
          this.startKeepAlive();
          if (this.ctx) this.resumeOrScheduleRebuild();
        }
        this.emitStateChange();
      });

      window.addEventListener('pageshow', () => {
        this.pageHidden = Boolean(document.hidden);
        if (!this.muted && !this.pageHidden) {
          this.startKeepAlive();
          if (this.ctx) this.resumeOrScheduleRebuild();
        }
      });

      window.addEventListener('focus', () => {
        this.pageHidden = Boolean(document.hidden);
        if (!this.muted && !this.pageHidden && this.ctx) {
          this.resumeOrScheduleRebuild();
        }
      });

      // Ignite audio on the VERY FIRST touch/pointer/click/key anywhere on the page
      const onGesture = (e) => {
        const isRelease =
          e.type === 'touchend' || e.type === 'pointerup' || e.type === 'click' || e.type === 'keydown';
        const wasLocked = this.getStatus().locked;
        this.unlock(isRelease);
        // Play a soft subtle crystalline ignition tone on the very first unlock so entry feels alive!
        if (wasLocked && !this.hasPlayedWelcome && !this.muted) {
          this.playSoftEntryChime();
        }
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

  // Keep iOS / X SFSafariViewController in Playback audio session so silent switch doesn't mute Web Audio
  startKeepAlive() {
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession) {
        navigator.audioSession.type = 'playback';
      }
    } catch {}

    if (this.muted || this.pageHidden) return;
    try {
      if (!this.keepAliveEl) {
        if (!this.keepAliveUrl) this.keepAliveUrl = createSilentKeepAliveUrl();
        const el = new Audio();
        el.src = this.keepAliveUrl;
        el.loop = true;
        el.preload = 'auto';
        el.muted = false;
        el.playsInline = true;
        el.setAttribute('playsinline', '');
        el.setAttribute('webkit-playsinline', '');
        this.keepAliveEl = el;
      }
      if (this.keepAliveEl.paused) {
        const p = this.keepAliveEl.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch {}
  }

  pauseKeepAlive() {
    if (this.keepAliveEl && !this.keepAliveEl.paused) {
      try {
        this.keepAliveEl.pause();
      } catch {}
    }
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

    // Set playback audio session BEFORE instantiating AudioContext (required on iOS 17+ Safari!)
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession) {
        navigator.audioSession.type = 'playback';
      }
    } catch {}

    let ctx;
    try {
      ctx = new AC({ latencyHint: 'interactive' });
    } catch {
      ctx = new AC();
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 7500;
    filter.Q.value = 0.5;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -11;
    compressor.knee.value = 20;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.12;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.96;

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

  // Called immediately at page load (boot) — starts BGM automatically wherever browser permits,
  // and arms the engine so the very first thumb touch on iOS ignites sound in <10ms!
  tryAutoStartOnEntry() {
    this.bgmRunning = true;
    this.bgmMode = 'idle';
    if (this.muted || this.pageHidden) {
      this.emitStateChange();
      return;
    }

    this.startKeepAlive();
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === 'running') {
      this.unlocked = true;
      this.scheduleBgmTick(true);
      this.emitStateChange();
      return;
    }

    // Attempt immediate autoplay resume (succeeds automatically on Desktop Chrome/Edge/Android with MEI)
    ctx
      .resume()
      .then(() => {
        if (this.ctx === ctx && ctx.state === 'running') {
          this.unlocked = true;
          this.needsRebuild = false;
          this.lastObservedAudioTime = ctx.currentTime;
          this.lastObservedWallMs = performance.now();
          this.scheduleBgmTick(true);
        }
        this.emitStateChange();
      })
      .catch(() => {
        this.emitStateChange();
      });

    // Keep scheduler armed so the instant state flips to 'running' on first touch, BGM plays!
    this.scheduleBgmTick(false);
  }

  // Must be called synchronously inside user gesture handlers
  unlock(isTrustedRelease = false) {
    if (this.pageHidden) return this.ctx;

    if (!this.muted) this.startKeepAlive();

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
            if (this.bgmRunning) this.scheduleBgmTick(true);
          }
          this.emitStateChange();
        })
        .catch(() => {});
    }

    // Play a 1-sample silent Web Audio buffer synchronously in the gesture to wake iOS hardware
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
          if (this.bgmRunning) this.scheduleBgmTick(true);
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
      this.startKeepAlive();
      this.unlock(true);
      if (this.master && this.ctx) {
        this.master.gain.cancelScheduledValues(this.ctx.currentTime);
        this.master.gain.setTargetAtTime(0.96, this.ctx.currentTime, 0.015);
      }
      this.playPaddle();
      this.bgmRunning = true;
      this.scheduleBgmTick(true);
    } else {
      this.pauseKeepAlive();
      if (this.master && this.ctx) {
        this.master.gain.cancelScheduledValues(this.ctx.currentTime);
        this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015);
      }
    }

    this.emitStateChange();
    return this.muted;
  }

  setSwarmIntensity(balls) {
    this.swarmIntensity = Math.max(0, Math.min(1, (balls - 1) / 60));
  }

  setBgmMode(mode) {
    this.bgmMode = mode === 'play' ? 'play' : 'idle';
    if (!this.bgmRunning) {
      this.bgmRunning = true;
      this.scheduleBgmTick(true);
    }
  }

  startBgm() {
    this.unlock(true);
    this.bgmMode = 'play';
    this.bgmRunning = true;
    this.scheduleBgmTick(true);
  }

  // Smoothly return to calm lobby ambient instead of harsh dead silence between runs
  setAmbientIdle() {
    this.bgmMode = 'idle';
    this.swarmIntensity = 0;
    if (!this.bgmRunning) {
      this.bgmRunning = true;
      this.scheduleBgmTick(false);
    }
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
      const baseMs = this.bgmMode === 'play' ? 205 - this.swarmIntensity * 34 : 260;
      this.bgmTimer = setTimeout(fireStep, Math.round(baseMs));
    };

    const delay = immediate ? 20 : this.bgmMode === 'play' ? 190 : 240;
    this.bgmTimer = setTimeout(fireStep, delay);
  }

  playBgmStep(step) {
    const t = this.ctx.currentTime;
    const isPlay = this.bgmMode === 'play';
    const bMidi = BGM_BASS_MIDI[step];
    if (bMidi) {
      // Calm atmospheric bass in idle, punchy driving bass in active play
      if (isPlay || step % 4 === 0) {
        const f = midiToHz(bMidi);
        this.tone(f, 'triangle', t, isPlay ? 0.17 : 0.24, isPlay ? 0.12 : 0.085);
        this.tone(f * 2, 'sine', t, 0.10, isPlay ? 0.05 : 0.032);
      }
    }

    const aMidi = BGM_ARP_MIDI[step];
    if (aMidi && (step % 4 === 0 || (isPlay && this.swarmIntensity > 0.14))) {
      const f = midiToHz(aMidi);
      const g = isPlay ? 0.052 + this.swarmIntensity * 0.025 : 0.045;
      this.tone(f, 'sine', t, isPlay ? 0.12 : 0.18, g);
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

  // Subtle crystalline 2-note ignition chime on very first screen touch
  playSoftEntryChime() {
    this.withRunningContext((ctx) => {
      if (this.hasPlayedWelcome) return;
      this.hasPlayedWelcome = true;
      const t = ctx.currentTime;
      this.tone(523.25, 'sine', t, 0.14, 0.14);
      this.tone(783.99, 'triangle', t + 0.045, 0.22, 0.13);
    });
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
