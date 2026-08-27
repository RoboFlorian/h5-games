// 模式 A 原料区：点击放入制作区；用尽后点击启动 3 秒补货
import { loadLayoutConfig } from '../config/LayoutConfig.js';
import { MATERIALS } from '../config/GameConfig.js';
import { drawSpriteWithEdgeHighlight, drawSpriteWithShadow, drawSpriteLite, prebakeDarkSilhouette, spriteAt, markerHit, EMPTY_HIT_MATERIAL as EMPTY_HIT } from '../resources/sprite.js';
import { itemUrl, loadImage, getCachedImage } from '../resources/AssetCache.js';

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

  /** 补货倒计时结束后补满次数 */
  restoreUses(positionId) {
    const slot = this.getSlot(positionId);
    if (!slot || !slot.materialId) return false;
    slot.uses = slot.maxUses || MATERIAL_MAX_USES;
    return true;
  }

  /** 是否有用尽且未在补货中的原料（用于提示动画重绘） */
  hasDepletedAwaitingRefill(refills = null) {
    const busy = refills || new Map();
    return this.getOccupiedByY().some(
      item => item.uses <= 0 && !busy.has(item.positionId)
    );
  }

  draw(renderer, options = {}) {
    if (options.hideGameplay) return;
    const ctx = renderer.ctx;
    const now = options.now ?? performance.now();
    const refillMs = options.refillMs ?? 3000;
    const refills = options.refills || new Map();
    const items = this.getOccupiedByY(true);

    // 先画全部罐子
    for (const item of items) {
      const screen = this.getOccupiedScreen(item);
      if (!screen || !screen.img) continue;

      const depleted = item.uses <= 0;
      const rf = refills.get(item.positionId);
      const refillT = rf
        ? Math.min(1, Math.max(0, (now - rf.startAt) / refillMs))
        : null;

      ctx.save();
      drawMaterialSprite(ctx, screen, {
        depleted,
        refillT,
        uses: item.uses,
        maxUses: item.maxUses || MATERIAL_MAX_USES,
      });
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
      }
      ctx.restore();

      if (depleted && refillT == null) {
        drawReplenishHint(ctx, screen, now);
      }
    }
  }
}

/** 用尽 / 已消耗部分与补货底层共用的半透明 */
const MATERIAL_FADE_ALPHA = 0.32;

function drawFadedMaterial(ctx, img, x, y, w, h) {
  ctx.save();
  ctx.globalAlpha = MATERIAL_FADE_ALPHA;
  drawSpriteLite(ctx, img, x, y, w, h, { contact: false });
  ctx.restore();
}

function drawBrightMaterialClipped(ctx, img, x, y, w, h, clipY, clipH) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - 1, clipY, w + 2, clipH + 1);
  ctx.clip();
  drawSpriteWithShadow(ctx, img, x, y, w, h);
  ctx.restore();
}

/** 用尽 / 补货：用掉部分半透明；剩余部分全亮；补货时从下往上恢复 */
function drawMaterialSprite(ctx, screen, { depleted, refillT, uses = 3, maxUses = 3 }) {
  const { img, x, y, w, h } = screen;
  const n = Math.max(1, maxUses | 0);

  if (depleted) {
    drawFadedMaterial(ctx, img, x, y, w, h);
    if (refillT != null && refillT > 0) {
      const revealH = h * refillT;
      drawBrightMaterialClipped(ctx, img, x, y, w, h, y + h - revealH, revealH);
    }
    return;
  }

  const remain = Math.max(0, Math.min(n, uses | 0));
  const consumed = n - remain;

  if (consumed <= 0) {
    drawSpriteWithShadow(ctx, img, x, y, w, h);
    return;
  }

  drawFadedMaterial(ctx, img, x, y, w, h);
  const visibleH = h * (remain / n);
  const clipY = y + h * (consumed / n);
  drawBrightMaterialClipped(ctx, img, x, y, w, h, clipY, visibleH);
}

/** 用尽待补：红字黑边 + 下箭头，上下浮动 */
function drawReplenishHint(ctx, screen, now) {
  const cx = screen.x + screen.w / 2;
  const bob = Math.sin(now / 380) * 5;
  const textY = screen.y - 10 + bob;
  const label = '请补充原料';

  ctx.save();
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  drawTextOutline(ctx, label, cx, textY, '#e53935', '#000', 1.2);

  const arrowTip = textY + 16 + bob * 0.15;
  drawDownArrow(ctx, cx, arrowTip, 5);
  ctx.restore();
}

/** 四向叠字描边：比 strokeText 更均匀，不会像阴影 */
function drawTextOutline(ctx, text, x, y, fill, stroke, width = 1.2) {
  ctx.fillStyle = stroke;
  for (const [dx, dy] of [[-width, 0], [width, 0], [0, -width], [0, width]]) {
    ctx.fillText(text, x + dx, y + dy);
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

function drawDownArrow(ctx, cx, tipY, halfW) {
  const topY = tipY - halfW * 1.4;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.moveTo(cx, tipY + 1);
  ctx.lineTo(cx - halfW - 1, topY);
  ctx.lineTo(cx + halfW + 1, topY);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e53935';
  ctx.beginPath();
  ctx.moveTo(cx, tipY);
  ctx.lineTo(cx - halfW, topY + 1);
  ctx.lineTo(cx + halfW, topY + 1);
  ctx.closePath();
  ctx.fill();
}
