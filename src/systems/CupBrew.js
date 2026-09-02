// 托盘杯子加料：water/milk 倾倒基底 + 货架原料飞入
import { Toast } from '../ui/Toast.js';
import { loadImage, getCachedImage } from '../resources/AssetCache.js';
import { resolveDrinkFromCupState, resolveTrayCupVisualId, BASE_INGREDIENTS, FAIL_CUP_VISUAL } from '../config/GameConfig.js';

/** @typedef {'water' | 'tea' | 'sugar' | 'milk' | 'starsugar' | 'coffee' | 'baboo' | 'lemon' | 'scream'} BrewKind */

/** 点击货架后飞向杯子的原料（不含 water / milk 基底） */
const ADD_KINDS = ['tea', 'sugar', 'starsugar', 'coffee', 'baboo', 'lemon', 'scream'];

/** 柜台倾倒基底：水壶 / 牛奶 */
const BASE_POUR_KINDS = new Set(['water', 'milk']);

/** 有独立飞行小料贴图 {kind}1.png 的原料（其余直接用罐子图） */
const FLY_SPRITE_KINDS = new Set(['tea', 'sugar', 'starsugar', 'coffee', 'baboo', 'lemon']);

/** 飞行小料贴图：优先用 assets/item/{kind}1.png，没有再退回罐子图 */
function flySpriteUrl(kind) {
  if (!FLY_SPRITE_KINDS.has(kind)) return null;
  return `./assets/item/${kind}1.png`;
}

const KIND_LABEL = {
  water: '水',
  tea: '茶叶',
  sugar: '白糖',
  milk: '牛奶',
  starsugar: '星星糖',
  coffee: '咖啡粉',
  baboo: '珍珠',
  lemon: '柠檬',
  scream: '奶油',
};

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

/** 货架原料：从罐子直线飞向杯内终点，飞行中渐隐，到点完全消失 */
const ADD_FLY_MS = 380;
/** 飞行小料相对 xx1.png 原图像素的缩放（180×150 → 约 50×42） */
const ADD_FLY_SPRITE_SCALE = 0.28;
/** 没有 xx1 时，退回罐子贴图的缩小比例 */
const ADD_MAT_SCALE_RATIO = 0.42;

/** 单杯倒水/倒奶阶段：移动 → 倾斜 → 出水 → 回正（已加速） */
const WATER_PHASES = [
  { name: 'move', duration: 170 },
  { name: 'tilt', duration: 110 },
  { name: 'pour', duration: 220 },
  { name: 'untilt', duration: 90 },
];
const WATER_STEP_MS = WATER_PHASES.reduce((s, p) => s + p.duration, 0);
const WATER_RETURN_MS = 150;
const POUR_TILT_RAD = -0.62; // 壶嘴/瓶口在左上：逆时针倾斜
/**
 * 倾倒口相对贴图中心（未旋转）
 * water.png 左上嘴尖实测约 (-0.48w, -0.30h)
 * milk.png 屋顶开口偏左上约 (-0.22w, -0.48h)
 */
const SPOUT_LOCAL = {
  water: { x: -0.48, y: -0.30 },
  milk: { x: -0.22, y: -0.48 },
};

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
  const ratio = SPOUT_LOCAL[kind] || SPOUT_LOCAL.water;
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

function waterPhaseAt(elapsed) {
  let t = elapsed;
  for (const p of WATER_PHASES) {
    if (t < p.duration) return { name: p.name, localT: t / p.duration, elapsed };
    t -= p.duration;
  }
  const last = WATER_PHASES[WATER_PHASES.length - 1];
  return { name: last.name, localT: 1, elapsed };
}

export class CupBrew {
  /**
   * @param {import('./WorkAreas.js').WorkAreas} workAreas
   * @param {(() => void)|null} onFrame
   * @param {{
   *   waterProp?: import('./WaterProp.js').WaterProp|null,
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
    /** @type {object|null} */
    this.activeAnim = null;
    /** @type {object[]} */
    this.queue = [];
    this._toast = new Toast();
    /** 倒水时水壶原位隐藏 */
    this.hideWaterHome = false;
    /** 倒奶时牛奶原位隐藏 */
    this.hideMilkHome = false;
    /** @type {(() => number)|null} 当前难度档 0～3 */
    this.getDifficultyTier = typeof deps.getDifficultyTier === 'function'
      ? deps.getDifficultyTier
      : null;
    /** @type {((slotIndex: number, failed: boolean) => void)|null} 配错/扔掉回调 */
    this.onSlotBrewFail = null;
    this._loadFlyImages();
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
    this.activeAnim = null;
    this.queue = [];
    this.hideWaterHome = false;
    this.hideMilkHome = false;
    this._toast.clear();
  }

  /** 玩法短提示（托盘满、未选中杯等） */
  showHint(text) {
    this._toast.show(text, this.onFrame, { y0: 520 });
  }

  clearSlot(slotIndex) {
    if (slotIndex < 0 || slotIndex > 2) return;
    this.cupState[slotIndex] = emptyCupState();
    this.queue = this.queue.filter(q => q.slotIndex !== slotIndex);
    if (this.activeAnim?.slotIndex === slotIndex && !this.activeAnim.returnHome) {
      this.activeAnim = null;
    }
    // 扔掉重来：清空勾/叉，客人消气
    if (typeof this.onSlotBrewFail === 'function') {
      this.onSlotBrewFail(slotIndex, false);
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
    return !!this.activeAnim || this.queue.length > 0;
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
    if (visual === FAIL_CUP_VISUAL && prev !== FAIL_CUP_VISUAL) {
      this._toast.show('失误啦，拖到下方丢掉吧', this.onFrame, { y0: 520 });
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

  /**
   * 点一次只给「当前选中」且还没加过该材料的杯子加料
   * @param {BrewKind} kind
   */
  tryApply(kind) {
    const slots = this.getOccupiedSlots();
    if (!slots.length) {
      this._toast.show('请先在托盘上放置杯子', this.onFrame, { y0: 520 });
      return false;
    }
    if (this.isBusy) return false;

    const selected = this.workAreas.selectedSlot;
    if (selected < 0 || !this.workAreas.placedSlots[selected]) {
      this._toast.show('请先选中一个杯子', this.onFrame, { y0: 520 });
      return false;
    }

    const slotIndex = selected;
    const st = this.cupState[slotIndex] || emptyCupState();
    if (st[kind]) {
      const tip = kind === 'water'
        ? '这杯已经加过水'
        : `这杯已经加过${KIND_LABEL[kind]}`;
      this._toast.show(tip, this.onFrame, { y0: 520 });
      return false;
    }

    // 水 / 牛奶 = 基底：空杯必须先选其一；两种基底不能混加
    const isBase = BASE_INGREDIENTS.has(kind);
    const hasWater = !!st.water;
    const hasMilk = !!st.milk;
    const hasBase = hasWater || hasMilk;
    if (isBase) {
      if (hasBase) {
        const tip = hasWater
          ? '这杯已经是水基底，不能再加牛奶'
          : '这杯已经是牛奶基底，不能再加水';
        this._toast.show(tip, this.onFrame, { y0: 520 });
        return false;
      }
    } else if (!hasBase) {
      this._toast.show('请先加水或牛奶作为基底', this.onFrame, { y0: 520 });
      return false;
    }

    if (BASE_POUR_KINDS.has(kind)) {
      this._enqueueBasePour(kind, slotIndex);
    } else {
      const src = this._addSource(kind);
      const cup = this.workAreas.getPlacedCupScreen(slotIndex);
      const toX = cup ? cup.x + cup.w * 0.5 : src.cx;
      const toY = cup ? cup.y + cup.h * 0.38 : src.cy + 100;
      this.queue.push({
        kind,
        slotIndex,
        fromX: src.cx,
        fromY: src.cy,
        toX,
        toY,
        matW: src.w,
        matH: src.h,
        img: src.img,
      });
    }

    this._startNext(performance.now());
    if (this.onFrame) this.onFrame();
    return true;
  }

  /**
   * 排队：倾倒 → 回位（水壶 / 牛奶）
   * @param {'water'|'milk'} kind
   * @param {number} slotIndex
   */
  _enqueueBasePour(kind, slotIndex) {
    const home = this._baseHome(kind);
    const target = this._pourTarget(slotIndex, home.w, home.h, kind);
    const common = {
      kind,
      fromX: home.cx,
      fromY: home.cy,
      toX: target.x,
      toY: target.y,
      tipX: target.tipX,
      tipY: target.tipY,
      homeX: home.cx,
      homeY: home.cy,
      scale: home.scale,
      w: home.w,
      h: home.h,
    };
    this.queue.push({ ...common, slotIndex });
    this.queue.push({
      ...common,
      slotIndex: -1,
      returnHome: true,
      fromX: target.x,
      fromY: target.y,
      toX: home.cx,
      toY: home.cy,
    });
    this._setHideBaseHome(kind, true);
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
    this.hideWaterHome = false;
    this.hideMilkHome = false;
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
   * 壶身停在杯子右上方；倾斜/倒水时壶嘴尖钉在杯口正中（绕嘴旋转）
   * @param {number} slotIndex
   * @param {number} [w]
   * @param {number} [h]
   * @param {'water'|'milk'} [kind]
   */
  _pourTarget(slotIndex, w = 110, h = 125, kind = 'water') {
    const cup = this.workAreas.getPlacedCupScreen(slotIndex);
    if (!cup) {
      return { x: 230, y: 520, tipX: 195, tipY: 500 };
    }
    const tipX = cup.x + cup.w * 0.5;
    const tipY = cup.y - 4;
    const upright = spoutOffset(w, h, 0, kind);
    return {
      tipX,
      tipY,
      x: tipX - upright.dx,
      y: tipY - upright.dy,
    };
  }

  _stepDuration(anim) {
    if (BASE_POUR_KINDS.has(anim.kind)) {
      if (anim.returnHome) return WATER_RETURN_MS;
      return WATER_STEP_MS;
    }
    return ADD_FLY_MS;
  }

  _startNext(now) {
    if (this.activeAnim || !this.queue.length) {
      if (!this.activeAnim && !this.queue.length) this._clearHideBaseHomes();
      return;
    }
    const next = this.queue.shift();
    if (!next.returnHome && next.slotIndex >= 0 && !this.workAreas.placedSlots[next.slotIndex]) {
      this._startNext(now);
      return;
    }
    this.activeAnim = { ...next, t0: now };
    if (BASE_POUR_KINDS.has(next.kind)) this._setHideBaseHome(next.kind, true);
  }

  /**
   * @param {number} [now]
   * @returns {boolean}
   */
  tick(now = performance.now()) {
    let need = this._toast.active;
    if (!this.activeAnim) {
      if (this.queue.length) {
        this._startNext(now);
        need = true;
      } else {
        this._clearHideBaseHomes();
      }
      return need;
    }
    const dur = this._stepDuration(this.activeAnim);
    if (now - this.activeAnim.t0 >= dur) {
      const anim = this.activeAnim;
      if (!anim.returnHome && anim.slotIndex >= 0 && this.workAreas.placedSlots[anim.slotIndex]) {
        const st = this.cupState[anim.slotIndex] || emptyCupState();
        if (BASE_POUR_KINDS.has(anim.kind)) {
          st[anim.kind] = true;
        } else if (ADD_KINDS.includes(anim.kind)) {
          st[anim.kind] = true;
        }
        this.cupState[anim.slotIndex] = st;
        this._syncSlotVisual(anim.slotIndex);
      }
      this.activeAnim = null;
      this._startNext(now);
      need = true;
    }
    return true;
  }

  draw(renderer) {
    this._toast.draw(renderer);
    if (!this.activeAnim) return;
    if (BASE_POUR_KINDS.has(this.activeAnim.kind)) {
      // 靠近杯子时再画本体；靠近货架时由 drawBehindMaterials 画，避免盖住柠檬等
      const pose = this._basePourPose();
      if (pose && !this._baseBehindMaterials(pose.cy)) {
        this._drawBaseVessel(renderer, pose);
      }
      if (pose?.pouring) this._drawBaseStream(renderer, pose);
      return;
    }
    this._drawMaterialAdd(renderer);
  }

  /**
   * 画在货架原料之前：水壶/牛奶还在货架侧时保持与原位相同的前后关系
   */
  drawBehindMaterials(renderer) {
    if (!this.activeAnim || !BASE_POUR_KINDS.has(this.activeAnim.kind)) return;
    const pose = this._basePourPose();
    if (!pose || !this._baseBehindMaterials(pose.cy)) return;
    this._drawBaseVessel(renderer, pose);
  }

  /** 设计坐标 y 越大越靠下；靠下时压在柠檬等货架原料下面 */
  _baseBehindMaterials(cy) {
    return cy >= 400;
  }

  /**
   * @returns {{ kind: string, cx: number, cy: number, tilt: number, pouring: boolean, pourT: number, tipX: number, tipY: number, w: number, h: number, img: HTMLImageElement, slotIndex: number }|null}
   */
  _basePourPose() {
    const anim = this.activeAnim;
    if (!anim || !BASE_POUR_KINDS.has(anim.kind)) return null;
    const kind = anim.kind;
    const prop = kind === 'milk' ? this.milkProp : this.waterProp;
    const img = prop?.image;
    if (!img || !img.complete || img.naturalWidth <= 0) return null;

    const now = performance.now();
    const elapsed = now - anim.t0;
    const w = anim.w || img.naturalWidth * (anim.scale || 0.55);
    const h = anim.h || img.naturalHeight * (anim.scale || 0.55);
    const tipX = anim.tipX ?? anim.toX;
    const tipY = anim.tipY ?? anim.toY;

    let cx;
    let cy;
    let tilt = 0;
    let pouring = false;
    let pourT = 0;

    if (anim.returnHome) {
      const t = easeInOut(Math.min(1, elapsed / WATER_RETURN_MS));
      const upright = spoutOffset(w, h, 0, kind);
      const startX = tipX - upright.dx;
      const startY = tipY - upright.dy;
      cx = lerp(startX, anim.toX, t);
      cy = lerp(startY, anim.toY, t);
      tilt = 0;
    } else {
      const phase = waterPhaseAt(elapsed);
      const lt = easeInOut(Math.min(1, phase.localT));
      if (phase.name === 'move') {
        cx = lerp(anim.fromX, anim.toX, lt);
        cy = lerp(anim.fromY, anim.toY, lt);
        tilt = 0;
      } else if (phase.name === 'tilt') {
        tilt = lerp(0, POUR_TILT_RAD, lt);
        const off = spoutOffset(w, h, tilt, kind);
        cx = tipX - off.dx;
        cy = tipY - off.dy;
      } else if (phase.name === 'pour') {
        tilt = POUR_TILT_RAD;
        const off = spoutOffset(w, h, tilt, kind);
        cx = tipX - off.dx;
        cy = tipY - off.dy;
        pouring = true;
        pourT = phase.localT;
      } else {
        tilt = lerp(POUR_TILT_RAD, 0, lt);
        const off = spoutOffset(w, h, tilt, kind);
        cx = tipX - off.dx;
        cy = tipY - off.dy;
      }
    }

    return {
      kind, cx, cy, tilt, pouring, pourT, tipX, tipY, w, h, img,
      slotIndex: anim.slotIndex,
    };
  }

  _drawBaseVessel(renderer, pose) {
    const ctx = renderer.ctx;
    ctx.save();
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
    const endY = cup ? cup.y + cup.h * 0.18 : tipY + 40;
    const streamT = Math.min(1, pourT * 1.5);
    ctx.save();
    ctx.strokeStyle = colors.stroke;
    ctx.lineWidth = 3.5 + Math.sin(pourT * Math.PI * 6) * 0.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tipX, tipY + 2);
    ctx.lineTo(endX, lerp(tipY + 2, endY, streamT));
    ctx.stroke();
    if (streamT > 0.55 && cup) {
      ctx.fillStyle = colors.splash;
      for (let i = 0; i < 4; i++) {
        const a = pourT * 8 + i;
        ctx.beginPath();
        ctx.arc(endX + Math.cos(a) * 5, endY + 2 + (i % 2) * 3, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawMaterialAdd(renderer) {
    const anim = this.activeAnim;
    const img = anim.img || this._getFlyImage(anim.kind);
    const now = performance.now();
    const t = Math.min(1, (now - anim.t0) / ADD_FLY_MS);
    const eased = easeInOut(t);

    const cx = lerp(anim.fromX, anim.toX, eased);
    const cy = lerp(anim.fromY, anim.toY, eased);
    const alpha = 1 - t;
    const w = anim.matW || 40;
    const h = anim.matH || 50;

    const ctx = renderer.ctx;
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
    } else {
      ctx.fillStyle = KIND_COLOR[anim.kind] || '#fff';
      ctx.beginPath();
      ctx.ellipse(cx, cy, w * 0.35, h * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  describeSlot(slotIndex) {
    const st = this.cupState[slotIndex];
    if (!st) return '';
    const parts = [];
    if (st.water) parts.push(KIND_LABEL.water);
    if (st.milk) parts.push(KIND_LABEL.milk);
    for (const k of ADD_KINDS) {
      if (st[k]) parts.push(KIND_LABEL[k]);
    }
    return parts.join('+');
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
