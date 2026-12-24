// ============================================================================
// 《CORE / BREAK》 — Shared Anti-Tamper Validator, Authoritative Scoring & Formatters
// Ranked Stage: STAGE 12 (3,379 bricks) · 100% Speedrun Clears always outrank partials
// ============================================================================

export const STAGE12_TOTAL_BRICKS = 3379;
export const MAX_BALL_CAP = 260;

export function getBeijingDateKey(nowMs = Date.now()) {
  const bj = new Date(nowMs + 8 * 3600 * 1000);
  const y = bj.getUTCFullYear();
  const m = String(bj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(bj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatTimeMs(ms) {
  const safe = Math.max(0, Math.floor(Number(ms) || 0));
  const totalTenths = Math.floor(safe / 100);
  const tenths = totalTenths % 10;
  const totalSec = Math.floor(totalTenths / 10);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60);
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${tenths}`;
}

export function isValidClientId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(id);
}

export function sanitizeNickname(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/^@+/, '')
    .replace(/\s+/g, ' ')
    .replace(/[^\u4e00-\u9fa5\u3040-\u30ffA-Za-z0-9 ._·-]/g, '')
    .trim()
    .slice(0, 14);
}

export async function signRunToken(runId, clientId, startedAt, secret) {
  const data = new TextEncoder().encode(
    `${runId}:${clientId}:${startedAt}:${secret || 'core-break-live-v1'}`
  );
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// Authoritative composite leaderboard score:
// - 100% clears (3,379/3,379) ALWAYS outrank partial runs (>= 1,000,000), faster time wins!
// - Partial runs ranked strictly by bricks cleared (tie-break by peakBalls)
export function computeCoreScore({ won, cleared, timeMs, peakBalls }) {
  const c = Math.max(0, Math.min(STAGE12_TOTAL_BRICKS, Math.floor(Number(cleared) || 0)));
  const ms = Math.max(500, Math.min(3_600_000, Math.floor(Number(timeMs) || 1000)));
  const pb = Math.max(1, Math.min(MAX_BALL_CAP, Math.floor(Number(peakBalls) || 1)));

  if (won && c >= STAGE12_TOTAL_BRICKS) {
    return 1_000_000 + Math.max(1, 600_000 - Math.min(599_999, Math.floor(ms / 10)));
  }
  return c * 250 + Math.min(249, pb);
}

export function verifyCoreRunPlausibility(payload, sessionRow, nowMs = Date.now()) {
  const stageId = String(payload.stageId || 'stage-12');
  const cleared = Math.floor(Number(payload.cleared) || 0);
  const totalBricks = Math.floor(Number(payload.totalBricks) || STAGE12_TOTAL_BRICKS);
  const timeMs = Math.floor(Number(payload.timeMs) || 0);
  const peakBalls = Math.floor(Number(payload.peakBalls) || 1);
  const gateEntries = Math.floor(Number(payload.gateEntries) || 0);
  const paddleHits = Math.floor(Number(payload.paddleHits) || 0);
  const won = Boolean(payload.won);

  if (stageId !== 'stage-12' || totalBricks !== STAGE12_TOTAL_BRICKS) {
    return { ok: false, reason: '仅 STAGE 12 (3,379 块主核心) 计入全服主榜' };
  }
  if (cleared < 0 || cleared > STAGE12_TOTAL_BRICKS) {
    return { ok: false, reason: '清除砖块数量异常' };
  }
  if (won && cleared !== STAGE12_TOTAL_BRICKS) {
    return { ok: false, reason: '通关砖块数核验未通过' };
  }
  if (timeMs < 500 || timeMs > 3_600_000) {
    return { ok: false, reason: '对局耗时异常' };
  }
  if (peakBalls < 1 || peakBalls > MAX_BALL_CAP) {
    return { ok: false, reason: '峰值球数超出物理上限' };
  }
  // Even with maximum 260-ball swarm, clearing all 3,379 bricks physically takes >= 10s
  if (won && timeMs < 10_000) {
    return { ok: false, reason: '清零耗时超出物理极限' };
  }
  if (sessionRow) {
    const wallMs = Math.max(1000, nowMs - sessionRow.started_at + 12_000);
    if (timeMs > wallMs + 30_000) {
      return { ok: false, reason: '对局时钟核验未通过' };
    }
  }
  if (Array.isArray(payload.checkpoints) && payload.checkpoints.length > 0) {
    let prevC = -1;
    for (const cp of payload.checkpoints.slice(0, 64)) {
      const c = Number(cp.c) || 0;
      if (c < prevC || c > STAGE12_TOTAL_BRICKS) {
        return { ok: false, reason: '分段清除轨迹异常' };
      }
      prevC = c;
    }
    if (prevC > cleared + 16) {
      return { ok: false, reason: '分段终点数据不一致' };
    }
  }

  const score = computeCoreScore({ won, cleared, timeMs, peakBalls });
  return {
    ok: true,
    clean: {
      stageId,
      won,
      cleared,
      totalBricks: STAGE12_TOTAL_BRICKS,
      timeMs,
      peakBalls,
      gateEntries: Math.max(0, Math.min(5000, gateEntries)),
      paddleHits: Math.max(0, Math.min(5000, paddleHits)),
      score,
    },
  };
}

export function assignTiedRanks(rows) {
  let prevScore = null;
  let currentRank = 0;
  return rows.map((row, idx) => {
    if (prevScore === null || row.score !== prevScore) {
      currentRank = idx + 1;
      prevScore = row.score;
    }
    return { ...row, rank: currentRank };
  });
}
