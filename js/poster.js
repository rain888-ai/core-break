// ============================================================================
// 《CORE / BREAK》 — 1080×1350 Minimalist Dark Editorial X Share Poster Generator
// Embeds the player's actual live shattered-core canvas snapshot!
// ============================================================================

import { formatTimeMs } from './shared-validator.js?v=1';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function loadImg(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function generateCorePoster({
  lang = 'zh',
  nickname = '',
  stageCode = 'STAGE 12',
  won = false,
  cleared = 0,
  totalBricks = 3379,
  timeMs = 0,
  peakBalls = 1,
  rank = null,
  dateKey = '',
  snapshotDataUrl = null,
}) {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const isZh = lang === 'zh';

  const snapImg = await loadImg(snapshotDataUrl);
  const pct = ((cleared / Math.max(1, totalBricks)) * 100).toFixed(1);
  const timeText = formatTimeMs(timeMs);

  // 1. Deep Sapphire-Obsidian Horizon Backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#050d18');
  bg.addColorStop(0.45, '#0a192c');
  bg.addColorStop(0.82, '#0f233b');
  bg.addColorStop(1, '#07111e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Warm molten solar aura behind core snapshot
  const glow = ctx.createRadialGradient(340, 620, 40, 340, 620, 440);
  glow.addColorStop(0, 'rgba(255, 140, 82, 0.18)');
  glow.addColorStop(0.55, 'rgba(34, 211, 238, 0.08)');
  glow.addColorStop(1, 'rgba(5, 13, 24, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Crisp hairline outer technical frame
  roundRect(ctx, 32, 32, W - 64, H - 64, 24);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(206, 230, 252, 0.24)';
  ctx.stroke();

  // 2. Top Monospace Header
  ctx.textAlign = 'center';
  ctx.fillStyle = '#95adc5';
  ctx.font = '700 24px "JetBrains Mono", "SF Mono", Menlo, monospace';
  ctx.fillText(`${stageCode}  ·  ${dateKey}  ·  ${totalBricks} PIXEL CORE`, W / 2, 104);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 76px "JetBrains Mono", "SF Mono", Menlo, monospace';
  ctx.fillText('CORE / BREAK', W / 2, 198);

  const cleanName = (nickname || (isZh ? '核心破壁者' : 'CORE_BREAKER')).replace(/^@/, '');
  const rankTag = rank
    ? isZh
      ? `  ·  全服第 ${rank} 名`
      : `  ·  GLOBAL #${rank}`
    : '';
  roundRect(ctx, 190, 232, W - 380, 52, 26);
  ctx.fillStyle = 'rgba(149, 173, 197, 0.12)';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = won ? '#eab668' : 'rgba(149, 173, 197, 0.35)';
  ctx.stroke();

  ctx.fillStyle = won ? '#fde047' : '#e2e8f0';
  ctx.font = '700 24px "JetBrains Mono", "PingFang SC", monospace';
  ctx.fillText(`@${cleanName}${rankTag}`, W / 2, 266);

  // 3. Main Hero Panel (Left: Live Carved Core Snapshot, Right: Terminal Metrics)
  roundRect(ctx, 64, 322, W - 128, 706, 22);
  ctx.fillStyle = 'rgba(13, 20, 34, 0.92)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(149, 173, 197, 0.24)';
  ctx.stroke();

  // Left: Live Canvas Snapshot Frame
  const sx = 94;
  const sy = 354;
  const sw = 434;
  const sh = 642;
  roundRect(ctx, sx, sy, sw, sh, 16);
  ctx.fillStyle = '#070b14';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(234, 182, 104, 0.45)';
  ctx.stroke();

  if (snapImg) {
    ctx.save();
    roundRect(ctx, sx + 8, sy + 8, sw - 16, sh - 54, 12);
    ctx.clip();
    const tw = sw - 16;
    const th = sh - 54;
    const ratio = snapImg.width / snapImg.height;
    let dw = tw;
    let dh = th;
    if (ratio > tw / th) dh = tw / ratio;
    else dw = th * ratio;
    ctx.drawImage(snapImg, sx + 8 + (tw - dw) / 2, sy + 8 + (th - dh) / 2, dw, dh);
    ctx.restore();
  }

  ctx.fillStyle = '#eab668';
  ctx.font = '700 19px "JetBrains Mono", "PingFang SC", monospace';
  ctx.fillText(isZh ? 'LIVE CORE SHATTER MAP' : 'LIVE CORE SHATTER MAP', sx + sw / 2, sy + sh - 18);

  // Right Column: Big Monospace Stats
  const rx = 770;
  ctx.fillStyle = won ? '#fde047' : '#f29b5e';
  ctx.font = '800 28px "JetBrains Mono", "PingFang SC", monospace';
  ctx.fillText(
    won
      ? isZh
        ? '★ 100% 核心清零 ★'
        : '★ 100% SHATTERED ★'
      : isZh
        ? `核心击穿率 ${pct}%`
        : `${pct}% CORE CLEARED`,
    rx,
    414
  );

  ctx.fillStyle = '#95adc5';
  ctx.font = '700 21px "JetBrains Mono", monospace';
  ctx.fillText('CLEARED', rx, 476);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 62px "JetBrains Mono", monospace';
  ctx.fillText(`${String(cleared).padStart(4, '0')}`, rx, 548);

  ctx.fillStyle = '#64748b';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.fillText(`/ ${totalBricks}`, rx, 586);

  // Metric Boxes on Right
  const cards = [
    { k: isZh ? '清屏耗时 / TIME' : 'CLEAR TIME', v: timeText, accent: '#e2e8f0' },
    { k: isZh ? '峰值同屏球数 / PEAK BALLS' : 'PEAK SWARM BALLS', v: String(peakBalls).padStart(3, '0'), accent: '#f29b5e' },
    { k: isZh ? '核心进度 / PROGRESS' : 'SHATTER RATIO', v: `${pct}%`, accent: '#eab668' },
  ];
  cards.forEach((c, idx) => {
    const cy = 634 + idx * 116;
    roundRect(ctx, 566, cy, 412, 98, 14);
    ctx.fillStyle = 'rgba(20, 30, 48, 0.9)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(149, 173, 197, 0.22)';
    ctx.stroke();

    ctx.fillStyle = '#95adc5';
    ctx.font = '700 18px "JetBrains Mono", "PingFang SC", monospace';
    ctx.fillText(c.k, rx, cy + 32);

    ctx.fillStyle = c.accent;
    ctx.font = '800 38px "JetBrains Mono", monospace';
    ctx.fillText(c.v, rx, cy + 78);
  });

  // 4. Bottom Hook Banner
  roundRect(ctx, 64, 1062, W - 128, 166, 20);
  ctx.fillStyle = 'rgba(242, 155, 94, 0.12)';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = 'rgba(242, 155, 94, 0.45)';
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 34px "PingFang SC", "JetBrains Mono", sans-serif';
  const hook = won
    ? isZh
      ? `⚡ ${timeText} 清零全部 ${totalBricks} 块微粒核心，来破纪录！`
      : `⚡ Cleared all ${totalBricks} bricks in ${timeText}. Beat it!`
    : isZh
      ? `💥 峰值 ${peakBalls} 颗球狂拆，打穿了 ${pct}% 核心，不服来战！`
      : `💥 ${peakBalls} balls swarming · ${pct}% shattered. Try it!`;
  ctx.fillText(hook, W / 2, 1134);

  ctx.fillStyle = '#95adc5';
  ctx.font = '700 21px "JetBrains Mono", "PingFang SC", monospace';
  ctx.fillText(
    isZh
      ? '0 广告 · 60FPS 满屏暴走弹球 · 实时全服速通榜 · 点开即玩'
      : 'ZERO ADS · 60FPS 360-BALL SWARM · LIVE GLOBAL SPEEDRUN BOARD',
    W / 2,
    1190
  );

  // 5. Footer Signature
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const footerDomain =
    host.endsWith('.pages.dev') ||
    host.endsWith('.vercel.app') ||
    (!host.endsWith('.run.app') && !host.endsWith('github.io') && host !== 'localhost' && host !== '127.0.0.1')
      ? host
      : 'rain888-ai.github.io/cb';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#95adc5';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(footerDomain, 70, 1290);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#95adc5';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText('@RainG999', W - 70, 1290);

  return canvas.toDataURL('image/png');
}
