// 结算全屏场景：成绩展示与再来一局
export class SettlementScene {
  constructor() {
    this.restartBtn = null;
  }

  /**
   * @param {object} renderer
   * @param {{ success: number, fail: number }} stats
   */
  draw(renderer, stats = { success: 0, fail: 0 }) {
    const ctx = renderer.ctx;
    const W = renderer.designWidth;
    const H = renderer.designHeight;

    ctx.save();

    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#1a140f');
    g.addColorStop(0.5, '#2a1f16');
    g.addColorStop(1, '#3a2818');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W / 2, H * 0.28, 8, W / 2, H * 0.28, W * 0.65);
    glow.addColorStop(0, 'rgba(255, 213, 120, 0.18)');
    glow.addColorStop(1, 'rgba(255, 213, 120, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H * 0.6);

    ctx.fillStyle = '#ffe7a8';
    ctx.font = 'bold 36px Georgia, "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('时间到', W / 2, H * 0.22);

    ctx.fillStyle = 'rgba(245, 230, 200, 0.75)';
    ctx.font = '15px sans-serif';
    ctx.fillText('本局营业结算', W / 2, H * 0.22 + 38);

    const statsY = H * 0.42;
    ctx.fillStyle = '#f5e6c8';
    ctx.font = '20px sans-serif';
    ctx.fillText(`完成订单  ${stats.success ?? 0}`, W / 2, statsY);
    ctx.fillText(`失败订单  ${stats.fail ?? 0}`, W / 2, statsY + 44);

    const btnW = 180;
    const btnH = 48;
    const bx = (W - btnW) / 2;
    const by = H * 0.62;
    this.restartBtn = { x: bx, y: by, w: btnW, h: btnH };

    ctx.fillStyle = 'rgba(255, 213, 74, 0.18)';
    ctx.strokeStyle = '#ffd54a';
    ctx.lineWidth = 2;
    ctx.fillRect(bx, by, btnW, btnH);
    ctx.strokeRect(bx, by, btnW, btnH);
    ctx.fillStyle = '#ffe7a8';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('再来一局', W / 2, by + btnH / 2 + 1);
    ctx.restore();
  }

  /**
   * @returns {'restart'|null}
   */
  hitTest(px, py) {
    const b = this.restartBtn;
    if (!b) return null;
    if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return 'restart';
    return null;
  }
}
