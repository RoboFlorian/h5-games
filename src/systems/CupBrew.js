// 托盘杯子加料：拖动交互
// - 倾倒液体（water/milk）：统一倾倒模组（以倒水位置为准）；拖动物本身不变，杯上独立渐显倒完渐隐
// - 放入材料（tea 等）：拖到杯上，杯上方掉落一份小料并渐隐
import { loadImage, getCachedImage } from '../resources/AssetCache.js';
import { resolveDrinkFromCupState, resolveTrayCupVisualId, FAIL_CUP_VISUAL, getCupToppingIds } from '../config/GameConfig.js';

/** @typedef {'water' | 'tea' | 'sugar' | 'milk' | 'starsugar' | 'coffee' | 'baboo' | 'lemon' | 'scream'} BrewKind */

/** 放入材料：杯上方下落渐隐（不含 water / milk） */
const ADD_KINDS = ['tea', 'sugar', 'starsugar', 'coffee', 'baboo', 'lemon', 'scream'];

/** 倾倒液体模板：水 / 牛奶 */
const BASE_POUR_KINDS = new Set(['water', 'milk']);
/** 放入材料模板 */
const DROP_KINDS = new Set(ADD_KINDS);

/** 有独立飞行小料贴图 {kind}1.png 的原料（其余直接用罐子图） */
const FLY_SPRITE_KINDS = new Set(['tea', 'sugar', 'starsugar', 'coffee', 'baboo', 'lemon']);

/** 飞行小料贴图：优先用 assets/item/{kind}1.png，没有再退回罐子图 */
function flySpriteUrl(kind) {
  if (!FLY_SPRITE_KINDS.has(kind)) return null;
  return `./assets/item/${kind}1.png`;
}

const KIND_COLOR = {
  water: 'rgba(80, 170, 255, 0.85)',
  tea: 'rgba(90, 140, 60, 0.85)',
  sugar: 'rgba(255, 250, 230, 0.9)',
  milk: 'rgba(255, 255, 255, 0.92)',
  starsugar: 'rgba(255, 220, 120, 0.9)',
  coffee: 'rgba(90, 60, 40, 0.9)',
  baboo: 'rgba(35, 35, 35, 0.9)',
  lemon: 'rgba(250, 220, 60, 0.9)',
  scream: 'rgba(230, 230, 235, 0.92)',
};

/** 倾倒水流颜色：水=淡蓝，牛奶=白 */
const POUR_STREAM = {
  water: {
    stroke: 'rgba(110, 190, 255, 0.8)',
    splash: 'rgba(140, 210, 255, 0.55)',
  },
  milk: {
    stroke: 'rgba(255, 255, 255, 0.95)',
    splash: 'rgba(255, 255, 255, 0.75)',
  },
};

/** 放入材料：在杯上方下落并渐隐 */
const ADD_DROP_MS = 420;
/** 下落距离（设计像素） */
const ADD_DROP_FALL = 44;
/** 按下后移动超过该像素，才抬起图层跟手（避免一点击就跳到最上层） */
const DRAG_LIFT_PX = 10;
/** 飞行小料相对 xx1.png 原图像素的缩放（180×150 → 约 50×42） */
const ADD_FLY_SPRITE_SCALE = 0.28;
/** 没有 xx1 时，退回罐子贴图的缩小比例 */
const ADD_MAT_SCALE_RATIO = 0.42;

/**
 * 倾倒液体统一模组（以当前「倒水」为准）
 * water / milk 共用同一套：时间轴、杯口落点、缩放、倾斜角
 * 各素材只在 POUR_KIND_TWEAK 里微调壶嘴锚点 / 位移
 */
const POUR_MODULE = {
  /** 相对货架原尺寸 */
  scale: 0.52,
  /** 水流落点相对杯宽（中偏右） */
  tipXRatio: 0.64,
  /** 落点相对杯顶的偏移 */
  tipYOffset: -2,
  /** 倾倒倾斜角（逆时针） */
  tiltRad: -0.62,
  /** 标杆壶嘴：相对贴图中心（water.png） */
  spout: { x: -0.48, y: -0.30 },
};

/**
 * 单杯倾倒演出时间轴（水/奶共用）
 * 渐显 → 倾斜 → 出水 → 回正 → 渐隐
 */
const CUP_POUR_PHASES = [
  { name: 'fadeIn', duration: 180 },
  { name: 'tilt', duration: 150 },
  { name: 'pour', duration: 320 },
  { name: 'untilt', duration: 140 },
  { name: 'fadeOut', duration: 220 },
];
const CUP_POUR_MS = CUP_POUR_PHASES.reduce((s, p) => s + p.duration, 0);

/**
 * 各液体相对统一模组的微调（只改素材差异）
 * @type {Record<string, {
 *   spout?: { x: number, y: number },
 *   tipXNudge?: number,
 *   tipYNudge?: number,
 *   scaleMul?: number,
 *   tiltRad?: number,
 * }>}
 */
const POUR_KIND_TWEAK = {
  water: {
    // 标杆：零微调
  },
  milk: {
    // 牛奶盒开口与水壶不同，只改壶嘴锚点，落点仍用水的标准
    spout: { x: -0.22, y: -0.48 },
    tipXNudge: 0,
    tipYNudge: 0,
    scaleMul: 1,
  },
};

/** @param {'water'|'milk'|string} kind */
function getPourProfile(kind) {
  const t = POUR_KIND_TWEAK[kind] || {};
  return {
    scale: POUR_MODULE.scale * (t.scaleMul ?? 1),
    tipXRatio: POUR_MODULE.tipXRatio,
    tipYOffset: POUR_MODULE.tipYOffset,
    tipXNudge: t.tipXNudge ?? 0,
    tipYNudge: t.tipYNudge ?? 0,
    tiltRad: t.tiltRad ?? POUR_MODULE.tiltRad,
    spout: t.spout || POUR_MODULE.spout,
  };
}

function emptyCupState() {
  /** @type {{ water: boolean, tea: boolean, sugar: boolean, milk: boolean, starsugar: boolean, coffee: boolean, baboo: boolean, lemon: boolean, scream: boolean }} */
  const st = { water: false, milk: false };
  for (const k of ADD_KINDS) st[k] = false;
  return st;
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** 倾斜后倾倒口相对壶身中心的屏幕偏移 */
function spoutOffset(w, h, tilt, kind = 'water') {
  const ratio = getPourProfile(kind).spout;
  const lx = ratio.x * w;
  const ly = ratio.y * h;
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  return {
    dx: lx * c - ly * s,
    dy: lx * s + ly * c,
  };
}

/**
 * 托盘杯外观：empty / fail / 成品 id
 * @param {ReturnType<typeof emptyCupState>} st
 * @param {number} [difficultyTier]
 * @returns {string}
 */
function resolveTrayCupVisual(st, difficultyTier = 3) {
  return resolveTrayCupVisualId(st, difficultyTier);
}

function cupPourPhaseAt(elapsed) {
  let t = elapsed;
  for (const p of CUP_POUR_PHASES) {
    if (t < p.duration) return { name: p.name, localT: t / p.duration, elapsed };
    t -= p.duration;
  }
  const last = CUP_POUR_PHASES[CUP_POUR_PHASES.length - 1];
  return { name: last.name, localT: 1, elapsed };
}

export class CupBrew {
  /**
   * @param {import('./WorkAreas.js').WorkAreas} workAreas
   * @param {(() => void)|null} onFrame
   * @param {{
   *   waterProp?: import('./StaticProp.js').StaticProp|null,
   *   milkProp?: import('./StaticProp.js').StaticProp|null,
   *   materialProps?: Record<string, import('./StaticProp.js').StaticProp|null>,
   * }} [deps]
   */
  constructor(workAreas, onFrame = null, deps = {}) {
    this.workAreas = workAreas;
    this.onFrame = onFrame;
    this.waterProp = deps.waterProp || null;
    this.milkProp = deps.milkProp || null;
    /** @type {Record<string, import('./StaticProp.js').StaticProp|null>} */
    this.materialProps = deps.materialProps || {};
    /** @type {Record<string, HTMLImageElement|null>} 飞行小料 {kind}1.png */
    this.flyImages = {};
    /** @type {ReturnType<typeof emptyCupState>[]} */
    this.cupState = [emptyCupState(), emptyCupState(), emptyCupState()];
    /** 倒水时水壶原位隐藏 */
    this.hideWaterHome = false;
    /** 倒奶时牛奶原位隐藏 */
    this.hideMilkHome = false;
    /** 拖放入材料时，货架原位隐藏的 kind；null 表示不隐藏 */
    this.hideMaterialKind = null;
    /**
     * 拖动加料（倾倒 / 放入共用拖动手势）
     * mode: 'pour' 进入杯区触发杯上倒水演出 | 'drop' 杯上方下落一份
     * @type {{
     *   active: boolean,
     *   mode: 'pour'|'drop',
     *   kind: BrewKind,
     *   x: number,
     *   y: number,
     *   grabDX: number,
     *   grabDY: number,
     *   hoverSlot: number,
     *   appliedSlots: Set<number>,
     *   w: number,
     *   h: number,
     *   img: HTMLImageElement|null,
     * }|null}
     */
    this._drag = null;
    /** @type {object[]} 杯上方下落渐隐的小料动画（可多段并行） */
    this._dropAnims = [];
    /**
     * 杯上方倒水/倒奶演出（每杯一条，互不影响）
     * @type {{ kind: 'water'|'milk', slotIndex: number, t0: number, w: number, h: number, img: HTMLImageElement|null }[]}
     */
    this._pourAnims = [];
    /** @type {(() => number)|null} 当前难度档 0～3 */
    this.getDifficultyTier = typeof deps.getDifficultyTier === 'function'
      ? deps.getDifficultyTier
      : null;
    /** @type {((slotIndex: number, failed: boolean) => void)|null} 配错/扔掉回调 */
    this.onSlotBrewFail = null;
    this._loadFlyImages();
  }

  get isDraggingIngredient() {
    return !!this._drag?.active;
  }

  /** 已真正抬起跟手（超过移动阈值），才会改图层 */
  get isIngredientDragLifted() {
    return !!this._drag?.active && !!this._drag.lifted;
  }

  get hasDropAnims() {
    return this._dropAnims.length > 0;
  }

  get hasPourAnims() {
    return this._pourAnims.length > 0;
  }

  /** 指定托盘格是否正在播放倾倒液体演出 */
  isSlotPouring(slotIndex) {
    if (slotIndex < 0 || slotIndex > 2) return false;
    return this._pourAnims.some((a) => a.slotIndex === slotIndex);
  }

  /** 预载各原料的飞行小料贴图（xx1.png） */
  _loadFlyImages() {
    for (const kind of ADD_KINDS) {
      const url = flySpriteUrl(kind);
      if (!url) {
        this.flyImages[kind] = null;
        continue;
      }
      this.flyImages[kind] = getCachedImage(url);
      loadImage(url, { bake: false }).then((img) => {
        if (img?.naturalWidth > 0) {
          this.flyImages[kind] = img;
          if (this.onFrame) this.onFrame();
        } else {
          this.flyImages[kind] = null;
        }
      }).catch(() => {
        this.flyImages[kind] = null;
      });
    }
  }

  /**
   * 飞行贴图：优先 xx1.png，没有则用罐子图
   * @param {BrewKind} kind
   */
  _getFlyImage(kind) {
    const fly = this.flyImages[kind];
    if (fly?.complete && fly.naturalWidth > 0) return fly;
    const jar = this._getMaterialProp(kind)?.image;
    if (jar?.complete && jar.naturalWidth > 0) return jar;
    return null;
  }

  resetPlay() {
    this.cupState = [emptyCupState(), emptyCupState(), emptyCupState()];
    this._drag = null;
    this._dropAnims = [];
    this._pourAnims = [];
    this.hideWaterHome = false;
    this.hideMilkHome = false;
    this.hideMaterialKind = null;
  }

  clearSlot(slotIndex) {
    if (slotIndex < 0 || slotIndex > 2) return;
    this.cupState[slotIndex] = emptyCupState();
    this._pourAnims = this._pourAnims.filter(a => a.slotIndex !== slotIndex);
    this._dropAnims = this._dropAnims.filter(a => a.slotIndex !== slotIndex);
    // 扔掉重来：清空勾/叉，客人消气
    if (typeof this.onSlotBrewFail === 'function') {
      this.onSlotBrewFail(slotIndex, false);
    }
  }

  /**
   * 交换两格杯子的配方内容与外观（两格都必须已有杯、且未在飞交）
   * @param {number} a
   * @param {number} b
   * @returns {boolean}
   */
  swapSlots(a, b) {
    if (a === b || a < 0 || b < 0 || a > 2 || b > 2) return false;
    if (!this.workAreas.placedSlots[a] || !this.workAreas.placedSlots[b]) return false;
    if (this.workAreas.deliveringSlots[a] || this.workAreas.deliveringSlots[b]) return false;
    // 任一杯正在倾倒：禁止交换
    if (this.isSlotPouring(a) || this.isSlotPouring(b)) return false;

    const tmp = this.cupState[a];
    this.cupState[a] = this.cupState[b];
    this.cupState[b] = tmp;

    this._remapAnimSlotIndex(a, b);
    this._syncSlotVisual(a);
    this._syncSlotVisual(b);
    if (this.onFrame) this.onFrame();
    return true;
  }

  /** 把进行中的加料动画 slotIndex 在 a↔b 之间对调 */
  _remapAnimSlotIndex(a, b) {
    const map = (i) => (i === a ? b : (i === b ? a : i));
    for (const anim of this._pourAnims) {
      anim.slotIndex = map(anim.slotIndex);
    }
    for (const anim of this._dropAnims) {
      anim.slotIndex = map(anim.slotIndex);
    }
  }

  getOccupiedSlots() {
    const slots = [];
    for (let i = 0; i < this.workAreas.placedSlots.length; i++) {
      if (this.workAreas.placedSlots[i]) slots.push(i);
    }
    return slots;
  }

  get isBusy() {
    // 杯上倒水演出不锁操作；仅拖材料时暂挡其它点按
    return this.isDraggingIngredient;
  }

  /**
   * 开始拖材料：跟手指走；扫过杯子即加料（不必松手）
   * - water/milk → 倾倒液体模板（杯上独立倒水演出）
   * - tea 等 → 放入材料模板（杯上方下落渐隐）
   * @param {BrewKind} kind
   * @param {number} px
   * @param {number} py
   */
  beginDragIngredient(kind, px, py) {
    if (this.isDraggingIngredient) return true;

    const isPour = BASE_POUR_KINDS.has(kind);
    const isDrop = DROP_KINDS.has(kind);
    if (!isPour && !isDrop) return false;

    const home = isPour ? this._baseHome(kind) : this._materialHome(kind);
    this._drag = {
      active: true,
      lifted: false,
      mode: isPour ? 'pour' : 'drop',
      kind,
      x: home.cx,
      y: home.cy,
      startX: px,
      startY: py,
      grabDX: home.cx - px,
      grabDY: home.cy - py,
      hoverSlot: -1,
      appliedSlots: new Set(),
      w: home.w,
      h: home.h,
      img: home.img || null,
    };
    // 未抬起前不隐藏原位，保持原本图层
    if (this.onFrame) this.onFrame();
    return true;
  }

  /**
   * 拖动中：超过阈值才抬层跟手；进入杯热区立刻加料
   * @param {number} px
   * @param {number} py
   */
  moveDragIngredient(px, py) {
    const d = this._drag;
    if (!d?.active) return false;

    if (!d.lifted) {
      const dx = px - d.startX;
      const dy = py - d.startY;
      if (dx * dx + dy * dy < DRAG_LIFT_PX * DRAG_LIFT_PX) {
        return true;
      }
      d.lifted = true;
      if (d.kind === 'water') this.hideWaterHome = true;
      else if (d.kind === 'milk') this.hideMilkHome = true;
      else this.hideMaterialKind = d.kind;
    }

    d.x = px + d.grabDX;
    d.y = py + d.grabDY;

    let slot = this.workAreas.pickPlacedCup(px, py);
    if (slot < 0) slot = this.workAreas.pickPlacedCup(d.x, d.y);

    d.hoverSlot = slot;

    if (slot < 0) return true;

    const st = this.cupState[slot] || emptyCupState();

    if (d.mode === 'pour') {
      // 拖动手柄本身不倾斜；可加时立刻写入杯态，并触发该杯独立倒水演出
      if (!this._canApplyIngredient(d.kind, st) || d.appliedSlots.has(slot)) return true;
      st[d.kind] = true;
      this.cupState[slot] = st;
      d.appliedSlots.add(slot);
      this._syncSlotVisual(slot);
      this._spawnCupPourAnim(d.kind, slot);
      return true;
    }

    // 放入材料：不倾斜罐子；进入可加杯即加并播下落
    if (this._canApplyIngredient(d.kind, st) && !d.appliedSlots.has(slot)) {
      st[d.kind] = true;
      this.cupState[slot] = st;
      d.appliedSlots.add(slot);
      this._syncSlotVisual(slot);
      this._spawnCupDropAnim(d.kind, slot);
    }
    return true;
  }

  /** 松手：材料回原位 */
  endDragIngredient() {
    if (!this._drag?.active) return false;
    const kind = this._drag.kind;
    this._drag = null;
    if (kind === 'water') this.hideWaterHome = false;
    else if (kind === 'milk') this.hideMilkHome = false;
    else if (this.hideMaterialKind === kind) this.hideMaterialKind = null;
    if (this.onFrame) this.onFrame();
    return true;
  }

  /** 是否还能把该材料加进这杯（不强制顺序；水/奶可同杯，各自只能加一次） */
  _canApplyIngredient(kind, st) {
    if (st[kind]) return false;
    if (BASE_POUR_KINDS.has(kind) || DROP_KINDS.has(kind)) return true;
    return false;
  }

  /** 货架材料原位（拖动手柄用罐子本体） */
  _materialHome(kind) {
    const prop = this._getMaterialProp(kind);
    const fallback = { cx: 160, cy: 464, w: 56, h: 70, img: null, scale: 0.44 };
    const pos = prop?.positions?.[0];
    if (!prop || !pos) {
      return { ...fallback, img: this._getFlyImage(kind) };
    }
    const item = prop.getScreen(pos);
    return {
      cx: pos.x,
      cy: pos.y,
      scale: prop.getScale(pos),
      w: item.w,
      h: item.h,
      img: prop.image,
    };
  }

  /**
   * 在杯口上方生成一份下落渐隐小料
   * @param {BrewKind} kind
   * @param {number} slotIndex
   */
  _spawnCupDropAnim(kind, slotIndex) {
    const cup = this.workAreas.getPlacedCupScreen(slotIndex);
    const src = this._addSource(kind);
    const cx = cup ? cup.x + cup.w * 0.5 : src.cx;
    const y0 = cup ? cup.y - 6 : src.cy;
    const y1 = cup ? cup.y + cup.h * 0.32 : y0 + ADD_DROP_FALL;
    this._dropAnims.push({
      kind,
      slotIndex,
      cx,
      y0,
      y1,
      w: src.w,
      h: src.h,
      img: src.img,
      t0: performance.now(),
    });
  }

  /**
   * 在指定杯上方生成独立倒水/倒奶演出（渐显→倒→渐隐）
   * @param {'water'|'milk'} kind
   * @param {number} slotIndex
   */
  _spawnCupPourAnim(kind, slotIndex) {
    if (slotIndex < 0 || slotIndex > 2) return;
    if (this._pourAnims.some((a) => a.slotIndex === slotIndex)) return;
    const home = this._baseHome(kind);
    const prop = kind === 'milk' ? this.milkProp : this.waterProp;
    const img = home.img || prop?.image || null;
    const profile = getPourProfile(kind);
    this._pourAnims.push({
      kind,
      slotIndex,
      t0: performance.now(),
      w: home.w * profile.scale,
      h: home.h * profile.scale,
      img,
    });
  }

  _getMaterialProp(kind) {
    return this.materialProps?.[kind] || null;
  }

  _difficultyTier() {
    if (typeof this.getDifficultyTier === 'function') {
      return this.getDifficultyTier() | 0;
    }
    return 3;
  }

  _syncSlotVisual(slotIndex) {
    const st = this.cupState[slotIndex] || emptyCupState();
    const visual = resolveTrayCupVisual(st, this._difficultyTier());
    const prev = this.workAreas.slotVisual?.[slotIndex];
    this.workAreas.setSlotVisual(slotIndex, visual);
    this.workAreas.setSlotToppings(slotIndex, getCupToppingIds(st));
    if (visual === FAIL_CUP_VISUAL && prev !== FAIL_CUP_VISUAL) {
      if (typeof this.onSlotBrewFail === 'function') {
        this.onSlotBrewFail(slotIndex, true);
      }
    } else if (visual !== FAIL_CUP_VISUAL && prev === FAIL_CUP_VISUAL) {
      if (typeof this.onSlotBrewFail === 'function') {
        this.onSlotBrewFail(slotIndex, false);
      }
    }
  }

  /** 难度升档后重算托盘杯外观（原先未解锁的料可能变为合法） */
  resyncAllSlotVisuals() {
    for (let i = 0; i < 3; i++) {
      if (!this.workAreas.placedSlots[i]) continue;
      this._syncSlotVisual(i);
    }
  }

  /** @param {'water'|'milk'} kind */
  _baseHome(kind) {
    const prop = kind === 'milk' ? this.milkProp : this.waterProp;
    const fallback = kind === 'milk'
      ? { cx: 192, cy: 445, scale: 0.55, w: 82, h: 121 }
      : { cx: 330, cy: 445, scale: 0.55, w: 110, h: 125 };
    const pos = prop?.positions?.[0];
    if (!prop || !pos) return fallback;
    const item = prop.getScreen(pos);
    return {
      cx: pos.x,
      cy: pos.y,
      scale: prop.getScale(pos),
      w: item.w,
      h: item.h,
      img: prop.image,
    };
  }

  /** @param {'water'|'milk'} kind @param {boolean} hide */
  _setHideBaseHome(kind, hide) {
    if (kind === 'milk') this.hideMilkHome = hide;
    else this.hideWaterHome = hide;
  }

  _clearHideBaseHomes() {
    // 拖动进行中原位必须继续隐藏
    if (this.isDraggingIngredient) return;
    this.hideWaterHome = false;
    this.hideMilkHome = false;
    this.hideMaterialKind = null;
  }

  /**
   * @param {BrewKind} kind
   */
  _addSource(kind) {
    const prop = this._getMaterialProp(kind);
    const pos = prop?.positions?.[0];
    const flyImg = this._getFlyImage(kind);
    if (!prop || !pos) {
      return { cx: 160, cy: 464, w: 40, h: 50, img: flyImg };
    }
    const full = prop.getScreen(pos);
    const useFlySprite = !!(flyImg && flyImg !== prop.image && flyImg.naturalWidth > 0);
    let w;
    let h;
    if (useFlySprite) {
      w = Math.max(24, flyImg.naturalWidth * ADD_FLY_SPRITE_SCALE);
      h = Math.max(20, flyImg.naturalHeight * ADD_FLY_SPRITE_SCALE);
    } else {
      w = Math.max(28, full.w * ADD_MAT_SCALE_RATIO);
      h = Math.max(34, full.h * ADD_MAT_SCALE_RATIO);
    }
    return {
      cx: pos.x,
      cy: pos.y,
      w,
      h,
      img: flyImg,
      fullW: full.w,
      fullH: full.h,
    };
  }

  /**
   * 杯上倾倒落点：统一用水的标准位置，素材仅做 nudge 微调
   * @param {number} slotIndex
   * @param {number} [_w]
   * @param {number} [_h]
   * @param {'water'|'milk'} [kind]
   */
  _cupPourTarget(slotIndex, _w, _h, kind = 'water') {
    const cup = this.workAreas.getPlacedCupScreen(slotIndex);
    const profile = getPourProfile(kind);
    if (!cup) {
      return { tipX: 210, tipY: 500 };
    }
    return {
      tipX: cup.x + cup.w * profile.tipXRatio + profile.tipXNudge,
      tipY: cup.y + profile.tipYOffset + profile.tipYNudge,
    };
  }

  /**
   * @param {number} [now]
   * @returns {boolean}
   */
  tick(now = performance.now()) {
    let need = this.isDraggingIngredient;

    if (this._dropAnims.length) {
      this._dropAnims = this._dropAnims.filter((a) => now - a.t0 < ADD_DROP_MS);
      if (this._dropAnims.length) need = true;
    }

    if (this._pourAnims.length) {
      this._pourAnims = this._pourAnims.filter((a) => now - a.t0 < CUP_POUR_MS);
      if (this._pourAnims.length) need = true;
    }

    if (!this.isDraggingIngredient) this._clearHideBaseHomes();
    return need;
  }

  draw(renderer) {
    // 各杯独立倒水演出
    this._drawCupPourAnims(renderer);
    // 杯上方下落小料（可与拖动同时存在）
    this._drawDropAnims(renderer);
    // 拖动手柄改由 drawDragOverlay 画在飞杯之上
  }

  /** 拖动中的材料：仅抬起后画在飞杯之上 */
  drawDragOverlay(renderer) {
    if (this.isIngredientDragLifted) {
      this._drawIngredientDrag(renderer);
    }
  }

  /** 拖动中的罐子/水壶：始终正立跟手，不倾斜、不出水 */
  _drawIngredientDrag(renderer) {
    const d = this._drag;
    if (!d?.active) return;
    const img = d.img;
    if (!img || !img.complete || img.naturalWidth <= 0) return;
    const ctx = renderer.ctx;
    ctx.save();
    ctx.drawImage(img, d.x - d.w / 2, d.y - d.h / 2, d.w, d.h);
    ctx.restore();
  }

  /** 杯上方：一份小料下落并渐隐消失 */
  _drawDropAnims(renderer) {
    if (!this._dropAnims.length) return;
    const ctx = renderer.ctx;
    const now = performance.now();
    for (const a of this._dropAnims) {
      const t = Math.min(1, (now - a.t0) / ADD_DROP_MS);
      const fall = 1 - (1 - t) * (1 - t); // easeOutQuad
      const cy = lerp(a.y0, a.y1, fall);
      const alpha = 1 - t;
      const img = a.img;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, a.cx - a.w / 2, cy - a.h / 2, a.w, a.h);
      } else {
        ctx.fillStyle = KIND_COLOR[a.kind] || '#fff';
        ctx.beginPath();
        ctx.ellipse(a.cx, cy, a.w * 0.35, a.h * 0.28, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /**
   * 杯上方倒水演出：渐显 → 倾斜出水 → 回正 → 渐隐（多杯并行）
   */
  _drawCupPourAnims(renderer) {
    if (!this._pourAnims.length) return;
    const now = performance.now();
    for (const a of this._pourAnims) {
      const pose = this._cupPourPose(a, now);
      if (!pose) continue;
      this._drawBaseVessel(renderer, pose);
      if (pose.pouring) this._drawBaseStream(renderer, pose);
    }
  }

  /**
   * @param {{ kind: 'water'|'milk', slotIndex: number, t0: number, w: number, h: number, img: HTMLImageElement|null }} anim
   * @param {number} now
   */
  _cupPourPose(anim, now) {
    const kind = anim.kind;
    const profile = getPourProfile(kind);
    const prop = kind === 'milk' ? this.milkProp : this.waterProp;
    const img = (anim.img?.complete && anim.img.naturalWidth > 0)
      ? anim.img
      : prop?.image;
    if (!img || !img.complete || img.naturalWidth <= 0) return null;

    const w = anim.w;
    const h = anim.h;
    const target = this._cupPourTarget(anim.slotIndex, w, h, kind);
    const tipX = target.tipX;
    const tipY = target.tipY;
    const phase = cupPourPhaseAt(now - anim.t0);
    const lt = easeInOut(Math.min(1, phase.localT));
    const tiltRad = profile.tiltRad;

    let tilt = 0;
    let pouring = false;
    let pourT = 0;
    let alpha = 1;

    if (phase.name === 'fadeIn') {
      tilt = 0;
      alpha = lt;
    } else if (phase.name === 'tilt') {
      tilt = lerp(0, tiltRad, lt);
      alpha = 1;
    } else if (phase.name === 'pour') {
      tilt = tiltRad;
      pouring = true;
      pourT = phase.localT;
      alpha = 1;
    } else if (phase.name === 'untilt') {
      tilt = lerp(tiltRad, 0, lt);
      alpha = 1;
    } else {
      tilt = 0;
      alpha = 1 - lt;
    }

    const off = spoutOffset(w, h, tilt, kind);
    return {
      kind,
      cx: tipX - off.dx,
      cy: tipY - off.dy,
      tilt,
      pouring,
      pourT,
      tipX,
      tipY,
      w,
      h,
      img,
      slotIndex: anim.slotIndex,
      alpha,
    };
  }

  _drawBaseVessel(renderer, pose) {
    const ctx = renderer.ctx;
    ctx.save();
    if (pose.alpha != null && pose.alpha < 1) {
      ctx.globalAlpha = Math.max(0, Math.min(1, pose.alpha));
    }
    ctx.translate(pose.cx, pose.cy);
    ctx.rotate(pose.tilt);
    ctx.drawImage(pose.img, -pose.w / 2, -pose.h / 2, pose.w, pose.h);
    ctx.restore();
  }

  _drawBaseStream(renderer, pose) {
    const ctx = renderer.ctx;
    const { tipX, tipY, pourT, slotIndex, kind } = pose;
    const colors = POUR_STREAM[kind] || POUR_STREAM.water;
    const cup = this.workAreas.getPlacedCupScreen(slotIndex);
    const endX = tipX;
    const endY = cup ? cup.y + cup.h * 0.14 : tipY + 28;
    const streamT = Math.min(1, pourT * 1.5);
    const alpha = pose.alpha != null ? Math.max(0, Math.min(1, pose.alpha)) : 1;
    ctx.save();
    ctx.globalAlpha = alpha * 0.9;
    ctx.strokeStyle = colors.stroke;
    // 细流：配合缩小后的牛奶盒/水壶
    ctx.lineWidth = 1.4 + Math.sin(pourT * Math.PI * 6) * 0.25;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tipX, tipY + 1);
    ctx.lineTo(endX, lerp(tipY + 1, endY, streamT));
    ctx.stroke();
    if (streamT > 0.6 && cup) {
      ctx.fillStyle = colors.splash;
      for (let i = 0; i < 3; i++) {
        const a = pourT * 8 + i;
        ctx.beginPath();
        ctx.arc(endX + Math.cos(a) * 2.5, endY + 1 + (i % 2) * 1.5, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** 当前杯匹配到的成品 id（废品/未成形则为 null） */
  getSlotDrinkId(slotIndex) {
    const st = this.cupState[slotIndex];
    if (!st) return null;
    const tier = this._difficultyTier();
    if (resolveTrayCupVisualId(st, tier) === FAIL_CUP_VISUAL) return null;
    return resolveDrinkFromCupState(st, tier) || null;
  }
}
