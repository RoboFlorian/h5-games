// 精灵命中框：中心锚点 / 脚底锚点、空位点击区

export const EMPTY_HIT_MATERIAL = 28;
export const EMPTY_HIT_STATION = 36;

/**
 * @param {number} cx
 * @param {number} cy
 * @param {HTMLImageElement|null} img
 * @param {number} scale
 * @param {{ anchor?: 'center'|'feet', emptyHit?: number }} [options]
 */
export function spriteAt(cx, cy, img, scale, options = {}) {
  const anchor = options.anchor || 'center';
  const empty = options.emptyHit ?? EMPTY_HIT_STATION;

  if (img && img.complete && img.naturalWidth > 0) {
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    if (anchor === 'feet') {
      return { x: cx - w / 2, y: cy - h, w, h, cx, cy, img, scale };
    }
    return { x: cx - w / 2, y: cy - h / 2, w, h, cx, cy, img, scale };
  }

  return {
    x: cx - empty / 2,
    y: anchor === 'feet' ? cy - empty : cy - empty / 2,
    w: empty,
    h: empty,
    cx,
    cy,
    img: null,
    scale,
  };
}

/** 空槽位固定点击矩形（与是否有图无关） */
export function markerHit(cx, cy, size = EMPTY_HIT_STATION) {
  return {
    x: cx - size / 2,
    y: cy - size / 2,
    w: size,
    h: size,
    cx,
    cy,
  };
}
