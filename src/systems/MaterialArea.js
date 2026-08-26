// 模式 A 原料区：9 种固定原料 + 3 空位；每种 3 次使用，用尽变灰，长按 3 秒恢复
import { loadLayoutConfig } from '../config/LayoutConfig.js';
import { MATERIALS } from '../config/GameConfig.js';
import { drawSpriteWithEdgeHighlight } from '../resources/SpriteEdgeHighlight.js';
import { drawSpriteWithShadow, drawSpriteLite, prebakeDarkSilhouette } from '../resources/SpriteShadow.js';
import { itemUrl, loadImage, getCachedImage } from '../resources/AssetCache.js';
import { spriteAt, markerHit, EMPTY_HIT_MATERIAL as EMPTY_HIT } from '../core/SpriteGeom.js';

export const MATERIAL_MAX_USES = 3;
/** 右列三格为空位（底图 4×3，不改坐标） */
export const EMPTY_SLOT_IDS = new Set(['mp3', 'mp7', 'mp11']);

/** 左三列固定 9 种原料（与 MATERIALS 一一对应） */
const FIXED_MATERIAL_BY_SLOT = {
  mp0: 'water',
  mp1: 'tea_leaves',
  mp2: 'coffee_bean',
  mp4: 'cocoa_powder',
  mp5: 'milk',
  mp6: 'strawberry',
  mp8: 'mango',
  mp9: 'lemon',
  mp10: 'peach',
};

export class MaterialArea {
  constructor(hasLevel3Drink, onReady) {
    this.hasLevel3Drink = hasLevel3Drink;
    this.onReady = onReady;
    /** @deprecated 旧订单补货回调，保留以免外部赋值报错 */
    this.getOrderDemand = null;

    this.image = null;
    this.sprite = null;
    this.itemScale = 1;
    this.positions = [];

    this.images = {};
    /** @type {{ positionId: string, materialId: string|null, uses: number, maxUses: number }[]} */
    this.slots = [];
    this.selectedPositionId = null;
    this.selectedMaterialId = null;

    this.reloadFromConfig(loadLayoutConfig());
  }

  reloadFromConfig(config) {
    const cfg = config || loadLayoutConfig();
    const item = cfg.materialItem || {};
    this.sprite = item.sprite || null;
    this.itemScale = item.itemScale ?? 1;
    this.positions = (item.positions || []).map(p => ({
      id: p.id,
      x: p.x ?? 0,
      y: p.y ?? 0,
      itemScale: p.itemScale,
    }));
    this._loadPreviewImage();
    this.resetPlay();
  }

  /** 开局：9 原料满次数，右列 3 格空 */
  resetPlay() {
    this.slots = this.positions.map((pos) => {
      if (EMPTY_SLOT_IDS.has(pos.id)) {
        return {
          positionId: pos.id,
          materialId: null,
          uses: 0,
          maxUses: MATERIAL_MAX_USES,
        };
      }
      const materialId = FIXED_MATERIAL_BY_SLOT[pos.id] || null;
      return {
        positionId: pos.id,
        materialId,
        uses: materialId ? MATERIAL_MAX_USES : 0,
        maxUses: MATERIAL_MAX_USES,
      };
    });
    // 若布局缺 id，把 MATERIALS 填进仍空的非空位格
    let mi = 0;
    for (const slot of this.slots) {
      if (slot.materialId || EMPTY_SLOT_IDS.has(slot.positionId)) continue;
      const mat = MATERIALS[mi++];
      if (!mat) break;
      slot.materialId = mat.id;
      slot.uses = MATERIAL_MAX_USES;
    }
    this.selectedPositionId = null;
    this.selectedMaterialId = null;
  }

  /** 仍有次数的原料库存（点单偏好用） */
  getStockCounts() {
    /** @type {Record<string, number>} */
    const counts = {};
    for (const s of this.slots) {
      if (!s.materialId || s.uses <= 0) continue;
      counts[s.materialId] = (counts[s.materialId] || 0) + 1;
    }
    return counts;
  }

  _loadPreviewImage() {
    if (!this.sprite) {
      this.image = null;
      return;
    }
    const url = itemUrl(this.sprite);
    this.image = getCachedImage(url);
    loadImage(url).then((img) => {
      this.image = img;
    });
  }

  _loadMaterialImages() {
    for (const mat of MATERIALS) {
      if (!mat.sprite) continue;
      const url = itemUrl(mat.sprite);
      this.images[mat.id] = getCachedImage(url);
      loadImage(url).then((img) => {
        this.images[mat.id] = img;
        prebakeDarkSilhouette(img);
      });
    }
  }

  getMaterial(materialId) {
    return MATERIALS.find(m => m.id === materialId) || null;
  }

  getPosition(positionId) {
    return this.positions.find(p => p.id === positionId) || null;
  }

  getPositionsByY(ascending = true) {
    const list = [...this.positions];
    list.sort((a, b) => (ascending ? (a.y - b.y) : (b.y - a.y)));
    return list;
  }

  getPointScale(pos) {
    if (pos && pos.itemScale != null) return pos.itemScale;
    return this.itemScale ?? 1;
  }

  getSlot(positionId) {
    return this.slots.find(s => s.positionId === positionId) || null;
  }

  /** 有原料贴图的格子（含次数用尽变灰的） */
  getOccupiedByY(ascending = true) {
    const list = this.slots
      .filter(s => s.materialId)
      .map(s => {
        const pos = this.getPosition(s.positionId);
        const mat = this.getMaterial(s.materialId);
        if (!pos || !mat) return null;
        return { ...s, pos, mat };
      })
      .filter(Boolean);
    list.sort((a, b) => (ascending ? (a.pos.y - b.pos.y) : (b.pos.y - a.pos.y)));
    return list;
  }

  getPositionScreen(pos) {
    if (!pos) return null;
    return this._spriteScreen(pos, this.image, this.getPointScale(pos));
  }

  getOccupiedScreen(item) {
    if (!item || !item.pos || !item.mat) return null;
    const img = this.images[item.mat.id] || null;
    return this._spriteScreen(item.pos, img, this.getPointScale(item.pos));
  }

  _spriteScreen(pos, img, scale) {
    const cx = pos.x ?? 0;
    const cy = pos.y ?? 0;
    return spriteAt(cx, cy, img, scale, { emptyHit: EMPTY_HIT });
  }

  getMarkerScreen(pos) {
    if (!pos) return null;
    return markerHit(pos.x ?? 0, pos.y ?? 0, EMPTY_HIT);
  }

  pickPosition(px, py, selectedId = null) {
    if (selectedId) {
      const sel = this.getPosition(selectedId);
      const spriteRect = this.getPositionScreen(sel);
      if (spriteRect &&
          px >= spriteRect.x && px <= spriteRect.x + spriteRect.w &&
          py >= spriteRect.y && py <= spriteRect.y + spriteRect.h) {
        return sel;
      }
    }
    for (const pos of this.getPositionsByY(false)) {
      const m = this.getMarkerScreen(pos);
      if (!m) continue;
      if (px >= m.x && px <= m.x + m.w && py >= m.y && py <= m.y + m.h) {
        return pos;
      }
    }
    return null;
  }

  pickMaterial(px, py) {
    for (const item of this.getOccupiedByY(false)) {
      const rect = this.getOccupiedScreen(item);
      if (!rect) continue;
      if (px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h) {
        return item;
      }
    }
    return null;
  }

  canUse(positionId) {
    const slot = this.getSlot(positionId);
    return !!(slot && slot.materialId && slot.uses > 0);
  }

  /**
   * 成功拖入制作区后扣 1 次；不删格子、不换原料
   * @returns {boolean}
   */
  consumeUse(positionId) {
    const slot = this.getSlot(positionId);
    if (!slot || !slot.materialId || slot.uses <= 0) return false;
    slot.uses -= 1;
    return true;
  }

  /** 从制作区撤回时归还 1 次 */
  restoreUse(positionId) {
    const slot = this.getSlot(positionId);
    if (!slot || !slot.materialId) return false;
    const max = slot.maxUses || MATERIAL_MAX_USES;
    if (slot.uses >= max) return true;
    slot.uses += 1;
    return true;
  }

  /** 无 positionId 时按原料 id 找一格归还 */
  restoreUseByMaterialId(materialId) {
    if (!materialId) return false;
    const maxFor = (s) => s.maxUses || MATERIAL_MAX_USES;
    const slot = this.slots.find(s => s.materialId === materialId && s.uses < maxFor(s));
    if (slot) {
      slot.uses += 1;
      return true;
    }
    const any = this.slots.find(s => s.materialId === materialId);
    if (!any) return false;
    any.uses = Math.min(maxFor(any), any.uses + 1);
    return true;
  }

  /** 长按恢复：次数回满 */
  restoreUses(positionId) {
    const slot = this.getSlot(positionId);
    if (!slot || !slot.materialId) return false;
    slot.uses = slot.maxUses || MATERIAL_MAX_USES;
    return true;
  }

  draw(renderer, options = {}) {
    if (options.hideGameplay) return;
    const ctx = renderer.ctx;
    const items = this.getOccupiedByY(true);

    // 先画全部罐子
    for (const item of items) {
      const screen = this.getOccupiedScreen(item);
      if (!screen || !screen.img) continue;

      const depleted = item.uses <= 0;
      ctx.save();
      if (depleted) {
        ctx.globalAlpha = 0.45;
      }

      if (this.selectedPositionId === item.positionId && !depleted) {
        drawSpriteWithEdgeHighlight(
          ctx,
          screen.img,
          screen.x,
          screen.y,
          screen.w,
          screen.h,
          { color: '#ffd54a', thickness: 3 }
        );
      } else if (depleted) {
        drawSpriteLite(ctx, screen.img, screen.x, screen.y, screen.w, screen.h, { contact: false });
      } else {
        drawSpriteWithShadow(ctx, screen.img, screen.x, screen.y, screen.w, screen.h);
      }
      ctx.restore();
    }

    // 再统一画次数条（竖条在罐子右侧，后画不被罐子挡住）
    for (const item of items) {
      const screen = this.getOccupiedScreen(item);
      if (!screen) continue;
      drawUsesBar(ctx, screen, item.uses, item.maxUses || MATERIAL_MAX_USES);
    }
  }
}

/** 原料右侧竖向 3 格进度条（从上往下表示剩余次数，不挡标签） */
function drawUsesBar(ctx, screen, uses, maxUses) {
  const n = Math.max(1, maxUses | 0);
  const remain = Math.max(0, Math.min(n, uses | 0));
  const barH = Math.max(22, screen.h * 0.42);
  const segGap = 2;
  const segH = (barH - segGap * (n - 1)) / n;
  const segW = 7;
  const x0 = screen.x + screen.w - segW - 3;
  const y0 = screen.y + (screen.h - barH) / 2;

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(x0 - 2, y0 - 2, segW + 4, barH + 4);
  for (let i = 0; i < n; i++) {
    const y = y0 + i * (segH + segGap);
    ctx.fillStyle = 'rgba(40,40,40,0.9)';
    ctx.fillRect(x0, y, segW, segH);
    if (i < remain) {
      ctx.fillStyle = '#7dcea0';
      ctx.fillRect(x0, y, segW, segH);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x0, y, segW, segH);
  }
  ctx.restore();
}
