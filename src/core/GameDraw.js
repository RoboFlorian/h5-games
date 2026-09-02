// 游戏画面绘制：场景层、合成/图鉴底图、HUD 按钮与计时

/** 把主 canvas 设计区拷到离屏底图（cover 时 offset 可能为负，需裁剪源矩形） */
function copyDesignUnderlay(renderer, targetCanvas) {
  const dw = renderer.designWidth;
  const dh = renderer.designHeight;
  let canvas = targetCanvas;
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = dw;
    canvas.height = dh;
  } else if (canvas.width !== dw || canvas.height !== dh) {
    canvas.width = dw;
    canvas.height = dh;
  }

  const dpr = window.devicePixelRatio || 1;
  const scalePx = renderer.scale * dpr;
  let sx = renderer.offsetX * dpr;
  let sy = renderer.offsetY * dpr;
  let sw = dw * scalePx;
  let sh = dh * scalePx;
  let dx = 0;
  let dy = 0;
  let dwOut = dw;
  let dhOut = dh;
  const srcW = renderer.canvas.width;
  const srcH = renderer.canvas.height;

  if (sx < 0) {
    const cut = -sx;
    sx = 0;
    sw -= cut;
    dx = cut / scalePx;
    dwOut -= cut / scalePx;
  }
  if (sy < 0) {
    const cut = -sy;
    sy = 0;
    sh -= cut;
    dy = cut / scalePx;
    dhOut -= cut / scalePx;
  }
  if (sx + sw > srcW) sw = srcW - sx;
  if (sy + sh > srcH) sh = srcH - sy;
  if (sw <= 0 || sh <= 0) return canvas;

  const uctx = canvas.getContext('2d');
  uctx.setTransform(1, 0, 0, 1, 0, 0);
  uctx.clearRect(0, 0, dw, dh);
  uctx.drawImage(renderer.canvas, sx, sy, sw, sh, dx, dy, dwOut, dhOut);
  return canvas;
}

/**
 * @param {import('./Game.js').Game} game
 */
export function drawGameFrame(game) {
  const bookOpen = !!(game.recipeBook && game.recipeBook.open);
  const editing = game.canUseEditor && game.editor && game.editor.active;
  const inMenu = game.mode === 'menu';
  const inSettlement = game.mode === 'play' && game.roundState === 'ended';
  const canShowHud = !editing && !inMenu && !inSettlement;

  if (inMenu) {
    game.renderer.clear();
    game.startMenuScene.draw(game.renderer);
    if (bookOpen) {
      game.recipeBook.draw(game.renderer);
    }
    game._ensurePlayPointerBound();
    return;
  }
  if (inSettlement) {
    game.renderer.clear();
    game.settlementScene.draw(game.renderer, game.stats);
    game._ensurePlayPointerBound();
    return;
  }

  if (bookOpen && canShowHud && game._bookUnderlayOk && game._bookUnderlayCanvas) {
    game.renderer.clear();
    game.renderer.ctx.drawImage(
      game._bookUnderlayCanvas,
      0, 0,
      game.renderer.designWidth,
      game.renderer.designHeight
    );
    game.recipeBook.draw(game.renderer);
    return;
  }

  game.renderer.clear();

  const tool = editing ? game.editor.editTool : null;
  const scene = game.playScene;
  const uiHidden = editing && !!game.editor.uiHidden;

  // 编辑器一键隐藏：只留背景，点任意处由 Editor 恢复
  if (uiHidden) {
    scene.drawBackground(game.renderer, { hideCustomers: true });
    game._ensurePlayPointerBound();
    return;
  }

  scene.drawBackground(game.renderer, {
    customers: game.customers,
    showCustomerMarkers: tool === 'customer',
  });
  scene.drawGameplay(game.renderer);

  if (game.mode === 'play' && game.roundState === 'playing') {
    drawRoundTimer(game);
  }

  if (editing && game.editor) {
    game.editor.draw(game.renderer);
  }

  if (canShowHud) {
    if (game.canUseEditor) drawEditButton(game);
    else game._editBtnRect = null;
    drawHelpButton(game);
    game._ensurePlayPointerBound();
    if (bookOpen) {
      captureBookUnderlay(game);
      game.recipeBook.draw(game.renderer);
    } else {
      game._bookUnderlayOk = false;
    }
  } else {
    game._ensurePlayPointerBound();
  }
}

export function captureBookUnderlay(game) {
  game._bookUnderlayCanvas = copyDesignUnderlay(game.renderer, game._bookUnderlayCanvas);
  game._bookUnderlayOk = true;
}

export function drawRoundTimer(game) {
  const ctx = game.renderer.ctx;
  const ms = game.roundRemainMs;
  const totalSec = Math.ceil(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const text = `${m}:${String(s).padStart(2, '0')}`;
  const urgent = ms <= 30000;

  ctx.save();
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cx = game.renderer.designWidth / 2;
  const cy = 28;
  const tw = ctx.measureText(text).width;
  const bw = tw + 28;
  const bh = 32;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.strokeStyle = urgent ? '#ff5252' : '#ffe7a8';
  ctx.lineWidth = 2;
  ctx.fillRect(cx - bw / 2, cy - bh / 2, bw, bh);
  ctx.strokeRect(cx - bw / 2, cy - bh / 2, bw, bh);
  ctx.fillStyle = urgent ? '#ff8a80' : '#ffe7a8';
  ctx.fillText(text, cx, cy + 1);
  ctx.restore();
}

export function drawEditButton(game) {
  const ctx = game.renderer.ctx;
  const btnW = 44;
  const btnH = 26;
  const bx = 6;
  const by = 6;

  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(bx, by, btnW, btnH);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1;
  ctx.strokeRect(bx, by, btnW, btnH);
  ctx.font = 'bold 12px sans-serif';
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('编辑', bx + btnW / 2, by + btnH / 2);

  game._editBtnRect = { x: bx, y: by, w: btnW, h: btnH };
  game._ensurePlayPointerBound();
}

export function drawHelpButton(game) {
  const ctx = game.renderer.ctx;
  const size = 28;
  const bx = game.renderer.designWidth - size - 8;
  const by = 6;

  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath();
  ctx.arc(bx + size / 2, by + size / 2, size / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffe7a8';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.font = 'bold 18px sans-serif';
  ctx.fillStyle = '#ffe7a8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', bx + size / 2, by + size / 2 + 1);

  game._helpBtnRect = { x: bx, y: by, w: size, h: size };
}
