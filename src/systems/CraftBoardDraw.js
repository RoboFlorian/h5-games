// 模式 A 制作板绘制：原料、撞击动效、交付
import { getItem } from '../config/GameConfig.js';
import { drawSpriteWithShadow, drawSpriteLite, drawSpriteWithEdgeHighlight } from '../resources/sprite.js';

/** @param {import('./CraftBoard.js').CraftBoard} board */
export function drawCombineVfx(board, renderer) {
  if (board.combineVfx?.active) {
    board.combineVfx.draw(renderer.ctx);
  }
}

/** @param {import('./CraftBoard.js').CraftBoard} board */
export function drawCraftBoard(board, renderer, options = {}) {
  const hidePlay = !!options.hideGameplay;

  if (options.showMarkers) {
    const kinds = options.markerKinds || ['craft', 'deliver'];
    if (kinds.includes('craft')) {
      for (const slot of board.craftSlots) {
        if (board.isCraftResultSlot(slot)) {
          drawCraftResultPreview(board, renderer, slot);
        } else {
          drawMarker(board, renderer, slot, '#0ff', '合成');
        }
      }
    }
    if (kinds.includes('deliver')) {
      for (const slot of board.deliverSlots) drawDeliverPreview(board, renderer, slot);
    }
  }

  if (hidePlay) return;

  const vfxLive = !!(board.combineVfx?.active);

  // 左右成品各自停在对应 + 号位置
  for (const p of board.getPendingList()) {
    drawDrink(board, renderer, p.x, p.y, p.drink, p.scale, { skipName: true, lite: true });
  }

  // 原料（合成动画中跳过正在撞击的那一对）
  const slots = board.getIngredientSlotsOrdered();
  const busyPair = (vfxLive && !options.skipVfx && board.combineSide)
    ? board.getPairForSide(board.combineSide)
    : null;
  for (let i = 0; i < slots.length; i++) {
    const content = board.craftContents[i];
    if (!slots[i] || !content) continue;
    if (busyPair && busyPair.includes(slots[i].id)) continue;
    drawItem(
      board,
      renderer,
      slots[i].x,
      slots[i].y,
      board._contentId(content),
      board.getSlotScale(slots[i]),
      content.name,
      { skipName: true, lite: true }
    );
  }

  if (board.deliverContents) {
    for (let i = 0; i < board.deliverSlots.length; i++) {
      const drink = board.deliverContents[i];
      if (!drink) continue;
      const slot = board.deliverSlots[i];
      drawDrink(board, renderer, slot.x, slot.y, drink, board.getSlotScale(slot), { skipName: true, lite: true });
    }
  }

  // 烟雾团 / 成品弹出画在最上层
  if (!options.skipVfx && vfxLive) {
    board.combineVfx.draw(renderer.ctx);
  }
}

export function drawCraftOverlay(board, renderer) {
  board.drawOverlay(renderer);
}

/** 场上实体精灵：支持高亮描边 */
export function drawStationSprite(ctx, img, x, y, w, h, options = {}) {
  if (img && options.highlight) {
    drawSpriteWithEdgeHighlight(ctx, img, x, y, w, h, {
      color: '#ffd54a',
      thickness: 3,
    });
    return;
  }
  if (img) {
    drawSpriteWithShadow(ctx, img, x, y, w, h);
    return;
  }
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

function drawCraftResultPreview(board, renderer, slot) {
  const preview = board.getCraftResultPreviewScreen(slot);
  const ctx = renderer.ctx;
  if (preview && preview.img && renderer.drawImage) {
    renderer.drawImage(preview.img, preview.x, preview.y, preview.w, preview.h);
  } else if (preview && preview.img && ctx) {
    ctx.drawImage(preview.img, preview.x, preview.y, preview.w, preview.h);
  } else {
    drawMarker(board, renderer, slot, '#0ff', '成品');
    return;
  }
  ctx.save();
  ctx.font = '10px sans-serif';
  ctx.fillStyle = '#0ff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(slot.id, slot.x, preview.y - 4);
  ctx.restore();
}

function drawDeliverPreview(board, renderer, slot) {
  const preview = board.getDeliverPreviewScreen(slot);
  const ctx = renderer.ctx;
  if (preview && preview.img && renderer.drawImage) {
    renderer.drawImage(preview.img, preview.x, preview.y, preview.w, preview.h);
  } else if (preview && preview.img && ctx) {
    ctx.drawImage(preview.img, preview.x, preview.y, preview.w, preview.h);
  } else {
    drawMarker(board, renderer, slot, '#fa0', '交付');
    return;
  }
  ctx.save();
  ctx.font = '10px sans-serif';
  ctx.fillStyle = '#fa0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(slot.id, slot.x, preview.y - 4);
  ctx.restore();
}

function drawMarker(board, renderer, slot, color, label) {
  const m = board.getMarkerScreen(slot);
  if (!m) return;
  const ctx = renderer.ctx;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(m.cx, m.cy, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.font = '10px sans-serif';
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.fillText(`${label} ${slot.id}`, m.cx, m.cy - 18);
  ctx.restore();
}

export function drawItem(board, rendererOrCtx, cx, cy, itemId, scale, fallbackName, options = {}) {
  const target = rendererOrCtx?.ctx ? rendererOrCtx : { ctx: rendererOrCtx };
  const ctx = target.ctx;
  const flat = !!options.flat;
  const lite = !!options.lite;
  const item = getItem(itemId);
  if (item?.kind === 'material' || board.images[itemId]) {
    const img = board.images[itemId];
    const s = board._spriteAt(cx, cy, img, scale);
    if (s.img && ctx) {
      if (flat) ctx.drawImage(s.img, s.x, s.y, s.w, s.h);
      else if (lite) drawSpriteLite(ctx, s.img, s.x, s.y, s.w, s.h);
      else drawSpriteWithShadow(ctx, s.img, s.x, s.y, s.w, s.h);
      return;
    }
  }
  drawDrink(board, target, cx, cy, {
    id: itemId,
    name: item?.name || fallbackName || '饮品',
  }, scale, options);
}

export function drawDrink(board, rendererOrCtx, cx, cy, drink, scale, options = {}) {
  const hasDrawImage = typeof rendererOrCtx?.drawImage === 'function';
  const ctx = hasDrawImage ? rendererOrCtx.ctx : (rendererOrCtx?.ctx || rendererOrCtx);
  const flat = !!options.flat;
  const lite = !!options.lite;
  const drawImage = (img, x, y, w, h) => {
    if (!ctx || !img) return;
    if (flat) ctx.drawImage(img, x, y, w, h);
    else if (lite) drawSpriteLite(ctx, img, x, y, w, h);
    else drawSpriteWithShadow(ctx, img, x, y, w, h);
  };

  const drinkId = drink.id || drink.drinkId;
  const productImg = drinkId ? board.images[drinkId] : null;

  if (productImg && productImg.complete && productImg.naturalWidth > 0) {
    const s = board._spriteAt(cx, cy, productImg, scale);
    drawImage(s.img, s.x, s.y, s.w, s.h);
    if (!options.skipName) {
      drawDrinkName({ ctx }, cx, cy, drink, scale);
    }
    return;
  }

  const a = drink.ingredients?.[0];
  const b = drink.ingredients?.[1];
  const imgA = a ? board.images[a] : null;
  const imgB = b ? board.images[b] : null;
  const s = scale * 0.85;

  if (imgA && imgA.complete && imgA.naturalWidth > 0) {
    const sa = board._spriteAt(cx - 10, cy, imgA, s * 0.7);
    drawImage(sa.img, sa.x, sa.y, sa.w, sa.h);
  }
  if (imgB && imgB.complete && imgB.naturalWidth > 0) {
    const sb = board._spriteAt(cx + 10, cy, imgB, s * 0.7);
    drawImage(sb.img, sb.x, sb.y, sb.w, sb.h);
  }

  const r = 28 * (scale / 0.28);
  ctx.save();
  ctx.strokeStyle = '#ffd54a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  if (!imgA && !imgB) {
    ctx.fillStyle = 'rgba(255,213,74,0.2)';
    ctx.fill();
  }
  ctx.restore();

  if (!options.skipName) {
    drawDrinkName({ ctx }, cx, cy, drink, scale);
  }
}

function drawDrinkName({ ctx }, cx, cy, drink, scale) {
  if (!ctx || !drink) return;
  const name = drink.name || drink.id || '';
  if (!name) return;
  ctx.save();
  ctx.font = `${Math.max(10, Math.round(12 * (scale / 0.28)))}px sans-serif`;
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(name, cx, cy + 18 * (scale / 0.28));
  ctx.restore();
}
