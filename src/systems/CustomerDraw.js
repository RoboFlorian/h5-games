// 顾客层绘制：人物、订单气泡、倒计时、编辑标记
import {
  ANGER_THRESHOLD_MS,
  ORDER_BUBBLE_GAP,
  ORDER_BUBBLE_TAIL,
  ORDER_DRINK_MAX_W,
  ORDER_DRINK_MAX_H,
  ORDER_DRINK_MAX_W_DUAL,
  ORDER_DRINK_MAX_H_DUAL,
  getOrderBubbleSize,
} from './CustomerConstants.js';
import { getOrderItems } from './MaterialSpawnPolicy.js';

/**
 * @param {import('./CustomerManager.js').CustomerManager} mgr
 */
export function drawCustomers(mgr, renderer) {
  const layerRank = (c) => {
    if (mgr._isAtSlot(c)) return 2;
    if (c.phase === 'leave') return 0;
    return 1;
  };
  const ordered = mgr.customers.slice().sort((a, b) => {
    const d = layerRank(a) - layerRank(b);
    if (d !== 0) return d;
    return (a.baseY ?? a.y ?? 0) - (b.baseY ?? b.y ?? 0);
  });
  for (const c of ordered) {
    drawCustomer(mgr, renderer, c);
  }
}

export function drawCustomerMarkers(mgr, renderer) {
  for (const slot of mgr.slots) {
    const preview = mgr.getPreviewScreen(slot);
    const ctx = renderer.ctx;
    if (preview?.img && renderer.drawImage) {
      renderer.drawImage(preview.img, preview.x, preview.y, preview.w, preview.h);
    } else if (preview?.img) {
      ctx.drawImage(preview.img, preview.x, preview.y, preview.w, preview.h);
    } else {
      ctx.save();
      ctx.fillStyle = 'rgba(180,120,255,0.25)';
      ctx.strokeStyle = '#c8f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(slot.x, slot.y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#c8f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const top = preview ? preview.y : slot.y - 20;
    ctx.fillText(slot.id, slot.x, top - 4);
    ctx.restore();
  }
}

function drawCustomer(mgr, renderer, c) {
  const ctx = renderer.ctx;
  const img = mgr.images[c.sprite];
  if (!img || !img.complete || img.naturalWidth <= 0) return;

  const w = img.naturalWidth * c.scale;
  const h = img.naturalHeight * c.scale;
  const x = c.x;
  const y = (c.baseY ?? c.y) + (c.bobY || 0);
  const alpha = c.alpha == null ? 1 : c.alpha;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  if (c.flip) {
    ctx.translate(x, y);
    ctx.scale(-1, 1);
    ctx.drawImage(img, -w / 2, -h, w, h);
  } else {
    ctx.drawImage(img, x - w / 2, y - h, w, h);
  }
  ctx.restore();

  if (c.showBubble && c.order && alpha > 0.5) {
    drawBubble(mgr, renderer, c, x, y - h);
  }

  if (c.phase === 'wait') {
    const items = getOrderItems(c.order);
    const { h: bh } = getOrderBubbleSize(items.length);
    const aboveBubble = bh + ORDER_BUBBLE_GAP;
    drawCountdown(renderer, c, x, y - h - (c.showBubble ? aboveBubble : 8));
  }
}

function drawDrinkInBubble(ctx, drinkImg, label, cx, cy, maxW, maxH, alpha) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  if (drinkImg && drinkImg.complete && drinkImg.naturalWidth > 0) {
    const s = Math.min(maxW / drinkImg.naturalWidth, maxH / drinkImg.naturalHeight);
    const dw = drinkImg.naturalWidth * s;
    const dh = drinkImg.naturalHeight * s;
    const prevSmooth = ctx.imageSmoothingEnabled;
    const prevQuality = ctx.imageSmoothingQuality;
    ctx.imageSmoothingEnabled = true;
    if (prevQuality !== undefined) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(drinkImg, cx - dw / 2, cy - dh / 2, dw, dh);
    ctx.imageSmoothingEnabled = prevSmooth;
    if (prevQuality !== undefined) ctx.imageSmoothingQuality = prevQuality;
  } else {
    ctx.fillStyle = '#5a4030';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label || '?', cx, cy);
  }
  ctx.restore();
}

function drawMiniCheck(ctx, cx, cy, scale = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.fillStyle = '#2ecc71';
  ctx.strokeText('✓', 0, 1);
  ctx.fillText('✓', 0, 1);
  ctx.restore();
}

function drawBubble(mgr, renderer, c, cx, headTop) {
  const ctx = renderer.ctx;
  const items = getOrderItems(c.order);
  if (!items.length) return;

  const reveal = Math.max(0, Math.min(1, c.bubbleReveal == null ? 1 : c.bubbleReveal));
  const success = c.phase === 'success';
  const orderFade = success
    ? Math.max(0, Math.min(1, c.orderFade == null ? 1 : c.orderFade))
    : 1;
  const checkProgress = success
    ? Math.max(0, Math.min(1, c.checkProgress == null ? 0 : c.checkProgress))
    : 0;

  const dual = items.length > 1;
  const { w: bw, h: bh } = getOrderBubbleSize(items.length);
  const bx = cx - bw / 2;
  const by = headTop - bh - ORDER_BUBBLE_GAP;
  const maxW = dual ? ORDER_DRINK_MAX_W_DUAL : ORDER_DRINK_MAX_W;
  const maxH = dual ? ORDER_DRINK_MAX_H_DUAL : ORDER_DRINK_MAX_H;

  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  ctx.strokeStyle = '#5a4030';
  ctx.lineWidth = 2;
  const r = 14;
  ctx.beginPath();
  ctx.moveTo(bx + r, by);
  ctx.arcTo(bx + bw, by, bx + bw, by + bh, r);
  ctx.arcTo(bx + bw, by + bh, bx, by + bh, r);
  ctx.arcTo(bx, by + bh, bx, by, r);
  ctx.arcTo(bx, by, bx + bw, by, r);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx - 8, by + bh);
  ctx.lineTo(cx + 8, by + bh);
  ctx.lineTo(cx, by + bh + ORDER_BUBBLE_TAIL);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  if (reveal <= 0.01) return;

  // 双杯上下叠放，宽度与单杯相同，相邻气泡不会横向遮挡
  const centers = dual
    ? [
        { x: cx, y: by + bh * 0.28 },
        { x: cx, y: by + bh * 0.72 },
      ]
    : [{ x: cx, y: by + bh / 2 }];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const pos = centers[i] || centers[0];
    const drinkImg = mgr._ensureDrinkImage(item.id);
    let alpha = reveal * orderFade;
    if (item.delivered && !success) {
      alpha = reveal * 0.28;
    }
    drawDrinkInBubble(ctx, drinkImg, item.name, pos.x, pos.y, maxW, maxH, alpha);
    if (item.delivered && !success) {
      drawMiniCheck(ctx, pos.x, pos.y, 0.85);
    }
  }

  // 全部交齐：大气泡绿√
  if (success && checkProgress > 0.01) {
    const pop = 0.65 + 0.35 * checkProgress;
    ctx.save();
    ctx.globalAlpha = reveal * Math.min(1, checkProgress * 1.4);
    ctx.translate(cx, by + bh / 2);
    ctx.scale(pop, pop);
    ctx.font = 'bold 52px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.fillStyle = '#2ecc71';
    ctx.strokeText('✓', 0, 2);
    ctx.fillText('✓', 0, 2);
    ctx.restore();
  }
}

function drawCountdown(renderer, c, cx, y) {
  const ctx = renderer.ctx;
  const sec = Math.ceil(c.remainMs / 1000);
  const urgent = c.remainMs <= ANGER_THRESHOLD_MS;
  ctx.save();
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.fillStyle = urgent ? '#ff5252' : '#ffe7a8';
  const text = `${sec}`;
  ctx.strokeText(text, cx, y);
  ctx.fillText(text, cx, y);
  ctx.restore();
}
