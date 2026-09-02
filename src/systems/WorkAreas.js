// 托盘杯子：点选；拖到下方中间 area 删除；点货架空杯（bottle）放置
import { loadLayoutConfig } from '../config/LayoutConfig.js';
import { loadImage, getCachedImage } from '../resources/AssetCache.js';
import { DRINKS, allTrayCupSpriteUrls, trayCupSpriteUrl, FAIL_CUP_VISUAL, FAIL_CUP_SPRITE } from '../config/GameConfig.js';
import { drawSpriteContactShadow, prebakeSpriteContentBounds, spriteAt, spriteAtContentBottom, drawSpriteWithEdgeHighlight } from '../resources/sprite.js';

const DEFAULT_TRAY_CUP = trayCupSpriteUrl('empty');
const DEFAULT_DISCARD_AREA = './assets/ui/area-mid.png';
const DISCARD_TRASH_SPRITE = './assets/item/trash.png';
/** 垃圾桶相对丢弃区高度的缩放 */
const DISCARD_TRASH_HEIGHT_RATIO = 0.72;
/** 拖动超过该像素才算真正拖拽（否则当点选） */
const DRAG_THRESHOLD = 10;
/** 有杯但未选中，且玩家 10s 未点屏幕 → 显示选杯指引箭头 */
const SELECT_HINT_DELAY_MS = 10000;

/** 上方展示位左 / 中 / 右，优先对齐 wood 托盘 */
const WOOD_SLOT_IDS = ['woodL', 'woodC', 'woodR'];

function buildTrayVisualSprites(block = {}) {
  /** @type {Record<string, string>} */
  const map = {
    empty: block.trayCupSprite || DEFAULT_TRAY_CUP,
    [FAIL_CUP_VISUAL]: block.trayVisuals?.[FAIL_CUP_VISUAL] || `./assets/item/${FAIL_CUP_SPRITE}`,
  };
  for (const d of DRINKS) {
    if (!d.sprite) continue;
    map[d.id] = block.trayVisuals?.[d.id] || `./assets/item/${d.sprite}`;
  }
  return map;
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
    /** @type {Record<string, string>} empty / 成品 id → 贴图路径 */
    this.trayVisualSprites = buildTrayVisualSprites();
    this.trayCupSprite = this.trayVisualSprites.empty || DEFAULT_TRAY_CUP;
    /** 底部中间丢弃区（原 areaC） */
    this.discardArea = {
      sprite: DEFAULT_DISCARD_AREA,
      x: 195,
      y: 800,
      itemScale: 0.75,
    };
    /** @type {boolean[]} 正在飞向顾客的托盘格（托盘上先隐藏，由飞杯动画画） */
    this.deliveringSlots = [false, false, false];
    /** @type {(true|null)[]} 上方 3 个展示位是否有杯 */
    this.placedSlots = [null, null, null];
    /** @type {string[]} 托盘杯外观：empty 或成品 id */
    this.slotVisual = ['empty', 'empty', 'empty'];
    /** 当前选中的托盘杯下标，-1 表示未选中（加料只作用于选中杯） */
    this.selectedSlot = -1;
    /** 最近一次点到屏幕的时刻（选杯指引按「无操作」计时） */
    this._lastPointerAt = null;
    /** 拖拽中的托盘杯：按下后可能进入拖动，松手落到 discardArea 则删除 */
    this.dragSlot = -1;
    this.dragActive = false;
    this.dragX = 0;
    this.dragY = 0;
    this.dragGrabDX = 0;
    this.dragGrabDY = 0;
    this.dragStartX = 0;
    this.dragStartY = 0;
    /** @type {{ id: string, x: number, y: number, itemScale?: number }[]} 放置杯对齐的 wood 点位 */
    this.woodSlots = [];
    /** 托盘贴图（用于选中热区：整圆托盘） */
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
    this.trayCupSprite = this.trayVisualSprites.empty || DEFAULT_TRAY_CUP;
    const da = block.discardArea || {};
    this.discardArea = {
      sprite: da.sprite || DEFAULT_DISCARD_AREA,
      x: da.x ?? 195,
      y: da.y ?? 800,
      itemScale: da.itemScale ?? 0.75,
    };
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
    this.deliveringSlots = [false, false, false];
    this.selectedSlot = -1;
    this._lastPointerAt = null;
    this.clearDrag();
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

  _loadImages() {
    this.images = {};
    const urls = [
      this.woodSprite,
      this.discardArea?.sprite,
      DISCARD_TRASH_SPRITE,
      ...Object.values(this.trayVisualSprites || {}),
      ...allTrayCupSpriteUrls(),
    ].filter(Boolean);
    for (const url of [...new Set(urls)]) {
      this.images[url] = getCachedImage(url);
      loadImage(url).then((img) => {
        if (img?.naturalWidth > 0) {
          this.images[url] = img;
          if (Object.values(this.trayVisualSprites).includes(url)) {
            prebakeSpriteContentBounds(img);
          }
          if (this.onReady) this.onReady();
        }
      });
    }
  }

  getDisplaySlotPos(slotIndex) {
    return this.woodSlots[slotIndex] || null;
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

  clearSelection() {
    this.selectedSlot = -1;
  }

  /** 该格是否可被选中（有杯且未在飞交） */
  isSlotSelectable(slotIndex) {
    return slotIndex >= 0
      && slotIndex <= 2
      && !!this.placedSlots[slotIndex]
      && !this.deliveringSlots[slotIndex];
  }

  hasSelectableCup() {
    return this.placedSlots.some((_, i) => this.isSlotSelectable(i));
  }

  hasValidSelection() {
    return this.isSlotSelectable(this.selectedSlot);
  }

  /**
   * 任意点到屏幕时调用：重置选杯指引的无操作计时
   * @param {number} [now]
   */
  notePointerActivity(now = performance.now()) {
    this._lastPointerAt = now;
  }

  /**
   * 有杯未选中时需要持续重绘（无操作计时到点出箭头 + 箭头动画）
   * @param {number} [now]
   */
  needsSelectHintRedraw(now = performance.now()) {
    if (!this.hasSelectableCup() || this.hasValidSelection() || this.dragSlot >= 0) {
      return false;
    }
    if (this._lastPointerAt == null) this._lastPointerAt = now;
    return true;
  }

  /** 玩家超过一段时间没点屏幕，且有杯未选中 → 显示选杯指引 */
  shouldShowSelectHint(now = performance.now()) {
    if (!this.needsSelectHintRedraw(now)) return false;
    return (now - this._lastPointerAt) >= SELECT_HINT_DELAY_MS;
  }

  /**
   * 指引箭头指向哪一杯：有急客优先对侧托盘，否则左→中→右第一杯
   * @returns {number}
   */
  getSelectHintSlot() {
    const preferred = typeof this.getPreferredSelectSlot === 'function'
      ? (this.getPreferredSelectSlot() | 0)
      : -1;
    if (this.isSlotSelectable(preferred)) return preferred;
    return this.placedSlots.findIndex((_, i) => this.isSlotSelectable(i));
  }

  /**
   * 当前选中失效时尝试重选：
   * - 有可自动匹配的客人（多订单）→ 切到耐心最紧那位对应托盘
   * - 否则不选中任何杯子，留给玩家自己点
   */
  ensureSelection() {
    if (this.hasValidSelection()) return;

    // 有客人时：优先切到耐心最紧（快截止）的顾客对应托盘格；玩家仍可再手动改选
    const preferred = typeof this.getPreferredSelectSlot === 'function'
      ? (this.getPreferredSelectSlot() | 0)
      : -1;
    if (this.isSlotSelectable(preferred)) {
      this.selectedSlot = preferred;
      return;
    }

    // 不满足自动匹配：不选中
    this.selectedSlot = -1;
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

  /**
   * 选中托盘上的一杯
   * @param {number} slotIndex
   */
  selectSlot(slotIndex) {
    if (slotIndex < 0 || slotIndex > 2 || !this.placedSlots[slotIndex]) {
      this.ensureSelection();
      return;
    }
    this.selectedSlot = slotIndex;
  }

  /** 移除托盘某一杯；选中失效时按 ensureSelection 规则顺延或清空 */
  removeSlot(slotIndex) {
    if (slotIndex < 0 || slotIndex > 2) return;
    this.placedSlots[slotIndex] = null;
    this.slotVisual[slotIndex] = 'empty';
    this.deliveringSlots[slotIndex] = false;
    if (this.dragSlot === slotIndex) this.clearDrag();
    if (this.onCupRemoved) this.onCupRemoved(slotIndex);
    this.ensureSelection();
  }

  setDelivering(slotIndex, on) {
    if (slotIndex < 0 || slotIndex > 2) return;
    this.deliveringSlots[slotIndex] = !!on;
    if (on && this.selectedSlot === slotIndex) this.ensureSelection();
  }

  getDiscardAreaScreen() {
    const da = this.discardArea;
    if (!da) return null;
    const img = this.images[da.sprite] || null;
    return spriteAt(da.x, da.y, img, da.itemScale ?? 0.75, { anchor: 'center' });
  }

  /** 点是否落在底部丢弃 area 内 */
  hitDiscardArea(px, py) {
    const item = this.getDiscardAreaScreen();
    if (!item) return false;
    // 热区略放大，手指更好松手命中
    const pad = 18;
    return px >= item.x - pad && px <= item.x + item.w + pad
      && py >= item.y - pad && py <= item.y + item.h + pad;
  }

  /**
   * 按下托盘杯：选中并准备拖拽（拖到 discardArea 可删除）
   * @returns {boolean}
   */
  beginCupDrag(px, py) {
    if (this.lockCups) return false;
    const hit = this.pickPlacedCup(px, py);
    if (hit < 0) return false;
    this.selectSlot(hit);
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
   * 松手：拖到 discardArea → 删除；否则回到托盘（点选则保持选中）
   * @returns {'deleted'|'moved'|'selected'|false}
   */
  endCupDrag(px, py) {
    if (this.dragSlot < 0) return false;
    const slot = this.dragSlot;
    const wasDragging = this.dragActive;
    // 用松手点判断丢弃区，更符合“拖到下方”
    const dropX = px ?? this.dragX;
    const dropY = py ?? this.dragY;
    this.clearDrag();

    if (wasDragging && this.hitDiscardArea(dropX, dropY)) {
      this.removeSlot(slot);
      return 'deleted';
    }
    if (wasDragging) {
      this.selectSlot(slot);
      return 'moved';
    }
    this.selectSlot(slot);
    return 'selected';
  }

  /**
   * 放置空杯到第一个空展示位；不自动选中（玩家自己点要做哪一杯）
   * @returns {true|'full'|false}
   */
  placeEmptyCup() {
    if (this.lockCups) return false;
    const empty = this.placedSlots.findIndex(id => id == null);
    if (empty < 0) return 'full';
    this.placedSlots[empty] = true;
    this.slotVisual[empty] = 'empty';
    return true;
  }

  getPlacedCupTraySprite(slotIndex) {
    const visual = this.slotVisual[slotIndex] || 'empty';
    return this.trayVisualSprites[visual]
      || this.trayVisualSprites.empty
      || this.trayCupSprite
      || null;
  }

  getPlacedCupScreen(slotIndex) {
    if (!this.placedSlots[slotIndex]) return null;
    const slot = this.getDisplaySlotPos(slotIndex);
    const traySprite = this.getPlacedCupTraySprite(slotIndex);
    if (!traySprite || !slot) return null;
    const img = this.images[traySprite] || null;
    const focusScale = this.focusCupScale;

    // 拖动中：杯子跟手（中心对准抓取点）
    if (this.dragSlot === slotIndex && this.dragActive) {
      return spriteAt(this.dragX, this.dragY, img, focusScale, { anchor: 'center' });
    }

    const cupScale = this.defaultCupScale;
    const offsetScale = cupScale > 0 ? focusScale / cupScale : 1;
    const feetCx = (slot.x ?? this.focusX) + this.cupOffsetX * offsetScale;
    const feetCy = (slot.y ?? this.focusY) + this.placedCupSitInset
      + this.cupOffsetY * offsetScale;
    // 按当前贴图自身内容底边对齐（lb/lb1 比其它成品高 40px，多在上方，底边须一致）
    return spriteAtContentBottom(feetCx, feetCy, img, focusScale);
  }

  /** 是否有废品杯（需要提示丢弃区） */
  hasFailCup() {
    for (let i = 0; i < this.slotVisual.length; i++) {
      if (this.placedSlots[i] && this.slotVisual[i] === FAIL_CUP_VISUAL) return true;
    }
    return false;
  }

  /** 底部中间丢弃 area */
  draw(renderer) {
    const item = this.getDiscardAreaScreen();
    if (!item?.img || !item.img.complete || item.img.naturalWidth <= 0) return;
    // 先画 area / 居中垃圾桶，再画呼吸提示（提示要盖在 area 上层才看得见）
    renderer.drawImage(item.img, item.x, item.y, item.w, item.h);
    drawDiscardTrashCentered(renderer.ctx, item, this.images[DISCARD_TRASH_SPRITE]);
    if (this.hasFailCup()) {
      drawDiscardBreathPulse(renderer.ctx, item, performance.now());
    }
  }

  /** 上方展示位：同 Y、左 / 中 / 右不同 X，最多 3 杯 */
  drawPlacedCups(renderer) {
    const ctx = renderer.ctx;
    const now = performance.now();
    const showHint = this.shouldShowSelectHint(now);
    const hintSlot = showHint ? this.getSelectHintSlot() : -1;

    for (let i = 0; i < this.placedSlots.length; i++) {
      if (!this.placedSlots[i] || this.deliveringSlots[i]) continue;
      const cup = this.getPlacedCupScreen(i);
      if (!cup?.img || !cup.img.complete || cup.img.naturalWidth <= 0) continue;
      const dragging = this.dragSlot === i && this.dragActive;
      // 俯视杯：阴影更圆、贴杯底椭圆，略偏右下（光从左上）
      if (!dragging) {
        drawSpriteContactShadow(ctx, cup.x, cup.y, cup.w, cup.h, {
          opacity: 0.3,
          anchorY: 0.93,
          rxRatio: 0.34,
          ryRatio: 0.12,
          offsetX: -cup.w * 0.008,
          offsetY: cup.h * 0.008,
        });
      }
      const selected = this.selectedSlot === i && !dragging;
      const hinted = !selected && !dragging && i === hintSlot;
      if (selected) {
        drawSpriteWithEdgeHighlight(ctx, cup.img, cup.x, cup.y, cup.w, cup.h, {
          color: '#ffffff',
          thickness: 3,
          shadow: false,
        });
        drawSelectedCupArrow(ctx, cup.x + cup.w / 2, cup.y, now);
      } else if (hinted) {
        drawSpriteWithEdgeHighlight(ctx, cup.img, cup.x, cup.y, cup.w, cup.h, {
          color: '#f1c40f',
          thickness: 2.5,
          shadow: false,
        });
        drawSelectHintArrow(ctx, cup.x + cup.w / 2, cup.y, now);
      } else {
        ctx.drawImage(cup.img, cup.x, cup.y, cup.w, cup.h);
      }
    }
    if (this.showHitDebug) this.drawPlacedCupHitDebug(renderer);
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

/** 选中杯上方：朝下绿色箭头，轻微上下浮动 */
function drawSelectedCupArrow(ctx, cx, cupTopY, now) {
  const bob = Math.sin((now / 1000) * Math.PI * 2 * 1.85) * 4.5;
  const y = cupTopY - 18 + bob;
  ctx.save();
  ctx.fillStyle = '#2ecc71';
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx, y + 16);
  ctx.lineTo(cx - 11, y);
  ctx.lineTo(cx + 11, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** 未选中超时指引：更大跳动 + 透明度呼吸，黄色箭头，上方写「点击」 */
function drawSelectHintArrow(ctx, cx, cupTopY, now) {
  const t = now / 1000;
  const bob = Math.sin(t * Math.PI * 2 * 2.4) * 7;
  const pulse = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 1.6));
  const scale = 1.05 + 0.12 * (0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 2.4));
  const y = cupTopY - 22 + bob;
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.translate(cx, y + 10);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -(y + 10));

  ctx.fillStyle = '#f1c40f';
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(cx, y + 20);
  ctx.lineTo(cx - 14, y);
  ctx.lineTo(cx + 14, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.font = 'bold 16px "Microsoft YaHei","PingFang SC",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.strokeText('点击', cx, y - 4);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('点击', cx, y - 4);

  ctx.restore();
}

/**
 * 丢弃区正中画垃圾桶贴图
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} area
 * @param {HTMLImageElement|null|undefined} icon
 */
function drawDiscardTrashCentered(ctx, area, icon) {
  if (!icon || !icon.complete || icon.naturalWidth <= 0) return;
  const targetH = area.h * DISCARD_TRASH_HEIGHT_RATIO;
  const scale = targetH / icon.naturalHeight;
  const tw = icon.naturalWidth * scale;
  const th = icon.naturalHeight * scale;
  const x = area.x + (area.w - tw) * 0.5;
  const y = area.y + (area.h - th) * 0.5;
  ctx.save();
  ctx.drawImage(icon, x, y, tw, th);
  ctx.restore();
}

/**
 * 丢弃区呼吸光圈：有废品杯时提示可拖到此处扔掉
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} item
 * @param {number} now
 */
function drawDiscardBreathPulse(ctx, item, now) {
  const cx = item.x + item.w * 0.5;
  const cy = item.y + item.h * 0.5;
  // 约 1.15 秒一个呼吸周期，0→1→0
  const wave = (Math.sin((now / 1000) * Math.PI * 2 * 0.87) + 1) * 0.5;
  const rx = item.w * (0.48 + wave * 0.14);
  const ry = item.h * (0.42 + wave * 0.12);
  const strokeA = 0.28 + wave * 0.42;
  const fillA = 0.06 + wave * 0.14;

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(255, 150, 70, ${fillA})`;
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(255, 120, 50, ${strokeA})`;
  ctx.lineWidth = 2.5 + wave * 2.5;
  ctx.stroke();

  // 外圈淡环，尺度略大、透明度更低
  const rx2 = rx * (1.08 + wave * 0.06);
  const ry2 = ry * (1.08 + wave * 0.06);
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx2, ry2, 0, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(255, 180, 90, ${0.12 + wave * 0.22})`;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}
