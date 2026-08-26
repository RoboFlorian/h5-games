// 玩法场景公共基类：背景加载与绘制
import { loadImage, getCachedImage } from '../resources/AssetCache.js';
import { drawSplitBackground } from '../core/drawSplitBackground.js';

export class PlaySceneBase {
  constructor(game, mode) {
    this.game = game;
    this.id = mode;
    this.bgUpImage = null;
    this.bgDownImage = null;
    this._bgUpUrl = null;
    this._bgDownUrl = null;
  }

  _setBackgrounds(upUrl, downUrl) {
    this._bgUpUrl = upUrl;
    this._bgDownUrl = downUrl;
    this.bgUpImage = getCachedImage(upUrl);
    this.bgDownImage = getCachedImage(downUrl);
  }

  applyBackgroundFromConfig(cfg, defaults = {}) {
    const up = cfg?.assets?.backgroundUp || defaults.up || './assets/ui/bgup.png';
    const down = cfg?.assets?.backgroundDown || defaults.down || './assets/ui/bgdown.png';
    this._setBackgrounds(up, down);
  }

  ensureBackgroundAssets() {
    if (this._bgUpUrl) {
      loadImage(this._bgUpUrl).then((img) => { this.bgUpImage = img; });
    }
    if (this._bgDownUrl) {
      loadImage(this._bgDownUrl).then((img) => { this.bgDownImage = img; });
    }
  }

  drawBackground(renderer, options = {}) {
    drawSplitBackground(renderer, this.bgUpImage, this.bgDownImage, options);
  }

  /** 子类可覆盖：返回 true 表示本帧需要重绘（如长按进度环） */
  tickGameplay() {
    return false;
  }
}
