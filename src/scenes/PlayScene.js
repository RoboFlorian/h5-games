// 玩法场景：托盘冲泡（货架原料 + 水杯 + 空杯 bottle）
import { WorkAreas } from '../systems/WorkAreas.js';
import { WoodProp } from '../systems/WoodProp.js';
import { StaticProp } from '../systems/StaticProp.js';
import { CupBrew } from '../systems/CupBrew.js';
import { loadLayoutConfig } from '../config/LayoutConfig.js';
import { loadImage, getCachedImage } from '../resources/AssetCache.js';
import { getShelfMaterialKindsForTier } from '../systems/MaterialSpawnPolicy.js';

/** 货架 8 格：左→右、上→下（上下行拉开间距，避免同列罐子看起来黏在一起） */
const SHELF_JAR_SLOTS = [
  { x: 52, y: 498 },
  { x: 142, y: 498 },
  { x: 232, y: 498 },
  { x: 322, y: 498 },
  { x: 52, y: 628 },
  { x: 142, y: 628 },
  { x: 232, y: 628 },
  { x: 322, y: 628 },
];

/** 旧版 bgup 相对 bgdown 的高度比，用于从整页 bg.png 裁出上半 */
const BG_UP_TO_DOWN_RATIO = 397 / 627;

/**
 * 上下分屏背景：上图 → 顾客层 → 下图（顾客在柜台后）
 * 等比 cover 铺满设计区（不拉伸变形）；左右多出的部分居中裁切。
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
  const ctx = renderer.ctx;
  const upOk = bgUp && bgUp.complete && bgUp.naturalWidth > 0;
  const downOk = bgDown && bgDown.complete && bgDown.naturalWidth > 0;

  let upSrcH = upOk ? bgUp.naturalHeight : 0;
  // 上图明显高于下图 → 当作整页合成图，只裁顶部
  if (upOk && downOk && bgUp.naturalHeight > bgDown.naturalHeight * 1.15) {
    upSrcH = Math.max(1, Math.round(bgDown.naturalHeight * BG_UP_TO_DOWN_RATIO));
    upSrcH = Math.min(upSrcH, bgUp.naturalHeight);
  }

  const upNatW = upOk ? bgUp.naturalWidth : 0;
  const downNatW = downOk ? bgDown.naturalWidth : 0;
  const downNatH = downOk ? bgDown.naturalHeight : 0;
  const natW = Math.max(upNatW, downNatW, 1);
  const natTotalH = Math.max(1, upSrcH + downNatH);

  // 等比 cover：铺满 390×844，宽高同一缩放，避免压扁/拉长
  const scale = Math.max(W / natW, H / natTotalH);
  const drawW = natW * scale;
  const drawUpH = upSrcH * scale;
  const drawDownH = downNatH * scale;
  const drawTotalH = drawUpH + drawDownH;
  const offsetX = (W - drawW) / 2;
  const offsetY = (H - drawTotalH) / 2;
  const seamY = offsetY + drawUpH;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();

  if ((layer === 'all' || layer === 'up') && upOk && drawUpH > 0) {
    ctx.drawImage(
      bgUp,
      0, 0, upNatW, upSrcH,
      offsetX, offsetY, drawW, drawUpH,
    );
  }

  if (layer === 'all') {
    if (!options.hideCustomers && options.customers) {
      options.customers.draw(renderer);
    }
    if (options.showCustomerMarkers && options.customers) {
      options.customers.drawMarkers(renderer);
    }
  }

  if ((layer === 'all' || layer === 'down') && downOk && drawDownH > 0) {
    ctx.drawImage(
      bgDown,
      0, 0, downNatW, downNatH,
      offsetX, seamY, drawW, drawDownH,
    );
  }

  ctx.restore();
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

/** 成品提交：从松手位置飞向顾客并缩小消失（拖交后不再托盘停留） */
const DELIVER_FLY_MS = 360;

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
    this.applyBackgroundFromConfig(layout);

    const redraw = () => this.game.requestDraw();
    this.workAreas = new WorkAreas(redraw);
    this.woodProp = new WoodProp(redraw);
    /** 柜台水壶：与空杯/牛奶同层，默认不画程序阴影 */
    this.waterProp = new StaticProp(
      'waterProp',
      './assets/item/water.png',
      0.55,
      redraw,
      {
        withShadow: false,
        shadow: { rxRatio: 0.34, ryRatio: 0.05, opacity: 0.28, offsetXRatio: -0.08 },
      },
    );
    /** 柜台空杯：透明杯，拖到圆托盘空位上摆放 */
    this.bottleProp = new StaticProp(
      'bottleProp',
      './assets/item/touming.png',
      0.51,
      redraw,
      { withShadow: false },
    );
    /** 柜台牛奶：空杯与水壶之间，倾倒加牛奶基底 */
    this.milkProp = new StaticProp(
      'milkProp',
      './assets/item/milk.png',
      0.55,
      redraw,
      { withShadow: false },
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
    for (const [kind, prop] of Object.entries(this.materialProps)) {
      Object.defineProperty(prop, 'suppressDraw', {
        get: () => this.cupBrew.hideMaterialKind === kind,
        configurable: true,
      });
    }
    Object.defineProperty(this.bottleProp, 'suppressDraw', {
      get: () => this.workAreas.hideBottleHome,
      configurable: true,
    });
    /** @type {object[]} 成品飞向顾客的提交动画 */
    this.deliverAnims = [];
    /** 上次同步货架时的难度档；-1 表示未同步 */
    this._shelfTier = -1;
    this.syncShelfForDifficulty(true);
  }

  get isDragging() {
    return this.workAreas.isDraggingCup
      || this.workAreas.isDraggingBottle
      || this.cupBrew.isDraggingIngredient;
  }

  get hasActiveLongPress() {
    return this.cupBrew.isBusy
      || this.workAreas.isDraggingCup
      || this.workAreas.isDraggingBottle
      || this.cupBrew.isDraggingIngredient;
  }

  _setBackgrounds(upUrl, downUrl) {
    this._bgUpUrl = upUrl;
    this._bgDownUrl = downUrl;
    this.bgUpImage = getCachedImage(upUrl);
    this.bgDownImage = getCachedImage(downUrl);
  }

  applyBackgroundFromConfig(cfg, defaults = {}) {
    const up = cfg?.assets?.backgroundUp
      || defaults.up
      || './assets/ui/bgup-1.png';
    const down = cfg?.assets?.backgroundDown
      || defaults.down
      || './assets/ui/bgdown-1.png';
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
    this.applyBackgroundFromConfig(cfg);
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
    // 拖杯子 / 拖空杯摆放 / 拖材料 / 下落小料 → 持续重绘
    if (
      this.workAreas.isDraggingCup
      || this.workAreas.isDraggingBottle
      || this.cupBrew.isDraggingIngredient
      || this.cupBrew.hasDropAnims
      || this.cupBrew.hasPourAnims
    ) need = true;
    return need;
  }

  isSlotDelivering(slotIndex) {
    return !!this.workAreas.deliveringSlots?.[slotIndex];
  }

  /**
   * 开始提交飞杯：从松手位置（或托盘）飞向顾客并缩小消失 → 回调完成订单
   * @param {{
   *   slotIndex: number,
   *   drinkId: string,
   *   toX: number,
   *   toY: number,
   *   fromX?: number,
   *   fromY?: number,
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
    // 倾倒液体动画未完成：不允许提交
    if (this.cupBrew.isSlotPouring?.(slotIndex)) return false;

    const drinkId = opts.drinkId || this.cupBrew.getSlotDrinkId(slotIndex);
    if (!drinkId || drinkId !== this.cupBrew.getSlotDrinkId(slotIndex)) return false;

    const cup = this.workAreas.getPlacedCupScreen(slotIndex);
    if (!cup || cup.w <= 0 || cup.h <= 0) return false;
    const baked = this.workAreas.bakeCupSprite(slotIndex);
    if (!baked) return false;

    const trayCx = cup.x + cup.w * 0.5;
    const trayCy = cup.y + cup.h * 0.5;
    const fromX = Number.isFinite(opts.fromX) ? opts.fromX : trayCx;
    const fromY = Number.isFinite(opts.fromY) ? opts.fromY : trayCy;

    this.workAreas.setDelivering(slotIndex, true);
    this.deliverAnims.push({
      slotIndex,
      drinkId,
      img: baked,
      fromX,
      fromY,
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
      if (elapsed >= DELIVER_FLY_MS) done.push(i);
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
      const t = easeOutCubic(Math.min(1, (now - anim.t0) / DELIVER_FLY_MS));
      const cx = anim.fromX + (anim.toX - anim.fromX) * t;
      const cy = anim.fromY + (anim.toY - anim.fromY) * t;
      const scale = 1 - t * 0.78;
      const alpha = 1 - t * 0.92;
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
      if (this.cupBrew.isSlotPouring?.(i)) continue;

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
    // 倾倒中：配方虽已写入，但动画未完，不算可提交成品
    if (this.cupBrew.isSlotPouring?.(slotIndex)) return null;
    return this.cupBrew.getSlotDrinkId(slotIndex);
  }

  drawGameplay(renderer) {
    this.woodProp.draw(renderer);
    this.bottleProp.draw(renderer);
    this.milkProp.draw(renderer);
    this.waterProp.draw(renderer);
    // 货架原料下方方形托盘已取消，不再绘制 shelfTrayProp
    // 货架原料：先画靠下的一排，再画上面一排，避免同列上下黏成一坨
    Object.values(this.materialProps)
      .slice()
      .sort((a, b) => (b.positions?.[0]?.y ?? 0) - (a.positions?.[0]?.y ?? 0))
      .forEach((prop) => prop.draw(renderer));
    for (const prop of Object.values(this.counterProps)) prop.draw(renderer);
    this.workAreas.draw(renderer);
    this.workAreas.drawPlacedCups(renderer);
    this.cupBrew.draw(renderer);
    // 飞杯：飞越柜台到顾客（低于正在拖的材料/空杯）
    this._drawDeliverAnims(renderer);
    // 拖动资源始终在最上层，避免被飞杯挡住
    this.workAreas.drawDragOverlays(renderer);
    this.cupBrew.drawDragOverlay(renderer);
  }

  onPointerDown(pos, redraw, _pointerId = 0) {
    // 拖材料 / 拖空杯进行中：后续由 move/up 处理
    if (this.cupBrew.isDraggingIngredient || this.workAreas.isDraggingBottle) {
      return { handled: true, delivered: false };
    }
    if (this.cupBrew.isBusy) {
      return { handled: true, delivered: false };
    }

    // 倾倒液体动画中：该杯锁定，不可拖动/交换/提交
    const cupHit = this.workAreas.pickPlacedCup(pos.x, pos.y);
    if (cupHit >= 0 && this.cupBrew.isSlotPouring(cupHit)) {
      return { handled: true, delivered: false };
    }

    if (this.workAreas.beginCupDrag(pos.x, pos.y)) {
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }

    if (this.waterProp.pickHit(pos.x, pos.y)) {
      this.cupBrew.beginDragIngredient('water', pos.x, pos.y);
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }
    if (this.milkProp.pickHit(pos.x, pos.y)) {
      this.cupBrew.beginDragIngredient('milk', pos.x, pos.y);
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }
    for (const [kind, prop] of Object.entries(this.materialProps)) {
      if (prop.pickHit(pos.x, pos.y)) {
        this.cupBrew.beginDragIngredient(kind, pos.x, pos.y);
        if (redraw) redraw();
        return { handled: true, delivered: false };
      }
    }

    if (this.bottleProp.pickHit(pos.x, pos.y)) {
      this.workAreas.beginBottleDrag(pos.x, pos.y, this.bottleProp);
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }

    return { handled: true, delivered: false };
  }

  onPointerMove(pos, redraw) {
    if (this.cupBrew.isDraggingIngredient) {
      this.cupBrew.moveDragIngredient(pos.x, pos.y);
      if (redraw) redraw();
      return true;
    }
    if (this.workAreas.isDraggingBottle) {
      this.workAreas.moveBottleDrag(pos.x, pos.y);
      if (redraw) redraw();
      return true;
    }
    if (this.workAreas.moveCupDrag(pos.x, pos.y)) {
      if (redraw) redraw();
      return true;
    }
    return false;
  }

  onPointerUp(pos, redraw) {
    if (this.cupBrew.isDraggingIngredient) {
      this.cupBrew.endDragIngredient();
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }
    if (this.workAreas.isDraggingBottle) {
      this.workAreas.endBottleDrag();
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }
    if (this.workAreas.isDraggingCup) {
      const drinkIdBefore = this.getTrayDrinkId(this.workAreas.dragSlot);
      const end = this.workAreas.endCupDrag(pos?.x, pos?.y);
      let delivered = false;

      // 拖到顾客身上：成品匹配订单当前需求才飞交
      if (end.kind === 'moved' && end.wasDragging && drinkIdBefore) {
        delivered = this._tryDeliverCupToCustomer(
          end.slot,
          drinkIdBefore,
          end.dropX,
          end.dropY,
          pos?.x,
          pos?.y,
        );
      }

      // 未交付时：拖到另一只杯子上 → 交换位置
      if (!delivered && end.kind === 'moved' && end.wasDragging) {
        this._trySwapCups(end.slot, end.dropX, end.dropY, pos?.x, pos?.y);
      }

      if (redraw) redraw();
      return { handled: true, delivered };
    }
    return { handled: false, delivered: false };
  }

  /**
   * 拖杯松手落到另一只托盘杯上 → 交换两杯内容
   * @returns {boolean}
   */
  _trySwapCups(fromSlot, dropX, dropY, fingerX, fingerY) {
    if (fromSlot < 0 || !this.workAreas.placedSlots[fromSlot]) return false;
    let toSlot = this.workAreas.pickOtherPlacedCup(fromSlot, dropX, dropY);
    if (toSlot < 0 && fingerX != null && fingerY != null) {
      toSlot = this.workAreas.pickOtherPlacedCup(fromSlot, fingerX, fingerY);
    }
    if (toSlot < 0) return false;
    return this.cupBrew.swapSlots(fromSlot, toSlot);
  }

  /**
   * 把托盘成品拖给顾客：命中等待中且需要该饮品的顾客 → 飞交
   * @returns {boolean}
   */
  _tryDeliverCupToCustomer(slotIndex, drinkId, dropX, dropY, fingerX, fingerY) {
    const customers = this.game?.customers;
    if (!customers || !drinkId) return false;
    if (slotIndex < 0 || !this.workAreas.placedSlots[slotIndex]) return false;
    if (this.getTrayDrinkId(slotIndex) !== drinkId) return false;

    // 杯子中心优先，其次手指位置
    let customer = customers.pickWaitingCustomerAt(dropX, dropY, drinkId);
    if (!customer && fingerX != null && fingerY != null) {
      customer = customers.pickWaitingCustomerAt(fingerX, fingerY, drinkId);
    }
    if (!customer) return false;

    const body = customers.getCustomerBodyRect(customer);
    if (!body) return false;

    return this.startDeliverFly({
      slotIndex,
      drinkId,
      fromX: dropX,
      fromY: dropY,
      toX: body.cx,
      toY: body.y + body.h * 0.28,
      onComplete: () => {
        if (customers.canAcceptDelivery(customer)) {
          customers.tryFulfillCustomer(customer, drinkId);
        }
      },
    });
  }
}
