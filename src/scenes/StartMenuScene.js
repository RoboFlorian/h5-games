// 开始菜单：试玩入口
export class StartMenuScene {
  constructor() {
    this.buttons = null;
    this.assetsReady = false;
    this.loadDone = 0;
    this.loadTotal = 0;
  }

  setLoadProgress(done, total, ready = false) {
    this.loadDone = done | 0;
    this.loadTotal = total | 0;
    this.assetsReady = !!ready;
  }

  draw(renderer) {
    const ctx = renderer.ctx;
    const W = renderer.designWidth;
    const H = renderer.designHeight;
    const ready = this.assetsReady;

    ctx.save();

    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#1a140f');
    g.addColorStop(0.45, '#2c2118');
    g.addColorStop(1, '#3d2a1a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W / 2, H * 0.18, 10, W / 2, H * 0.18, W * 0.7);
    glow.addColorStop(0, 'rgba(255, 213, 120, 0.22)');
    glow.addColorStop(1, 'rgba(255, 213, 120, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H * 0.55);

    ctx.fillStyle = '#ffe7a8';
    ctx.font = 'bold 42px Georgia, "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('想玩一百遍沙威玛', W / 2, H * 0.22);

    ctx.fillStyle = 'rgba(245, 230, 200, 0.72)';
    ctx.font = '15px sans-serif';
    ctx.fillText('我就知道你想玩沙威玛', W / 2, H * 0.22 + 42);

    const btnW = 240;
    const btnH = 48;
    const gap = 14;
    const bx = (W - btnW) / 2;
    const byStart = H * 0.40;
    const byDebug = byStart + btnH + gap;

    ctx.globalAlpha = ready ? 1 : 0.38;
    ctx.fillStyle = 'rgba(255, 213, 74, 0.14)';
    ctx.strokeStyle = '#ffd54a';
    ctx.lineWidth = 2;
    ctx.fillRect(bx, byStart, btnW, btnH);
    ctx.strokeRect(bx, byStart, btnW, btnH);
    ctx.fillStyle = '#ffe7a8';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText('开始试玩', W / 2, byStart + btnH / 2 + 1);

    ctx.fillStyle = 'rgba(125, 206, 160, 0.12)';
    ctx.strokeStyle = '#7dcea0';
    ctx.fillRect(bx, byDebug, btnW, btnH);
    ctx.strokeRect(bx, byDebug, btnW, btnH);
    ctx.fillStyle = '#b8f0d0';
    ctx.fillText('调试游戏', W / 2, byDebug + btnH / 2 + 1);
    ctx.globalAlpha = 1;

    this.buttons = {
      startA: { x: bx, y: byStart, w: btnW, h: btnH, needsReady: true },
      debug: { x: bx, y: byDebug, w: btnW, h: btnH, needsReady: true },
    };

    ctx.fillStyle = ready ? 'rgba(125, 206, 160, 0.9)' : 'rgba(245, 230, 200, 0.85)';
    ctx.font = '14px sans-serif';
    const tipY = byDebug + btnH + 28;
    if (!ready) {
      const total = Math.max(1, this.loadTotal);
      const pct = Math.min(100, Math.round((this.loadDone / total) * 100));
      ctx.fillText(`资源加载中… ${pct}%`, W / 2, tipY);
      const barW = 200;
      const barH = 8;
      const barX = (W - barW) / 2;
      const barY = tipY + 16;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(barX, barY, barW, barH);
      ctx.fillStyle = '#ffd54a';
      ctx.fillRect(barX, barY, barW * (pct / 100), barH);
    } else {
      ctx.fillText('资源已就绪，可以开始试玩', W / 2, tipY);
    }

    ctx.restore();
  }

  /** @returns {'startA'|'debug'|null} */
  hitTest(px, py) {
    if (!this.buttons || !this.assetsReady) return null;
    for (const id of ['startA', 'debug']) {
      const b = this.buttons[id];
      if (b && px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
        return id;
      }
    }
    return null;
  }
}
