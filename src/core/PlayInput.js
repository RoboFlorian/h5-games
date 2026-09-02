// 玩法指针：菜单 / 结算 / 帮助 / 编辑；点选 + 拖杯子到丢弃区

function designFromClient(game, clientX, clientY) {
  const rect = game.renderer.canvas.getBoundingClientRect();
  const r = game.renderer;
  return {
    x: (clientX - rect.left - r.offsetX) / r.scale,
    y: (clientY - rect.top - r.offsetY) / r.scale,
  };
}

/**
 * 绑定一次全局玩法点击（菜单、结算、HUD、点选、拖杯）
 * @param {import('./Game.js').Game} game
 */
export function bindPlayPointer(game) {
  if (game._editBtnBound) return;
  game._editBtnBound = true;
  const canvas = game.renderer.canvas;
  const hit = (pos, b) => b && pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h;
  let activePointerId = null;

  const redraw = () => game.requestDraw();

  const handlePointerDown = (pos, pointerId, e) => {
    if (game.mode !== 'play' && game.mode !== 'test') {
      e.preventDefault();
      return;
    }
    if (game.mode === 'play' && game.roundState !== 'playing') {
      e.preventDefault();
      return;
    }

    const result = game.playScene.onPointerDown(pos, redraw, pointerId);
    if (result.handled) {
      activePointerId = pointerId;
      e.preventDefault();
      if (result.delivered && game.mode === 'play') game._tryMatchDeliveries();
      game.requestDraw();
    }
  };

  const handlePointerMove = (pos, pointerId, e) => {
    if (activePointerId == null || pointerId !== activePointerId) return;
    if (game.mode !== 'play' && game.mode !== 'test') return;
    if (game.playScene.onPointerMove(pos, redraw)) {
      e.preventDefault();
      game.requestDraw();
    }
  };

  const handlePointerUp = (pos, pointerId, e) => {
    if (activePointerId == null || pointerId !== activePointerId) return;
    activePointerId = null;
    if (game.mode !== 'play' && game.mode !== 'test') return;
    const result = game.playScene.onPointerUp(pos, redraw);
    if (result?.handled) {
      e.preventDefault();
      game.requestDraw();
    }
  };

  const onPointer = (e) => {
    if (game.editor && game.editor.active) return;
    if (e.type === 'touchstart') game._lastTouchAt = Date.now();
    if (e.type === 'mousedown' && game._lastTouchAt && (Date.now() - game._lastTouchAt) < 700) return;

    if (game.mode === 'menu') {
      const pos = game._screenToDesign(e);
      if (!pos) return;

      if (game.recipeBook?.open) {
        const bookHit = game.recipeBook.hitTest(pos.x, pos.y, null);
        e.preventDefault();
        if (bookHit === 'close') {
          game.recipeBook.close();
          game.requestDraw();
        }
        return;
      }

      const action = game.startMenuScene.hitTest(pos.x, pos.y);
      e.preventDefault();
      if (action === 'startA') {
        game.startRound();
      } else if (action === 'debug') {
        game.enterTestMode();
      }
      return;
    }

    if (game.mode === 'play' && game.roundState === 'ended') {
      const pos = game._screenToDesign(e);
      if (!pos) return;
      e.preventDefault();
      if (game.settlementScene.hitTest(pos.x, pos.y) === 'restart') {
        game.startRound();
      }
      return;
    }

    const pos = game._screenToDesign(e);
    if (!pos && e.type !== 'touchstart') return;

    const bookHit = game.recipeBook.hitTest(pos?.x ?? 0, pos?.y ?? 0, game._helpBtnRect);
    if (bookHit === 'help') {
      e.preventDefault();
      game.recipeBook.toggle();
      return;
    }
    if (bookHit === 'close') {
      e.preventDefault();
      game.recipeBook.close();
      return;
    }
    if (bookHit === 'panel') {
      e.preventDefault();
      return;
    }

    if (game.canUseEditor && pos && hit(pos, game._editBtnRect)) {
      e.preventDefault();
      if (game.editor) game.editor.toggle();
      return;
    }

    if (e.type === 'touchstart') {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        const touchPos = designFromClient(game, t.clientX, t.clientY);
        handlePointerDown(touchPos, t.identifier, e);
      }
      return;
    }

    if (!pos) return;
    handlePointerDown(pos, 0, e);
  };

  const onMove = (e) => {
    if (game.editor && game.editor.active) return;
    if (activePointerId == null) return;

    if (e.type === 'touchmove') {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier !== activePointerId) continue;
        const touchPos = designFromClient(game, t.clientX, t.clientY);
        handlePointerMove(touchPos, t.identifier, e);
      }
      return;
    }

    if (e.type === 'mousemove' && activePointerId === 0) {
      const pos = game._screenToDesign(e) || designFromClient(game, e.clientX, e.clientY);
      if (!pos) return;
      handlePointerMove(pos, 0, e);
    }
  };

  const onUp = (e) => {
    if (game.editor && game.editor.active) return;
    if (activePointerId == null) return;

    if (e.type === 'touchend' || e.type === 'touchcancel') {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier !== activePointerId) continue;
        const touchPos = designFromClient(game, t.clientX, t.clientY);
        handlePointerUp(touchPos, t.identifier, e);
      }
      return;
    }

    if ((e.type === 'mouseup' || e.type === 'mouseleave') && activePointerId === 0) {
      const pos = game._screenToDesign(e) || { x: 0, y: 0 };
      handlePointerUp(pos, 0, e);
    }
  };

  canvas.addEventListener('touchstart', onPointer, { passive: false });
  canvas.addEventListener('mousedown', onPointer);
  canvas.addEventListener('touchmove', onMove, { passive: false });
  canvas.addEventListener('mousemove', onMove);
  window.addEventListener('mousemove', onMove);
  canvas.addEventListener('touchend', onUp, { passive: false });
  canvas.addEventListener('touchcancel', onUp, { passive: false });
  canvas.addEventListener('mouseup', onUp);
  window.addEventListener('mouseup', onUp);
}
