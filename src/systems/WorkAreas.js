// 托盘杯子：拖空杯摆放；拖已放杯左右甩出删除
// 绘制：透明杯身(touming) + 液体覆盖层 + mask 裁切杯外
import { loadLayoutConfig } from '../config/LayoutConfig.js';
import { loadImage, getCachedImage } from '../resources/AssetCache.js';
import {
  DRINKS,
  allTrayCupSpriteUrls,
  FAIL_CUP_VISUAL,
  FAIL_CUP_SPRITE,
  CUP_GLASS_URL,
  CUP_MASK_URL,
  DRINK_LIQUID_SPRITE,
  cupToppingSpriteUrl,
} from '../config/GameConfig.js';
import { drawSpriteContactShadow, prebakeSpriteContentBounds, spriteAt, spriteAtContentBottom } from '../resources/sprite.js';

const DEFAULT_TRAY_CUP = CUP_GLASS_URL;
/** 设计区宽度：左右甩出判定用 */
const DESIGN_W = 390;
/**
 * 出屏软边距（设计像素）：中心进入左右该范围内即算「大部分在屏外」。
 * 比「中心完全越过 0/宽」更松，也避免手指离屏后坐标卡在边缘内删不掉。
 */
const FLING_SOFT_MARGIN = 20;
/** 拖动超过该像素才算真正拖拽（否则当轻点） */
const DRAG_THRESHOLD = 10;

/** 上方展示位左 / 中 / 右，优先对齐 wood 托盘 */
const WOOD_SLOT_IDS = ['woodL', 'woodC', 'woodR'];

function buildTrayVisualSprites(block = {}) {
  /** @type {Record<string, string>} 成品 / 废品覆盖层（不含空杯玻璃） */
  const map = {
    [FAIL_CUP_VISUAL]: block.trayVisuals?.[FAIL_CUP_VISUAL] || `./assets/item/${FAIL_CUP_SPRITE}`,
  };
  for (const d of DRINKS) {
    if (!d.sprite) continue;
    map[d.id] = block.trayVisuals?.[d.id] || `./assets/item/${d.sprite}`;
  }
  return map;
}

/**
 * 从「杯轮廓」mask 洪水填充出杯内液体区域（白色不透明 = 保留液体）
 * @param {HTMLImageElement} maskImg
 * @returns {HTMLCanvasElement|null}
 */
function buildFilledCupMask(maskImg) {
  if (!maskImg?.complete || maskImg.naturalWidth <= 0) return null;
  const w = maskImg.naturalWidth;
  const h = maskImg.naturalHeight;
  const src = document.createElement('canvas');
  src.width = w;
  src.height = h;
  const sctx = src.getContext('2d');
  if (!sctx) return null;
  sctx.drawImage(maskImg, 0, 0);
  const image = sctx.getImageData(0, 0, w, h);
  const data = image.data;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d');
  if (!octx) return null;
  const filled = octx.createImageData(w, h);
  const fd = filled.data;

  const cx = (w / 2) | 0;
  const cy = (h / 2) | 0;
  const idx0 = (cy * w + cx) * 4;
  // 中心必须是透明（杯内），否则无法填充
  if (data[idx0 + 3] >= 128) return null;

  const seen = new Uint8Array(w * h);
  const stack = [cx, cy];
  seen[cy * w + cx] = 1;
  while (stack.length) {
    const y = stack.pop();
    const x = stack.pop();
    const i = (y * w + x) * 4;
    fd[i] = 255;
    fd[i + 1] = 255;
    fd[i + 2] = 255;
    fd[i + 3] = 255;
    const neighbors = [
      x + 1, y,
      x - 1, y,
      x, y + 1,
      x, y - 1,
    ];
    for (let n = 0; n < neighbors.length; n += 2) {
      const nx = neighbors[n];
      const ny = neighbors[n + 1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (seen[ni]) continue;
      if (data[ni * 4 + 3] >= 128) continue; // 碰到轮廓停下
      seen[ni] = 1;
      stack.push(nx, ny);
    }
  }
  octx.putImageData(filled, 0, 0);
  return out;
}

export class WorkAreas {
  constructor(onReady) {
    this.onReady = onReady;
    this.defaultCupScale = 0.22;
    this.focusCupScale = 0.24;
    this.focusX = 195;
    this.focusY = 590;
    /** 杯底落在托盘上后，再向下嵌一点点，避免悬空 */
    this.placedCupSitInset = 10;
    this.cupOffsetX = 0;
    this.cupOffsetY = 0;
    /** @type {Record<string, string>} 成品 id → 液体覆盖层贴图 */
    this.trayVisualSprites = buildTrayVisualSprites();
    /** 透明杯身 */
    this.trayCupSprite = DEFAULT_TRAY_CUP;
    this.cupGlassSprite = CUP_GLASS_URL;
    this.cupMaskSprite = CUP_MASK_URL;
    /** @type {HTMLCanvasElement|null} 杯内液体区域填充遮罩 */
    this._filledCupMask = null;
    /** 合成液体层用的离屏画布 */
    this._cupLayerCanvas = null;
    /** @type {boolean[]} 正在飞向顾客的托盘格（托盘上先隐藏，由飞杯动画画） */
    this.deliveringSlots = [false, false, false];
    /** @type {(true|null)[]} 上方 3 个展示位是否有杯 */
    this.placedSlots = [null, null, null];
    /** @type {string[]} 托盘杯外观：empty 或成品 id */
    this.slotVisual = ['empty', 'empty', 'empty'];
    /** @type {string[][]} 每格小料层原料 id（如 baboo），画在液体之上 */
    this.slotToppings = [[], [], []];
    /** 拖拽中的托盘杯：左右甩出屏幕则删除 */
    this.dragSlot = -1;
    this.dragActive = false;
    this.dragX = 0;
    this.dragY = 0;
    this.dragGrabDX = 0;
    this.dragGrabDY = 0;
    this.dragStartX = 0;
    this.dragStartY = 0;
    /**
     * 从柜台空杯堆拖出来摆到托盘（扫过空位即放下，可连摆三杯）
     * @type {{
     *   active: boolean,
     *   x: number,
     *   y: number,
     *   grabDX: number,
     *   grabDY: number,
     *   w: number,
     *   h: number,
     *   img: HTMLImageElement|null,
     *   placedThisDrag: Set<number>,
     * }|null}
     */
    this._bottleDrag = null;
    /** 拖空杯时柜台原位隐藏 */
    this.hideBottleHome = false;
    /** 设计区宽（左右甩出判定） */
    this.designWidth = DESIGN_W;
    /** @type {{ id: string, x: number, y: number, itemScale?: number }[]} 放置杯对齐的 wood 点位 */
    this.woodSlots = [];
    /** 托盘贴图（用于杯热区：整圆托盘） */
    this.woodSprite = './assets/item/wood_1.png';
    this.woodScale = 0.275;
    /** 托盘椭圆热区相对贴图的放大（手指更好点） */
    this.trayHitPad = 1.0;
    /** 杯+托盘整体圆形热区：相对「较长边一半」的倍率（1=刚好贴边） */
    this.hitCirclePad = 1.02;
    /** 相邻热区最小间隙（设计像素），防止左右圆重叠 */
    this.hitCircleGap = 8;
    /** 调试：显示托盘杯交互热区（核对完关闭） */
    this.showHitDebug = false;
    /** 调试：显示左右甩出删除判定带（核对完关闭） */
    this.showFlingDebug = false;
    /** @type {Record<string, HTMLImageElement|null>} */
    this.images = {};
    this.reloadFromConfig(loadLayoutConfig());
  }

  reloadFromConfig(config) {
    const cfg = config || loadLayoutConfig();
    const block = cfg.workAreas || {};
    this.defaultCupScale = block.cupScale ?? 0.22;
    this.focusCupScale = block.focusCupScale ?? 0.24;
    this.focusX = block.focusX ?? 195;
    this.focusY = block.focusY ?? 590;
    this.placedCupSitInset = block.placedCupSitInset ?? 10;
    this.cupOffsetX = block.cupOffsetX ?? 0;
    this.cupOffsetY = block.cupOffsetY ?? 0;
    this.trayVisualSprites = buildTrayVisualSprites(block);
    // 托盘杯身固定透明杯，忽略旧配置里的 bottle.png
    const glass = block.trayCupSprite || CUP_GLASS_URL;
    this.cupGlassSprite = String(glass).includes('bottle.png') ? CUP_GLASS_URL : glass;
    if (!this.cupGlassSprite) this.cupGlassSprite = CUP_GLASS_URL;
    this.cupMaskSprite = block.cupMaskSprite || CUP_MASK_URL;
    this.trayCupSprite = this.cupGlassSprite;
    this.designWidth = cfg.design?.width || DESIGN_W;
    const woods = cfg.woodProp?.positions || [];
    this.woodSprite = cfg.woodProp?.sprite || './assets/item/wood_1.png';
    this.woodScale = cfg.woodProp?.itemScale ?? 0.275;
    this.woodSlots = WOOD_SLOT_IDS.map((id, i) => {
      const w = woods.find(p => p.id === id) || woods[i];
      return {
        id,
        x: w?.x ?? this.focusX,
        y: w?.y ?? this.focusY,
        itemScale: w?.itemScale ?? this.woodScale,
      };
    });
    if (woods[0]?.y != null) this.focusY = woods[0].y;
    this._loadImages();
  }

  resetPlay() {
    this.placedSlots = [null, null, null];
    this.slotVisual = ['empty', 'empty', 'empty'];
    this.slotToppings = [[], [], []];
    this.deliveringSlots = [false, false, false];
    this.clearDrag();
    this.endBottleDrag();
    if (this.onCupRemoved) {
      for (let i = 0; i < 3; i++) this.onCupRemoved(i);
    }
  }

  /**
   * 设置托盘杯外观（empty 或成品 id）
   * @param {number} slotIndex
   * @param {string} visual
   */
  setSlotVisual(slotIndex, visual = 'empty') {
    if (slotIndex < 0 || slotIndex > 2) return;
    this.slotVisual[slotIndex] = visual || 'empty';
  }

  /**
   * 设置托盘杯小料层（原料 id 列表，如 ['baboo']）
   * @param {number} slotIndex
   * @param {string[]} toppingIds
   */
  setSlotToppings(slotIndex, toppingIds = []) {
    if (slotIndex < 0 || slotIndex > 2) return;
    this.slotToppings[slotIndex] = Array.isArray(toppingIds) ? [...toppingIds] : [];
  }

  _loadImages() {
    this.images = {};
    this._filledCupMask = null;
    const urls = [
      this.woodSprite,
      this.cupGlassSprite,
      this.cupMaskSprite,
      ...Object.values(this.trayVisualSprites || {}),
      ...allTrayCupSpriteUrls(),
    ].filter(Boolean);
    for (const url of [...new Set(urls)]) {
      this.images[url] = getCachedImage(url);
      loadImage(url).then((img) => {
        if (img?.naturalWidth > 0) {
          this.images[url] = img;
          if (url === this.cupGlassSprite || Object.values(this.trayVisualSprites).includes(url)) {
            prebakeSpriteContentBounds(img);
          }
          if (url === this.cupMaskSprite) {
            this._filledCupMask = buildFilledCupMask(img);
          }
          if (this.onReady) this.onReady();
        }
      });
    }
    // 缓存里已有 mask 时同步建填充遮罩
    const maskCached = this.images[this.cupMaskSprite];
    if (maskCached?.complete && maskCached.naturalWidth > 0) {
      this._filledCupMask = buildFilledCupMask(maskCached);
    }
  }

  getDisplaySlotPos(slotIndex) {
    return this.woodSlots[slotIndex] || null;
  }

  /** 杯身玻璃图 */
  getCupGlassImage() {
    const img = this.images[this.cupGlassSprite] || this.images[CUP_GLASS_URL];
    if (img?.complete && img.naturalWidth > 0) return img;
    return null;
  }

  /**
   * 已就绪的小料层贴图（按 slotToppings）
   * @param {number} slotIndex
   * @returns {{ kind: string, img: HTMLImageElement }[]}
   */
  getReadyToppingLayers(slotIndex) {
    const ids = this.slotToppings[slotIndex] || [];
    const out = [];
    for (const kind of ids) {
      const url = cupToppingSpriteUrl(kind);
      if (!url) continue;
      const img = this.images[url];
      if (img?.complete && img.naturalWidth > 0) out.push({ kind, img });
    }
    return out;
  }

  /**
   * 液体层贴图：若小料层可贴图已就绪，则用纯液体图（DRINK_LIQUID_SPRITE）
   * @param {string} visual
   * @param {number} [slotIndex]
   */
  getCupLiquidImage(visual, slotIndex = -1) {
    if (!visual || visual === 'empty') return null;
    const toppingsReady = slotIndex >= 0 && this.getReadyToppingLayers(slotIndex).length > 0;
    let url = this.trayVisualSprites[visual];
    if (toppingsReady && DRINK_LIQUID_SPRITE[visual]) {
      url = `./assets/item/${DRINK_LIQUID_SPRITE[visual]}`;
    }
    if (!url) return null;
    const img = this.images[url];
    if (img?.complete && img.naturalWidth > 0) return img;
    return null;
  }

  getPlacedCupTraySprite(slotIndex) {
    // 几何/对齐始终用透明杯身
    return this.cupGlassSprite || this.trayCupSprite || DEFAULT_TRAY_CUP;
  }

  getPlacedCupScreen(slotIndex) {
    if (!this.placedSlots[slotIndex]) return null;
    const slot = this.getDisplaySlotPos(slotIndex);
    const glassUrl = this.getPlacedCupTraySprite(slotIndex);
    if (!glassUrl || !slot) return null;
    const img = this.getCupGlassImage() || this.images[glassUrl] || null;
    const focusScale = this.focusCupScale;
    const visual = this.slotVisual[slotIndex] || 'empty';

    let rect;
    // 拖动中：杯子跟手（中心对准抓取点）
    if (this.dragSlot === slotIndex && this.dragActive) {
      rect = spriteAt(this.dragX, this.dragY, img, focusScale, { anchor: 'center' });
    } else {
      const cupScale = this.defaultCupScale;
      const offsetScale = cupScale > 0 ? focusScale / cupScale : 1;
      const feetCx = (slot.x ?? this.focusX) + this.cupOffsetX * offsetScale;
      const feetCy = (slot.y ?? this.focusY) + this.placedCupSitInset
        + this.cupOffsetY * offsetScale;
      rect = spriteAtContentBottom(feetCx, feetCy, img, focusScale);
    }
    if (!rect) return null;
    return {
      ...rect,
      img: rect.img || img,
      visual,
      toppings: [...(this.slotToppings[slotIndex] || [])],
      overlayImg: this.getCupLiquidImage(visual, slotIndex),
    };
  }

  /**
   * 在离屏画布上：贴图 ∩ mask，再画到主画布
   * @param {CanvasRenderingContext2D} ctx
   * @param {CanvasImageSource} img
   * @param {CanvasImageSource} mask
   * @param {number} x
   * @param {number} y
   * @param {number} w
   * @param {number} h
   */
  _drawMaskedCupLayer(ctx, img, mask, x, y, w, h) {
    let layer = this._cupLayerCanvas;
    if (!layer) {
      layer = document.createElement('canvas');
      this._cupLayerCanvas = layer;
    }
    const lw = Math.max(1, Math.ceil(w));
    const lh = Math.max(1, Math.ceil(h));
    if (layer.width !== lw || layer.height !== lh) {
      layer.width = lw;
      layer.height = lh;
    }
    const lctx = layer.getContext('2d');
    if (!lctx) return;
    lctx.clearRect(0, 0, lw, lh);
    lctx.globalCompositeOperation = 'source-over';
    lctx.drawImage(img, 0, 0, lw, lh);
    lctx.globalCompositeOperation = 'destination-in';
    lctx.drawImage(mask, 0, 0, lw, lh);
    lctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(layer, x, y, w, h);
  }

  /**
   * 画一层杯子：透明杯身 → 液体 → 小料（后两层经 mask 裁切）
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x
   * @param {number} y
   * @param {number} w
   * @param {number} h
   * @param {string} [visual]
   * @param {number} [slotIndex] 传入时可按格读取小料层
   */
  drawCupComposite(ctx, x, y, w, h, visual = 'empty', slotIndex = -1) {
    if (w <= 0 || h <= 0) return;
    const glass = this.getCupGlassImage();
    const liquid = this.getCupLiquidImage(visual, slotIndex);
    const mask = this._filledCupMask;
    const toppings = slotIndex >= 0 ? this.getReadyToppingLayers(slotIndex) : [];

    // 1) 透明杯身
    if (glass) {
      ctx.drawImage(glass, x, y, w, h);
    }

    // 2) 液体层
    if (liquid && mask) {
      this._drawMaskedCupLayer(ctx, liquid, mask, x, y, w, h);
    } else if (liquid) {
      ctx.drawImage(liquid, x, y, w, h);
    }

    // 3) 小料层（珍珠等），盖在液体之上
    for (const t of toppings) {
      if (mask) this._drawMaskedCupLayer(ctx, t.img, mask, x, y, w, h);
      else ctx.drawImage(t.img, x, y, w, h);
    }
  }

  /** 把当前托盘杯合成成一张图（飞交动画用） */
  bakeCupSprite(slotIndex) {
    const cup = this.getPlacedCupScreen(slotIndex);
    if (!cup) return null;
    const c = document.createElement('canvas');
    const w = Math.max(1, Math.ceil(cup.w));
    const h = Math.max(1, Math.ceil(cup.h));
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    this.drawCupComposite(ctx, 0, 0, w, h, cup.visual || 'empty', slotIndex);
    return c;
  }

  /**
   * 托盘贴图在屏幕上的椭圆范围（未额外 pad，供整体热区包络）
   * @returns {{ cx: number, cy: number, rx: number, ry: number }|null}
   */
  getTrayHit(slotIndex) {
    const slot = this.getDisplaySlotPos(slotIndex);
    if (!slot) return null;
    const img = this.images[this.woodSprite];
    const scale = slot.itemScale ?? this.woodScale;
    const pad = this.trayHitPad;
    const w = ((img?.naturalWidth > 0 ? img.naturalWidth : 376) * scale) * pad;
    const h = ((img?.naturalHeight > 0 ? img.naturalHeight : 199) * scale) * pad;
    return { cx: slot.x, cy: slot.y, rx: w * 0.5, ry: h * 0.5 };
  }

  /**
   * 杯 + 托盘整体圆形热区（包住杯高与托盘宽；半径限制避免左右重叠）
   * @returns {{ cx: number, cy: number, r: number }|null}
   */
  getPlacedHitCircle(slotIndex) {
    if (!this.placedSlots[slotIndex]) return null;
    const cup = this.getPlacedCupScreen(slotIndex);
    const tray = this.getTrayHit(slotIndex);
    if (!cup && !tray) return null;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const addRect = (x0, y0, x1, y1) => {
      minX = Math.min(minX, x0);
      minY = Math.min(minY, y0);
      maxX = Math.max(maxX, x1);
      maxY = Math.max(maxY, y1);
    };
    if (tray) {
      addRect(tray.cx - tray.rx, tray.cy - tray.ry, tray.cx + tray.rx, tray.cy + tray.ry);
    }
    if (cup) {
      addRect(cup.x, cup.y, cup.x + cup.w, cup.y + cup.h);
    }

    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const halfW = (maxX - minX) * 0.5;
    const halfH = (maxY - minY) * 0.5;
    // 用较长边作半径（比对角线外接圆更贴合黄圈，也不易左右重叠）
    let r = Math.max(halfW, halfH) * this.hitCirclePad;

    // 再按相邻站位间距压一压，保证两圆不重合
    const maxR = this._maxHitRadiusWithoutOverlap(slotIndex, cx);
    if (maxR != null) r = Math.min(r, maxR);

    return { cx, cy, r: Math.max(8, r) };
  }

  /** 与左右有杯子的站位保持间隙时，本圈允许的最大半径 */
  _maxHitRadiusWithoutOverlap(slotIndex, cx) {
    let limit = Infinity;
    const gap = this.hitCircleGap;
    for (let j = 0; j < this.placedSlots.length; j++) {
      if (j === slotIndex || !this.placedSlots[j]) continue;
      const other = this.getDisplaySlotPos(j);
      if (!other) continue;
      // 粗算对方中心 x（与本圈同一套对齐）
      const otherCup = this.getPlacedCupScreen(j);
      const otherTray = this.getTrayHit(j);
      let ox = other.x;
      if (otherCup && otherTray) {
        ox = (
          Math.min(otherCup.x, otherTray.cx - otherTray.rx)
          + Math.max(otherCup.x + otherCup.w, otherTray.cx + otherTray.rx)
        ) * 0.5;
      } else if (otherCup) {
        ox = otherCup.x + otherCup.w * 0.5;
      } else if (otherTray) {
        ox = otherTray.cx;
      }
      const dist = Math.abs(ox - cx);
      // 两圆半径相等时：各最多 dist/2 - gap/2
      limit = Math.min(limit, dist * 0.5 - gap * 0.5);
    }
    return Number.isFinite(limit) ? limit : null;
  }

  /** 点是否落在「杯+托盘」整体圆内 */
  hitPlacedCupZone(slotIndex, px, py) {
    const hit = this.getPlacedHitCircle(slotIndex);
    if (!hit || hit.r <= 0) return false;
    const dx = px - hit.cx;
    const dy = py - hit.cy;
    return dx * dx + dy * dy <= hit.r * hit.r;
  }

  /** 点击是否落在托盘杯热区，返回 slot 下标 */
  pickPlacedCup(px, py) {
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < this.placedSlots.length; i++) {
      if (!this.placedSlots[i] || this.deliveringSlots[i]) continue;
      if (!this.hitPlacedCupZone(i, px, py)) continue;
      const hit = this.getPlacedHitCircle(i);
      const dx = px - (hit?.cx ?? 0);
      const dy = py - (hit?.cy ?? 0);
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  /**
   * 松手点命中的另一只托盘杯（排除 fromSlot），用于交换
   * @param {number} fromSlot
   * @param {number} px
   * @param {number} py
   * @returns {number} 目标格，未命中为 -1
   */
  pickOtherPlacedCup(fromSlot, px, py) {
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < this.placedSlots.length; i++) {
      if (i === fromSlot) continue;
      if (!this.placedSlots[i] || this.deliveringSlots[i]) continue;
      if (!this.hitPlacedCupZone(i, px, py)) continue;
      const hit = this.getPlacedHitCircle(i);
      const dx = px - (hit?.cx ?? 0);
      const dy = py - (hit?.cy ?? 0);
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  clearDrag() {
    this.dragSlot = -1;
    this.dragActive = false;
    this.dragX = 0;
    this.dragY = 0;
    this.dragGrabDX = 0;
    this.dragGrabDY = 0;
    this.dragStartX = 0;
    this.dragStartY = 0;
  }

  get isDraggingCup() {
    return this.dragSlot >= 0;
  }

  get isDraggingBottle() {
    return !!this._bottleDrag?.active;
  }

  /** 点是否落在托盘椭圆内（有无杯子都可测） */
  hitTrayZone(slotIndex, px, py) {
    const tray = this.getTrayHit(slotIndex);
    if (!tray || tray.rx <= 0 || tray.ry <= 0) return false;
    const dx = (px - tray.cx) / tray.rx;
    const dy = (py - tray.cy) / tray.ry;
    return dx * dx + dy * dy <= 1;
  }

  /**
   * 选中指针下的托盘格（含空位），返回最近的 slot
   * @returns {number}
   */
  pickTraySlot(px, py) {
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < 3; i++) {
      if (this.deliveringSlots[i]) continue;
      if (!this.hitTrayZone(i, px, py)) continue;
      const tray = this.getTrayHit(i);
      const dx = px - (tray?.cx ?? 0);
      const dy = py - (tray?.cy ?? 0);
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  /** 指针下的空托盘格；没有则 -1 */
  pickEmptyTraySlot(px, py) {
    const slot = this.pickTraySlot(px, py);
    if (slot < 0) return -1;
    if (this.placedSlots[slot]) return -1;
    return slot;
  }

  /**
   * 开始拖柜台空杯：跟手走，扫过空托盘即摆放
   * @param {number} px
   * @param {number} py
   * @param {import('./StaticProp.js').StaticProp|null} bottleProp
   */
  beginBottleDrag(px, py, bottleProp) {
    if (this.lockCups) return false;
    if (this.isDraggingBottle || this.isDraggingCup) return false;
    const pos = bottleProp?.positions?.[0];
    const img = bottleProp?.image || null;
    let cx = px;
    let cy = py;
    let w = 56;
    let h = 70;
    if (pos && bottleProp) {
      cx = pos.x;
      cy = pos.y;
      const item = bottleProp.getScreen(pos);
      w = item.w;
      h = item.h;
    }
    this._bottleDrag = {
      active: true,
      lifted: false,
      x: cx,
      y: cy,
      startX: px,
      startY: py,
      grabDX: cx - px,
      grabDY: cy - py,
      w,
      h,
      img,
      placedThisDrag: new Set(),
    };
    // 未抬起前不隐藏柜台原位，保持原本图层
    return true;
  }

  /**
   * 拖空杯移动：超过阈值才抬层；进入空托盘立刻摆放
   * @returns {boolean}
   */
  moveBottleDrag(px, py) {
    const d = this._bottleDrag;
    if (!d?.active) return false;

    if (!d.lifted) {
      const dx = px - d.startX;
      const dy = py - d.startY;
      if (dx * dx + dy * dy < DRAG_THRESHOLD * DRAG_THRESHOLD) {
        return true;
      }
      d.lifted = true;
      this.hideBottleHome = true;
    }

    d.x = px + d.grabDX;
    d.y = py + d.grabDY;

    let slot = this.pickEmptyTraySlot(px, py);
    if (slot < 0) slot = this.pickEmptyTraySlot(d.x, d.y);

    if (slot >= 0 && !d.placedThisDrag.has(slot)) {
      if (this.placeEmptyCupAt(slot)) {
        d.placedThisDrag.add(slot);
      }
    }
    return true;
  }

  /**
   * 松手：空杯回柜台原位
   * @returns {boolean}
   */
  endBottleDrag() {
    if (!this._bottleDrag?.active) {
      this._bottleDrag = null;
      this.hideBottleHome = false;
      return false;
    }
    this._bottleDrag = null;
    this.hideBottleHome = false;
    return true;
  }

  /**
   * 在指定托盘格摆空杯
   * @param {number} slotIndex
   * @returns {boolean}
   */
  placeEmptyCupAt(slotIndex) {
    if (this.lockCups) return false;
    if (slotIndex < 0 || slotIndex > 2) return false;
    if (this.placedSlots[slotIndex] || this.deliveringSlots[slotIndex]) return false;
    this.placedSlots[slotIndex] = true;
    this.slotVisual[slotIndex] = 'empty';
    this.slotToppings[slotIndex] = [];
    return true;
  }

  /** 移除托盘某一杯 */
  removeSlot(slotIndex) {
    if (slotIndex < 0 || slotIndex > 2) return;
    this.placedSlots[slotIndex] = null;
    this.slotVisual[slotIndex] = 'empty';
    this.slotToppings[slotIndex] = [];
    this.deliveringSlots[slotIndex] = false;
    if (this.dragSlot === slotIndex) this.clearDrag();
    if (this.onCupRemoved) this.onCupRemoved(slotIndex);
  }

  setDelivering(slotIndex, on) {
    if (slotIndex < 0 || slotIndex > 2) return;
    this.deliveringSlots[slotIndex] = !!on;
  }

  /**
   * 杯子是否大部分已甩出左右屏外（不要求完全出界）
   * 仅供拖杯松手时调用
   * @param {number} cx 杯子中心 X
   */
  isFlingOffscreenX(cx) {
    const w = this.designWidth || DESIGN_W;
    const m = FLING_SOFT_MARGIN;
    return cx < m || cx > w - m;
  }

  /**
   * 按下托盘上已放置的杯子：准备拖拽（左右甩出可删除）
   * @returns {boolean}
   */
  beginCupDrag(px, py) {
    if (this.lockCups) return false;
    const hit = this.pickPlacedCup(px, py);
    if (hit < 0) return false;
    const cup = this.getPlacedCupScreen(hit);
    const cx = cup ? cup.x + cup.w * 0.5 : px;
    const cy = cup ? cup.y + cup.h * 0.5 : py;
    this.dragSlot = hit;
    this.dragActive = false;
    this.dragStartX = px;
    this.dragStartY = py;
    this.dragGrabDX = cx - px;
    this.dragGrabDY = cy - py;
    this.dragX = cx;
    this.dragY = cy;
    return true;
  }

  /** @returns {boolean} 是否正在处理拖拽 */
  moveCupDrag(px, py) {
    if (this.dragSlot < 0) return false;
    const dx = px - this.dragStartX;
    const dy = py - this.dragStartY;
    if (!this.dragActive && (dx * dx + dy * dy) >= DRAG_THRESHOLD * DRAG_THRESHOLD) {
      this.dragActive = true;
    }
    this.dragX = px + this.dragGrabDX;
    this.dragY = py + this.dragGrabDY;
    return true;
  }

  /**
   * 松手：甩出左右屏外 → 删除；否则回托盘（交付/交换由 PlayScene 处理）
   * @returns {{ kind: 'deleted'|'moved'|'tapped'|false, slot: number, dropX: number, dropY: number, wasDragging: boolean }}
   */
  endCupDrag(px, py) {
    if (this.dragSlot < 0) {
      return { kind: false, slot: -1, dropX: 0, dropY: 0, wasDragging: false };
    }
    const slot = this.dragSlot;
    const wasDragging = this.dragActive;
    const grabDX = this.dragGrabDX;
    const grabDY = this.dragGrabDY;
    // 用杯子中心（松手点 + 抓取偏移）判断是否甩出左右屏外
    const dropX = px != null ? (px + grabDX) : this.dragX;
    const dropY = py != null ? (py + grabDY) : this.dragY;
    this.clearDrag();

    // 必须真的拖起来过：只点一下不算甩出删除
    if (wasDragging && this.isFlingOffscreenX(dropX)) {
      this.removeSlot(slot);
      return { kind: 'deleted', slot, dropX, dropY, wasDragging };
    }
    if (wasDragging) return { kind: 'moved', slot, dropX, dropY, wasDragging };
    return { kind: 'tapped', slot, dropX, dropY, wasDragging };
  }

  /** 绘制调试层（甩出判定带等） */
  draw(renderer) {
    if (this.showFlingDebug) this.drawFlingDebug(renderer);
  }

  /**
   * 调试：左右红色半透明带 = 杯子中心进入此范围松手即删除
   * 当前 FLING_SOFT_MARGIN = 20
   */
  drawFlingDebug(renderer) {
    const ctx = renderer.ctx;
    const w = this.designWidth || DESIGN_W;
    const h = renderer.designHeight || 844;
    const m = FLING_SOFT_MARGIN;

    ctx.save();
    ctx.fillStyle = 'rgba(231, 76, 60, 0.28)';
    ctx.fillRect(0, 0, m, h);
    ctx.fillRect(w - m, 0, m, h);

    ctx.strokeStyle = 'rgba(231, 76, 60, 0.95)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(m, 0);
    ctx.lineTo(m, h);
    ctx.moveTo(w - m, 0);
    ctx.lineTo(w - m, h);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`甩出删除区 ${m}px`, 6, 8);
    ctx.textAlign = 'right';
    ctx.fillText(`甩出删除区 ${m}px`, w - 6, 8);

    // 拖动中标出杯子中心，方便对照是否进红带
    if (this.dragSlot >= 0 && this.dragActive) {
      const cx = this.dragX;
      const cy = this.dragY;
      const inZone = this.isFlingOffscreenX(cx);
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fillStyle = inZone ? '#e74c3c' : '#2ecc71';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(inZone ? '会删除' : '不删除', cx, cy - 10);
    }
    ctx.restore();
  }

  /** 上方展示位：同 Y、左 / 中 / 右不同 X，最多 3 杯 */
  drawPlacedCups(renderer) {
    const ctx = renderer.ctx;

    for (let i = 0; i < this.placedSlots.length; i++) {
      if (!this.placedSlots[i] || this.deliveringSlots[i]) continue;
      // 真正拖起来的杯子改到飞杯动画之后再画，避免被飞杯盖住
      if (this.dragSlot === i && this.dragActive) continue;
      const cup = this.getPlacedCupScreen(i);
      if (!cup || cup.w <= 0 || cup.h <= 0) continue;
      // 俯视杯：阴影更圆、贴杯底椭圆，略偏右下（光从左上）
      drawSpriteContactShadow(ctx, cup.x, cup.y, cup.w, cup.h, {
        opacity: 0.3,
        anchorY: 0.93,
        rxRatio: 0.34,
        ryRatio: 0.12,
        offsetX: -cup.w * 0.008,
        offsetY: cup.h * 0.008,
      });
      this.drawCupComposite(ctx, cup.x, cup.y, cup.w, cup.h, cup.visual || 'empty', i);
    }
    if (this.showHitDebug) this.drawPlacedCupHitDebug(renderer);
  }

  /**
   * 拖动层：空杯 / 托盘杯，画在飞向顾客的杯子之上
   */
  drawDragOverlays(renderer) {
    if (this.dragSlot >= 0 && this.dragActive) {
      const cup = this.getPlacedCupScreen(this.dragSlot);
      if (cup && cup.w > 0 && cup.h > 0) {
        this.drawCupComposite(
          renderer.ctx,
          cup.x,
          cup.y,
          cup.w,
          cup.h,
          cup.visual || 'empty',
          this.dragSlot,
        );
      }
    }
    this._drawBottleDrag(renderer);
  }

  /** 拖动中的空杯（跟手指；仅抬起后绘制） */
  _drawBottleDrag(renderer) {
    const d = this._bottleDrag;
    if (!d?.active || !d.lifted) return;
    const img = d.img;
    if (!img || !img.complete || img.naturalWidth <= 0) return;
    const ctx = renderer.ctx;
    ctx.save();
    ctx.globalAlpha = 0.95;
    ctx.drawImage(img, d.x - d.w / 2, d.y - d.h / 2, d.w, d.h);
    ctx.restore();
  }

  /**
   * 调试绘制：杯+托盘整体圆形热区（黄圈，与实际判定一致）
   */
  drawPlacedCupHitDebug(renderer) {
    const ctx = renderer.ctx;
    ctx.save();
    for (let i = 0; i < this.placedSlots.length; i++) {
      if (!this.placedSlots[i]) continue;
      const hit = this.getPlacedHitCircle(i);
      if (!hit || hit.r <= 0) continue;

      ctx.beginPath();
      ctx.arc(hit.cx, hit.cy, hit.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 214, 0, 0.22)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 196, 0, 0.95)';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(`热区${i}`, hit.cx, hit.cy + hit.r + 4);
    }
    ctx.restore();
  }
}


