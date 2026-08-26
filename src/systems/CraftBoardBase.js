// 制作板公共基类：提示、缩放、叠加层
import { Toast } from '../ui/Toast.js';

export class CraftBoardBase {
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
