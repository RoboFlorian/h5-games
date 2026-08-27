// 玩法指针：菜单 / 结算 / 帮助 / 编辑；点击操作（无拖拽）

function designFromClient(game, clientX, clientY) {
  const rect = game.renderer.canvas.getBoundingClientRect();
  const r = game.renderer;
  return {
    x: (clientX - rect.left - r.offsetX) / r.scale,
    y: (clientY - rect.top - r.offsetY) / r.scale,
  };
}

/**
 * 绑定一次全局玩法点击（菜单、结算、HUD、点选）
 * @param {import('./Game.js').Game} game
 */
export function bindPlayPointer(game) {
  if (game._editBtnBound) return;
  game._editBtnBound = true;
  const canvas = game.renderer.canvas;
  const hit = (pos, b) => b && pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h;

  const handlePointerDown = (pos, _pointerId, e) => {
    if (game.mode !== 'play' && game.mode !== 'test') {
      e.preventDefault();
      return;
    }
    if (game.mode === 'play' && game.roundState !== 'playing') {
      e.preventDefault();
      return;
    }

    const redraw = () => game.requestDraw();
    const result = game.playScene.onPointerDown(pos, redraw, 0);
    if (result.handled) {
      e.preventDefault();
      if (result.delivered && game.mode === 'play') game._tryMatchDeliveries();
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

  canvas.addEventListener('touchstart', onPointer, { passive: false });
  canvas.addEventListener('mousedown', onPointer);
}

/** @deprecated 玩法已改为纯点击，保留空实现避免旧引用报错 */
export function bindCraftDrag(_game) {}
