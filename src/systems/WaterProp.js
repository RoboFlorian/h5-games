// water 素材（水壶）：绘制；柜台三件套默认不画程序阴影
import { loadLayoutConfig } from '../config/LayoutConfig.js';
import { loadImage, getCachedImage } from '../resources/AssetCache.js';
import { spriteAt, drawStandingPropShadow } from '../resources/sprite.js';

const DEFAULT_SHADOW = { rxRatio: 0.34, ryRatio: 0.05, opacity: 0.28, offsetXRatio: -0.08 };

export class WaterProp {
  constructor(onReady) {
    this.onReady = onReady;
    this.sprite = './assets/item/water.png';
    this.defaultScale = 0.55;
    this.withShadow = false;
    this.shadow = { ...DEFAULT_SHADOW };
    /** @type {{ id: string, x: number, y: number, itemScale?: number }[]} */
    this.positions = [];
    /** @type {HTMLImageElement|null} */
    this.image = null;
    this.reloadFromConfig(loadLayoutConfig());
  }

  reloadFromConfig(config) {
    const cfg = config || loadLayoutConfig();
    const block = cfg.waterProp || {};
    this.sprite = block.sprite || './assets/item/water.png';
    this.defaultScale = block.itemScale ?? 0.55;
    this.withShadow = block.withShadow === true;
    this.shadow = {
      rxRatio: block.shadow?.rxRatio ?? DEFAULT_SHADOW.rxRatio,
      ryRatio: block.shadow?.ryRatio ?? DEFAULT_SHADOW.ryRatio,
      opacity: block.shadow?.opacity ?? DEFAULT_SHADOW.opacity,
      offsetXRatio: block.shadow?.offsetXRatio ?? DEFAULT_SHADOW.offsetXRatio,
    };
    this.positions = (block.positions || []).map(p => ({
      id: p.id,
      x: p.x ?? 0,
      y: p.y ?? 0,
      itemScale: p.itemScale,
    }));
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

  /** 点击是否落在任意 water 上 */
  pickHit(px, py) {
    for (const pos of this.positions) {
      const item = this.getScreen(pos);
      if (px >= item.x && px <= item.x + item.w && py >= item.y && py <= item.y + item.h) {
        return pos;
      }
    }
    return null;
  }

  draw(renderer) {
    if (this.suppressDraw) return;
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
