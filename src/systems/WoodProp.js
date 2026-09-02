// 临时预览：木板素材 wood，便于调整位置与缩放
import { loadLayoutConfig } from '../config/LayoutConfig.js';
import { loadImage, getCachedImage } from '../resources/AssetCache.js';
import { spriteAt } from '../resources/sprite.js';

export class WoodProp {
  constructor(onReady) {
    this.onReady = onReady;
    this.sprite = './assets/item/wood_1.png';
    this.defaultScale = 0.275;
    /** @type {{ id: string, x: number, y: number, itemScale?: number }[]} */
    this.positions = [];
    /** @type {HTMLImageElement|null} */
    this.image = null;
    this.reloadFromConfig(loadLayoutConfig());
  }

  reloadFromConfig(config) {
    const cfg = config || loadLayoutConfig();
    const block = cfg.woodProp || {};
    this.sprite = block.sprite || './assets/item/wood_1.png';
    this.defaultScale = block.itemScale ?? 0.275;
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

  draw(renderer) {
    if (!this.image || !this.image.complete || this.image.naturalWidth <= 0) return;
    for (const pos of this.positions) {
      const item = this.getScreen(pos);
      if (item.img) {
        renderer.drawImage(item.img, item.x, item.y, item.w, item.h);
      }
    }
  }
}
