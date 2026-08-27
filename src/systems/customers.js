// 顾客系统（原 CustomerManager + Constants + Spawn + Update + Draw + SpawnSchedule）
import { loadLayoutConfig } from '../config/LayoutConfig.js';
import { getItem } from '../config/GameConfig.js';
import { itemUrl, loadImage, getCachedImage } from '../resources/AssetCache.js';
import { spriteAt } from '../resources/sprite.js';
import {
  pickCustomerOrder,
  countActiveOrdersByDrink,
  SINGLE_ORDER_SPAWN_LIMIT,
  getOrderItems,
  orderNeedsDrink,
  markOrderItemDelivered,
  isOrderComplete,
} from './MaterialSpawnPolicy.js';

// --- constants ---

// 顾客常量：贴图文件名与各阶段时长

const SPRITES = {
  idle: 'human1.png',
  walk: 'human2.png',
  speak: 'human_speak.png',
  angerIdle: 'anger1.png',
  angerWalk: 'anger2.png',
};

const SPEAK_MS = 2000;
const SPEAK_TOGGLE_MS = 220;
const WAIT_MS = 25000;
const ANGER_THRESHOLD_MS = 5000;
/** 交付成功：气泡内订单淡出 + 绿√，再离场 */
const SUCCESS_FLASH_MS = 720;
/** 走路匀速（设计像素/秒），距离越远只是走得更久，速度不变 */
const WALK_SPEED = 96;
/** 颠簸幅度（像素）；略小更不「一顿一顿」 */
const WALK_BOB_AMP = 2.5;
/** 颠簸频率（Hz） */
const WALK_BOB_HZ = 1.6;

/** 订单气泡：固定尺寸（三位顾客间距 120px，宽 108 相邻留 12px 间隙） */
const ORDER_BUBBLE_W = 108;
const ORDER_BUBBLE_H = 92;
const ORDER_BUBBLE_GAP = 8;
const ORDER_BUBBLE_TAIL = 10;
const ORDER_BUBBLE_PAD_X = 8;
const ORDER_BUBBLE_INNER_GAP = 4;
const ORDER_DRINK_MAX_W = 76;
const ORDER_DRINK_MAX_H = 68;

/** @param {number} [_itemCount] */
function getOrderBubbleSize(_itemCount = 1) {
  return { w: ORDER_BUBBLE_W, h: ORDER_BUBBLE_H };
}

/** 在固定气泡内计算饮品贴图尺寸与中心点 */
function getOrderDrinkLayout(itemCount, cx, by, bh) {
  const cy = by + bh / 2;
  if (itemCount <= 1) {
    return {
      maxW: ORDER_DRINK_MAX_W,
      maxH: ORDER_DRINK_MAX_H,
      centers: [{ x: cx, y: cy }],
      checkScale: 0.85,
    };
  }
  const innerW = ORDER_BUBBLE_W - ORDER_BUBBLE_PAD_X * 2;
  const maxW = (innerW - ORDER_BUBBLE_INNER_GAP) / 2;
  const maxH = 54;
  const halfSpan = maxW / 2 + ORDER_BUBBLE_INNER_GAP / 2;
  return {
    maxW,
    maxH,
    centers: [
      { x: cx - halfSpan, y: cy },
      { x: cx + halfSpan, y: cy },
    ],
    checkScale: 0.62,
  };
}

// --- spawn ---
// 顾客刷怪选位：左右进场与空位规则

/** 按 x 从左到右：[左, 中, 右] */
function slotIndexesByX(slots) {
  return slots
    .map((s, i) => ({ i, x: s.x ?? 0 }))
    .sort((a, b) => a.x - b.x)
    .map(o => o.i);
}

/**
 * 左侧进场 → 只能左/中；右侧进场 → 只能中/右
 * @returns {{ fromLeft: boolean, slotIndex: number } | null}
 */
function pickSideAndSlot(mgr, freeIndexes) {
  if (!freeIndexes.length) return null;
  const byX = slotIndexesByX(mgr.slots);
  const leftIdx = byX[0];
  const midIdx = byX[1];
  const rightIdx = byX[2];

  const fromLeftSlots = [leftIdx, midIdx].filter(i => i != null && freeIndexes.includes(i));
  const fromRightSlots = [midIdx, rightIdx].filter(i => i != null && freeIndexes.includes(i));

  const sides = [];
  if (fromLeftSlots.length) sides.push({ fromLeft: true, slots: fromLeftSlots });
  if (fromRightSlots.length) sides.push({ fromLeft: false, slots: fromRightSlots });
  if (!sides.length) return null;

  let side;
  if (sides.length === 1) {
    side = sides[0];
  } else if (mgr._lastFromLeft == null) {
    side = sides[Math.floor(Math.random() * sides.length)];
  } else {
    const same = sides.find(s => s.fromLeft === mgr._lastFromLeft);
    const other = sides.find(s => s.fromLeft !== mgr._lastFromLeft);
    const roll = Math.random();
    if (roll < 0.35 && same) side = same;
    else if (roll < 0.8 && other) side = other;
    else side = sides[Math.floor(Math.random() * sides.length)];
  }

  const slotIndex = side.slots[Math.floor(Math.random() * side.slots.length)];
  mgr._lastFromLeft = side.fromLeft;
  return { fromLeft: side.fromLeft, slotIndex };
}

/** 创建并登记一位顾客；无可用订单时跳过 */
function spawnCustomer(mgr, { slotIndex, fromLeft, forceAngry, forceCalm }) {
  const slot = mgr.slots[slotIndex];
  if (!slot) return false;

  const stock =
    typeof mgr.getMaterialStock === 'function' ? (mgr.getMaterialStock() || {}) : {};
  const orderCounts = countActiveOrdersByDrink(mgr.customers);
  const spawnIndex = (mgr.spawnedCount || 0) + 1;
  const allowDual = spawnIndex > SINGLE_ORDER_SPAWN_LIMIT;
  const order = pickCustomerOrder(stock, orderCounts, { allowDual });
  if (!order) return false;

  for (const item of order.items) {
    mgr._ensureDrinkImage(item.id);
  }

  const W = mgr.getDesignWidth?.() ?? 390;
  const margin = mgr.getOffscreenMarginX?.() ?? 90;
  const startX = fromLeft ? -margin : W + margin;
  const endX = fromLeft ? -margin : W + margin;

  mgr.spawnedCount = spawnIndex;
  mgr.customers.push({
    id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    slotIndex,
    fromLeft,
    forceAngry: !!forceAngry,
    forceCalm: !!forceCalm,
    order,
    phase: 'enter',
    phaseT0: performance.now(),
    _lastTick: performance.now(),
    x: startX,
    y: slot.y,
    baseY: slot.y,
    targetX: slot.x,
    leaveX: endX,
    _enterFrom: startX,
    scale: mgr.getSlotScale(slot),
    walkSpeed: WALK_SPEED * (0.92 + Math.random() * 0.16),
    sprite: SPRITES.walk,
    flip: fromLeft,
    alpha: 1,
    bobY: 0,
    walkT0: performance.now(),
    showBubble: false,
    speakOn: false,
    remainMs: WAIT_MS,
  });

  mgr._ensureLoop();
  if (mgr.onFrame) mgr.onFrame();
  return true;
}

// --- update ---
// 顾客进出场状态机：走路、说话、等待、离场

function walkBob(c, now) {
  const t = (now - (c.walkT0 || now)) / 1000;
  // 平滑正弦上下颠，不用 abs（abs 会在谷底折一下，看起来像卡帧）
  c.bobY = Math.sin(t * Math.PI * 2 * WALK_BOB_HZ) * WALK_BOB_AMP;
}

function clearBob(c) {
  c.bobY = 0;
}

/** 匀速靠近目标，返回是否已到达 */
function moveToward(c, targetX, dt) {
  const dx = targetX - c.x;
  const speed = c.walkSpeed || WALK_SPEED;
  const step = speed * dt;
  if (Math.abs(dx) <= step) {
    c.x = targetX;
    return true;
  }
  c.x += Math.sign(dx) * step;
  return false;
}

/**
 * @param {CustomerManager} mgr
 */
function updateCustomers(mgr, now) {
  for (const c of mgr.customers) {
    // 单帧最大 33ms，避免卡顿后一次跳太远；也不要把步长锁在 50ms 造成肉眼可见的「一格一格」
    const rawDt = (now - (c._lastTick || now)) / 1000;
    const dt = Math.min(1 / 30, Math.max(0, rawDt));
    c._lastTick = now;
    const elapsed = now - c.phaseT0;

    if (c.phase === 'enter') {
      c.alpha = 1;
      c.sprite = SPRITES.walk;
      c.flip = c.fromLeft;
      walkBob(c, now);
      if (moveToward(c, c.targetX, dt)) {
        clearBob(c);
        c.phase = 'turn';
        c.phaseT0 = now;
        c.sprite = SPRITES.idle;
        c.flip = false;
      }
    } else if (c.phase === 'turn') {
      clearBob(c);
      c.sprite = SPRITES.idle;
      c.flip = false;
      c.showBubble = true;
      c.bubbleReveal = 0;
      c.phase = 'speak';
      c.phaseT0 = now;
    } else if (c.phase === 'speak') {
      clearBob(c);
      c.showBubble = true;
      const t = Math.min(1, elapsed / SPEAK_MS);
      c.bubbleReveal = 1 - Math.pow(1 - t, 3);
      const toggle = Math.floor(elapsed / SPEAK_TOGGLE_MS) % 2 === 0;
      c.speakOn = toggle;
      c.sprite = toggle ? SPRITES.speak : SPRITES.idle;
      c.flip = false;
      if (elapsed >= SPEAK_MS) {
        c.speakOn = false;
        c.sprite = SPRITES.idle;
        c.bubbleReveal = 1;
        c.phase = 'wait';
        c.phaseT0 = now;
        c.remainMs = WAIT_MS;
      }
    } else if (c.phase === 'wait') {
      clearBob(c);
      c.showBubble = true;
      c.bubbleReveal = 1;
      c.remainMs = Math.max(0, WAIT_MS - elapsed);
      const angry = c.forceAngry || (!c.forceCalm && c.remainMs <= ANGER_THRESHOLD_MS);
      c.sprite = angry ? SPRITES.angerIdle : SPRITES.idle;
      c.flip = false;
      if (elapsed >= WAIT_MS) {
        c.showBubble = false;
        c.outcome = c.outcome || 'fail';
        c.phase = 'leave';
        c.phaseT0 = now;
        c.walkT0 = now;
        c._leaveFrom = c.x;
        c.sprite = (c.forceAngry || !c.forceCalm) ? SPRITES.angerWalk : SPRITES.walk;
        c.flip = !c.fromLeft;
        if (c.outcome === 'fail' && !c._scored) {
          c._scored = true;
          if (mgr.onOrderComplete) mgr.onOrderComplete({ customer: c, success: false });
        }
        mgr._notifyLeft();
      }
    } else if (c.phase === 'success') {
      // 交付成功：气泡短暂展示淡出订单 + 绿√，再离场
      clearBob(c);
      c.showBubble = true;
      c.fulfilling = true;
      c.forceCalm = true;
      c.forceAngry = false;
      c.sprite = SPRITES.idle;
      c.flip = false;
      const t = Math.min(1, elapsed / SUCCESS_FLASH_MS);
      c.bubbleReveal = 1;
      c.orderFade = 1 - t * 0.82;
      c.checkProgress = 1 - Math.pow(1 - t, 3);
      if (elapsed >= SUCCESS_FLASH_MS) {
        c.showBubble = false;
        c.orderFade = 0;
        c.checkProgress = 1;
        c.phase = 'leave';
        c.phaseT0 = now;
        c.walkT0 = now;
        c._leaveFrom = c.x;
        c.sprite = SPRITES.walk;
        c.flip = !c.fromLeft;
        mgr._notifyLeft();
      }
    } else if (c.phase === 'leave') {
      c.alpha = 1;
      const useAngerWalk = c.outcome === 'success'
        ? false
        : (c.forceAngry || !c.forceCalm);
      c.sprite = useAngerWalk ? SPRITES.angerWalk : SPRITES.walk;
      c.flip = !c.fromLeft;
      walkBob(c, now);
      if (moveToward(c, c.leaveX, dt)) {
        c.phase = 'done';
      }
    }
  }
  mgr.customers = mgr.customers.filter(c => c.phase !== 'done');
}

// --- draw ---
// 顾客层绘制：人物、订单气泡、倒计时、编辑标记

/**
 * @param {CustomerManager} mgr
 */
function drawCustomers(mgr, renderer) {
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

function drawCustomerMarkers(mgr, renderer) {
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

  const { w: bw, h: bh } = getOrderBubbleSize();
  const bx = cx - bw / 2;
  const by = headTop - bh - ORDER_BUBBLE_GAP;
  const layout = getOrderDrinkLayout(items.length, cx, by, bh);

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

  const { maxW, maxH, centers, checkScale } = layout;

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
      drawMiniCheck(ctx, pos.x, pos.y, checkScale);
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

// --- manager ---

/**
 * 顾客层：绘制在 bgup 之上、bgdown 之下
 *
 * 流程：进场(human2) → 转身(human1) → 说话气泡 2s → 等待 25s（倒计时）→ 离场
 * 生气路径：等待剩余 <5s 切 anger1，离场用 anger2
 */
export class CustomerManager {
  constructor(onFrame) {
    this.onFrame = onFrame;
    this.onOrderComplete = null; // ({ customer, success }) => void
    /** @type {(() => Record<string, number>) | null} 桌上原料库存，点单偏好用 */
    this.getMaterialStock = null;
    this.images = {};
    this.drinkImages = {};
    this.slots = [];
    this.defaultScale = 0.32;
    this.previewSprite = SPRITES.idle;
    this.customers = [];
    this.spawnLocked = false;
    this._lastFromLeft = null;
    /** 本局已刷出的顾客数（决定单杯/双杯） */
    this.spawnedCount = 0;
    this._spritesRequested = false;
    this.reloadFromConfig(loadLayoutConfig());
  }

  reloadFromConfig(config) {
    const cfg = config || loadLayoutConfig();
    const c = cfg.customers || {};
    this.defaultScale = c.itemScale ?? 0.32;
    this.previewSprite = c.previewSprite || SPRITES.idle;
    this.slots = (c.positions || []).map(p => ({ ...p }));
    this._loadPreview();
  }

  _loadSprites() {
    for (const file of Object.values(SPRITES)) {
      const url = itemUrl(file);
      this.images[file] = getCachedImage(url);
      loadImage(url).then((img) => {
        this.images[file] = img;
      });
    }
  }

  ensureAssets() {
    if (!this._spritesRequested) {
      this._spritesRequested = true;
      this._loadSprites();
    }
    this._loadPreview();
  }

  _loadPreview() {
    const file = this.previewSprite;
    const url = itemUrl(file);
    if (!this.images[file]) this.images[file] = getCachedImage(url);
    loadImage(url).then((img) => {
      this.images[file] = img;
    });
  }

  _ensureDrinkImage(drinkId) {
    if (!drinkId) return null;
    if (this.drinkImages[drinkId]) return this.drinkImages[drinkId];
    const drink = getItem(drinkId);
    if (!drink?.sprite) return null;
    const url = itemUrl(drink.sprite);
    this.drinkImages[drinkId] = getCachedImage(url);
    loadImage(url).then((img) => {
      this.drinkImages[drinkId] = img;
      if (this.onFrame) this.onFrame();
    });
    return this.drinkImages[drinkId];
  }

  getSlotScale(slot) {
    if (slot?.itemScale != null) return slot.itemScale;
    return this.defaultScale;
  }

  getSlot(indexOrId) {
    if (typeof indexOrId === 'number') return this.slots[indexOrId] || null;
    return this.slots.find(s => s.id === indexOrId) || null;
  }

  getPreviewScreen(slot) {
    if (!slot) return null;
    const img = this.images[this.previewSprite];
    const scale = this.getSlotScale(slot);
    return this._spriteAt(slot.x, slot.y, img, scale);
  }

  _spriteAt(cx, cy, img, scale) {
    return spriteAt(cx, cy, img, scale, { anchor: 'feet', emptyHit: 40 });
  }

  pickSlot(px, py) {
    for (let i = this.slots.length - 1; i >= 0; i--) {
      const m = this.getPreviewScreen(this.slots[i]) || {
        x: this.slots[i].x - 18, y: this.slots[i].y - 18, w: 36, h: 36,
      };
      if (px >= m.x && px <= m.x + m.w && py >= m.y && py <= m.y + m.h) {
        return { index: i, id: this.slots[i].id, slot: this.slots[i] };
      }
    }
    return null;
  }

  _freeSlotIndexes() {
    const used = new Set(
      this.customers
        .filter(c => c.phase !== 'leave' && c.phase !== 'done')
        .map(c => c.slotIndex)
    );
    return this.slots.map((_, i) => i).filter(i => !used.has(i));
  }

  _isAtSlot(c) {
    return c.phase === 'turn' || c.phase === 'speak' || c.phase === 'wait' || c.phase === 'success';
  }

  _notifyLeft() {
    if (this.onCustomerLeft) this.onCustomerLeft();
  }

  /** 编辑器：立刻播放完整流程（mode: 'normal' | 'angry'） */
  playDemo(mode = 'normal') {
    this.clearAll();
    const pick = pickSideAndSlot(this, this.slots.map((_, i) => i));
    if (!pick) return;
    spawnCustomer(this, {
      slotIndex: pick.slotIndex,
      fromLeft: pick.fromLeft,
      forceAngry: mode === 'angry',
      forceCalm: mode === 'normal',
    });
  }

  /** 玩法：随机空位生成，最多 3 人 */
  trySpawnRandom() {
    if (this.spawnLocked) return false;
    const free = this._freeSlotIndexes();
    if (!free.length) return false;
    const pick = pickSideAndSlot(this, free);
    if (!pick) return false;
    return spawnCustomer(this, {
      slotIndex: pick.slotIndex,
      fromLeft: pick.fromLeft,
      forceAngry: false,
      forceCalm: false,
    });
  }

  getFreeSlotCount() {
    return this._freeSlotIndexes().length;
  }

  /** 仍占站位的人数（离场途中已腾位，不计） */
  getOccupiedCount() {
    return this.slots.length - this.getFreeSlotCount();
  }

  /** 正在等单（订单图标已展示）的顾客 */
  getWaitingCustomers() {
    return this.customers.filter(c => c.phase === 'wait' && !c.fulfilling);
  }

  getCustomerBodyRect(c) {
    const img = this.images[c.sprite];
    if (!img || !img.complete || img.naturalWidth <= 0) return null;
    const w = img.naturalWidth * c.scale;
    const h = img.naturalHeight * c.scale;
    const x = c.x;
    const y = (c.baseY ?? c.y) + (c.bobY || 0);
    return { x: x - w / 2, y: y - h, w, h, cx: x, cy: y };
  }

  getCustomerBubbleRect(c) {
    if (!c.showBubble || !c.order) return null;
    const body = this.getCustomerBodyRect(c);
    if (!body) return null;
    const items = getOrderItems(c.order);
    const { w: bw, h: bh } = getOrderBubbleSize(items.length);
    const by = body.y - bh - ORDER_BUBBLE_GAP;
    return { x: body.cx - bw / 2, y: by, w: bw, h: bh + ORDER_BUBBLE_TAIL + 2, cx: body.cx, cy: by + bh / 2 };
  }

  /** 点选等待中的顾客（可限定饮品 id：需仍缺这杯） */
  pickWaitingCustomerAt(px, py, drinkId = null) {
    const pad = 14;
    for (const c of this.getWaitingCustomers()) {
      if (drinkId && !orderNeedsDrink(c.order, drinkId)) continue;
      for (const r of [this.getCustomerBubbleRect(c), this.getCustomerBodyRect(c)]) {
        if (!r) continue;
        if (px >= r.x - pad && px <= r.x + r.w + pad && py >= r.y - pad && py <= r.y + r.h + pad) {
          return c;
        }
      }
    }
    return null;
  }

  /**
   * 用交付区商品完成订单里的一杯：优先最早等待的
   * @returns {object|null}
   */
  tryFulfillOrder(drinkId) {
    if (!drinkId) return null;
    const waiting = this.getWaitingCustomers()
      .filter(c => orderNeedsDrink(c.order, drinkId))
      .sort((a, b) => a.phaseT0 - b.phaseT0);
    const c = waiting[0];
    if (!c) return null;
    return this.tryFulfillCustomer(c, drinkId);
  }

  /**
   * 把一杯饮品交给指定顾客；双杯订单需交齐才离场
   * @returns {object|null}
   */
  tryFulfillCustomer(c, drinkId = null) {
    if (!c || c.phase !== 'wait' || c.fulfilling) return null;

    const items = getOrderItems(c.order);
    if (!items.length) return null;

    let targetId = drinkId;
    if (!targetId) {
      const pending = items.find((i) => !i.delivered);
      targetId = pending?.id || null;
    }
    if (!targetId || !orderNeedsDrink(c.order, targetId)) return null;
    if (!markOrderItemDelivered(c.order, targetId)) return null;

    // 还有未交的：只记一件，继续等
    if (!isOrderComplete(c.order)) {
      this._ensureLoop();
      if (this.onFrame) this.onFrame();
      return c;
    }

    c.fulfilling = true;
    c.outcome = 'success';
    c._scored = true;
    c.showBubble = true;
    c.bubbleReveal = 1;
    c.orderFade = 1;
    c.checkProgress = 0;
    c.forceCalm = true;
    c.forceAngry = false;
    c.phase = 'success';
    c.phaseT0 = performance.now();
    c._lastTick = performance.now();
    c.sprite = SPRITES.idle;
    c.flip = false;
    this._ensureLoop();
    if (this.onOrderComplete) this.onOrderComplete({ customer: c, success: true });
    if (this.onFrame) this.onFrame();
    return c;
  }

  clearAll() {
    this.customers = [];
    this._lastFromLeft = null;
    this.spawnedCount = 0;
    this._stopLoop();
    if (this.onFrame) this.onFrame();
  }

  /** 立刻清场并停止生成（回合结束） */
  freezeAndClear() {
    this.spawnLocked = true;
    this.clearAll();
  }

  setSpawnLocked(locked) {
    this.spawnLocked = !!locked;
  }

  /**
   * 由 Game 主循环每帧调用（不要自己再开 RAF，否则和主循环抢画会抖）
   */
  tick(now) {
    if (!this.customers.length) return;
    this._update(now);
  }

  /** 需要动画时通知 Game 挂上主循环；不再自开 RAF */
  _ensureLoop() {
    if (this.onNeedGameTick) this.onNeedGameTick();
  }

  _stopLoop() {
    // 主循环由 Game 常驻；兼容旧调用
  }

  _update(now) {
    updateCustomers(this, now);
  }

  draw(renderer) {
    drawCustomers(this, renderer);
  }

  drawMarkers(renderer) {
    drawCustomerMarkers(this, renderer);
  }
}

// --- spawn schedule ---
// 顾客刷怪时间：离场后 / 尝试生成后的下一次延迟

export function randRange(min, max) {
  return min + Math.random() * (max - min);
}

/** @returns {number|null} 建议的下一刷时间戳；null 表示不改 */
export function nextSpawnAfterLeave(now, freeSlots, currentSpawnAt) {
  if (freeSlots <= 0) return null;

  const roll = Math.random();
  let delay;
  if (roll < 0.5) delay = randRange(180, 750);
  else if (roll < 0.82) delay = randRange(750, 1700);
  else delay = randRange(1700, 3200);

  const at = now + delay;
  if (!currentSpawnAt || at < currentSpawnAt) return at;
  return null;
}

/** @returns {number} 下一刷时间戳 */
export function nextSpawnAfterAttempt(now, { spawned, occupied, free }) {
  if (free <= 0) return now + 1e9;

  if (!spawned) return now + randRange(350, 900);

  const roll = Math.random();
  let delay;
  if (occupied <= 0) {
    delay = randRange(200, 700);
  } else if (occupied === 1) {
    delay = randRange(350, 1200);
  } else if (occupied === 2) {
    if (roll < 0.4) delay = randRange(500, 1500);
    else if (roll < 0.75) delay = randRange(1800, 3400);
    else delay = randRange(3400, 5200);
  } else {
    delay = randRange(2500, 4500);
  }
  return now + delay;
}
