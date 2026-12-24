// ============================================================================
// 《CORE / BREAK》 — Main Game Controller
// 60 FPS Zero-Reflow HUD · Smooth 1:1 Touch/Mouse/Keyboard · Live Global Board · X Poster
// ============================================================================

import { STAGES, STAGE_BY_ID, WORLD_W, I18N } from './stages.js?v=5';
import { CoreBreakEngine } from './engine.js?v=5';
import { CoreBreakRenderer } from './renderer.js?v=5';
import { sound } from './audio.js?v=1';
import { leaderboard } from './leaderboard.js?v=3';
import { generateCorePoster } from './poster.js?v=1';
import { formatTimeMs, getBeijingDateKey } from './shared-validator.js?v=3';

const $ = (id) => document.getElementById(id);

class CoreBreakApp {
  constructor() {
    this.lang = localStorage.getItem('cb_lang') === 'en' ? 'en' : 'zh';
    this.canvas = $('coreCanvas');
    this.renderer = new CoreBreakRenderer(this.canvas);
    this.currentStage = STAGES[0]; // Default: STAGE 12 (3,379 bricks)

    this.engine = new CoreBreakEngine(this.currentStage, {
      onStageReady: (grid) => this.renderer.initStage(this.currentStage, grid),
      onLaunch: () => this.handleLaunch(),
      onBrickBreak: (row, col, idx, state, cx, cy) => {
        this.renderer.eraseBrick(row, col, state, cx, cy);
        const normY = row / Math.max(1, this.engine.grid.rows - 1);
        sound.playBrick(normY, this.engine.activeBalls);
      },
      onWallHit: (_x, _y, isSteel) => sound.playWall(isSteel),
      onPaddleHit: (x, y) => {
        sound.playPaddle();
        this.renderer.spawnSparks(x, y, '#ffb37d', 4, 80);
      },
      onGateBoost: (x, y) => {
        sound.playGateBoost();
        this.renderer.spawnPulse(x, y, '#eab668', 6, 36, 0.34);
        this.renderer.spawnCallout(x, y - 16, this.t().gateBoost, '#fde047');
      },
      onPowerNode: (kind, x, y, added) => {
        sound.playPowerNode(kind);
        const color = kind === 'double' ? '#38bdf8' : '#fde047';
        const label = kind === 'double' ? `×2 (+${added})` : this.t().splitTag;
        this.renderer.spawnPulse(x, y, color, 8, kind === 'double' ? 68 : 42, 0.42);
        this.renderer.spawnCallout(x, y - 10, label, color);
        this.renderer.triggerShake(kind === 'double' ? 4.2 : 2.2, 0.16);
      },
      onFinish: (summary) => this.handleFinish(summary),
    });

    this.isPointerDown = false;
    this.activePointerId = null;
    this.isPaused = false;
    this.rafId = null;
    this.lastFrameTs = 0;
    this.keysHeld = { left: false, right: false };

    this.lastHudCleared = -1;
    this.lastHudBalls = -1;
    this.lastHudTenth = -1;
    this.restartConfirmUntil = 0;
    this.toastTimer = null;
    this.activeBoardTab = 'daily';

    this.lastSummary = null;
    this.lastSubmitRes = null;
    this.lastSnapshotUrl = null;

    this.bindEvents();
    this.applyLanguage();
    this.syncStageHeader();
    this.syncHud(true);
    this.updateSoundButton();

    this.boot();
  }

  t() {
    return I18N[this.lang];
  }

  boot() {
    leaderboard.flushPendingQueue().catch(() => {});
    leaderboard.startRunSession().then(() => this.refreshLiveTag());
    this.startLoop();
  }

  startLoop() {
    if (this.rafId !== null) return;
    this.lastFrameTs = performance.now();
    this.rafId = requestAnimationFrame((ts) => this.loop(ts));
  }

  stopLoop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  refreshLiveTag() {
    const tag = $('liveStatusTag');
    const c = this.t();
    if (leaderboard.liveConnected) {
      tag.textContent = c.liveTag;
      tag.classList.remove('local');
    } else {
      tag.textContent = c.localTag;
      tag.classList.add('local');
    }
  }

  syncStageHeader() {
    $('hudStageCode').textContent = this.currentStage.code;
    $('hudTotal').textContent = String(this.engine.totalBricks).padStart(4, '0');
  }

  syncHud(force = false) {
    const cleared = this.engine.cleared;
    if (force || cleared !== this.lastHudCleared) {
      this.lastHudCleared = cleared;
      $('hudCleared').textContent = String(cleared).padStart(4, '0');
    }

    const balls = this.engine.activeBalls;
    if (force || balls !== this.lastHudBalls) {
      this.lastHudBalls = balls;
      const el = $('hudBalls');
      el.textContent = String(balls).padStart(3, '0');
      el.classList.toggle('warm', balls >= 10 && balls < 50);
      el.classList.toggle('swarm', balls >= 50);
    }

    const tenth = Math.floor(this.engine.elapsedSec * 10);
    if (force || tenth !== this.lastHudTenth) {
      this.lastHudTenth = tenth;
      $('hudTimer').textContent = formatTimeMs(tenth * 100);
    }
  }

  showToast(text) {
    const el = $('toast');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  handleLaunch() {
    sound.playPaddle();
    $('startOverlay').classList.add('fade-out');
  }

  async handleFinish(summary) {
    if (summary.won) sound.playWin();
    else sound.playLose();

    this.isPointerDown = false;
    this.activePointerId = null;

    // Render crisp final state and snapshot the carved core pattern!
    this.renderer.render(this.engine);
    this.syncHud(true);
    this.lastSnapshotUrl = this.renderer.captureSnapshotDataUrl();
    this.lastSummary = summary;
    this.lastSubmitRes = null;

    this.openResultModal(summary);

    const res = await leaderboard.submitRun(summary);
    this.lastSubmitRes = res;
    this.refreshLiveTag();
    this.updateResultRankUi(res, summary);
  }

  openResultModal(s) {
    const c = this.t();
    $('resTitle').textContent = s.won ? c.stageClearTitle : c.stageFailTitle;
    $('resSub').textContent = `${s.stageCode} · ${s.totalBricks} PIXEL CORE`;
    if (this.lastSnapshotUrl) $('resSnapshotImg').src = this.lastSnapshotUrl;

    $('resClearedVal').textContent = `${String(s.cleared).padStart(4, '0')} / ${s.totalBricks}`;
    $('resTimeVal').textContent = formatTimeMs(s.timeMs);
    $('resBallsVal').textContent = String(s.peakBalls).padStart(3, '0');
    $('resPctVal').textContent = `${s.progressPct.toFixed(1)}%`;

    const claimBox = $('resClaimBox');
    if (s.ranked) {
      claimBox.classList.remove('hidden');
      $('resClaimInput').value = leaderboard.getNickname();
      $('resRankChip').textContent = this.lang === 'zh' ? '核验同步中...' : 'Syncing...';
      $('resClaimHint').textContent = '';
    } else {
      claimBox.classList.add('hidden');
    }

    $('resultModal').classList.remove('hidden');
  }

  updateResultRankUi(res, summary) {
    if (!summary.ranked || !res) return;
    const chip = $('resRankChip');
    const hint = $('resClaimHint');

    if (res.mode === 'live' && res.dailyRank) {
      chip.textContent = this.lang === 'zh' ? `今日第 ${res.dailyRank} 名` : `Today #${res.dailyRank}`;
      if (res.dailyRank === 1) {
        hint.textContent = this.lang === 'zh' ? '👑 你已是当前全服榜一！' : '👑 You hold #1 on the global board!';
      } else if (res.dailyNextTarget) {
        const tgt = res.dailyNextTarget;
        hint.textContent =
          this.lang === 'zh'
            ? `上一名 @${tgt.name}：${tgt.won ? `清零 ${formatTimeMs(tgt.timeMs)}` : `${tgt.cleared} 块`}`
            : `Next @${tgt.name}: ${tgt.won ? `Cleared ${formatTimeMs(tgt.timeMs)}` : `${tgt.cleared} bricks`}`;
      } else {
        hint.textContent = this.lang === 'zh' ? '已实时收录全服速通榜' : 'Synced live globally';
      }
    } else if (res.mode === 'live' && !res.claimed) {
      chip.textContent = this.lang === 'zh' ? '待填昵称上榜' : 'Enter name';
      hint.textContent =
        this.lang === 'zh'
          ? '填完名字立刻收录全服排行榜，和好友拼速通！'
          : 'Enter your handle to rank live against friends!';
    } else {
      chip.textContent = this.t().localTag;
      hint.textContent =
        this.lang === 'zh' ? '离线已暂存，联网后自动同步全服榜' : 'Saved locally · auto-syncs online';
    }
  }

  async handleClaimSubmit() {
    const input = $('resClaimInput');
    const btn = $('resClaimBtn');
    const raw = input.value.trim();
    if (!raw) {
      this.showToast(this.lang === 'zh' ? '先输入你的昵称或 X ID' : 'Enter nickname first');
      input.focus();
      return;
    }

    btn.disabled = true;
    const res = await leaderboard.claimNickname(raw);
    btn.disabled = false;

    if (!res.ok) {
      this.showToast(res.reason || '昵称无效');
      return;
    }

    this.lastSubmitRes = { ...(this.lastSubmitRes || {}), ...res, claimed: true };
    this.refreshLiveTag();
    this.updateResultRankUi(this.lastSubmitRes, this.lastSummary || { ranked: true });
    this.showToast(
      res.mode === 'live'
        ? res.dailyRank
          ? this.lang === 'zh'
            ? `已上榜！今日全服第 ${res.dailyRank} 名`
            : `Ranked #${res.dailyRank} Today!`
          : this.lang === 'zh'
            ? '昵称已实时同步至全服榜！'
            : 'Synced live!'
        : this.lang === 'zh'
          ? '昵称已本机保存，联网后自动同步'
          : 'Saved locally · auto-syncs online'
    );
  }

  buildXShareText() {
    const s = this.lastSummary || this.engine.getRunSummary();
    const timeStr = formatTimeMs(s.timeMs);
    const rank = this.lastSubmitRes?.dailyRank;
    const url = window.location.origin + window.location.pathname;

    if (this.lang === 'en') {
      const rankLine = rank ? `🏆 Ranked #${rank} globally today!\n` : '';
      const hook = s.won
        ? `⚡ CORE / BREAK (${s.stageCode}): Shattered all ${s.totalBricks} bricks in ${timeStr} (Peak ${s.peakBalls} balls)!`
        : `💥 CORE / BREAK (${s.stageCode}): Swarmed ${s.peakBalls} balls & cleared ${s.cleared}/${s.totalBricks} (${s.progressPct}%)!`;
      return `${hook}\n${rankLine}Insanely satisfying circular breakout — play instant 👉 ${url}\n#CoreBreak #IndieGame`;
    }

    const rankLine = rank ? `🏆 今日实时全服第 ${rank} 名！\n` : '';
    const hook = s.won
      ? `⚡ 《CORE / BREAK》${s.stageCode}：用时 ${timeStr} 清零全部 ${s.totalBricks} 块微粒核心（峰值 ${s.peakBalls} 颗球满屏狂拆）！`
      : `💥 《CORE / BREAK》${s.stageCode}：飙出 ${s.peakBalls} 颗弹球狂拆，打穿了 ${s.cleared}/${s.totalBricks} 块（${s.progressPct}%）！`;
    return `${hook}\n${rankLine}60帧超解压环形打砖块，点开即玩、无广告 👉 ${url}\n#CoreBreak #解压小游戏`;
  }

  async handleShareX() {
    const s = this.lastSummary || this.engine.getRunSummary();
    const text = this.buildXShareText();
    const posterUrl = await generateCorePoster({
      lang: this.lang,
      nickname: leaderboard.getNickname() || $('resClaimInput').value.trim(),
      stageCode: s.stageCode,
      won: s.won,
      cleared: s.cleared,
      totalBricks: s.totalBricks,
      timeMs: s.timeMs,
      peakBalls: s.peakBalls,
      rank: this.lastSubmitRes?.dailyRank || null,
      dateKey: getBeijingDateKey(),
      snapshotDataUrl: this.lastSnapshotUrl,
    });

    try {
      const a = document.createElement('a');
      a.href = posterUrl;
      a.download = `core-break-${s.cleared}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {}

    this.showToast(this.t().posterSavedToast);
    window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  }

  async handleCopyX() {
    const text = this.buildXShareText();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    this.showToast(this.t().copiedToast);
  }

  // Stage Selector Drawer
  openStagesModal() {
    this.isPaused = true;
    const c = this.t();
    const list = $('stageList');
    list.innerHTML = '';

    for (const st of STAGES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `stage-item${st.id === this.currentStage.id ? ' active' : ''}`;
      btn.innerHTML = `
        <div>
          <div class="stage-item-code">${st.code}</div>
          <div class="stage-item-name">${this.lang === 'zh' ? st.nameZh : st.nameEn}</div>
        </div>
        <span class="stage-item-badge${st.ranked ? ' ranked' : ''}">${st.ranked ? c.rankedTag : c.unrankedTag}</span>
      `;
      btn.addEventListener('click', () => {
        this.selectStage(st.id);
        this.closeStagesModal();
      });
      list.appendChild(btn);
    }

    $('stageModal').classList.remove('hidden');
  }

  closeStagesModal() {
    $('stageModal').classList.add('hidden');
    this.isPaused = false;
    this.lastFrameTs = performance.now();
  }

  selectStage(stageId) {
    const st = STAGE_BY_ID[stageId] || STAGES[0];
    this.currentStage = st;
    this.restartStage();
  }

  // Live Global Leaderboard Modal
  async openLeaderboard(tab = 'daily') {
    this.isPaused = true;
    this.activeBoardTab = tab;
    $('boardModal').classList.remove('hidden');
    $('boardRenameBar').classList.add('hidden');
    this.highlightBoardTab(tab);
    await this.loadBoardTab(tab);
  }

  closeLeaderboard() {
    $('boardModal').classList.add('hidden');
    this.isPaused = false;
    this.lastFrameTs = performance.now();
  }

  highlightBoardTab(tab) {
    document.querySelectorAll('.board-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tab);
    });
  }

  async loadBoardTab(tab) {
    const listEl = $('boardList');
    const c = this.t();
    listEl.innerHTML = `<div class="board-empty">${
      this.lang === 'zh' ? '同步全服数据中...' : 'Loading live ranks...'
    }</div>`;

    const data = await leaderboard.fetchBoard(tab);
    this.refreshLiveTag();

    const modeBadge = data.mode === 'live' ? c.liveTag : c.localTag;
    const shortDate = String(data.dateKey || '').slice(5);
    $('boardMeta').textContent =
      this.lang === 'zh'
        ? `${modeBadge} · ${shortDate} · ${data.totalRuns || 0} 局 · 清零 ${data.totalClears || 0}`
        : `${modeBadge} · ${shortDate} · ${data.totalRuns || 0} runs · ${data.totalClears || 0} clears`;

    const meStrip = $('boardMeStrip');
    if (data.me && data.me.claimed && data.me.rank && tab !== 'local') {
      meStrip.classList.remove('hidden');
      $('boardMeRank').textContent =
        this.lang === 'zh'
          ? `第 ${data.me.rank} 名 · @${data.me.nickname}`
          : `#${data.me.rank} · @${data.me.nickname}`;
      $('boardMeGap').textContent = data.me.won
        ? `★ 100% CLEARED · ${formatTimeMs(data.me.timeMs)}`
        : `${data.me.cleared} / 3379 · PEAK ${String(data.me.peakBalls).padStart(3, '0')} BALLS`;
    } else if (leaderboard.getNickname() && tab !== 'local') {
      meStrip.classList.remove('hidden');
      $('boardMeRank').textContent = `@${leaderboard.getNickname()}`;
      $('boardMeGap').textContent =
        this.lang === 'zh' ? '完成 STAGE 12 即可入榜' : 'Finish Stage 12 to enter ranks';
    } else {
      meStrip.classList.add('hidden');
    }

    if (!data.rows || data.rows.length === 0) {
      listEl.innerHTML = `<div class="board-empty">${tab === 'speed' ? c.noSpeedYet : c.noRowsYet}</div>`;
      return;
    }

    listEl.innerHTML = '';
    data.rows.forEach((row) => {
      const el = document.createElement('div');
      el.className = `board-row${row.isMe ? ' is-me' : ''}`;
      const rankClass = row.rank <= 3 ? ` top-${row.rank}` : '';
      const rankTxt = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `#${row.rank}`;
      const pct = ((Number(row.cleared || 0) / 3379) * 100).toFixed(1);
      const sub = row.won
        ? `★ 100% CLEAR · PEAK ${String(row.peakBalls || 1).padStart(3, '0')} BALLS`
        : `${pct}% · PEAK ${String(row.peakBalls || 1).padStart(3, '0')} BALLS · ${formatTimeMs(row.timeMs)}`;

      el.innerHTML = `
        <div class="rank-num${rankClass}">${rankTxt}</div>
        <div class="row-main">
          <div class="row-name">${this.escapeHtml(row.name)}${row.isMe ? ' (我)' : ''}</div>
          <div class="row-sub">${this.escapeHtml(sub)}</div>
        </div>
        <div class="row-right">
          <strong>${row.won ? formatTimeMs(row.timeMs) : `${row.cleared}`}</strong>
          <span>${row.won ? 'CLEAR' : '/ 3379'}</span>
        </div>
      `;
      listEl.appendChild(el);
    });
  }

  escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  requestRestart() {
    const now = Date.now();
    if (!this.engine.finished && this.engine.cleared >= 300 && now > this.restartConfirmUntil) {
      this.restartConfirmUntil = now + 2600;
      this.showToast(
        this.lang === 'zh'
          ? `再点一次重开（已拆 ${this.engine.cleared} 块）`
          : `Tap again to reset (${this.engine.cleared} cleared)`
      );
      return;
    }
    this.restartConfirmUntil = 0;
    this.restartStage();
  }

  restartStage() {
    $('resultModal').classList.add('hidden');
    $('stageModal').classList.add('hidden');
    $('boardModal').classList.add('hidden');
    $('startOverlay').classList.remove('fade-out');
    this.isPaused = false;
    this.engine.loadStage(this.currentStage);
    this.syncStageHeader();
    this.syncHud(true);
    leaderboard.startRunSession().then(() => this.refreshLiveTag());
  }

  clientXToWorldX(clientX) {
    const rect = this.canvas.getBoundingClientRect();
    return ((clientX - rect.left) / Math.max(1, rect.width)) * WORLD_W;
  }

  bindEvents() {
    $('btnStartCore').addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.engine.finished || this.isPaused) return;
      sound.ensureContext();
      this.engine.launch();
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.engine.finished || this.isPaused) return;
      sound.ensureContext();
      this.isPointerDown = true;
      this.activePointerId = e.pointerId;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {}
      this.engine.setPaddleX(this.clientXToWorldX(e.clientX));
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.engine.finished || this.isPaused) return;
      if (this.isPointerDown || e.pointerType === 'mouse') {
        this.engine.setPaddleX(this.clientXToWorldX(e.clientX));
      }
    });

    const onPointerUp = (e) => {
      if (!this.isPointerDown) return;
      if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
      this.isPointerDown = false;
      this.activePointerId = null;
      if (!this.engine.launched && !this.engine.finished && !this.isPaused) {
        this.engine.launch();
      }
    };

    this.canvas.addEventListener('pointerup', onPointerUp);
    this.canvas.addEventListener('pointercancel', () => {
      this.isPointerDown = false;
      this.activePointerId = null;
    });

    window.addEventListener('keydown', (e) => {
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (e.key === 'Escape') {
        if (!$('boardModal').classList.contains('hidden')) this.closeLeaderboard();
        if (!$('stageModal').classList.contains('hidden')) this.closeStagesModal();
        return;
      }
      if (this.isPaused || this.engine.finished) return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keysHeld.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keysHeld.right = true;
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'Enter') {
        e.preventDefault();
        sound.ensureContext();
        this.engine.launch();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keysHeld.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keysHeld.right = false;
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.isPointerDown = false;
        this.activePointerId = null;
        this.stopLoop();
      } else {
        this.startLoop();
      }
    });

    $('btnStageHeader').addEventListener('click', () => this.openStagesModal());
    $('btnStages').addEventListener('click', () => this.openStagesModal());
    $('btnCloseStages').addEventListener('click', () => this.closeStagesModal());
    $('stageModal').addEventListener('click', (e) => {
      if (e.target === $('stageModal')) this.closeStagesModal();
    });

    $('btnLeaderboard').addEventListener('click', () => this.openLeaderboard('daily'));
    $('btnRestart').addEventListener('click', () => this.requestRestart());
    $('btnSound').addEventListener('click', () => {
      sound.toggleMute();
      this.updateSoundButton();
    });
    $('btnLang').addEventListener('click', () => {
      this.lang = this.lang === 'zh' ? 'en' : 'zh';
      localStorage.setItem('cb_lang', this.lang);
      this.applyLanguage();
    });

    $('resClaimBtn').addEventListener('click', () => this.handleClaimSubmit());
    $('resClaimInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.handleClaimSubmit();
    });
    $('btnShareX').addEventListener('click', () => this.handleShareX());
    $('btnCopyX').addEventListener('click', () => this.handleCopyX());
    $('btnPlayAgain').addEventListener('click', () => this.restartStage());
    $('btnResBoard').addEventListener('click', () => {
      $('resultModal').classList.add('hidden');
      this.openLeaderboard('daily');
    });

    $('btnCloseBoard').addEventListener('click', () => this.closeLeaderboard());
    $('boardModal').addEventListener('click', (e) => {
      if (e.target === $('boardModal')) this.closeLeaderboard();
    });
    document.querySelectorAll('.board-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeBoardTab = btn.dataset.tab;
        this.highlightBoardTab(this.activeBoardTab);
        this.loadBoardTab(this.activeBoardTab);
      });
    });

    $('btnBoardRename').addEventListener('click', () => {
      const bar = $('boardRenameBar');
      bar.classList.toggle('hidden');
      if (!bar.classList.contains('hidden')) {
        $('boardRenameInput').value = leaderboard.getNickname();
        $('boardRenameInput').focus();
      }
    });

    $('boardRenameSave').addEventListener('click', async () => {
      const raw = $('boardRenameInput').value.trim();
      const res = await leaderboard.claimNickname(raw);
      if (!res.ok) {
        this.showToast(res.reason || '昵称无效');
        return;
      }
      $('boardRenameBar').classList.add('hidden');
      this.showToast(this.lang === 'zh' ? '改名成功，历史战绩已保留！' : 'Renamed! Personal best kept.');
      this.loadBoardTab(this.activeBoardTab);
    });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => this.renderer.resize(), 100);
    });
  }

  updateSoundButton() {
    $('btnSound').textContent = sound.muted ? '🔇' : '🔊';
  }

  applyLanguage() {
    const c = this.t();
    $('txtStartCore').textContent = c.startBtn;
    $('txtStagesBtn').textContent = c.stagesBtn;
    $('txtRankBtn').textContent = c.rankBtn;
    $('btnLang').textContent = this.lang === 'zh' ? 'EN' : '中';
    $('launchHint').textContent = c.launchHint;
    $('stageModalTitle').textContent = c.stageDrawerTitle;
    $('lblStatCleared').textContent = c.statCleared;
    $('lblStatTime').textContent = c.statTime;
    $('lblStatPeakBalls').textContent = c.statPeakBalls;
    $('lblStatProgress').textContent = c.statProgress;
    $('lblClaimTitle').textContent = c.claimTitle;
    $('resClaimInput').placeholder = c.claimPlaceholder;
    $('resClaimBtn').textContent = c.claimBtn;
    $('btnShareX').textContent = c.shareX;
    $('btnCopyX').textContent = c.copyX;
    $('btnPlayAgain').textContent = c.playAgain;
    $('btnResBoard').textContent = c.viewBoard;
    $('boardTitle').textContent = c.boardTitle;
    $('tabDaily').textContent = c.tabDaily;
    $('tabAll').textContent = c.tabAll;
    $('tabSpeed').textContent = c.tabSpeed;
    $('tabLocal').textContent = c.tabLocal;
    $('btnBoardRename').textContent = c.editName;
    this.refreshLiveTag();
  }

  loop(ts) {
    const dt = Math.min(0.04, Math.max(0.001, (ts - this.lastFrameTs) / 1000));
    this.lastFrameTs = ts;

    if (!this.isPaused) {
      if (!this.engine.finished) {
        const keySpd = 490;
        if (this.keysHeld.left) this.engine.setPaddleX(this.engine.paddleX - keySpd * dt);
        if (this.keysHeld.right) this.engine.setPaddleX(this.engine.paddleX + keySpd * dt);
      }
      this.engine.step(dt);
      this.renderer.updateFx(dt);
      this.renderer.render(this.engine);
      this.syncHud(false);
    }

    this.rafId = requestAnimationFrame((nextTs) => this.loop(nextTs));
  }
}

new CoreBreakApp();
