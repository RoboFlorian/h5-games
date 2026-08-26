// 屏幕提示条：由主循环 draw 驱动淡出，不自开 RAF（避免与 Game 双循环叠加卡顿）

export class Toast {
  constructor() {
    this.state = null;
  }

  get active() {
    return !!this.state;
  }

  hasActiveToast() {
    return this.active;
  }

  clear() {
    this.state = null;
  }

  /**
   * @param {string} text
   * @param {(() => void)|null} onFrame 仅触发一次立即重绘
   * @param {{ y0?: number, duration?: number }} [options]
   */
  show(text, onFrame, options = {}) {
    this.state = {
      text: text || '',
      t0: performance.now(),
      duration: options.duration ?? 2200,
      y0: options.y0 ?? 760,
    };
    if (onFrame) onFrame();
  }

  draw(renderer) {
    if (!this.state) return;
    const now = performance.now();
    const t = Math.min(1, (now - this.state.t0) / this.state.duration);
    if (t >= 1) {
      this.state = null;
      return;
    }
    const fade = t < 0.65 ? 0 : (t - 0.65) / 0.35;
    const alpha = 1 - fade;
    const y = this.state.y0 - fade * 36;
    const ctx = renderer.ctx;
    const text = this.state.text;
    const cx = renderer.designWidth / 2;

    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(text).width;
    const padX = 18;
    const bw = tw + padX * 2;
    const bh = 40;
    const bx = cx - bw / 2;
    const by = y - bh / 2;

    ctx.fillStyle = 'rgba(20, 12, 12, 0.82)';
    ctx.strokeStyle = 'rgba(255, 80, 70, 0.95)';
    ctx.lineWidth = 2;
    const r = 10;
    ctx.beginPath();
    ctx.moveTo(bx + r, by);
    ctx.arcTo(bx + bw, by, bx + bw, by + bh, r);
    ctx.arcTo(bx + bw, by + bh, bx, by + bh, r);
    ctx.arcTo(bx, by + bh, bx, by, r);
    ctx.arcTo(bx, by, bx + bw, by, r);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.strokeText(text, cx, y);
    ctx.fillStyle = '#ff5252';
    ctx.fillText(text, cx, y);
    ctx.restore();
  }
}
