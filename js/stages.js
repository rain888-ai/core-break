// ============================================================================
// 《CORE / BREAK》 — Stage Definitions, Exact 3,379-Brick Stage 12 Mosaic & i18n
// 6 Curated Minimalist Geometric Cores · Stage 12 Default (1:1 Reference Match)
// ============================================================================

export const WORLD_W = 440;
export const WORLD_H = 740;
export const RING_CX = 220;
export const RING_CY = 278;
export const RING_R = 192;
export const GATE_HALF_W = 15; // 30px golden chute opening at 6 o'clock
export const GATE_CHUTE_DEPTH = 16;
export const PADDLE_Y = 664;
export const PADDLE_H = 13;
export const FLOOR_LINE_Y = 704;

// Stage 12 is the signature default stage matching the 3,379-brick circular mosaic!
export const STAGES = [
  {
    id: 'stage-12',
    code: 'STAGE 12',
    nameZh: '经典 3379 巨型核心',
    nameEn: 'CLASSIC 3379 CORE',
    ranked: true,
    cell: 5.24,
    fillR: 183,
    bottomCutOffset: 130,
    bumpers: [{ x: 220, y: RING_CY + 144, w: 112, h: 7 }],
    rotateSpeed: 0,
    paddleW: 136,
    baseSpeed: 505,
    splitNodes: 34,
    doubleNodes: 22,
    palette: {
      top: [255, 92, 76],    // molten vermilion coral
      mid: [255, 164, 78],   // sunlit amber gold
      bot: [255, 224, 158],  // warm champagne pearl
      ring: '#a6d2ee',
      gate: '#f7ca59',
      paddle: '#ff9658',
      paddleHi: '#ffd384',
      ambientA: 'rgba(255, 138, 76, 0.14)',
      ambientB: 'rgba(56, 189, 248, 0.10)',
      swatch: ['#ff5c4c', '#ffa44e', '#ffe09e'],
    },
    shape: 'classic3379',
  },
  {
    id: 'stage-01',
    code: 'STAGE 01',
    nameZh: '碧海晶核 · 极速入门',
    nameEn: 'AZURE REEF CORE',
    ranked: false,
    cell: 7.4,
    fillR: 176,
    bottomCutOffset: 122,
    bumpers: [{ x: 220, y: RING_CY + 140, w: 86, h: 7 }],
    rotateSpeed: 0,
    paddleW: 148,
    baseSpeed: 525,
    splitNodes: 24,
    doubleNodes: 14,
    palette: {
      top: [34, 211, 238],   // luminous aqua
      mid: [52, 211, 153],   // seafoam emerald
      bot: [198, 249, 228],  // misty pearl
      ring: '#8ee3f5',
      gate: '#f7ca59',
      paddle: '#38d3c9',
      paddleHi: '#a7f3d0',
      ambientA: 'rgba(34, 211, 238, 0.14)',
      ambientB: 'rgba(52, 211, 153, 0.10)',
      swatch: ['#22d3ee', '#34d399', '#c6f9e4'],
    },
    shape: 'circle',
  },
  {
    id: 'stage-06',
    code: 'STAGE 06',
    nameZh: '赤霞双室 · 裂谷矩阵',
    nameEn: 'CRIMSON TWIN CHAMBER',
    ranked: false,
    cell: 5.8,
    fillR: 181,
    bottomCutOffset: 128,
    bumpers: [
      { x: 220, y: RING_CY + 144, w: 96, h: 7 },
      { x: 220, y: RING_CY - 8, w: 8, h: 158 },
    ],
    rotateSpeed: 0,
    paddleW: 138,
    baseSpeed: 550,
    splitNodes: 34,
    doubleNodes: 20,
    palette: {
      top: [244, 68, 102],   // vivid ruby rose
      mid: [252, 134, 98],   // sunset tangerine
      bot: [254, 216, 174],  // warm apricot
      ring: '#a6cde8',
      gate: '#f7ca59',
      paddle: '#fb7185',
      paddleHi: '#fdba74',
      ambientA: 'rgba(244, 68, 102, 0.14)',
      ambientB: 'rgba(251, 146, 60, 0.09)',
      swatch: ['#f44466', '#fc8662', '#fed8ae'],
    },
    shape: 'twin',
  },
  {
    id: 'stage-09',
    code: 'STAGE 09',
    nameZh: '琥珀环礁 · 同心阵列',
    nameEn: 'AMBER CITADEL RINGS',
    ranked: false,
    cell: 5.5,
    fillR: 182,
    bottomCutOffset: 128,
    bumpers: [{ x: 220, y: RING_CY + 144, w: 106, h: 7 }],
    rotateSpeed: 0,
    paddleW: 136,
    baseSpeed: 555,
    splitNodes: 38,
    doubleNodes: 22,
    palette: {
      top: [249, 115, 22],   // molten tangerine
      mid: [250, 204, 21],   // solar gold
      bot: [254, 243, 199],  // ivory sunlight
      ring: '#b2d4ec',
      gate: '#fde047',
      paddle: '#f59e0b',
      paddleHi: '#fef08a',
      ambientA: 'rgba(245, 158, 11, 0.15)',
      ambientB: 'rgba(56, 189, 248, 0.08)',
      swatch: ['#f97316', '#facc15', '#fef3c7'],
    },
    shape: 'rings',
  },
  {
    id: 'stage-15',
    code: 'STAGE 15',
    nameZh: '极光星环 · 旋转闸门',
    nameEn: 'POLAR ORBITAL GATE',
    ranked: false,
    cell: 5.8,
    fillR: 178,
    bottomCutOffset: 120,
    bumpers: [{ x: 220, y: RING_CY + 138, w: 94, h: 7 }],
    rotateSpeed: 0.24, // gentle oscillating gate sweep!
    paddleW: 142,
    baseSpeed: 555,
    splitNodes: 36,
    doubleNodes: 22,
    palette: {
      top: [56, 189, 248],   // arctic sky sapphire
      mid: [45, 212, 191],   // glacial mint
      bot: [224, 247, 250],  // crystal frost
      ring: '#93d5f6',
      gate: '#fcd34d',
      paddle: '#38bdf8',
      paddleHi: '#99f6e4',
      ambientA: 'rgba(56, 189, 248, 0.15)',
      ambientB: 'rgba(45, 212, 191, 0.10)',
      swatch: ['#38bdf8', '#2dd4bf', '#e0f7fa'],
    },
    shape: 'diamondCore',
  },
  {
    id: 'stage-20',
    code: 'STAGE 20',
    nameZh: '超新星核 · 终极迷宫',
    nameEn: 'SUPERNOVA WAFER',
    ranked: false,
    cell: 5.0,
    fillR: 183,
    bottomCutOffset: 130,
    bumpers: [
      { x: 220, y: RING_CY + 144, w: 118, h: 7 },
      { x: 146, y: RING_CY + 24, w: 54, h: 6 },
      { x: 294, y: RING_CY + 24, w: 54, h: 6 },
    ],
    rotateSpeed: 0,
    paddleW: 132,
    baseSpeed: 565,
    splitNodes: 46,
    doubleNodes: 26,
    palette: {
      top: [239, 68, 68],    // flare scarlet
      mid: [245, 158, 11],   // molten gold
      bot: [254, 249, 195],  // white-gold core
      ring: '#b8d7f0',
      gate: '#fde047',
      paddle: '#f97316',
      paddleHi: '#fde68a',
      ambientA: 'rgba(239, 68, 68, 0.14)',
      ambientB: 'rgba(245, 158, 11, 0.11)',
      swatch: ['#ef4444', '#f59e0b', '#fef9c3'],
    },
    shape: 'omega',
  },
];

export const STAGE_BY_ID = Object.fromEntries(STAGES.map((s) => [s.id, s]));

// Deterministic PRNG so every player gets the exact same fair brick & power-node layout per stage!
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rgbStr(r, g, b) {
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}

export function sampleBrickColor(palette, normY, normX) {
  const t = Math.max(0, Math.min(1, normY));
  let c0, c1, k;
  if (t < 0.5) {
    c0 = palette.top;
    c1 = palette.mid;
    k = t * 2;
  } else {
    c0 = palette.mid;
    c1 = palette.bot;
    k = (t - 0.5) * 2;
  }
  // Luminous radial spherical depth — brighter center core, rich saturated rim
  const dx = (normX - 0.5) * 2;
  const dy = (t - 0.44) * 2;
  const dist = Math.min(1, Math.sqrt(dx * dx + dy * dy));
  const coreLight = Math.pow(1 - dist, 1.8) * 18;
  const rimShade = dist * 10;
  const r = Math.max(0, Math.min(255, c0[0] + (c1[0] - c0[0]) * k + coreLight - rimShade * 0.6));
  const g = Math.max(0, Math.min(255, c0[1] + (c1[1] - c0[1]) * k + coreLight * 0.9 - rimShade * 0.7));
  const b = Math.max(0, Math.min(255, c0[2] + (c1[2] - c0[2]) * k + coreLight * 0.75 - rimShade * 0.5));
  return rgbStr(r, g, b);
}

// Build flat O(1) Uint8Array spatial brick grid for any stage (exact 3,379 bricks on Stage 12!)
export function buildStageGrid(stage) {
  const cell = stage.cell;
  const fillR = stage.fillR;
  const maxY = RING_CY + stage.bottomCutOffset;
  const minY = RING_CY - fillR;
  const minX = RING_CX - fillR;

  const cols = Math.floor((fillR * 2) / cell);
  const rows = Math.floor((maxY - minY) / cell);
  const gridX0 = RING_CX - (cols * cell) / 2;
  const gridY0 = minY;

  const states = new Uint8Array(cols * rows);
  const filledIndices = [];

  // Helper: check if cell center overlaps an internal steel bumper bar
  const hitsBumper = (cx, cy) => {
    for (const b of stage.bumpers) {
      if (
        cx >= b.x - b.w / 2 - cell * 0.9 &&
        cx <= b.x + b.w / 2 + cell * 0.9 &&
        cy >= b.y - b.h / 2 - cell * 0.9 &&
        cy <= b.y + b.h / 2 + cell * 0.9
      ) {
        return true;
      }
    }
    return false;
  };

  const rSq = fillR * fillR;
  for (let row = 0; row < rows; row++) {
    const cy = gridY0 + (row + 0.5) * cell;
    const dy = cy - RING_CY;
    for (let col = 0; col < cols; col++) {
      const cx = gridX0 + (col + 0.5) * cell;
      const dx = cx - RING_CX;
      const distSq = dx * dx + dy * dy;
      if (distSq > rSq) continue;
      if (hitsBumper(cx, cy)) continue;

      let keep = true;
      if (stage.shape === 'twin') {
        if (Math.abs(dx) < 11 && dy > -92 && dy < 72) keep = false;
      } else if (stage.shape === 'rings') {
        const d = Math.sqrt(distSq);
        if ((d > 54 && d < 68) || (d > 114 && d < 128)) keep = false;
      } else if (stage.shape === 'diamondCore') {
        const manh = Math.abs(dx) + Math.abs(dy);
        if (manh > 76 && manh < 94) keep = false;
      } else if (stage.shape === 'omega') {
        // Subtle wafer grid channels
        if (Math.abs(dy + 42) < 5 && Math.abs(dx) < 120) keep = false;
      }

      if (keep) {
        const idx = row * cols + col;
        states[idx] = 1;
        filledIndices.push(idx);
      }
    }
  }

  // On Stage 12, calibrate exact total to 3,379 bricks (symmetrically trimming/keeping top fringe)
  if (stage.shape === 'classic3379' && filledIndices.length !== 3379) {
    // Sort candidate fringe cells by distance from center (outermost top edge first)
    if (filledIndices.length > 3379) {
      const excess = filledIndices.length - 3379;
      const scored = filledIndices.map((idx) => {
        const r = Math.floor(idx / cols);
        const c = idx % cols;
        const dx = gridX0 + (c + 0.5) * cell - RING_CX;
        const dy = gridY0 + (r + 0.5) * cell - RING_CY;
        return { idx, score: dx * dx + dy * dy - dy * 8 };
      });
      scored.sort((a, b) => b.score - a.score);
      for (let i = 0; i < excess; i++) {
        states[scored[i].idx] = 0;
      }
    } else {
      // Fill closest empty cells just inside radius to reach 3,379
      const deficit = 3379 - filledIndices.length;
      const empties = [];
      for (let row = 0; row < rows; row++) {
        const cy = gridY0 + (row + 0.5) * cell;
        const dy = cy - RING_CY;
        for (let col = 0; col < cols; col++) {
          const idx = row * cols + col;
          if (states[idx] !== 0) continue;
          const cx = gridX0 + (col + 0.5) * cell;
          const dx = cx - RING_CX;
          const d2 = dx * dx + dy * dy;
          if (d2 <= (fillR + cell * 1.1) ** 2 && !hitsBumper(cx, cy)) {
            empties.push({ idx, d2 });
          }
        }
      }
      empties.sort((a, b) => a.d2 - b.d2);
      for (let i = 0; i < Math.min(deficit, empties.length); i++) {
        states[empties[i].idx] = 1;
      }
    }
  }

  // Re-collect final active bricks & place deterministic glowing +3 (state=2) and x2 (state=3) nodes!
  const active = [];
  const lowerActive = [];
  const deepActive = [];
  for (let i = 0; i < states.length; i++) {
    if (states[i] === 1) {
      active.push(i);
      const r = Math.floor(i / cols);
      const normY = r / Math.max(1, rows - 1);
      if (normY >= 0.52 && normY <= 0.94) lowerActive.push(i);
      if (normY >= 0.16 && normY <= 0.62) deepActive.push(i);
    }
  }

  const rng = mulberry32(stage.code.charCodeAt(stage.code.length - 1) * 9973 + 3379);
  const powerIndices = [];
  const used = new Set();

  const pickSpread = (pool, count, stateVal, minDistCells) => {
    let picked = 0;
    let attempts = 0;
    while (picked < count && attempts < pool.length * 4 && pool.length > 0) {
      attempts++;
      const idx = pool[Math.floor(rng() * pool.length)];
      if (used.has(idx)) continue;
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      let tooClose = false;
      for (const prev of powerIndices) {
        const pr = Math.floor(prev / cols);
        const pc = prev % cols;
        if (Math.hypot(r - pr, c - pc) < minDistCells) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      used.add(idx);
      states[idx] = stateVal;
      powerIndices.push(idx);
      picked++;
    }
  };

  // Put generous +5 splitters & early x2 multiplier cores in the lower breach zone for instant swarm euphoria!
  const lowerSplits = Math.ceil(stage.splitNodes * 0.48);
  const earlyDoubles = Math.ceil(stage.doubleNodes * 0.35);
  pickSpread(lowerActive, earlyDoubles, 3, 6.2);
  pickSpread(lowerActive, lowerSplits, 2, 4.4);
  pickSpread(deepActive, stage.doubleNodes - earlyDoubles, 3, 5.8);
  pickSpread(active, stage.splitNodes - lowerSplits, 2, 4.6);

  return {
    cols,
    rows,
    cell,
    gridX0,
    gridY0,
    states,
    totalBricks: active.length,
    powerIndices,
  };
}

// ============================================================================
// Bilingual UI Copy (EN terminal authentic default labels + crisp ZH/EN UI)
// ============================================================================
export const I18N = {
  zh: {
    rankBtn: '排行',
    restartBtn: '重开',
    stagesBtn: '选关',
    launchHint: '拖动底部橙板瞄准 · 松手发射',
    gateBoost: 'GATE +2',
    splitTag: '+4 分裂!',
    doubleTag: '×2 翻倍!',
    stageClearTitle: 'CORE SHATTERED · 核心清零!',
    stageFailTitle: 'SIGNAL LOST · 弹球耗尽',
    statCleared: '粉碎核心',
    statTime: '耗时',
    statPeakBalls: '峰值球数',
    statProgress: '清屏率',
    claimTitle: '登记名字冲全服速通榜',
    claimPlaceholder: '输入昵称或 X ID（1-14字）',
    claimBtn: '确认上榜',
    shareX: '𝕏 晒图发 X',
    copyX: '复制 X 文案',
    playAgain: '再拆一次',
    viewBoard: '全服排行',
    boardTitle: 'CORE / BREAK 全服排行榜',
    boardSubPrefix: 'STAGE 12 · 3,379 核心主榜',
    tabDaily: '今日榜',
    tabAll: '总榜',
    tabSpeed: '清零速通',
    tabLocal: '本机',
    liveTag: '● 实时全服',
    localTag: '○ 本机暂存',
    editName: '改名',
    noRowsYet: '榜单虚位以待，拆完一局立刻抢占榜一！',
    noSpeedYet: '还没有人 100% 清零 3,379 块核心，你来拿首杀！',
    copiedToast: '已复制战绩文案与游戏链接！',
    posterSavedToast: '已保存核心粉碎战报图，可直接发 X！',
    stageDrawerTitle: '选择核心关卡',
    rankedTag: '计入主榜',
    unrankedTag: '自由挑战',
  },
  en: {
    rankBtn: 'RANKS',
    restartBtn: 'RETRY',
    stagesBtn: 'STAGES',
    launchHint: 'Drag paddle to aim · Release to launch',
    gateBoost: 'GATE +2',
    splitTag: '+4 SPLIT!',
    doubleTag: '×2 DOUBLE!',
    stageClearTitle: 'CORE SHATTERED · 100% CLEARED!',
    stageFailTitle: 'SIGNAL LOST · ALL BALLS DROPPED',
    statCleared: 'CLEARED',
    statTime: 'TIME',
    statPeakBalls: 'PEAK BALLS',
    statProgress: 'PROGRESS',
    claimTitle: 'Claim Spot on Live Global Board',
    claimPlaceholder: 'Nickname or X handle (1-14)',
    claimBtn: 'CLAIM',
    shareX: '𝕏 POST IMAGE',
    copyX: 'COPY X TEXT',
    playAgain: 'PLAY AGAIN',
    viewBoard: 'LEADERBOARD',
    boardTitle: 'CORE / BREAK GLOBAL RANKS',
    boardSubPrefix: 'STAGE 12 · 3,379 BRICK CORE',
    tabDaily: 'TODAY',
    tabAll: 'ALL-TIME',
    tabSpeed: 'SPEEDRUN',
    tabLocal: 'LOCAL',
    liveTag: '● LIVE GLOBAL',
    localTag: '○ LOCAL',
    editName: 'RENAME',
    noRowsYet: 'Board is open — finish a run to claim #1!',
    noSpeedYet: 'Zero 100% clears yet. Claim First Clear!',
    copiedToast: 'Copied X post text & URL!',
    posterSavedToast: 'Saved battle poster! Drop straight onto X.',
    stageDrawerTitle: 'SELECT CORE STAGE',
    rankedTag: 'RANKED',
    unrankedTag: 'FREE PLAY',
  },
};
