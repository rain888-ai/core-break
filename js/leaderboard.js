// ============================================================================
// 《CORE / BREAK》 — Live Global Leaderboard Client
// Tabs: Today / All-Time / Speedrun Clears / Local · Play-First Claim-Later · Offline Queue
// ============================================================================

import {
  getBeijingDateKey,
  sanitizeNickname,
  computeCoreScore,
} from './shared-validator.js?v=1';

const LS_CLIENT_ID = 'cb_client_id_v1';
const LS_NICKNAME = 'cb_nickname_v1';
const LS_LOCAL_RUNS = 'cb_local_runs_v1';
const LS_PENDING_QUEUE = 'cb_pending_queue_v1';
const LS_CACHE_PREFIX = 'cb_board_cache_v1_';

function getApiBase() {
  if (typeof window !== 'undefined' && typeof window.CORE_BREAK_API_BASE === 'string') {
    return window.CORE_BREAK_API_BASE.replace(/\/+$/, '');
  }
  return '';
}

function generateClientId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
  }
  return 'cb_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 4500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: ctrl.signal });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) throw new Error(data?.reason || `HTTP_${res.status}`);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export class CoreLeaderboardClient {
  constructor() {
    this.clientId = this.loadOrCreateClientId();
    this.nickname = localStorage.getItem(LS_NICKNAME) || '';
    this.activeSession = null;
    this.liveConnected = false;
  }

  loadOrCreateClientId() {
    let id = localStorage.getItem(LS_CLIENT_ID);
    if (!id || id.length < 8) {
      id = generateClientId();
      localStorage.setItem(LS_CLIENT_ID, id);
    }
    return id;
  }

  getNickname() {
    return this.nickname;
  }

  getLocalRuns() {
    try {
      const arr = JSON.parse(localStorage.getItem(LS_LOCAL_RUNS) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  saveLocalRun(summary) {
    const score = computeCoreScore(summary);
    const list = this.getLocalRuns();
    list.unshift({
      ...summary,
      score,
      nickname: this.nickname || 'PLAYER',
      dateKey: getBeijingDateKey(),
      ts: Date.now(),
    });
    localStorage.setItem(LS_LOCAL_RUNS, JSON.stringify(list.slice(0, 30)));
  }

  enqueuePending(payload) {
    try {
      const q = JSON.parse(localStorage.getItem(LS_PENDING_QUEUE) || '[]');
      q.push(payload);
      localStorage.setItem(LS_PENDING_QUEUE, JSON.stringify(q.slice(-10)));
    } catch {}
  }

  async flushPendingQueue() {
    let q = [];
    try {
      q = JSON.parse(localStorage.getItem(LS_PENDING_QUEUE) || '[]');
    } catch {
      return;
    }
    if (!Array.isArray(q) || q.length === 0) return;

    const remaining = [];
    for (const item of q) {
      try {
        await fetchJsonWithTimeout(`${getApiBase()}/api/run/submit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...item, nickname: this.nickname || item.nickname || '' }),
        });
        this.liveConnected = true;
      } catch {
        remaining.push(item);
      }
    }
    localStorage.setItem(LS_PENDING_QUEUE, JSON.stringify(remaining));
  }

  async startRunSession() {
    this.activeSession = { startedAtClient: Date.now(), runId: null, runToken: null };
    try {
      const data = await fetchJsonWithTimeout(
        `${getApiBase()}/api/run/start`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientId: this.clientId }),
        },
        3200
      );
      if (data.ok) {
        this.liveConnected = true;
        this.activeSession = {
          runId: data.runId,
          runToken: data.runToken,
          startedAtClient: Date.now(),
        };
      }
    } catch {
      this.liveConnected = false;
    }
  }

  async submitRun(summary) {
    this.saveLocalRun(summary);
    if (!summary.ranked) {
      return { mode: this.liveConnected ? 'live' : 'local', ok: true, unranked: true };
    }

    const payload = {
      clientId: this.clientId,
      nickname: this.nickname || '',
      runId: this.activeSession?.runId || null,
      runToken: this.activeSession?.runToken || null,
      startedAtClient: this.activeSession?.startedAtClient || Date.now() - summary.timeMs,
      ...summary,
    };
    this.activeSession = null;

    try {
      const res = await fetchJsonWithTimeout(
        `${getApiBase()}/api/run/submit`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        4500
      );
      this.liveConnected = true;
      this.flushPendingQueue().catch(() => {});
      return { mode: 'live', ...res };
    } catch {
      this.liveConnected = false;
      this.enqueuePending(payload);
      return {
        mode: 'local',
        ok: true,
        claimed: Boolean(this.nickname),
        nickname: this.nickname,
        dailyRank: null,
        allRank: null,
      };
    }
  }

  async claimNickname(rawName) {
    const clean = sanitizeNickname(rawName);
    if (!clean) return { ok: false, reason: '请输入 1-14 位有效昵称' };

    this.nickname = clean;
    localStorage.setItem(LS_NICKNAME, clean);

    const runs = this.getLocalRuns();
    if (runs.length > 0) {
      runs[0].nickname = clean;
      localStorage.setItem(LS_LOCAL_RUNS, JSON.stringify(runs));
    }

    await this.flushPendingQueue().catch(() => {});

    try {
      const res = await fetchJsonWithTimeout(
        `${getApiBase()}/api/profile`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientId: this.clientId, nickname: clean }),
        },
        4500
      );
      this.liveConnected = true;
      return { mode: 'live', ...res };
    } catch {
      this.liveConnected = false;
      return { mode: 'local', ok: true, nickname: clean, dailyRank: null, allRank: null };
    }
  }

  async fetchBoard(tab = 'daily') {
    if (tab === 'local') {
      const runs = this.getLocalRuns()
        .filter((r) => r.stageId === 'stage-12')
        .slice()
        .sort((a, b) => (b.score || 0) - (a.score || 0))
        .map((r, i) => ({
          rank: i + 1,
          name: r.nickname || this.nickname || 'PLAYER',
          score: r.score || 0,
          won: Boolean(r.won),
          cleared: Number(r.cleared || 0),
          timeMs: Number(r.timeMs || 1000),
          peakBalls: Number(r.peakBalls || 1),
          isMe: true,
        }));
      return {
        mode: 'local',
        tab: 'local',
        dateKey: getBeijingDateKey(),
        totalRuns: runs.length,
        totalClears: runs.filter((r) => r.won).length,
        rows: runs,
        me: null,
      };
    }

    const cacheKey = `${LS_CACHE_PREFIX}${tab}`;
    try {
      const qs = new URLSearchParams({ tab, clientId: this.clientId });
      const data = await fetchJsonWithTimeout(`${getApiBase()}/api/leaderboard?${qs}`, {}, 4500);
      this.liveConnected = true;
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data }));
      } catch {}
      return { mode: 'live', ...data };
    } catch {
      this.liveConnected = false;
      try {
        const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
        if (cached?.data && Date.now() - cached.ts < 3600_000) {
          return { mode: 'cached', ...cached.data };
        }
      } catch {}
      const localFallback = await this.fetchBoard('local');
      const filteredRows =
        tab === 'speed'
          ? localFallback.rows.filter((r) => r.won).map((r, i) => ({ ...r, rank: i + 1 }))
          : localFallback.rows;
      return { ...localFallback, rows: filteredRows, tab, mode: 'local' };
    }
  }
}

export const leaderboard = new CoreLeaderboardClient();
