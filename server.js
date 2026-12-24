// ============================================================================
// 《CORE / BREAK》 — Live Global Synced Leaderboard & Static Game Server
// Production: Google Cloud Run + Named Firestore Enterprise DB (core-break-db)
// Local Dev QA: optional CORE_BREAK_LOCAL_STORE=1 in-memory store
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';

import {
  assignTiedRanks,
  getBeijingDateKey,
  isValidClientId,
  sanitizeNickname,
  signRunToken,
  verifyCoreRunPlausibility,
} from './js/shared-validator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
const RUN_SECRET = process.env.LEADERBOARD_SECRET || 'core-break-live-v1';
const USE_LOCAL_STORE = !process.env.K_SERVICE && process.env.CORE_BREAK_LOCAL_STORE === '1';

let store = null;

async function initStore() {
  if (USE_LOCAL_STORE) {
    const players = new Map();
    const sessions = new Map();
    const scoresAll = new Map();
    const scoresDaily = new Map();
    const dailyStats = new Map();

    return {
      mode: 'local-mem',
      async saveSession(doc) {
        sessions.set(doc.runId, { ...doc });
      },
      async getSession(runId) {
        return sessions.get(runId) || null;
      },
      async markSessionSubmitted(runId, submittedAt) {
        const s = sessions.get(runId);
        if (s) {
          s.status = 'submitted';
          s.submittedAt = submittedAt;
        }
      },
      async getPlayer(clientId) {
        return players.get(clientId) || null;
      },
      async savePlayer(clientId, data) {
        players.set(clientId, { ...(players.get(clientId) || {}), ...data });
      },
      async bumpDailyStats(dateKey, won, nowMs) {
        const cur = dailyStats.get(dateKey) || { dateKey, runs: 0, clears: 0, updatedAt: nowMs };
        cur.runs += 1;
        if (won) cur.clears += 1;
        cur.updatedAt = nowMs;
        dailyStats.set(dateKey, cur);
      },
      async getDailyStats(dateKey) {
        return dailyStats.get(dateKey) || { runs: 0, clears: 0 };
      },
      async upsertBest(collection, docId, row) {
        const map = collection === 'scores_daily' ? scoresDaily : scoresAll;
        const prev = map.get(docId);
        if (!prev) {
          map.set(docId, { ...row });
          return;
        }
        const keepNew = row.score > Number(prev.score || 0);
        map.set(docId, {
          ...prev,
          nickname: row.claimed ? row.nickname : prev.nickname || '',
          claimed: Boolean(prev.claimed || row.claimed),
          score: keepNew ? row.score : Number(prev.score || 0),
          won: keepNew ? row.won : Boolean(prev.won),
          cleared: keepNew ? row.cleared : Number(prev.cleared || 0),
          timeMs: keepNew ? row.timeMs : Number(prev.timeMs || 0),
          peakBalls: Math.max(Number(prev.peakBalls || 1), Number(row.peakBalls || 1)),
          updatedAt: keepNew ? row.updatedAt : Number(prev.updatedAt || row.updatedAt),
        });
      },
      async renameClient(clientId, nickname) {
        const all = scoresAll.get(clientId);
        if (all) {
          all.nickname = nickname;
          all.claimed = true;
        }
        for (const row of scoresDaily.values()) {
          if (row.clientId === clientId) {
            row.nickname = nickname;
            row.claimed = true;
          }
        }
      },
      async getDoc(collection, docId) {
        const map = collection === 'scores_daily' ? scoresDaily : scoresAll;
        return map.get(docId) || null;
      },
      async listClaimed(tab, dateKey) {
        if (tab === 'daily') {
          return [...scoresDaily.values()]
            .filter((r) => r.dateKey === dateKey && r.claimed)
            .sort((a, b) => b.score - a.score || (a.updatedAt || 0) - (b.updatedAt || 0));
        }
        const all = [...scoresAll.values()].filter((r) => r.claimed);
        if (tab === 'speed') {
          return all
            .filter((r) => Boolean(r.won))
            .sort((a, b) => Number(a.timeMs || 9e9) - Number(b.timeMs || 9e9) || b.score - a.score);
        }
        return all.sort((a, b) => b.score - a.score || (a.updatedAt || 0) - (b.updatedAt || 0));
      },
    };
  }

  const { initializeApp, getApps } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');

  let fbCfg = {};
  try {
    fbCfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8'));
  } catch {}
  const PROJECT_ID = fbCfg.projectId || process.env.GOOGLE_CLOUD_PROJECT || 'autonomous-dynamics-hm2sj';
  const DATABASE_ID = fbCfg.firestoreDatabaseId || process.env.FIRESTORE_DATABASE_ID || 'core-break-db';

  const adminApp = getApps().length ? getApps()[0] : initializeApp({ projectId: PROJECT_ID });
  const db = getFirestore(adminApp, DATABASE_ID);

  return {
    mode: `firestore(${PROJECT_ID}/${DATABASE_ID})`,
    async saveSession(doc) {
      await db.collection('run_sessions').doc(doc.runId).set(doc);
    },
    async getSession(runId) {
      const snap = await db.collection('run_sessions').doc(runId).get();
      return snap.exists ? snap.data() : null;
    },
    async markSessionSubmitted(runId, submittedAt) {
      await db.collection('run_sessions').doc(runId).update({ status: 'submitted', submittedAt });
    },
    async getPlayer(clientId) {
      const snap = await db.collection('players').doc(clientId).get();
      return snap.exists ? snap.data() : null;
    },
    async savePlayer(clientId, data) {
      await db.collection('players').doc(clientId).set(data, { merge: true });
    },
    async bumpDailyStats(dateKey, won, nowMs) {
      await db.collection('daily_stats').doc(dateKey).set(
        {
          dateKey,
          runs: FieldValue.increment(1),
          clears: FieldValue.increment(won ? 1 : 0),
          updatedAt: nowMs,
        },
        { merge: true }
      );
    },
    async getDailyStats(dateKey) {
      const snap = await db.collection('daily_stats').doc(dateKey).get();
      const raw = snap.exists ? snap.data() : {};
      return { runs: Number(raw.runs || 0), clears: Number(raw.clears || 0) };
    },
    async upsertBest(collection, docId, row) {
      const ref = db.collection(collection).doc(docId);
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) {
          tx.set(ref, row);
          return;
        }
        const prev = snap.data();
        const keepNew = row.score > Number(prev.score || 0);
        tx.set(ref, {
          ...prev,
          nickname: row.claimed ? row.nickname : prev.nickname || '',
          claimed: Boolean(prev.claimed || row.claimed),
          score: keepNew ? row.score : Number(prev.score || 0),
          won: keepNew ? row.won : Boolean(prev.won),
          cleared: keepNew ? row.cleared : Number(prev.cleared || 0),
          timeMs: keepNew ? row.timeMs : Number(prev.timeMs || 0),
          peakBalls: Math.max(Number(prev.peakBalls || 1), Number(row.peakBalls || 1)),
          updatedAt: keepNew ? row.updatedAt : Number(prev.updatedAt || row.updatedAt),
        });
      });
    },
    async renameClient(clientId, nickname) {
      const allRef = db.collection('scores_all').doc(clientId);
      const allSnap = await allRef.get();
      if (allSnap.exists) await allRef.update({ nickname, claimed: true });
      const dailySnaps = await db.collection('scores_daily').where('clientId', '==', clientId).get();
      if (!dailySnaps.empty) {
        const batch = db.batch();
        dailySnaps.docs.forEach((d) => batch.update(d.ref, { nickname, claimed: true }));
        await batch.commit();
      }
    },
    async getDoc(collection, docId) {
      const snap = await db.collection(collection).doc(docId).get();
      return snap.exists ? snap.data() : null;
    },
    async listClaimed(tab, dateKey) {
      if (tab === 'daily') {
        const snap = await db.collection('scores_daily').where('dateKey', '==', dateKey).get();
        return snap.docs
          .map((d) => d.data())
          .filter((r) => Boolean(r.claimed))
          .sort((a, b) => b.score - a.score || (a.updatedAt || 0) - (b.updatedAt || 0));
      }
      const snap = await db.collection('scores_all').where('claimed', '==', true).get();
      const all = snap.docs.map((d) => d.data());
      if (tab === 'speed') {
        return all
          .filter((r) => Boolean(r.won))
          .sort((a, b) => Number(a.timeMs || 9e9) - Number(b.timeMs || 9e9) || b.score - a.score);
      }
      return all.sort((a, b) => b.score - a.score || (a.updatedAt || 0) - (b.updatedAt || 0));
    },
  };
}

const CACHE_TTL_MS = 4000;
const boardCache = new Map();

function invalidateCache() {
  boardCache.clear();
}

async function getBoardCached(tab, dateKey) {
  const key = `${tab}:${dateKey}`;
  const hit = boardCache.get(key);
  if (hit && Date.now() - hit.ts < CACHE_TTL_MS) return hit.rows;
  const rows = await store.listClaimed(tab, dateKey);
  boardCache.set(key, { ts: Date.now(), rows });
  return rows;
}

async function computeRankAndGap(tab, dateKey, clientId) {
  if (!isValidClientId(clientId)) return null;
  const col = tab === 'daily' ? 'scores_daily' : 'scores_all';
  const docId = tab === 'daily' ? `${dateKey}_${clientId}` : clientId;
  const row = await store.getDoc(col, docId);
  if (!row) return null;

  const base = {
    claimed: Boolean(row.claimed),
    nickname: row.nickname || '',
    score: Number(row.score || 0),
    won: Boolean(row.won),
    cleared: Number(row.cleared || 0),
    timeMs: Number(row.timeMs || 0),
    peakBalls: Number(row.peakBalls || 1),
  };
  if (!base.claimed) return { ...base, rank: null, nextTarget: null };

  const sorted = await getBoardCached(tab, dateKey);
  let above = 0;
  let nextRow = null;
  for (const r of sorted) {
    if (Number(r.score || 0) > base.score) {
      above++;
      nextRow = r;
    }
  }
  return {
    ...base,
    rank: above + 1,
    nextTarget: nextRow
      ? {
          name: nextRow.nickname || 'PLAYER',
          won: Boolean(nextRow.won),
          cleared: Number(nextRow.cleared || 0),
          timeMs: Number(nextRow.timeMs || 0),
        }
      : null,
  };
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '128kb' }));

app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'core-break',
    store: store?.mode || 'starting',
    dateKey: getBeijingDateKey(),
    serverTime: Date.now(),
  });
});

app.post('/api/run/start', async (req, res) => {
  try {
    const clientId = req.body?.clientId;
    if (!isValidClientId(clientId)) {
      res.status(400).json({ ok: false, error: 'INVALID_CLIENT_ID' });
      return;
    }
    const nowMs = Date.now();
    const dateKey = getBeijingDateKey(nowMs);
    const runId = crypto.randomUUID();
    const runToken = await signRunToken(runId, clientId, nowMs, RUN_SECRET);
    await store.saveSession({ runId, clientId, startedAt: nowMs, dateKey, status: 'open' });
    res.json({ ok: true, runId, runToken, startedAt: nowMs, dateKey, serverTime: nowMs });
  } catch (err) {
    console.error('[api/run/start]', err);
    res.status(500).json({ ok: false, error: 'INTERNAL_ERROR' });
  }
});

app.post('/api/run/submit', async (req, res) => {
  try {
    const body = req.body || {};
    const clientId = body.clientId;
    if (!isValidClientId(clientId)) {
      res.status(400).json({ ok: false, error: 'INVALID_CLIENT_ID' });
      return;
    }
    const nowMs = Date.now();
    let sessionRow = null;
    let dateKey = getBeijingDateKey(nowMs);

    if (body.runId && body.runToken) {
      const s = await store.getSession(String(body.runId));
      if (s) {
        if (s.clientId !== clientId) {
          res.status(403).json({ ok: false, reason: '会话身份不匹配' });
          return;
        }
        if (s.status === 'submitted') {
          res.status(409).json({ ok: false, reason: '该局战绩已核验提交' });
          return;
        }
        const expected = await signRunToken(s.runId, clientId, s.startedAt, RUN_SECRET);
        if (expected !== body.runToken) {
          res.status(403).json({ ok: false, reason: '核验签名无效' });
          return;
        }
        sessionRow = { started_at: s.startedAt, date_key: s.dateKey };
        dateKey = s.dateKey;
      }
    } else if (body.startedAtClient) {
      const ageMs = nowMs - Number(body.startedAtClient);
      if (ageMs < -120_000 || ageMs > 30 * 86400 * 1000) {
        res.status(400).json({ ok: false, reason: '离线战绩已过期' });
        return;
      }
      dateKey = getBeijingDateKey(Number(body.startedAtClient));
    }

    const check = verifyCoreRunPlausibility(body, sessionRow, nowMs);
    if (!check.ok) {
      res.status(422).json({ ok: false, verified: false, reason: check.reason });
      return;
    }

    const c = check.clean;
    let nickname = sanitizeNickname(body.nickname);
    if (!nickname) {
      const p = await store.getPlayer(clientId);
      if (p?.nickname) nickname = p.nickname;
    }
    const claimed = Boolean(nickname);
    const currentDateKey = getBeijingDateKey(nowMs);

    if (nickname) {
      await store.savePlayer(clientId, { clientId, nickname, updatedAt: nowMs });
    }
    await store.bumpDailyStats(dateKey, c.won, nowMs);

    const scoreDoc = {
      clientId,
      nickname,
      claimed,
      score: c.score,
      won: c.won,
      cleared: c.cleared,
      timeMs: c.timeMs,
      peakBalls: c.peakBalls,
      updatedAt: nowMs,
    };

    await store.upsertBest('scores_all', clientId, scoreDoc);
    if (dateKey === currentDateKey) {
      await store.upsertBest('scores_daily', `${currentDateKey}_${clientId}`, {
        ...scoreDoc,
        dateKey: currentDateKey,
      });
    }
    if (body.runId && sessionRow) {
      await store.markSessionSubmitted(String(body.runId), nowMs);
    }

    invalidateCache();

    const [nextDaily, nextAll] = await Promise.all([
      computeRankAndGap('daily', currentDateKey, clientId),
      computeRankAndGap('all', currentDateKey, clientId),
    ]);

    res.json({
      ok: true,
      verified: true,
      claimed,
      nickname,
      score: c.score,
      dailyRank: nextDaily?.rank ?? null,
      allRank: nextAll?.rank ?? null,
      dailyNextTarget: nextDaily?.nextTarget ?? null,
      dateKey: currentDateKey,
      serverTime: nowMs,
    });
  } catch (err) {
    console.error('[api/run/submit]', err);
    res.status(500).json({ ok: false, error: 'INTERNAL_ERROR' });
  }
});

app.post('/api/profile', async (req, res) => {
  try {
    const clientId = req.body?.clientId;
    if (!isValidClientId(clientId)) {
      res.status(400).json({ ok: false, error: 'INVALID_CLIENT_ID' });
      return;
    }
    const nickname = sanitizeNickname(req.body?.nickname);
    if (!nickname) {
      res.status(400).json({ ok: false, reason: '请输入 1-14 位有效昵称' });
      return;
    }
    const nowMs = Date.now();
    const dateKey = getBeijingDateKey(nowMs);
    await store.savePlayer(clientId, { clientId, nickname, updatedAt: nowMs });
    await store.renameClient(clientId, nickname);
    invalidateCache();

    const [meDaily, meAll] = await Promise.all([
      computeRankAndGap('daily', dateKey, clientId),
      computeRankAndGap('all', dateKey, clientId),
    ]);

    res.json({
      ok: true,
      nickname,
      dailyRank: meDaily?.rank ?? null,
      allRank: meAll?.rank ?? null,
      dailyNextTarget: meDaily?.nextTarget ?? null,
      dateKey,
      serverTime: nowMs,
    });
  } catch (err) {
    console.error('[api/profile]', err);
    res.status(500).json({ ok: false, error: 'INTERNAL_ERROR' });
  }
});

app.get('/api/leaderboard', async (req, res) => {
  try {
    const rawTab = String(req.query.tab || 'daily');
    const tab = rawTab === 'all' || rawTab === 'speed' ? rawTab : 'daily';
    const clientId = typeof req.query.clientId === 'string' ? req.query.clientId : '';
    const nowMs = Date.now();
    const dateKey = getBeijingDateKey(nowMs);

    const [sorted, stats, me] = await Promise.all([
      getBoardCached(tab, dateKey),
      store.getDailyStats(dateKey),
      isValidClientId(clientId)
        ? computeRankAndGap(tab === 'daily' ? 'daily' : 'all', dateKey, clientId)
        : Promise.resolve(null),
    ]);

    const rows = assignTiedRanks(
      sorted.slice(0, 50).map((row) => ({
        name: row.nickname || 'PLAYER',
        score: Number(row.score || 0),
        won: Boolean(row.won),
        cleared: Number(row.cleared || 0),
        timeMs: Number(row.timeMs || 0),
        peakBalls: Number(row.peakBalls || 1),
        updatedAt: Number(row.updatedAt || 0),
        isMe: Boolean(clientId && row.clientId === clientId),
      }))
    );

    res.json({
      ok: true,
      tab,
      dateKey,
      serverTime: nowMs,
      totalPlayers: sorted.length,
      totalRuns: stats.runs,
      totalClears: stats.clears,
      rows,
      me,
    });
  } catch (err) {
    console.error('[api/leaderboard]', err);
    res.status(500).json({ ok: false, error: 'INTERNAL_ERROR' });
  }
});

app.use('/js', express.static(path.join(__dirname, 'js'), { maxAge: '1h' }));
app.get('/style.css', (_req, res) => res.sendFile(path.join(__dirname, 'style.css')));
app.get(['/', '/index.html'], (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));

store = await initStore();
app.listen(PORT, HOST, () => {
  console.log(`[CORE / BREAK Server] http://${HOST}:${PORT} (${store.mode})`);
});
