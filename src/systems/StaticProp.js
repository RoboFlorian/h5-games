// 静态道具：按布局配置画单张/多张贴图（tea / sugar / milk 等）
import { loadLayoutConfig } from '../config/LayoutConfig.js';
import { loadImage, getCachedImage } from '../resources/AssetCache.js';
import { spriteAt, drawStandingPropShadow } from '../resources/sprite.js';

const DEFAULT_SHADOW = { rxRatio: 0.42, ryRatio: 0.06, opacity: 0.3 };

export class StaticProp {
  /**
   * @param {string} configKey 布局字段名，如 'teaProp'
   * @param {string} defaultSprite
   * @param {number} [defaultScale]
   * @param {(() => void)|null} [onReady]
   * @param {{ withShadow?: boolean, shadow?: { rxRatio?: number, ryRatio?: number, opacity?: number } }} [options]
   */
  constructor(configKey, defaultSprite, defaultScale = 0.4, onReady = null, options = {}) {
    this.configKey = configKey;
    this.defaultSprite = defaultSprite;
    this.defaultScale = defaultScale;
    this.onReady = onReady;
    this.withShadow = options.withShadow !== false;
    this.defaultShadow = { ...DEFAULT_SHADOW, ...(options.shadow || {}) };
    this.shadow = { ...this.defaultShadow };
    this.visible = true;
    this.sprite = defaultSprite;
    /** @type {{ id: string, x: number, y: number, itemScale?: number }[]} */
    this.positions = [];
    /** @type {HTMLImageElement|null} */
    this.image = null;
    this.reloadFromConfig(loadLayoutConfig());
  }

  reloadFromConfig(config) {
    const cfg = config || loadLayoutConfig();
    const block = cfg[this.configKey] || {};
    this.sprite = block.sprite || this.defaultSprite;
    this.defaultScale = block.itemScale ?? this.defaultScale;
    if (block.withShadow != null) this.withShadow = !!block.withShadow;
    this.shadow = {
      rxRatio: block.shadow?.rxRatio ?? this.defaultShadow.rxRatio,
      ryRatio: block.shadow?.ryRatio ?? this.defaultShadow.ryRatio,
      opacity: block.shadow?.opacity ?? this.defaultShadow.opacity,
      offsetXRatio: block.shadow?.offsetXRatio ?? this.defaultShadow.offsetXRatio,
      offsetYRatio: block.shadow?.offsetYRatio ?? this.defaultShadow.offsetYRatio,
      anchorY: block.shadow?.anchorY ?? this.defaultShadow.anchorY,
    };
    this.positions = (block.positions || []).map(p => ({
      id: p.id,
      x: p.x ?? 0,
      y: p.y ?? 0,
      itemScale: p.itemScale,
    }));
    this.visible = block.visible !== false;
    this._loadImage();
  }

  _loadImage() {
    if (!this.sprite) {
      this.image = null;
      return;
    }
    this.image = getCachedImage(this.sprite);
    loadImage(this.sprite).then((img) => {
      if (img?.naturalWidth > 0) {
        this.image = img;
        if (this.onReady) this.onReady();
      }
    });
  }

  getScale(pos) {
    return pos?.itemScale ?? this.defaultScale;
  }

  getScreen(pos) {
    return spriteAt(pos.x, pos.y, this.image, this.getScale(pos), { anchor: 'center' });
  }

  /** 点击是否落在任意实例上 */
  pickHit(px, py) {
    if (!this.visible) return null;
    for (const pos of this.positions) {
      const item = this.getScreen(pos);
      if (px >= item.x && px <= item.x + item.w && py >= item.y && py <= item.y + item.h) {
        return pos;
      }
    }
    return null;
  }

  /**
   * 货架动态摆放：可见时放到指定格，隐藏时清空点位
   * @param {{ x: number, y: number, itemScale?: number }|null} slot
   * @param {boolean} visible
   */
  setShelfSlot(slot, visible) {
    this.visible = !!visible;
    if (visible && slot) {
      const scale = slot.itemScale ?? this.defaultScale;
      this.positions = [{
        id: `${this.configKey}_dyn`,
        x: slot.x,
        y: slot.y,
        itemScale: scale,
      }];
    } else {
      this.positions = [];
    }
  }

  draw(renderer) {
    if (this.suppressDraw) return;
    if (!this.visible) return;
    if (!this.image || !this.image.complete || this.image.naturalWidth <= 0) return;
    const ctx = renderer.ctx;
    for (const pos of this.positions) {
      const item = this.getScreen(pos);
      if (!item.img) continue;
      if (this.withShadow) {
        drawStandingPropShadow(ctx, item.x, item.y, item.w, item.h, this.shadow);
      }
      ctx.drawImage(item.img, item.x, item.y, item.w, item.h);
    }
  }
}
