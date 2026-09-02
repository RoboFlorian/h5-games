// 玩法场景：托盘冲泡（货架原料 + 水杯 + 空杯 bottle）
import { WorkAreas } from '../systems/WorkAreas.js';
import { WoodProp } from '../systems/WoodProp.js';
import { WaterProp } from '../systems/WaterProp.js';
import { StaticProp } from '../systems/StaticProp.js';
import { CupBrew } from '../systems/CupBrew.js';
import { loadLayoutConfig } from '../config/LayoutConfig.js';
import { loadImage, getCachedImage } from '../resources/AssetCache.js';
import { getShelfMaterialKindsForTier } from '../systems/MaterialSpawnPolicy.js';

/** 货架 8 格：左→右、上→下（罐子落点，对齐原托盘列） */
const SHELF_JAR_SLOTS = [
  { x: 52, y: 525 },
  { x: 142, y: 525 },
  { x: 232, y: 525 },
  { x: 322, y: 525 },
  { x: 52, y: 628 },
  { x: 142, y: 628 },
  { x: 232, y: 628 },
  { x: 322, y: 628 },
];
/**
 * 上下分屏背景：上图 → 顾客层 → 下图（顾客在柜台后，杯子在柜台上）
 * @param {import('../core/Renderer.js').Renderer} renderer
 * @param {HTMLImageElement|null} bgUp
 * @param {HTMLImageElement|null} bgDown
 * @param {{
 *   customers?: { draw: Function, drawMarkers: Function } | null,
 *   hideCustomers?: boolean,
 *   showCustomerMarkers?: boolean,
 *   layer?: 'all' | 'up' | 'down',
 * }} [options]
 */
function drawSplitBackground(renderer, bgUp, bgDown, options = {}) {
  const W = renderer.designWidth;
  const H = renderer.designHeight;
  const layer = options.layer || 'all';
  const upOk = bgUp && bgUp.complete && bgUp.naturalWidth > 0;
  const downOk = bgDown && bgDown.complete && bgDown.naturalWidth > 0;

  let upH = H * 0.4;
  let downY = upH;
  let downH = H - upH;
  if (upOk && downOk) {
    const total = bgUp.naturalHeight + bgDown.naturalHeight;
    upH = H * (bgUp.naturalHeight / total);
    downY = upH;
    downH = H - upH;
  }

  if (layer === 'all' || layer === 'up') {
    if (upOk) renderer.drawImage(bgUp, 0, 0, W, upH);
  }

  if (layer === 'all') {
    if (!options.hideCustomers && options.customers) {
      options.customers.draw(renderer);
    }
    if (options.showCustomerMarkers && options.customers) {
      options.customers.drawMarkers(renderer);
    }
  }

  if (layer === 'all' || layer === 'down') {
    if (downOk) renderer.drawImage(bgDown, 0, downY, W, downH);
  }
}

/** 货架原料：kind → 布局字段 / 默认贴图（牛奶已迁到柜台，与水壶同层） */
const SHELF_MATERIALS = [
  ['tea', 'teaProp', './assets/item/tea.png'],
  ['sugar', 'sugarProp', './assets/item/sugar.png'],
  ['lemon', 'lemonProp', './assets/item/lemon.png'],
  ['starsugar', 'starsugarProp', './assets/item/starsugar.png'],
  ['coffee', 'coffeeProp', './assets/item/coffee.png'],
  ['baboo', 'babooProp', './assets/item/baboo.png'],
  ['scream', 'screamProp', './assets/item/scream.png'],
];

/** 柜台设备：布局字段 / 默认贴图 / 默认缩放 */
const COUNTER_PROPS = [
  ['coffeemachineProp', './assets/item/coffeemachine.png', 0.30],
];

/** 成品提交：先在托盘上停一下，再飞向顾客并缩小消失 */
const DELIVER_HOLD_MS = 220;
const DELIVER_FLY_MS = 520;

function easeOutCubic(t) {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

export class PlayScene {
  constructor(game) {
    this.game = game;
    this.id = 'A';
    this.bgUpImage = null;
    this.bgDownImage = null;
    this._bgUpUrl = null;
    this._bgDownUrl = null;

    const layout = game.layoutA || game.layout || loadLayoutConfig('A');
    this.applyBackgroundFromConfig(layout, {
      down: './assets/ui/bgdown.png',
    });

    const redraw = () => this.game.requestDraw();
    this.workAreas = new WorkAreas(redraw);
    this.woodProp = new WoodProp(redraw);
    this.waterProp = new WaterProp(redraw);
    /** 柜台空杯：水壶左侧，点击往圆托盘放杯 */
    this.bottleProp = new StaticProp(
      'bottleProp',
      './assets/item/bottle.png',
      0.51,
      redraw,
      { shadow: { rxRatio: 0.34, ryRatio: 0.05, opacity: 0.28, offsetXRatio: -0.08 } },
    );
    /** 柜台牛奶：空杯与水壶之间，倾倒加牛奶基底 */
    this.milkProp = new StaticProp(
      'milkProp',
      './assets/item/milk.png',
      0.55,
      redraw,
      { shadow: { rxRatio: 0.34, ryRatio: 0.05, opacity: 0.28, offsetXRatio: -0.04 } },
    );
    /** 货架原料下方的方形木质托盘 */
    this.shelfTrayProp = new StaticProp(
      'shelfTrayProp',
      './assets/item/wood.png',
      0.21,
      redraw,
    );
    /** @type {Record<string, import('../systems/StaticProp.js').StaticProp>} */
    this.materialProps = {};
    for (const [kind, configKey, sprite] of SHELF_MATERIALS) {
      this.materialProps[kind] = new StaticProp(configKey, sprite, 0.44, redraw);
    }
    /** @type {Record<string, import('../systems/StaticProp.js').StaticProp>} */
    this.counterProps = {};
    for (const [configKey, sprite, scale] of COUNTER_PROPS) {
      this.counterProps[configKey] = new StaticProp(configKey, sprite, scale, redraw);
    }
    this.cupBrew = new CupBrew(this.workAreas, redraw, {
      waterProp: this.waterProp,
      milkProp: this.milkProp,
      materialProps: this.materialProps,
      getDifficultyTier: () => {
        if (typeof this.game?.customers?.getDifficultyTier === 'function') {
          return this.game.customers.getDifficultyTier();
        }
        return 3;
      },
    });
    this.workAreas.onCupRemoved = (slotIndex) => this.cupBrew.clearSlot(slotIndex);
    Object.defineProperty(this.workAreas, 'lockCups', {
      get: () => this.cupBrew.isBusy,
      configurable: true,
    });
    Object.defineProperty(this.waterProp, 'suppressDraw', {
      get: () => this.cupBrew.hideWaterHome,
      configurable: true,
    });
    Object.defineProperty(this.milkProp, 'suppressDraw', {
      get: () => this.cupBrew.hideMilkHome,
      configurable: true,
    });
    /** @type {object[]} 成品飞向顾客的提交动画 */
    this.deliverAnims = [];
    /** 上次同步货架时的难度档；-1 表示未同步 */
    this._shelfTier = -1;
    this.syncShelfForDifficulty(true);
  }

  get isDragging() {
    return this.workAreas.isDraggingCup;
  }

  get hasActiveLongPress() {
    return this.cupBrew.isBusy || this.workAreas.isDraggingCup;
  }

  _setBackgrounds(upUrl, downUrl) {
    this._bgUpUrl = upUrl;
    this._bgDownUrl = downUrl;
    this.bgUpImage = getCachedImage(upUrl);
    this.bgDownImage = getCachedImage(downUrl);
  }

  applyBackgroundFromConfig(cfg, defaults = {}) {
    const up = cfg?.assets?.backgroundUp || defaults.up || './assets/ui/bgup.png';
    const down = cfg?.assets?.backgroundDown || defaults.down || './assets/ui/bgdown.png';
    this._setBackgrounds(up, down);
  }

  ensureBackgroundAssets() {
    if (this._bgUpUrl) {
      loadImage(this._bgUpUrl).then((img) => { this.bgUpImage = img; });
    }
    if (this._bgDownUrl) {
      loadImage(this._bgDownUrl).then((img) => { this.bgDownImage = img; });
    }
  }

  reloadFromConfig(cfg) {
    this.workAreas.reloadFromConfig(cfg);
    this.woodProp.reloadFromConfig(cfg);
    this.waterProp.reloadFromConfig(cfg);
    this.bottleProp.reloadFromConfig(cfg);
    this.milkProp.reloadFromConfig(cfg);
    this.shelfTrayProp.reloadFromConfig(cfg);
    for (const prop of Object.values(this.materialProps)) prop.reloadFromConfig(cfg);
    for (const prop of Object.values(this.counterProps)) prop.reloadFromConfig(cfg);
    this.applyBackgroundFromConfig(cfg, {
      down: './assets/ui/bgdown.png',
    });
    this._shelfTier = -1;
    this.syncShelfForDifficulty(true);
  }

  drawBackground(renderer, options = {}) {
    drawSplitBackground(renderer, this.bgUpImage, this.bgDownImage, options);
  }

  ensureAssets() {
    this.ensureBackgroundAssets();
    this.workAreas._loadImages();
    this.woodProp._loadImage();
    this.waterProp._loadImage();
    this.bottleProp._loadImage();
    this.milkProp._loadImage();
    this.shelfTrayProp._loadImage();
    for (const prop of Object.values(this.materialProps)) prop._loadImage();
    for (const prop of Object.values(this.counterProps)) prop._loadImage();
  }

  resetPlay() {
    this.workAreas.resetPlay();
    this.cupBrew.resetPlay();
    this.deliverAnims = [];
    this.syncShelfForDifficulty(true);
  }

  /**
   * 按当前难度只显示需要的货架原料，并按左→右、上→下填入 8 格
   * 水/牛奶始终在柜台，不占货架格
   * @param {boolean} [force]
   */
  syncShelfForDifficulty(force = false) {
    const tier = typeof this.cupBrew?._difficultyTier === 'function'
      ? this.cupBrew._difficultyTier()
      : 3;
    if (!force && tier === this._shelfTier) return;
    this._shelfTier = tier;

    const kinds = getShelfMaterialKindsForTier(tier);

    for (const [kind] of SHELF_MATERIALS) {
      const prop = this.materialProps[kind];
      if (!prop) continue;
      const idx = kinds.indexOf(kind);
      if (idx >= 0 && idx < SHELF_JAR_SLOTS.length) {
        const slot = SHELF_JAR_SLOTS[idx];
        prop.setShelfSlot({
          x: slot.x,
          y: slot.y,
          itemScale: prop.defaultScale,
        }, true);
      } else {
        prop.setShelfSlot(null, false);
      }
    }

    if (this.game?.requestDraw) this.game.requestDraw();
  }

  tickGameplay(now = performance.now()) {
    let need = this.cupBrew.tick(now);
    if (this._tickDeliverAnims(now)) need = true;
    // 选中箭头 / 未选杯指引 / 拖杯子 / 废品丢弃区呼吸光圈 → 持续重绘
    if (
      this.workAreas.selectedSlot >= 0
      || this.workAreas.needsSelectHintRedraw(now)
      || this.workAreas.isDraggingCup
      || this.workAreas.hasFailCup()
    ) need = true;
    return need;
  }

  isSlotDelivering(slotIndex) {
    return !!this.workAreas.deliveringSlots?.[slotIndex];
  }

  /**
   * 开始提交飞杯：托盘上短暂停留 → 飞向顾客并缩小消失 → 回调完成订单
   * @param {{
   *   slotIndex: number,
   *   drinkId: string,
   *   toX: number,
   *   toY: number,
   *   onComplete?: () => void,
   * }} opts
   * @returns {boolean}
   */
  startDeliverFly(opts) {
    const slotIndex = opts?.slotIndex;
    if (slotIndex == null || slotIndex < 0 || slotIndex > 2) return false;
    if (!this.workAreas.placedSlots[slotIndex]) return false;
    if (this.workAreas.deliveringSlots[slotIndex]) return false;
    if (this.workAreas.dragSlot === slotIndex) return false;
    const brewAnim = this.cupBrew.activeAnim;
    if (brewAnim && !brewAnim.returnHome && brewAnim.slotIndex === slotIndex) return false;
    if (this.cupBrew.queue.some(q => q.slotIndex === slotIndex && !q.returnHome)) return false;

    const drinkId = opts.drinkId || this.cupBrew.getSlotDrinkId(slotIndex);
    if (!drinkId || drinkId !== this.cupBrew.getSlotDrinkId(slotIndex)) return false;

    const cup = this.workAreas.getPlacedCupScreen(slotIndex);
    if (!cup?.img || cup.img.naturalWidth <= 0) return false;

    this.workAreas.setDelivering(slotIndex, true);
    this.deliverAnims.push({
      slotIndex,
      drinkId,
      img: cup.img,
      fromX: cup.x + cup.w * 0.5,
      fromY: cup.y + cup.h * 0.5,
      fromW: cup.w,
      fromH: cup.h,
      toX: opts.toX,
      toY: opts.toY,
      t0: performance.now(),
      onComplete: typeof opts.onComplete === 'function' ? opts.onComplete : null,
    });
    if (this.game?.requestDraw) this.game.requestDraw();
    return true;
  }

  _tickDeliverAnims(now) {
    if (!this.deliverAnims.length) return false;
    const done = [];
    for (let i = 0; i < this.deliverAnims.length; i++) {
      const anim = this.deliverAnims[i];
      const elapsed = now - anim.t0;
      if (elapsed >= DELIVER_HOLD_MS + DELIVER_FLY_MS) done.push(i);
    }
    for (let i = done.length - 1; i >= 0; i--) {
      const anim = this.deliverAnims[done[i]];
      this.deliverAnims.splice(done[i], 1);
      this.workAreas.removeSlot(anim.slotIndex);
      try {
        anim.onComplete?.();
      } catch (err) {
        console.error('[PlayScene.deliverComplete]', err);
      }
    }
    return true;
  }

  _drawDeliverAnims(renderer) {
    if (!this.deliverAnims.length) return;
    const ctx = renderer.ctx;
    const now = performance.now();
    for (const anim of this.deliverAnims) {
      const img = anim.img;
      if (!img || !img.complete || img.naturalWidth <= 0) continue;
      const elapsed = now - anim.t0;
      let cx = anim.fromX;
      let cy = anim.fromY;
      let scale = 1;
      let alpha = 1;
      if (elapsed <= DELIVER_HOLD_MS) {
        // 停在托盘上，让玩家看清成品
        scale = 1;
        alpha = 1;
      } else {
        const t = easeOutCubic(Math.min(1, (elapsed - DELIVER_HOLD_MS) / DELIVER_FLY_MS));
        cx = anim.fromX + (anim.toX - anim.fromX) * t;
        cy = anim.fromY + (anim.toY - anim.fromY) * t;
        scale = 1 - t * 0.78;
        alpha = 1 - t * 0.92;
      }
      const w = anim.fromW * scale;
      const h = anim.fromH * scale;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
      ctx.restore();
    }
  }

  /** 托盘成品交付：按站位取杯（顾客只拿面前那一格）——立即移除，无飞行动画 */
  takeDeliverMatching(drinkId, slotIndex = null) {
    if (!drinkId) return null;
    const indexes = slotIndex == null
      ? [0, 1, 2]
      : [slotIndex];
    for (const i of indexes) {
      if (i < 0 || i > 2) continue;
      if (!this.workAreas.placedSlots[i]) continue;
      if (this.workAreas.deliveringSlots[i]) continue;
      // 这杯还在加料/拖动中，先不拿走
      if (this.workAreas.dragSlot === i) continue;
      const anim = this.cupBrew.activeAnim;
      if (anim && !anim.returnHome && anim.slotIndex === i) continue;
      if (this.cupBrew.queue.some(q => q.slotIndex === i && !q.returnHome)) continue;

      const id = this.cupBrew.getSlotDrinkId(i);
      if (id !== drinkId) continue;
      this.workAreas.removeSlot(i);
      return { slotIndex: i, drinkId: id };
    }
    return null;
  }

  /**
   * 指定托盘格当前成品 id（没有杯子或未成形 / 正在飞交则为 null）
   * @param {number} slotIndex
   */
  getTrayDrinkId(slotIndex) {
    if (slotIndex < 0 || slotIndex > 2) return null;
    if (!this.workAreas.placedSlots[slotIndex]) return null;
    if (this.workAreas.deliveringSlots[slotIndex]) return null;
    return this.cupBrew.getSlotDrinkId(slotIndex);
  }

  drawGameplay(renderer) {
    this.woodProp.draw(renderer);
    this.bottleProp.draw(renderer);
    this.milkProp.draw(renderer);
    this.waterProp.draw(renderer);
    // 倒水/倒奶动画在货架侧时先画容器，保持柠檬等原料仍压在前方
    this.cupBrew.drawBehindMaterials(renderer);
    // 货架原料下方方形托盘已取消，不再绘制 shelfTrayProp
    for (const prop of Object.values(this.materialProps)) prop.draw(renderer);
    for (const prop of Object.values(this.counterProps)) prop.draw(renderer);
    this.workAreas.draw(renderer);
    this.workAreas.drawPlacedCups(renderer);
    this.cupBrew.draw(renderer);
    // 飞杯画在最上层，飞越柜台到顾客
    this._drawDeliverAnims(renderer);
  }

  onPointerDown(pos, redraw, _pointerId = 0) {
    if (this.cupBrew.isBusy) {
      return { handled: true, delivered: false };
    }

    if (this.workAreas.beginCupDrag(pos.x, pos.y)) {
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }

    if (this.waterProp.pickHit(pos.x, pos.y)) {
      this.cupBrew.tryApply('water');
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }
    if (this.milkProp.pickHit(pos.x, pos.y)) {
      this.cupBrew.tryApply('milk');
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }
    for (const [kind, prop] of Object.entries(this.materialProps)) {
      if (prop.pickHit(pos.x, pos.y)) {
        this.cupBrew.tryApply(kind);
        if (redraw) redraw();
        return { handled: true, delivered: false };
      }
    }

    if (this.bottleProp.pickHit(pos.x, pos.y)) {
      const place = this.workAreas.placeEmptyCup();
      if (place === 'full') {
        this.cupBrew.showHint('当前托盘已满');
      }
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }

    // 点空白处：保持当前选中不变（取消选中靠提交后无匹配顺延 / 玩家另选）
    return { handled: true, delivered: false };
  }

  onPointerMove(pos, redraw) {
    if (this.workAreas.moveCupDrag(pos.x, pos.y)) {
      if (redraw) redraw();
      return true;
    }
    return false;
  }

  onPointerUp(pos, redraw) {
    if (this.workAreas.isDraggingCup) {
      this.workAreas.endCupDrag(pos?.x, pos?.y);
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }
    return { handled: false, delivered: false };
  }
}
