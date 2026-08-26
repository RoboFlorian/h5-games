// 模式 A 制作板（原 CraftBoard + CraftBoardBase）：左右各一对遮罩槽 + 中间成品
import { loadLayoutConfig } from '../config/LayoutConfig.js';
import { MATERIALS, DRINKS, findRecipe, getItem, isDrinkEnabled } from '../config/GameConfig.js';
import { CombineImpactVFX, warmupCombineVfx } from '../resources/CombineImpactVFX.js';
import { itemUrl, bindImages, getCachedImage, loadImage } from '../resources/AssetCache.js';
import { prebakeDarkSilhouette, prebakeDarkSilhouettes, spriteAt, markerHit, EMPTY_HIT_STATION as EMPTY_HIT } from '../resources/sprite.js';
import { Toast } from '../ui/Toast.js';
import {
  drawCombineVfx as drawCombineVfxLayer,
  drawCraftBoard,
  drawDrink,
} from './CraftBoardDraw.js';

class CraftBoardBase {
  constructor(onReady) {
    this.onReady = onReady;
    this.images = {};
    this._toast = new Toast();
  }

  getSlotScale(slot, defaultScale = 1) {
    if (slot && slot.itemScale != null) return slot.itemScale;
    return defaultScale;
  }

  showToast(text, onFrame, y0 = 760) {
    this._toast.show(text, onFrame, { y0 });
  }

  clearToast() {
    this._toast.clear();
  }

  hasActiveToast() {
    return this._toast.hasActiveToast();
  }

  drawOverlay(renderer) {
    this._toast.draw(renderer);
  }
}

const ING_IDS = ['craftL0', 'craftL1', 'craftR0', 'craftR1'];
const PAIR_L = ['craftL0', 'craftL1'];
const PAIR_R = ['craftR0', 'craftR1'];

export class CraftBoard extends CraftBoardBase {
  constructor(onReady) {
    super(onReady);
    this.craftSlots = [];
    this.deliverSlots = [];
    this.defaultScale = 0.22;

    /** @type {(null|{id:string,name?:string})[]} 与 getIngredientSlots 对齐 */
    this.craftContents = [null, null, null, null];
    this.deliverContents = [];

    this.combineVfx = null;
    /** 合成动画所属侧：'L' | 'R' | null */
    this.combineSide = null;
    /** 左右独立成品：出现在各自 + 号位置 @type {{ L: null|object, R: null|object }} */
    this.pendingBySide = { L: null, R: null };
    this._vfxGen = 0;
    this._imagesLoaded = false;
    /** 合成动画绘制参数（复用实例，避免每次 new 闭包） */
    this._mergeDraw = {
      drink: null,
      scaleR: 0.28,
    };
    this._combineVfxInst = new CombineImpactVFX({
      foxScale: 0.25,
      drawResult: (ctx, x, y, s) => this._drawMergeResult(ctx, x, y, s),
    });
    this.combineVfx = null;
    this._ingredientSlots = [];
    this._plusCenters = [];
    this._maskHitBySlotId = new Map();
    this._deliverZone = null;

    this.reloadFromConfig(loadLayoutConfig());
  }

  _drawMergeResult(ctx, x, y, s) {
    const d = this._mergeDraw;
    if (!d.drink) return;
    drawDrink(this, { ctx }, x, y, d.drink, d.scaleR * s, { skipName: true, flat: true });
  }

  reloadFromConfig(config) {
    const cfg = config || loadLayoutConfig();
    const stations = cfg.stations || {};
    this.defaultScale = stations.itemScale ?? 0.22;
    this.deliverPreviewSprite = stations.deliverSprite || 'sp_tea.png';
    this.craftResultPreviewSprite = stations.craftResultSprite || stations.deliverSprite || 'sp_tea.png';
    this.craftSlots = (stations.craft || []).map(p => ({ ...p }));
    this.deliverSlots = (stations.deliver || []).map(p => ({ ...p }));
    const n = this.getIngredientSlots().length;
    if (!Array.isArray(this.craftContents) || this.craftContents.length !== n) {
      this.craftContents = Array.from({ length: n }, () => null);
    }
    if (!Array.isArray(this.deliverContents) || this.deliverContents.length !== this.deliverSlots.length) {
      this.deliverContents = this.deliverSlots.map(() => null);
    }
    this._rebuildLayoutCache();
  }

  _rebuildLayoutCache() {
    const map = new Map(this.craftSlots.map(s => [s.id, s]));
    this._ingredientSlots = ING_IDS.map(id => map.get(id)).filter(Boolean);
    this._plusCenters = [];
    for (const pair of [PAIR_L, PAIR_R]) {
      const a = map.get(pair[0]);
      const b = map.get(pair[1]);
      if (!a || !b) continue;
      this._plusCenters.push({
        pair,
        side: pair === PAIR_L ? 'L' : 'R',
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
      });
    }
    this._maskHitBySlotId = new Map();
    for (const slot of this._ingredientSlots) {
      this._refreshMaskHit(slot);
    }
    this._rebuildDeliverZone();
  }

  _rebuildDeliverZone() {
    if (!this.deliverSlots.length) {
      this._deliverZone = null;
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const slot of this.deliverSlots) {
      minX = Math.min(minX, slot.x);
      maxX = Math.max(maxX, slot.x);
      minY = Math.min(minY, slot.y);
      maxY = Math.max(maxY, slot.y);
    }
    const padL = 28;
    const padR = 28;
    const padT = 52;
    const padB = 40;
    this._deliverZone = {
      x: minX - padL,
      y: minY - padT,
      w: (maxX - minX) + padL + padR,
      h: (maxY - minY) + padT + padB,
    };
  }

  getDeliverZoneRect() {
    return this._deliverZone;
  }

  isInDeliverZone(px, py) {
    const z = this._deliverZone;
    if (!z) return false;
    return px >= z.x && px <= z.x + z.w && py >= z.y && py <= z.y + z.h;
  }

  _firstEmptyDeliverIndex() {
    return this.deliverContents.findIndex(c => !c);
  }

  /** 在交付区长方形内松手 → 自动吸附最左侧空位 */
  pickDeliverSlotForDrop(px, py) {
    if (!this.isInDeliverZone(px, py)) return null;
    const idx = this._firstEmptyDeliverIndex();
    if (idx < 0) return null;
    return { index: idx, slot: this.deliverSlots[idx] };
  }

  clearPending(side) {
    if (!side || !this.pendingBySide[side]) return null;
    const pending = this.pendingBySide[side];
    this.pendingBySide[side] = null;
    return pending;
  }

  _refreshMaskHit(slot) {
    if (!slot) return null;
    const preview = this._computeMaskPreview(slot);
    if (!preview?.w) return null;
    const hit = {
      x: preview.x,
      y: preview.y,
      w: preview.w,
      h: preview.h,
      cx: slot.x,
      cy: slot.y,
      maskCanvas: null,
    };
    const img = this.getCraftPadPreviewImage();
    if (img?.complete && img.naturalWidth > 0) {
      const sil = prebakeDarkSilhouette(img);
      if (sil) {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.ceil(preview.w));
        c.height = Math.max(1, Math.ceil(preview.h));
        const cctx = c.getContext('2d');
        cctx.globalAlpha = 0.42;
        cctx.drawImage(sil, 0, 0, c.width, c.height);
        hit.maskCanvas = c;
      }
    }
    this._maskHitBySlotId.set(slot.id, hit);
    return hit;
  }

  _computeMaskPreview(slot) {
    const scale = this.getSlotScale(slot);
    const img = this.getCraftPadPreviewImage();
    if (!img) return null;
    return this._spriteAt(slot.x, slot.y, img, scale);
  }

  resetPlay() {
    const n = this.getIngredientSlots().length || 4;
    this.craftContents = Array.from({ length: n }, () => null);
    this.deliverContents = this.deliverSlots.map(() => null);
    this._vfxGen += 1;
    this._disposeCombineVfx();
    this.pendingBySide = { L: null, R: null };
    this._vfxLabel = null;
    this.clearToast();
  }

  _disposeCombineVfx() {
    if (this._combineVfxInst) {
      this._combineVfxInst.stop();
    }
    this.combineVfx = null;
    this.combineSide = null;
    this._mergeDraw.drink = null;
  }

  get hasAnyPending() {
    return !!(this.pendingBySide.L || this.pendingBySide.R);
  }

  getPendingList() {
    return [this.pendingBySide.L, this.pendingBySide.R].filter(Boolean);
  }

  get isBusy() {
    return !!(this.hasAnyPending || this.combineVfx?.active);
  }

  get isCraftLocked() {
    // 不再整板锁死：左右独立；仅两侧都忙时视为全锁
    return this.isSidePadsHidden('L') && this.isSidePadsHidden('R');
  }

  /**
   * 某一侧是否在「合成中 / 成品待交付」——只藏该侧阴影与 +
   * @param {'L'|'R'} side
   */
  isSidePadsHidden(side) {
    if (!side) return false;
    if (this.pendingBySide[side]) return true;
    // 撞击动画从开始到结束，只藏正在合成的那一侧
    if (this.combineVfx && this.combineSide === side) {
      if (this.combineVfx.active) return true;
    }
    return false;
  }

  /** 左右两侧阴影都藏着（兼容旧逻辑） */
  get hideCraftPads() {
    return this.isSidePadsHidden('L') && this.isSidePadsHidden('R');
  }

  getPairSide(pairIds) {
    if (!pairIds) return null;
    if (pairIds === PAIR_L || pairIds[0] === 'craftL0') return 'L';
    if (pairIds === PAIR_R || pairIds[0] === 'craftR0') return 'R';
    if (PAIR_L.includes(pairIds[0])) return 'L';
    if (PAIR_R.includes(pairIds[0])) return 'R';
    return null;
  }

  getSideOfSlotId(slotId) {
    if (PAIR_L.includes(slotId)) return 'L';
    if (PAIR_R.includes(slotId)) return 'R';
    return null;
  }

  getPlusCenterForSide(side) {
    return this._plusCenters.find(p => p.side === side) || null;
  }

  _loadImages() {
    if (this._imagesLoaded) return;
    this._imagesLoaded = true;
    warmupCombineVfx();
    const list = [
      ...MATERIALS,
      ...DRINKS.filter(d => isDrinkEnabled(d.id)),
    ];
    bindImages(this, list.filter(item => item.sprite).map(item => ({
      key: item.id,
      url: itemUrl(item.sprite),
      onLoad: (img, key) => {
        prebakeDarkSilhouette(img);
        if (key === 'tea_leaves' || key === 'water') {
          for (const slot of this._ingredientSlots) {
            this._refreshMaskHit(slot);
          }
        }
      },
    })));
    Promise.all(list.filter(item => item.sprite).map(item => loadImage(itemUrl(item.sprite))))
      .then((imgs) => prebakeDarkSilhouettes(imgs.filter(Boolean)));
  }

  _loadDeliverPreview() {
    const sprite = this.deliverPreviewSprite;
    if (!sprite) {
      this.deliverPreviewImage = null;
      return;
    }
    const url = itemUrl(sprite);
    this.deliverPreviewImage = getCachedImage(url);
    loadImage(url).then((img) => {
      this.deliverPreviewImage = img;
    });
  }

  _loadCraftResultPreview() {
    const sprite = this.craftResultPreviewSprite;
    if (!sprite) {
      this.craftResultPreviewImage = null;
      return;
    }
    const url = itemUrl(sprite);
    this.craftResultPreviewImage = getCachedImage(url);
    loadImage(url).then((img) => {
      this.craftResultPreviewImage = img;
    });
  }

  getSlotScale(slot) {
    return super.getSlotScale(slot, this.defaultScale);
  }

  getIngredientSlots() {
    return this.getIngredientSlotsOrdered();
  }

  /** 稳定顺序：L0 L1 R0 R1 */
  getIngredientSlotsOrdered() {
    return this._ingredientSlots;
  }

  getCraftSlot(index) {
    return this.getIngredientSlotsOrdered()[index] || null;
  }

  getCraftResultSlot() {
    return this.craftSlots.find(s => s.id === 'craftResult') || null;
  }

  isCraftResultSlot(slot) {
    return !!(slot && slot.id === 'craftResult');
  }

  isIngredientSlot(slot) {
    return !!(slot && !this.isCraftResultSlot(slot));
  }

  getPairIds(slotId) {
    if (PAIR_L.includes(slotId)) return PAIR_L;
    if (PAIR_R.includes(slotId)) return PAIR_R;
    return null;
  }

  getPlusCenters() {
    return this._plusCenters;
  }

  getDeliverSlot() {
    return this.deliverSlots.find(s => s.id === 'deliver0') || this.deliverSlots[0] || null;
  }

  _emptyDeliverIndex() {
    return this._firstEmptyDeliverIndex();
  }

  getDeliverPreviewScreen(slot) {
    if (!slot) return null;
    const scale = this.getSlotScale(slot);
    return this._spriteAt(slot.x, slot.y, this.deliverPreviewImage, scale);
  }

  getCraftResultPreviewScreen(slot) {
    if (!slot) return null;
    const scale = this.getSlotScale(slot);
    return this._spriteAt(slot.x, slot.y, this.craftResultPreviewImage, scale);
  }

  /** 空槽阴影 / 编辑器预览用的原料罐贴图 */
  getCraftPadPreviewImage() {
    return this.images.tea_leaves
      || this.images.water
      || this.images.lemon
      || this.images.milk
      || this.images.tea
      || this.deliverPreviewImage
      || null;
  }

  getCraftIngredientPreviewScreen(slot) {
    if (!slot) return null;
    const hit = this._maskHitBySlotId.get(slot.id);
    if (hit) {
      const img = this.getCraftPadPreviewImage();
      if (!img) return null;
      return { img, x: hit.x, y: hit.y, w: hit.w, h: hit.h };
    }
    return this._computeMaskPreview(slot);
  }

  getMarkerScreen(slot) {
    if (!slot) return null;
    return markerHit(slot.x ?? 0, slot.y ?? 0, EMPTY_HIT);
  }

  pickPendingResult(px, py) {
    // 后画的在上：右侧优先再左侧，或按列表倒序
    const list = this.getPendingList();
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      const scale = p.scale
        ?? this.getSlotScale(this.getCraftResultSlot())
        ?? this.getSlotScale(this.getDeliverSlot());
      const r = Math.max(EMPTY_HIT / 2, 36 * (scale / 0.28));
      if (px >= p.x - r && px <= p.x + r && py >= p.y - r && py <= p.y + r) {
        return p;
      }
    }
    return null;
  }

  trySendPending(onFrame) {
    return this.trySendPendingToDeliver(onFrame);
  }

  /**
   * @param {Function} onFrame
   * @param {number|null} slotIndex
   * @param {'L'|'R'|null} side 指定拖的是哪一侧成品；缺省取任意
   */
  trySendPendingToDeliver(onFrame, slotIndex = null, side = null) {
    if (this.combineVfx?.active) return false;
    let key = side;
    if (!key || !this.pendingBySide[key]) {
      key = this.pendingBySide.L ? 'L' : (this.pendingBySide.R ? 'R' : null);
    }
    const pending = key ? this.pendingBySide[key] : null;
    if (!pending) return false;

    let idx = slotIndex;
    if (idx == null || idx < 0) idx = this._emptyDeliverIndex();
    else if (this.deliverContents[idx]) {
      this.showToast('该交付位已有物品', onFrame);
      return false;
    }
    if (idx < 0) {
      this.showToast('交付区已满', onFrame);
      return false;
    }
    this.deliverContents[idx] = pending.drink;
    this.pendingBySide[key] = null;
    this._vfxLabel = null;
    return { index: idx, drink: this.deliverContents[idx], target: 'deliver', side: key };
  }

  /** 拖拽取消时回到该侧 + 号位置 */
  resetPendingHome(side) {
    const p = side ? this.pendingBySide[side] : null;
    if (!p) return;
    p.x = p.homeX;
    p.y = p.homeY;
  }

  takeDeliverMatching(drinkId) {
    if (!drinkId) return null;
    for (let i = 0; i < this.deliverContents.length; i++) {
      const drink = this.deliverContents[i];
      if (!drink) continue;
      const id = this._contentId(drink);
      if (id === drinkId) {
        this.deliverContents[i] = null;
        return { index: i, drink, from: 'deliver' };
      }
    }
    return null;
  }

  getDeliverHitRect(index = 0) {
    const slot = this.deliverSlots[index];
    if (!slot) return null;
    const scale = this.getSlotScale(slot);
    const r = Math.max(EMPTY_HIT / 2, 36 * (scale / 0.28));
    return { x: slot.x - r, y: slot.y - r, w: r * 2, h: r * 2, cx: slot.x, cy: slot.y };
  }

  pickDeliver(px, py) {
    for (let i = this.deliverSlots.length - 1; i >= 0; i--) {
      if (!this.deliverContents[i]) continue;
      const r = this.getDeliverHitRect(i);
      if (!r) continue;
      if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
        return { index: i, drink: this.deliverContents[i] };
      }
    }
    return null;
  }

  pickEmptyDeliverSlot(px, py) {
    return this.pickDeliverSlotForDrop(px, py);
  }

  isSideSelectable(side) {
    if (!side) return false;
    if (this.isSidePadsHidden(side)) return false;
    if (this.combineVfx?.active && this.combineSide === side) return false;
    return true;
  }

  _sideFilledCount(side) {
    const pair = side === 'L' ? PAIR_L : PAIR_R;
    let n = 0;
    for (const id of pair) {
      const i = this._indexOfSlotId(id);
      if (i >= 0 && this.craftContents[i]) n += 1;
    }
    return n;
  }

  /**
   * 自动选合成侧：优先把已放 1 个原料的一侧凑齐；否则优先左，再右。
   * @returns {'L'|'R'|null}
   */
  pickAutoFillSide() {
    for (const side of ['L', 'R']) {
      if (!this.isSideSelectable(side)) continue;
      if (this.getNextEmptySlotIndexOnSide(side) < 0) continue;
      if (this._sideFilledCount(side) === 1) return side;
    }
    for (const side of ['L', 'R']) {
      if (!this.isSideSelectable(side)) continue;
      if (this.getNextEmptySlotIndexOnSide(side) >= 0) return side;
    }
    return null;
  }

  /** 点选左/右合成区（含阴影槽与 + 号）——编辑器/兼容保留 */
  pickCraftSide(px, py) {
    for (const side of ['L', 'R']) {
      if (!this.isSideSelectable(side)) continue;
      const pair = side === 'L' ? PAIR_L : PAIR_R;
      for (const id of pair) {
        const idx = this._indexOfSlotId(id);
        const slot = this.getIngredientSlotsOrdered()[idx];
        if (!slot) continue;
        const m = this.getCraftDropHitRect(slot);
        if (!m) continue;
        if (px >= m.x && px <= m.x + m.w && py >= m.y && py <= m.y + m.h) {
          return side;
        }
      }
      const plus = this.getPlusCenterForSide(side);
      if (plus) {
        const dx = px - plus.x;
        const dy = py - plus.y;
        if (dx * dx + dy * dy <= 28 * 28) return side;
      }
    }
    return null;
  }

  getNextEmptySlotIndexOnSide(side) {
    const pair = side === 'L' ? PAIR_L : PAIR_R;
    for (const id of pair) {
      const i = this._indexOfSlotId(id);
      if (i >= 0 && !this.craftContents[i]) return i;
    }
    return -1;
  }

  /** 自动选侧并填入原料 */
  fillMaterialAuto(materialId, onFrame, positionId = null) {
    const side = this.pickAutoFillSide();
    if (!side) {
      this.showToast('请先把成品拖到交付区', onFrame);
      return { ok: false, side: null };
    }
    const r = this.fillMaterialOnSide(side, materialId, onFrame, positionId);
    return { ...r, side };
  }

  /** 点选原料后填入当前侧下一个空槽 */
  fillMaterialOnSide(side, materialId, onFrame, positionId = null) {
    if (!side || !materialId) return { ok: false };
    if (!this.isSideSelectable(side)) {
      this.showToast('请先把成品拖到交付区', onFrame);
      return { ok: false };
    }
    const idx = this.getNextEmptySlotIndexOnSide(side);
    if (idx < 0) {
      this.showToast('合成位已满', onFrame);
      return { ok: false };
    }
    return this.dropMaterialOnSlot(idx, materialId, onFrame, positionId);
  }

  /** 点击已放入的原料（合成未开始前可撤回） */
  pickOccupiedCraftSlot(px, py) {
    const slots = this.getIngredientSlotsOrdered();
    for (let i = slots.length - 1; i >= 0; i--) {
      const slot = slots[i];
      const content = this.craftContents[i];
      if (!slot || !content) continue;

      const side = this.getSideOfSlotId(slot.id);
      if (this.isSidePadsHidden(side)) continue;
      if (this.combineVfx?.active && this.combineSide === side) continue;

      const materialId = this._contentId(content);
      const scale = this.getSlotScale(slot);
      const img = materialId ? this.images[materialId] : null;
      let hit = null;
      if (img && img.complete && img.naturalWidth > 0) {
        const s = this._spriteAt(slot.x, slot.y, img, scale);
        const pad = 10;
        hit = {
          x: s.x - pad,
          y: s.y - pad,
          w: s.w + pad * 2,
          h: s.h + pad * 2,
        };
      } else {
        hit = this.getCraftDropHitRect(slot);
      }
      if (!hit) continue;
      if (px >= hit.x && px <= hit.x + hit.w && py >= hit.y && py <= hit.y + hit.h) {
        return {
          index: i,
          slot,
          side,
          materialId,
          positionId: content.positionId || null,
        };
      }
    }
    return null;
  }

  /** 撤回制作区原料（未开始合成时） */
  withdrawCraftMaterial(slotIndex, onFrame) {
    const slots = this.getIngredientSlotsOrdered();
    if (slotIndex < 0 || slotIndex >= slots.length) return { ok: false };

    const slot = slots[slotIndex];
    const content = this.craftContents[slotIndex];
    if (!slot || !content) return { ok: false };

    const side = this.getSideOfSlotId(slot.id);
    if (this.isSidePadsHidden(side)) return { ok: false };
    if (this.combineVfx?.active && this.combineSide === side) return { ok: false };

    const materialId = this._contentId(content);
    const positionId = content.positionId || null;
    this.craftContents[slotIndex] = null;
    if (onFrame) onFrame();
    return { ok: true, materialId, positionId, side };
  }

  getCraftDropHitRect(slot) {
    if (!slot) return null;
    let hit = this._maskHitBySlotId.get(slot.id);
    if (!hit) hit = this._refreshMaskHit(slot);
    if (hit) return hit;
    const scale = this.getSlotScale(slot);
    const r = Math.max(36, 44 * (scale / 0.22));
    return {
      x: slot.x - r,
      y: slot.y - r,
      w: r * 2,
      h: r * 2,
      cx: slot.x,
      cy: slot.y,
    };
  }

  /** 拖放到空的原料遮罩槽（某侧成品未交付时，该侧不可放） */
  pickCraftDropSlot(px, py) {
    const slots = this.getIngredientSlotsOrdered();
    for (let i = slots.length - 1; i >= 0; i--) {
      const slot = slots[i];
      const side = this.getSideOfSlotId(slot.id);
      if (this.isSidePadsHidden(side)) continue;
      if (this.craftContents[i]) continue; // 已有原料的槽不能再放
      const m = this.getCraftDropHitRect(slot);
      if (!m) continue;
      if (px >= m.x && px <= m.x + m.w && py >= m.y && py <= m.y + m.h) {
        return { index: i, id: slot.id, slot };
      }
    }
    return null;
  }

  pickStationPoint(px, py, kind) {
    const list = kind === 'deliver' ? this.deliverSlots : this.craftSlots;
    for (let i = list.length - 1; i >= 0; i--) {
      let m;
      if (kind === 'deliver') {
        m = this.getDeliverPreviewScreen(list[i]) || this.getMarkerScreen(list[i]);
      } else if (this.isCraftResultSlot(list[i])) {
        m = this.getCraftResultPreviewScreen(list[i]) || this.getMarkerScreen(list[i]);
      } else {
        m = this.getCraftDropHitRect(list[i]) || this.getMarkerScreen(list[i]);
      }
      if (!m) continue;
      if (px >= m.x && px <= m.x + m.w && py >= m.y && py <= m.y + m.h) {
        return { kind, index: i, id: list[i].id, slot: list[i] };
      }
    }
    return null;
  }

  _spriteAt(cx, cy, img, scale) {
    return spriteAt(cx, cy, img, scale, { emptyHit: EMPTY_HIT });
  }

  _contentId(content) {
    return content?.id || content?.drinkId || content?.materialId || null;
  }

  _indexOfSlotId(slotId) {
    return this.getIngredientSlotsOrdered().findIndex(s => s.id === slotId);
  }

  /**
   * 拖入空遮罩槽；若该侧一对都满则启动合成动画
   * @returns {{ ok: boolean, consumed?: boolean, merged?: boolean }}
   */
  dropMaterialOnSlot(slotIndex, materialId, onFrame, positionId = null) {
    const slots = this.getIngredientSlotsOrdered();
    if (slotIndex < 0 || slotIndex >= slots.length || !materialId) return { ok: false };
    if (this.craftContents[slotIndex]) return { ok: false };

    const slot = slots[slotIndex];
    const side = this.getSideOfSlotId(slot.id);
    // 只锁该侧：另一侧仍可继续合成
    if (this.isSidePadsHidden(side)) {
      this.showToast('请先把该侧成品拖到交付区', onFrame);
      return { ok: false };
    }
    // 另一侧动画进行中时，本侧仍可放料；但同帧只允许一个撞击动画
    if (this.combineVfx?.active && this.combineSide === side) {
      return { ok: false };
    }

    const item = getItem(materialId);
    this.craftContents[slotIndex] = {
      id: materialId,
      name: item?.name || materialId,
      positionId: positionId || null,
    };

    const pair = this.getPairIds(slot.id);
    if (pair) {
      const i0 = this._indexOfSlotId(pair[0]);
      const i1 = this._indexOfSlotId(pair[1]);
      if (i0 >= 0 && i1 >= 0 && this.craftContents[i0] && this.craftContents[i1]) {
        if (this.combineVfx?.active) {
          // 另一侧还在播动画：先把原料放上，等当前动画结束再合
          if (onFrame) onFrame();
          return { ok: true, consumed: true, merged: false };
        }
        const merged = this._tryMergePair(pair, onFrame);
        return { ok: true, consumed: true, merged };
      }
    }

    if (onFrame) onFrame();
    return { ok: true, consumed: true, merged: false };
  }

  _tryMergePair(pairIds, onFrame) {
    const i0 = this._indexOfSlotId(pairIds[0]);
    const i1 = this._indexOfSlotId(pairIds[1]);
    const a = this._contentId(this.craftContents[i0]);
    const b = this._contentId(this.craftContents[i1]);
    const recipe = findRecipe(a, b);
    const resultItem = recipe ? getItem(recipe.result) : null;
    if (!recipe || !resultItem || !isDrinkEnabled(recipe.result)) {
      this.craftContents[i0] = null;
      this.craftContents[i1] = null;
      this.showToast('当前原料无法合成', onFrame);
      if (onFrame) onFrame();
      return false;
    }
    this._startMerge(pairIds, recipe, [a, b], onFrame);
    return true;
  }

  _startMerge(pairIds, recipe, ingredients, onFrame) {
    const i0 = this._indexOfSlotId(pairIds[0]);
    const i1 = this._indexOfSlotId(pairIds[1]);
    const slotA = this.getIngredientSlotsOrdered()[i0];
    const slotB = this.getIngredientSlotsOrdered()[i1];
    if (!slotA || !slotB) return;

    const side = this.getPairSide(pairIds) || 'L';
    // 成品出现在该侧两个阴影中间的 + 号位置（不是屏幕正中间）
    const mid = { x: (slotA.x + slotB.x) / 2, y: (slotA.y + slotB.y) / 2 };
    const resultPos = { ...mid };
    const resultItem = getItem(recipe.result);
    const drink = {
      id: recipe.result,
      drinkId: recipe.result,
      name: recipe.name || resultItem?.name || '饮品',
      ingredients: [...ingredients],
    };
    const baseScaleA = this.getSlotScale(slotA);
    const baseScaleB = this.getSlotScale(slotB);
    const resultSlot = this.getCraftResultSlot();
    const baseScaleR = resultSlot
      ? this.getSlotScale(resultSlot)
      : (baseScaleA + baseScaleB) / 2;
    const idA = ingredients[0];
    const idB = ingredients[1];

    this.craftContents[i0] = null;
    this.craftContents[i1] = null;

    const vfxGen = ++this._vfxGen;
    this._disposeCombineVfx();
    this.combineSide = side;

    this._mergeDraw.drink = drink;
    this._mergeDraw.scaleR = baseScaleR;

    this._combineVfxInst.configure({
      mid,
      resultPos,
      foxScale: 0.25,
      onComplete: () => {
        if (vfxGen !== this._vfxGen) return;
        this.combineVfx = null;
        this.combineSide = null;
        this._mergeDraw.drink = null;
        this.pendingBySide[side] = {
          drink,
          x: resultPos.x,
          y: resultPos.y,
          homeX: resultPos.x,
          homeY: resultPos.y,
          scale: baseScaleR,
          side,
        };
        this._tryMergeWaitingPairs(onFrame);
        if (onFrame) onFrame();
      },
    });
    this.combineVfx = this._combineVfxInst;
    this._combineVfxInst.start();
    if (onFrame) onFrame();
  }

  /** 检查左右是否有已放满且可合成的一对 */
  _tryMergeWaitingPairs(onFrame) {
    if (this.combineVfx?.active) return;
    for (const pair of [PAIR_L, PAIR_R]) {
      const side = this.getPairSide(pair);
      if (this.isSidePadsHidden(side)) continue;
      const i0 = this._indexOfSlotId(pair[0]);
      const i1 = this._indexOfSlotId(pair[1]);
      if (i0 < 0 || i1 < 0) continue;
      if (!this.craftContents[i0] || !this.craftContents[i1]) continue;
      this._tryMergePair(pair, onFrame);
      return;
    }
  }

  showToast(text, onFrame) {
    super.showToast(text, onFrame, 760);
  }

  drawCombineVfx(renderer) {
    drawCombineVfxLayer(this, renderer);
  }

  draw(renderer, options = {}) {
    drawCraftBoard(this, renderer, options);
  }
}
