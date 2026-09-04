// 顾客系统（原 CustomerManager + Constants + Spawn + Update + Draw + SpawnSchedule）
import { loadLayoutConfig } from '../config/LayoutConfig.js';
import { getItem, getBubbleAddonIngredients } from '../config/GameConfig.js';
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
  getMaxCustomersForTier,
  getSpawnDelayScaleForTier,
  canDualOrderForTier,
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
/** 耐心条：剩余 ≤15s 橙色，≤5s 红色 */
const PATIENCE_ORANGE_MS = 15000;
const PATIENCE_RED_MS = 5000;
/** 交付成功：气泡内订单淡出 + 绿√，再离场 */
const SUCCESS_FLASH_MS = 720;
/** 定点出场：渐显 + 由远及近放大时长 */
const ENTER_MS = 780;
/** 出场起始缩放相对最终大小（当前配置 scale 为终点） */
const ENTER_SCALE_FROM = 0.78;
/** 出场上下轻晃幅度（像素） */
const ENTER_BOB_AMP = 3.2;
/** 出场轻晃频率（Hz） */
const ENTER_BOB_HZ = 2.1;
/** 走路匀速（设计像素/秒），仅离场使用 */
const WALK_SPEED = 96;
/** 颠簸幅度（像素）；略小更不「一顿一顿」 */
const WALK_BOB_AMP = 2.5;
/** 颠簸频率（Hz） */
const WALK_BOB_HZ = 1.6;

function easeOutCubic(t) {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

function easeOutQuad(t) {
  const x = Math.max(0, Math.min(1, t));
  return 1 - (1 - x) * (1 - x);
}

/** 订单气泡底板：有配方时略宽；素材以贴图叠在气泡上层，不按容器内嵌排版撑开 */
const ORDER_BUBBLE_W = 92;
const ORDER_BUBBLE_W_BASE = 64;
const ORDER_BUBBLE_H = 86;
const ORDER_BUBBLE_GAP = 6;
const ORDER_BUBBLE_TAIL = 9;
/** 底部固定留给商品名，贴图不得侵入 */
const ORDER_BUBBLE_NAME_BAND = 18;
/** 上半贴图区内边距 */
const ORDER_BUBBLE_STICKER_PAD_TOP = 5;
/** 成品贴图最大边（叠在气泡上半） */
const ORDER_DRINK_STICKER_MAX_W = 46;
const ORDER_DRINK_STICKER_MAX_H = 48;
/** 原料贴图边长 */
const ORDER_ADDON_STICKER = 24;
const ORDER_ADDON_STICKER_GAP = 2;
/** 人物右侧耐心条（在气泡外） */
const PATIENCE_BAR_W = 7;
const PATIENCE_BAR_H_RATIO = 0.48;

/** 当前要展示/交付的那一杯（未交付的第一杯；全交完则取最后一杯供成功闪白） */
function getActiveOrderItem(order) {
  const items = getOrderItems(order);
  if (!items.length) return null;
  return items.find((i) => !i.delivered) || items[items.length - 1];
}

/** @param {boolean} [hasAddons] 是否有非基底原料要展示 */
function getOrderBubbleSize(hasAddons = true) {
  return {
    w: hasAddons ? ORDER_BUBBLE_W : ORDER_BUBBLE_W_BASE,
    h: ORDER_BUBBLE_H,
  };
}

/**
 * 上半：成品 / 原料贴图（区域固定，不随内容改动侵占下方）
 * 下半：商品名居中，贴图不得遮挡
 */
function getOrderStickerLayout(cx, by, bh, hasAddons = true) {
  const { w: bw } = getOrderBubbleSize(hasAddons);
  const stickerTop = by + ORDER_BUBBLE_STICKER_PAD_TOP;
  const stickerBottom = by + bh - ORDER_BUBBLE_NAME_BAND;
  const stickerH = Math.max(20, stickerBottom - stickerTop);
  const drinkCy = stickerTop + stickerH * 0.5;
  const maxH = Math.min(ORDER_DRINK_STICKER_MAX_H, stickerH - 2);
  const nameY = by + bh - ORDER_BUBBLE_NAME_BAND * 0.5;
  const nameCx = cx;
  const nameMaxW = bw - 12;

  if (!hasAddons) {
    return {
      drinkCx: cx,
      drinkCy,
      maxW: Math.min(ORDER_DRINK_STICKER_MAX_W + 4, bw - 10),
      maxH,
      nameCx,
      nameY,
      nameMaxW,
      addonCx: cx,
      stickerTop,
      stickerBottom,
      checkScale: 0.45,
      hasAddons: false,
    };
  }

  const drinkCx = cx - bw * 0.18;
  const addonCx = cx + bw * 0.28;
  return {
    drinkCx,
    drinkCy,
    maxW: Math.min(ORDER_DRINK_STICKER_MAX_W, bw * 0.42),
    maxH,
    nameCx,
    nameY,
    nameMaxW,
    addonCx,
    stickerTop,
    stickerBottom,
    checkScale: 0.45,
    hasAddons: true,
  };
}

/** 按站位取气泡中心：始终对准人物中心，不左右偏移 */
function getBubbleCenterX(_mgr, _c, customerX) {
  return customerX;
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
 * 选空位；fromLeft 仅影响离场朝向（左/中偏左出，右/中偏右出）
 * @returns {{ fromLeft: boolean, slotIndex: number } | null}
 */
function pickSideAndSlot(mgr, freeIndexes) {
  if (!freeIndexes.length) return null;
  const byX = slotIndexesByX(mgr.slots);
  const leftIdx = byX[0];
  const midIdx = byX[1];
  const rightIdx = byX[2];

  const slotIndex = freeIndexes[Math.floor(Math.random() * freeIndexes.length)];
  let fromLeft;
  if (slotIndex === leftIdx) fromLeft = true;
  else if (slotIndex === rightIdx) fromLeft = false;
  else if (mgr._lastFromLeft == null) fromLeft = Math.random() < 0.5;
  else fromLeft = !mgr._lastFromLeft;

  mgr._lastFromLeft = fromLeft;
  return { fromLeft, slotIndex };
}

/** 创建并登记一位顾客；无可用订单时跳过 */
function spawnCustomer(mgr, { slotIndex, fromLeft, forceAngry, forceCalm }) {
  const slot = mgr.slots[slotIndex];
  if (!slot) return false;

  const stock =
    typeof mgr.getMaterialStock === 'function' ? (mgr.getMaterialStock() || {}) : {};
  const orderCounts = countActiveOrdersByDrink(mgr.customers);
  const spawnIndex = (mgr.spawnedCount || 0) + 1;
  const tier = typeof mgr.getDifficultyTier === 'function'
    ? (mgr.getDifficultyTier() | 0)
    : 3;
  const allowDual =
    spawnIndex > SINGLE_ORDER_SPAWN_LIMIT && canDualOrderForTier(tier);
  const order = pickCustomerOrder(stock, orderCounts, {
    allowDual,
    difficultyTier: tier,
  });
  if (!order) return false;

  for (const item of order.items) {
    mgr._ensureDrinkImage(item.id);
    for (const ingId of getBubbleAddonIngredients(item.id)) {
      mgr._ensureMaterialImage(ingId);
    }
  }

  const W = mgr.getDesignWidth?.() ?? 390;
  const margin = mgr.getOffscreenMarginX?.() ?? 90;
  const leaveX = fromLeft ? -margin : W + margin;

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
    // 直接出现在站位，不再从左右走进来
    x: slot.x,
    y: slot.y,
    baseY: slot.y,
    targetX: slot.x,
    leaveX,
    scale: mgr.getSlotScale(slot),
    /** 相对最终 scale 的出场缩放（由远及近 → 1） */
    enterScale: ENTER_SCALE_FROM,
    walkSpeed: WALK_SPEED * (0.92 + Math.random() * 0.16),
    sprite: SPRITES.idle,
    flip: false,
    alpha: 0,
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
// 顾客状态机：定点出场、说话、等待、离场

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
      // 定点出场：human1 渐显 + 轻微上下晃 + 由远及近放大（终点=配置 scale）
      const t = Math.min(1, elapsed / ENTER_MS);
      const reveal = easeOutCubic(t);
      c.x = c.targetX;
      c.sprite = SPRITES.idle;
      c.flip = false;
      c.alpha = reveal;
      c.enterScale = ENTER_SCALE_FROM + (1 - ENTER_SCALE_FROM) * easeOutQuad(t);
      const bobFade = 1 - t * 0.55;
      c.bobY = Math.sin((elapsed / 1000) * Math.PI * 2 * ENTER_BOB_HZ) * ENTER_BOB_AMP * bobFade;
      if (t >= 1) {
        c.alpha = 1;
        c.enterScale = 1;
        clearBob(c);
        c.showBubble = true;
        c.bubbleReveal = 0;
        c.phase = 'speak';
        c.phaseT0 = now;
      }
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
      // 交完一杯后下一单浮现：慢慢亮起；耐心 remainMs 不因此重置
      const br = c.bubbleReveal == null ? 1 : c.bubbleReveal;
      if (br < 1) {
        c.bubbleReveal = Math.min(1, br + dt / 0.36);
      } else {
        c.bubbleReveal = 1;
      }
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

  const drawScale = c.scale * (c.enterScale == null ? 1 : c.enterScale);
  const w = img.naturalWidth * drawScale;
  const h = img.naturalHeight * drawScale;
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

  // 耐心条在人物右侧（气泡外的红框位置）
  if (
    (c.phase === 'wait' || c.phase === 'speak')
    && alpha > 0.5
  ) {
    const barH = h * PATIENCE_BAR_H_RATIO;
    const barX = x + w * 0.42;
    const barY = y - h * 0.88;
    drawPatienceBarBeside(ctx, barX, barY, barH, getPatienceRatio(c), getPatienceRemainMs(c), alpha);
  }

  if (c.showBubble && c.order && alpha > 0.5) {
    drawBubble(mgr, renderer, c, x, y - h);
  }
}

function drawDrinkSticker(ctx, drinkImg, cx, cy, maxW, maxH, alpha) {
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
    ctx.fillStyle = 'rgba(90,64,48,0.25)';
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(maxW, maxH) * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** 成品商品名（原料不写字） */
function drawDrinkNameSticker(ctx, name, cx, y, maxW, alpha) {
  if (!name) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.fillStyle = '#5a4030';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let label = String(name);
  if (ctx.measureText(label).width > maxW) {
    while (label.length > 1 && ctx.measureText(`${label}…`).width > maxW) {
      label = label.slice(0, -1);
    }
    label = `${label}…`;
  }
  ctx.fillText(label, cx, y);
  ctx.restore();
}

function drawMiniCheck(ctx, cx, cy, scale = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.fillStyle = '#2ecc71';
  ctx.strokeText('✓', 0, 1);
  ctx.fillText('✓', 0, 1);
  ctx.restore();
}

function drawMiniCross(ctx, cx, cy, scale = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.fillStyle = '#e74c3c';
  ctx.strokeText('✕', 0, 1);
  ctx.fillText('✕', 0, 1);
  ctx.restore();
}

/**
 * 气泡上半：配方原料竖排贴图（底边不超过文字带，区域固定）
 */
function drawAddonStickersVertical(ctx, mgr, drinkId, addonCx, stickerTop, stickerBottom, alpha, cupState, checkScale, isFail = false) {
  const addons = getBubbleAddonIngredients(drinkId);
  if (!addons.length) return;
  const n = addons.length;
  const availH = Math.max(16, stickerBottom - stickerTop);
  const gap = n >= 3 ? 1 : ORDER_ADDON_STICKER_GAP;
  const size = Math.min(
    ORDER_ADDON_STICKER,
    Math.floor((availH - gap * (n - 1)) / n),
  );
  const totalH = n * size + (n - 1) * gap;
  let y = stickerTop + Math.max(0, (availH - totalH) / 2);
  const markScale = checkScale * (size / ORDER_ADDON_STICKER);

  for (const id of addons) {
    const img = mgr._ensureMaterialImage(id);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    if (img && img.complete && img.naturalWidth > 0) {
      const s = Math.min(size / img.naturalWidth, size / img.naturalHeight);
      const dw = img.naturalWidth * s;
      const dh = img.naturalHeight * s;
      ctx.drawImage(img, addonCx - dw / 2, y + (size - dh) / 2, dw, dh);
    } else {
      ctx.fillStyle = 'rgba(90,64,48,0.2)';
      ctx.beginPath();
      ctx.arc(addonCx, y + size / 2, size * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    if (cupState && cupState[id]) {
      const markX = addonCx + size * 0.32;
      const markY = y + size * 0.72;
      if (isFail) drawMiniCross(ctx, markX, markY, markScale);
      else drawMiniCheck(ctx, markX, markY, markScale);
    }
    y += size + gap;
  }
}

/**
 * 先画气泡白底，再把成品/原料当作上层贴图叠上去
 */
function drawBubble(mgr, renderer, c, customerX, headTop) {
  const ctx = renderer.ctx;
  const active = getActiveOrderItem(c.order);
  if (!active) return;

  const reveal = Math.max(0, Math.min(1, c.bubbleReveal == null ? 1 : c.bubbleReveal));
  const success = c.phase === 'success';
  const orderFade = success
    ? Math.max(0, Math.min(1, c.orderFade == null ? 1 : c.orderFade))
    : 1;
  const checkProgress = success
    ? Math.max(0, Math.min(1, c.checkProgress == null ? 0 : c.checkProgress))
    : 0;

  const addons = getBubbleAddonIngredients(active.id);
  const hasAddons = addons.length > 0;
  const { w: bw, h: bh } = getOrderBubbleSize(hasAddons);
  const cx = getBubbleCenterX(mgr, c, customerX);
  const bx = cx - bw / 2;
  const by = headTop - bh - ORDER_BUBBLE_GAP;
  const stickers = getOrderStickerLayout(cx, by, bh, hasAddons);

  let cupState = null;
  let cupFail = false;
  if (typeof mgr.getCupViewForSlot === 'function') {
    const view = mgr.getCupViewForSlot(c.slotIndex) || {};
    cupState = view.cupState || null;
    cupFail = !!view.isFail;
  } else if (typeof mgr.getSelectedCupState === 'function') {
    cupState = mgr.getSelectedCupState() || null;
  }

  // —— 底层：空白订单气泡 ——
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  ctx.strokeStyle = '#5a4030';
  ctx.lineWidth = 2;
  const r = 12;
  ctx.beginPath();
  ctx.moveTo(bx + r, by);
  ctx.arcTo(bx + bw, by, bx + bw, by + bh, r);
  ctx.arcTo(bx + bw, by + bh, bx, by + bh, r);
  ctx.arcTo(bx, by + bh, bx, by, r);
  ctx.arcTo(bx, by, bx + bw, by, r);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 尾巴尖仍对准人物中心，气泡本体可左右外移
  const tailBaseL = Math.min(cx - 7, customerX - 4);
  const tailBaseR = Math.max(cx + 7, customerX + 4);
  ctx.beginPath();
  ctx.moveTo(tailBaseL, by + bh);
  ctx.lineTo(tailBaseR, by + bh);
  ctx.lineTo(customerX, by + bh + ORDER_BUBBLE_TAIL);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  if (reveal <= 0.01) return;

  // —— 上层：成品 / 原料贴图仅在上半区；文字固定下半居中 ——
  const alpha = reveal * orderFade;
  const drinkImg = mgr._ensureDrinkImage(active.id);
  drawDrinkSticker(ctx, drinkImg, stickers.drinkCx, stickers.drinkCy, stickers.maxW, stickers.maxH, alpha);
  if (hasAddons) {
    drawAddonStickersVertical(
      ctx, mgr, active.id,
      stickers.addonCx, stickers.stickerTop, stickers.stickerBottom,
      alpha, cupState, stickers.checkScale, cupFail,
    );
  }
  const drinkName = getItem(active.id)?.name || active.name || '';
  drawDrinkNameSticker(
    ctx,
    drinkName,
    stickers.nameCx,
    stickers.nameY,
    stickers.nameMaxW,
    alpha,
  );

  // 全部交齐：大气泡绿√
  if (success && checkProgress > 0.01) {
    const pop = 0.65 + 0.35 * checkProgress;
    ctx.save();
    ctx.globalAlpha = reveal * Math.min(1, checkProgress * 1.4);
    ctx.translate(cx, by + bh / 2);
    ctx.scale(pop, pop);
    ctx.font = 'bold 42px sans-serif';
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

/** 耐心剩余比例 0~1 */
function getPatienceRatio(c) {
  return Math.max(0, Math.min(1, getPatienceRemainMs(c) / WAIT_MS));
}

/** 耐心剩余毫秒（说话阶段视为满格） */
function getPatienceRemainMs(c) {
  if (!c) return WAIT_MS;
  if (c.phase === 'wait') return Math.max(0, c.remainMs ?? WAIT_MS);
  return WAIT_MS;
}

/** 按剩余时间取耐心条填充色：绿 → 橙（≤15s）→ 红（≤5s） */
function getPatienceBarFillColor(remainMs) {
  if (remainMs <= PATIENCE_RED_MS) return '#e74c3c';
  if (remainMs <= PATIENCE_ORANGE_MS) return '#f39c12';
  return '#2ecc71';
}

/**
 * 人物右侧竖直耐心条（气泡外）：黑色描边 + 绿/橙/红填充
 * @param {CanvasRenderingContext2D} ctx
 */
function drawPatienceBarBeside(ctx, x, y, h, ratio, remainMs = WAIT_MS, alpha = 1) {
  const barW = PATIENCE_BAR_W;
  const r = Math.min(3, barW / 2);
  const t = Math.max(0, Math.min(1, ratio));
  const fillColor = getPatienceBarFillColor(remainMs);

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

  // 底槽
  ctx.beginPath();
  roundRectPath(ctx, x, y, barW, h, r);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.fill();

  // 剩余耐心（自下而上）
  const fillH = h * t;
  if (fillH > 0.5) {
    const fy = y + h - fillH;
    ctx.beginPath();
    roundRectPath(ctx, x, fy, barW, fillH, r);
    ctx.fillStyle = fillColor;
    ctx.fill();
  }

  // 整条外框黑色描边
  ctx.beginPath();
  roundRectPath(ctx, x, y, barW, h, r);
  ctx.strokeStyle = '#1a1a1a';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.restore();
}

function roundRectPath(ctx, x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// --- manager ---

/**
 * 顾客层：绘制在 bg 上半与 bgdown 之间
 *
 * 流程：定点出场(human1 渐显+轻晃+由远及近放大) → 说话气泡 2s → 等待 25s（倒计时）→ 离场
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
    this.materialImages = {};
    this.slots = [];
    this.defaultScale = 0.32;
    this.previewSprite = SPRITES.idle;
    this.customers = [];
    this.spawnLocked = false;
    this._lastFromLeft = null;
    /** 本局已刷出的顾客数（决定单杯/双杯） */
    this.spawnedCount = 0;
    this._spritesRequested = false;
    /** @type {((slotIndex: number) => { cupState: Record<string, boolean>|null, isFail: boolean })|null} */
    this.getCupViewForSlot = null;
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

  /**
   * 气泡加料图标：优先用 xx1.png 小料图（罐子图太大）；无 xx1 时直接用罐子图
   * @param {string} materialId
   */
  _ensureMaterialImage(materialId) {
    if (!materialId) return null;
    if (this.materialImages[materialId]) return this.materialImages[materialId];

    const mat = getItem(materialId);
    const jarUrl = mat?.sprite ? itemUrl(mat.sprite) : null;
    // scream 等已删除 xx1 的原料：不要再请求不存在的 *1.png
    const hasFlySprite = materialId !== 'scream';
    const flyUrl = hasFlySprite ? `./assets/item/${materialId}1.png` : null;

    if (flyUrl) {
      const cachedFly = getCachedImage(flyUrl);
      if (cachedFly?.naturalWidth > 0) {
        this.materialImages[materialId] = cachedFly;
        return cachedFly;
      }
      this.materialImages[materialId] = cachedFly;
      loadImage(flyUrl, { bake: false }).then((img) => {
        if (img?.naturalWidth > 0) {
          this.materialImages[materialId] = img;
          if (this.onFrame) this.onFrame();
          return;
        }
        // 没有 xx1 时退回罐子图
        if (!jarUrl) {
          this.materialImages[materialId] = null;
          return;
        }
        loadImage(jarUrl).then((jar) => {
          this.materialImages[materialId] = jar?.naturalWidth > 0 ? jar : null;
          if (this.onFrame) this.onFrame();
        }).catch(() => {
          this.materialImages[materialId] = null;
        });
      }).catch(() => {
        if (!jarUrl) {
          this.materialImages[materialId] = null;
          return;
        }
        loadImage(jarUrl).then((jar) => {
          this.materialImages[materialId] = jar?.naturalWidth > 0 ? jar : null;
          if (this.onFrame) this.onFrame();
        }).catch(() => {
          this.materialImages[materialId] = null;
        });
      });
      return this.materialImages[materialId];
    }

    if (!jarUrl) {
      this.materialImages[materialId] = null;
      return null;
    }
    const cachedJar = getCachedImage(jarUrl);
    this.materialImages[materialId] = cachedJar;
    loadImage(jarUrl).then((jar) => {
      this.materialImages[materialId] = jar?.naturalWidth > 0 ? jar : null;
      if (this.onFrame) this.onFrame();
    }).catch(() => {
      this.materialImages[materialId] = null;
    });
    return this.materialImages[materialId];
  }

  getSlotScale(slot) {
    if (slot?.itemScale != null) return slot.itemScale;
    return this.defaultScale;
  }

  getSlot(indexOrId) {
    if (typeof indexOrId === 'number') return this.slots[indexOrId] || null;
    return this.slots.find(s => s.id === indexOrId) || null;
  }

  /**
   * 面前托盘配错 / 扔掉：等待中的客人变生气或消气
   * （倒计时将尽的生气逻辑仍由 remainMs 控制，互不覆盖）
   * @param {number} slotIndex
   * @param {boolean} failed
   */
  setBrewFailAtSlot(slotIndex, failed) {
    if (slotIndex < 0 || slotIndex > 2) return;
    let changed = false;
    for (const c of this.customers) {
      if (c.slotIndex !== slotIndex) continue;
      if (c.phase === 'leave' || c.phase === 'done' || c.phase === 'success') continue;
      // 成功交付强制冷静的不要再被配错打断
      if (c.forceCalm && c.phase === 'success') continue;
      const next = !!failed;
      if (c.forceAngry !== next) {
        c.forceAngry = next;
        changed = true;
      }
      // 配错时立刻切生气立绘；扔掉后若还没进入倒计时生气窗口则回 idle
      if (c.phase === 'wait') {
        const timedAngry = !c.forceCalm && c.remainMs <= ANGER_THRESHOLD_MS;
        const angry = c.forceAngry || timedAngry;
        const nextSprite = angry ? SPRITES.angerIdle : SPRITES.idle;
        if (c.sprite !== nextSprite) {
          c.sprite = nextSprite;
          changed = true;
        }
      } else if (c.phase === 'speak' && next) {
        // 说话阶段配错：说完进入 wait 后会用 forceAngry
        changed = true;
      }
    }
    if (changed && this.onFrame) this.onFrame();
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
    return c.phase === 'enter' || c.phase === 'speak' || c.phase === 'wait' || c.phase === 'success';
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

  /** 玩法：随机空位生成；人数上限随难度档位 */
  trySpawnRandom() {
    if (this.spawnLocked) return false;
    if (this.getSpawnRoom() <= 0) return false;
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

  /** 当前难度档（由 Game 注入；缺省按满级） */
  _resolveDifficultyTier() {
    if (typeof this.getDifficultyTier === 'function') {
      return this.getDifficultyTier() | 0;
    }
    return 3;
  }

  /** 还能再刷几人（受站位空位与难度人数上限共同约束） */
  getSpawnRoom() {
    const maxC = getMaxCustomersForTier(this._resolveDifficultyTier());
    const roomByCap = Math.max(0, maxC - this.getOccupiedCount());
    return Math.min(this.getFreeSlotCount(), roomByCap);
  }

  getFreeSlotCount() {
    return this._freeSlotIndexes().length;
  }

  /** 仍占站位的人数（离场途中已腾位，不计） */
  getOccupiedCount() {
    return this.slots.length - this.getFreeSlotCount();
  }

  /** 已有订单、可接杯的顾客（进场/说话/等待均可交，不必等倒计时） */
  getWaitingCustomers() {
    return this.customers.filter(c => this.canAcceptDelivery(c));
  }

  /**
   * 订单在生成时已定好：进场、说话、等待阶段都能收杯
   * @param {object} c
   */
  canAcceptDelivery(c) {
    if (!c || c.fulfilling || !c.order) return false;
    return c.phase === 'enter' || c.phase === 'speak' || c.phase === 'wait';
  }

  /**
   * 有订单的顾客里，选耐心剩余最少、且托盘格可选的那一格（一对一站位）
   * 无合适客人时返回 -1（交给托盘按顺序选）
   * @param {(slotIndex: number) => boolean} [isSlotOk]
   * @returns {number}
   */
  getMostUrgentSelectableTraySlot(isSlotOk) {
    const list = this.customers.filter((c) => (
      this.canAcceptDelivery(c)
      && c.slotIndex != null
      && c.slotIndex >= 0
      && c.slotIndex <= 2
    ));
    if (!list.length) return -1;

    list.sort((a, b) => {
      const ra = a.phase === 'wait' ? Math.max(0, a.remainMs ?? WAIT_MS) : WAIT_MS;
      const rb = b.phase === 'wait' ? Math.max(0, b.remainMs ?? WAIT_MS) : WAIT_MS;
      if (ra !== rb) return ra - rb;
      return (a.phaseT0 || 0) - (b.phaseT0 || 0);
    });

    for (const c of list) {
      const slot = c.slotIndex;
      if (typeof isSlotOk === 'function' && !isSlotOk(slot)) continue;
      return slot;
    }
    return -1;
  }

  getCustomerBodyRect(c) {
    const img = this.images[c.sprite];
    if (!img || !img.complete || img.naturalWidth <= 0) return null;
    const drawScale = c.scale * (c.enterScale == null ? 1 : c.enterScale);
    const w = img.naturalWidth * drawScale;
    const h = img.naturalHeight * drawScale;
    const x = c.x;
    const y = (c.baseY ?? c.y) + (c.bobY || 0);
    return { x: x - w / 2, y: y - h, w, h, cx: x, cy: y };
  }

  getCustomerBubbleRect(c) {
    if (!c.showBubble || !c.order) return null;
    const body = this.getCustomerBodyRect(c);
    if (!body) return null;
    const active = getActiveOrderItem(c.order);
    const hasAddons = !!(active && getBubbleAddonIngredients(active.id).length);
    const { w: bw, h: bh } = getOrderBubbleSize(hasAddons);
    const bubbleCx = getBubbleCenterX(this, c, body.cx);
    const by = body.y - bh - ORDER_BUBBLE_GAP;
    return { x: bubbleCx - bw / 2, y: by, w: bw, h: bh + ORDER_BUBBLE_TAIL + 2, cx: bubbleCx, cy: by + bh / 2 };
  }

  /** 点选可接杯的顾客（进场/说话/等待；可限定饮品 id） */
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
   * 用交付区商品完成订单里的一杯：优先最早可接的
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
   * 进场/说话阶段也可交（订单生成时已定好，不必等倒计时）
   * @returns {object|null}
   */
  tryFulfillCustomer(c, drinkId = null) {
    if (!this.canAcceptDelivery(c)) return null;

    const items = getOrderItems(c.order);
    if (!items.length) return null;

    // 严格按顺序：只能交当前气泡展示的那一杯
    const pending = items.find((i) => !i.delivered);
    if (!pending) return null;
    const targetId = pending.id;
    if (drinkId && drinkId !== targetId) return null;
    if (!markOrderItemDelivered(c.order, targetId)) return null;

    // 还有未交的：进入/保持等待，浮现下一单；提前交单则从现在开始倒计时
    if (!isOrderComplete(c.order)) {
      c.showBubble = true;
      c.bubbleReveal = 0;
      c.speakOn = false;
      c.sprite = SPRITES.idle;
      c.flip = false;
      c.alpha = 1;
      c.enterScale = 1;
      if (c.phase === 'enter' || c.phase === 'speak') {
        c.phase = 'wait';
        c.phaseT0 = performance.now();
        c.remainMs = WAIT_MS;
        c._lastTick = performance.now();
      }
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
    c.speakOn = false;
    c.alpha = 1;
    c.enterScale = 1;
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
export function nextSpawnAfterLeave(now, freeSlots, currentSpawnAt, tier = 0) {
  if (freeSlots <= 0) return null;

  const scale = getSpawnDelayScaleForTier(tier);
  const roll = Math.random();
  let delay;
  if (roll < 0.5) delay = randRange(180, 750);
  else if (roll < 0.82) delay = randRange(750, 1700);
  else delay = randRange(1700, 3200);

  const at = now + delay * scale;
  if (!currentSpawnAt || at < currentSpawnAt) return at;
  return null;
}

/** @returns {number} 下一刷时间戳 */
export function nextSpawnAfterAttempt(now, { spawned, occupied, free, tier = 0 }) {
  if (free <= 0) return now + 1e9;

  const scale = getSpawnDelayScaleForTier(tier);
  if (!spawned) return now + randRange(350, 900) * scale;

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
  return now + delay * scale;
}
