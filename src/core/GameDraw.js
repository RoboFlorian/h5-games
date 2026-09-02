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
    drawHearts(game);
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

  // 扣血闪红盖在最上层（图鉴打开时仍可见边缘提示）
  if (game.mode === 'play' && game.roundState === 'playing') {
    drawHurtFlash(game);
  }
}

export function captureBookUnderlay(game) {
  game._bookUnderlayCanvas = copyDesignUnderlay(game.renderer, game._bookUnderlayCanvas);
  game._bookUnderlayOk = true;
}

/** 与 Game.HURT_FLASH_MS 保持一致（避免循环 import） */
const HURT_FLASH_MS = 520;

/** 画一颗心（cx,cy 为中心） */
function fillHeart(ctx, cx, cy, size, fill, stroke) {
  const x = cx;
  const y = cy - size * 0.15;
  const top = size * 0.3;
  ctx.beginPath();
  ctx.moveTo(x, y + top);
  ctx.bezierCurveTo(x, y, x - size / 2, y, x - size / 2, y + top);
  ctx.bezierCurveTo(
    x - size / 2, y + (size + top) / 2,
    x, y + (size + size * 0.5) / 2,
    x, y + size,
  );
  ctx.bezierCurveTo(
    x, y + (size + size * 0.5) / 2,
    x + size / 2, y + (size + top) / 2,
    x + size / 2, y + top,
  );
  ctx.bezierCurveTo(x + size / 2, y, x, y, x, y + top);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/** 左上角三颗心：满心红，空心灰 */
export function drawHearts(game) {
  const ctx = game.renderer.ctx;
  const maxHp = 3;
  const hp = Math.max(0, Math.min(maxHp, game.hp ?? maxHp));
  const size = 20;
  const gap = 10;
  const startX = 20;
  const cy = 20;

  ctx.save();
  for (let i = 0; i < maxHp; i++) {
    const cx = startX + i * (size + gap);
    if (i < hp) {
      fillHeart(ctx, cx, cy, size, '#e74c3c', '#8b1a1a');
    } else {
      fillHeart(ctx, cx, cy, size, 'rgba(40,20,20,0.35)', 'rgba(255,210,210,0.7)');
    }
  }
  ctx.restore();
}

/** 扣血时屏幕四边红色渐变闪一下 */
export function drawHurtFlash(game) {
  const t0 = game._hurtFlashT0;
  if (!t0) return;
  const elapsed = performance.now() - t0;
  if (elapsed < 0 || elapsed >= HURT_FLASH_MS) return;

  const t = elapsed / HURT_FLASH_MS;
  const pulse = Math.sin(Math.min(1, t * 1.15) * Math.PI);
  const alpha = Math.max(0, (1 - t) * 0.72 * (0.55 + 0.45 * pulse));
  if (alpha < 0.01) return;

  const ctx = game.renderer.ctx;
  const W = game.renderer.designWidth;
  const H = game.renderer.designHeight;
  const edge = Math.max(42, Math.min(W, H) * 0.14);
  const col0 = `rgba(210, 24, 48, ${alpha})`;
  const col1 = 'rgba(210, 24, 48, 0)';

  ctx.save();
  let g = ctx.createLinearGradient(0, 0, 0, edge);
  g.addColorStop(0, col0);
  g.addColorStop(1, col1);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, edge);

  g = ctx.createLinearGradient(0, H, 0, H - edge);
  g.addColorStop(0, col0);
  g.addColorStop(1, col1);
  ctx.fillStyle = g;
  ctx.fillRect(0, H - edge, W, edge);

  g = ctx.createLinearGradient(0, 0, edge, 0);
  g.addColorStop(0, col0);
  g.addColorStop(1, col1);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, edge, H);

  g = ctx.createLinearGradient(W, 0, W - edge, 0);
  g.addColorStop(0, col0);
  g.addColorStop(1, col1);
  ctx.fillStyle = g;
  ctx.fillRect(W - edge, 0, edge, H);
  ctx.restore();
}

export function drawEditButton(game) {
  const ctx = game.renderer.ctx;
  const btnW = 44;
  const btnH = 26;
  const bx = 6;
  // 避让左上角血心
  const by = (game.mode === 'play' && game.roundState === 'playing') ? 44 : 6;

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
