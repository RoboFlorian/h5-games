// 顾客系统：进场、点单、等待、离场与刷怪
import { loadLayoutConfig } from '../config/LayoutConfig.js';
import { getItem } from '../config/GameConfig.js';
import { itemUrl, loadImage, getCachedImage } from '../resources/AssetCache.js';
import { spriteAt } from '../core/SpriteGeom.js';
import { SPRITES, ORDER_BUBBLE_GAP, ORDER_BUBBLE_TAIL, getOrderBubbleSize } from './CustomerConstants.js';
import { pickSideAndSlot, spawnCustomer } from './CustomerSpawn.js';
import { updateCustomers } from './CustomerUpdate.js';
import { drawCustomers, drawCustomerMarkers } from './CustomerDraw.js';
import {
  getOrderItems,
  orderNeedsDrink,
  markOrderItemDelivered,
  isOrderComplete,
} from './MaterialSpawnPolicy.js';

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
