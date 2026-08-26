// 上下分屏背景：上图 → 顾客层 → 下图

/**
 * @param {import('./Renderer.js').Renderer} renderer
 * @param {HTMLImageElement|null} bgUp
 * @param {HTMLImageElement|null} bgDown
 * @param {{
 *   customers?: { draw: Function, drawMarkers: Function } | null,
 *   hideCustomers?: boolean,
 *   showCustomerMarkers?: boolean,
 *   layer?: 'all' | 'up' | 'down',
 * }} [options]
 */
export function drawSplitBackground(renderer, bgUp, bgDown, options = {}) {
  const W = renderer.designWidth;
  const H = renderer.designHeight;
  const layer = options.layer || 'all';
  const upOk = bgUp && bgUp.complete && bgUp.naturalWidth > 0;
  const downOk = bgDown && bgDown.complete && bgDown.naturalWidth > 0;

  let upH = H * 0.4;
  let downY = upH;
  let downH = H - upH;
  if (upOk && downOk) {
    const total = bgUp.naturalHeight + bgDown.naturalHeight;
    upH = H * (bgUp.naturalHeight / total);
    downY = upH;
    downH = H - upH;
  }

  if (layer === 'all' || layer === 'up') {
    if (upOk) renderer.drawImage(bgUp, 0, 0, W, upH);
    else if (!downOk && layer === 'up') return;
  }

  if (layer === 'all') {
    if (!options.hideCustomers && options.customers) {
      options.customers.draw(renderer);
    }
    if (options.showCustomerMarkers && options.customers) {
      options.customers.drawMarkers(renderer);
    }
  }

  if (layer === 'all' || layer === 'down') {
    if (downOk) renderer.drawImage(bgDown, 0, downY, W, downH);
  }
}
