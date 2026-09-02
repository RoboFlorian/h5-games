// 精灵工具（原 SpriteGeom + SpriteShadow + SpriteEdgeHighlight）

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

// 无阴影贴图的落地投影：接触椭圆 + 廉价剪影偏移（避免 shadowBlur）

const DARK_SILHOUETTE_CACHE = new WeakMap();
const PENDING_SILHOUETTE = new WeakSet();
const ALPHA_MIN = 24;
let silhouetteBakeChain = Promise.resolve();

/** @type {WeakMap<HTMLImageElement, { minX: number, minY: number, maxX: number, maxY: number, cx: number, cy: number, w: number, h: number }>} */
const CONTENT_BOUNDS_CACHE = new WeakMap();

/**
 * 读取贴图不透明区域边界（用于空杯/装水杯等同画布但内容略偏时的对齐）
 * @param {HTMLImageElement|null|undefined} img
 * @param {boolean} [allowSync=false]
 */
export function getSpriteContentBounds(img, allowSync = false) {
  if (!img) return null;
  const cached = CONTENT_BOUNDS_CACHE.get(img);
  if (cached) return cached;
  if (!img.complete || !(img.naturalWidth > 0) || !(img.naturalHeight > 0)) return null;
  if (!allowSync) return null;

  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, w, h).data;

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] >= ALPHA_MIN) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;

  const bounds = {
    minX,
    minY,
    maxX,
    maxY,
    cx: (minX + maxX + 1) / 2,
    cy: (minY + maxY + 1) / 2,
    w: maxX - minX + 1,
    h: maxY - minY + 1,
  };
  CONTENT_BOUNDS_CACHE.set(img, bounds);
  return bounds;
}

/** 预烘焙内容边界，避免首帧切换状态时错位 */
export function prebakeSpriteContentBounds(img) {
  return getSpriteContentBounds(img, true);
}

/**
 * 按贴图「内容底边中心」对齐（托盘杯空/装水切换时保持杯底与水平位置一致）
 * @param {number} feetCx 内容底边中心 X
 * @param {number} feetCy 内容底边 Y
 * @param {{ emptyHit?: number, refImg?: HTMLImageElement|null }} [options]
 *   refImg — 以空杯贴图边界为基准定位（装水杯底部多出的水不会导致跳动）
 */
export function spriteAtContentBottom(feetCx, feetCy, img, scale, options = {}) {
  const empty = options.emptyHit ?? EMPTY_HIT_STATION;
  const drawImg = img;
  const alignImg = options.refImg || img;

  if (!drawImg || !drawImg.complete || !(drawImg.naturalWidth > 0)) {
    return {
      x: feetCx - empty / 2,
      y: feetCy - empty,
      w: empty,
      h: empty,
      cx: feetCx,
      cy: feetCy,
      img: null,
      scale,
    };
  }

  const nw = drawImg.naturalWidth;
  const nh = drawImg.naturalHeight;
  const w = nw * scale;
  const h = nh * scale;
  const refNw = alignImg?.naturalWidth || nw;
  const refNh = alignImg?.naturalHeight || nh;
  const b = getSpriteContentBounds(alignImg, true) || {
    minX: 0,
    minY: 0,
    maxX: refNw - 1,
    maxY: refNh - 1,
    cx: refNw / 2,
    cy: refNh / 2,
    w: refNw,
    h: refNh,
  };
  const bottomY = b.maxY + 1;
  return {
    x: feetCx - b.cx * scale,
    y: feetCy - bottomY * scale,
    w,
    h,
    cx: feetCx,
    cy: feetCy,
    img: drawImg,
    scale,
  };
}

function bakeDarkSilhouetteSync(img) {
  const cached = DARK_SILHOUETTE_CACHE.get(img);
  if (cached) return cached;

  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!(w > 0) || !(h > 0)) return null;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, w, h);
  const d = imageData.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] >= ALPHA_MIN) {
      d[i] = 20;
      d[i + 1] = 10;
      d[i + 2] = 8;
      d[i + 3] = 255;
    } else {
      d[i + 3] = 0;
    }
  }
  ctx.putImageData(imageData, 0, 0);
  DARK_SILHOUETTE_CACHE.set(img, canvas);
  return canvas;
}

function scheduleSilhouetteBake(img) {
  if (!img || PENDING_SILHOUETTE.has(img) || DARK_SILHOUETTE_CACHE.has(img)) return;
  PENDING_SILHOUETTE.add(img);
  silhouetteBakeChain = silhouetteBakeChain.then(() => new Promise((resolve) => {
    const run = () => {
      try {
        if (img.complete && img.naturalWidth > 0 && !DARK_SILHOUETTE_CACHE.has(img)) {
          bakeDarkSilhouetteSync(img);
        }
      } catch (_) { /* ignore */ }
      PENDING_SILHOUETTE.delete(img);
      resolve();
    };
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(run, { timeout: 250 });
    } else {
      requestAnimationFrame(run);
    }
  }));
}

/**
 * 取剪影缓存；默认不在绘制路径里同步 getImageData（新饮品首次出现会排队烘焙）
 * @param {boolean} [allowSync=false] 仅预加载阶段允许同步烘焙
 */
function getDarkSilhouette(img, allowSync = false) {
  if (!img) return null;
  const cached = DARK_SILHOUETTE_CACHE.get(img);
  if (cached) return cached;
  if (!img.complete || !(img.naturalWidth > 0)) return null;
  if (allowSync) return bakeDarkSilhouetteSync(img);
  scheduleSilhouetteBake(img);
  return null;
}

/** 空闲时预烘焙阴影剪影（开局批量调用） */
export function prebakeDarkSilhouette(img) {
  if (!img || !img.complete || !(img.naturalWidth > 0)) return null;
  return getDarkSilhouette(img, true);
}

/** 批量预烘焙（原料 + 饮品贴图，避免合成时主线程卡顿） */
export function prebakeDarkSilhouettes(images) {
  for (const img of images || []) {
    prebakeDarkSilhouette(img);
  }
}

/**
 * 只画素材剪影（用于空槽落点提示：罐子形状的半透明阴影，不是圆）
 */
export function drawSpriteSilhouette(ctx, img, x, y, w, h, options = {}) {
  if (!ctx || !img || !img.complete || !(img.naturalWidth > 0)) return false;
  if (!(w > 0) || !(h > 0)) return false;
  const sil = getDarkSilhouette(img);
  if (!sil) return false;
  ctx.save();
  ctx.globalAlpha = options.opacity ?? 0.4;
  ctx.drawImage(sil, x, y, w, h);
  ctx.restore();
  return true;
}

/**
 * 仅画接触阴影（椭圆，贴在物体底部）
 */
export function drawSpriteContactShadow(ctx, x, y, w, h, options = {}) {
  if (!ctx || !(w > 0) || !(h > 0)) return;
  const opacity = options.opacity ?? 0.28;
  const cx = x + w / 2 + (options.offsetX ?? 0);
  const cy = y + h * (options.anchorY ?? 0.92) + (options.offsetY ?? 0);
  const rx = w * (options.rxRatio ?? 0.36);
  const ry = Math.max(2.5, h * (options.ryRatio ?? 0.055));

  ctx.save();
  ctx.fillStyle = `rgba(20, 10, 8, ${opacity})`;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 柜台立式道具：角度/偏移统一，长宽大小可单独传 */
export const STANDING_PROP_SHADOW_POSE = {
  anchorY: 0.97,
  offsetXRatio: -0.01,
  offsetYRatio: 0.006,
};

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {{ rxRatio?: number, ryRatio?: number, opacity?: number, offsetXRatio?: number, offsetYRatio?: number }} [size]
 */
export function drawStandingPropShadow(ctx, x, y, w, h, size = {}) {
  const pose = STANDING_PROP_SHADOW_POSE;
  drawSpriteContactShadow(ctx, x, y, w, h, {
    opacity: size.opacity ?? 0.3,
    anchorY: size.anchorY ?? pose.anchorY,
    rxRatio: size.rxRatio ?? 0.38,
    ryRatio: size.ryRatio ?? 0.055,
    offsetX: w * (size.offsetXRatio ?? pose.offsetXRatio),
    offsetY: h * (size.offsetYRatio ?? pose.offsetYRatio),
  });
}

/** 轻量绘制：接触阴影 + 贴图（制作区/交付区用，比完整投影少一次 drawImage） */
export function drawSpriteLite(ctx, img, x, y, w, h, options = {}) {
  if (!ctx || !img || !img.complete || !(img.naturalWidth > 0)) return;
  if (options.contact !== false) {
    drawSpriteContactShadow(ctx, x, y, w, h, { opacity: options.opacity ?? 0.22 });
  }
  ctx.drawImage(img, x, y, w, h);
}

/**
 * 绘制带阴影的资源贴图（适合无自带阴影的 PNG）
 * 不用 ctx.shadowBlur（拖拽全屏重绘时极慢），改用缓存剪影偏移。
 */
export function drawSpriteWithShadow(ctx, img, x, y, w, h, options = {}) {
  const contact = options.contact !== false;
  const drop = options.drop !== false;
  const opacity = options.opacity ?? 0.28;

  if (!ctx || !img || !img.complete || !(img.naturalWidth > 0)) return;

  if (contact) {
    drawSpriteContactShadow(ctx, x, y, w, h, { opacity: opacity * 0.95 });
  }

  if (drop) {
    const sil = getDarkSilhouette(img);
    if (sil) {
      const ox = Math.max(1, w * 0.02);
      const oy = Math.max(2, h * 0.04);
      ctx.save();
      ctx.globalAlpha = opacity * 0.75;
      ctx.drawImage(sil, x + ox, y + oy, w, h);
      ctx.restore();
    }
  }

  ctx.drawImage(img, x, y, w, h);
}

// 贴图边缘高亮：预烘焙描边（避免每帧数十次 drawImage + shadowBlur）

const SILHOUETTE_CACHE = new WeakMap();
const OUTLINE_BAKE_CACHE = new WeakMap();

function parseHexColor(hex) {
  const h = String(hex || '#ffd54a').replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
  return {
    r: parseInt(full.slice(0, 2), 16) || 0,
    g: parseInt(full.slice(2, 4), 16) || 0,
    b: parseInt(full.slice(4, 6), 16) || 0,
  };
}

function getColoredSilhouette(img, color) {
  let byColor = SILHOUETTE_CACHE.get(img);
  if (!byColor) {
    byColor = new Map();
    SILHOUETTE_CACHE.set(img, byColor);
  }
  if (byColor.has(color)) return byColor.get(color);

  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, w, h);
  const d = imageData.data;
  const { r, g, b } = parseHexColor(color);
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] >= ALPHA_MIN) {
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = 255;
    } else {
      d[i + 3] = 0;
    }
  }
  ctx.putImageData(imageData, 0, 0);
  byColor.set(color, canvas);
  return canvas;
}

/** 预烘焙：描边 + 原图，拖拽时每帧只画一次 */
function getBakedOutline(img, color, thickness) {
  let byKey = OUTLINE_BAKE_CACHE.get(img);
  if (!byKey) {
    byKey = new Map();
    OUTLINE_BAKE_CACHE.set(img, byKey);
  }
  const key = `${color}|${thickness}`;
  if (byKey.has(key)) return byKey.get(key);

  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  const pad = thickness + 1;
  const canvas = document.createElement('canvas');
  canvas.width = nw + pad * 2;
  canvas.height = nh + pad * 2;
  const ctx = canvas.getContext('2d');
  const sil = getColoredSilhouette(img, color);
  const steps = 8;
  for (let radius = 1; radius <= thickness; radius++) {
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      ctx.drawImage(sil, pad + Math.cos(a) * radius, pad + Math.sin(a) * radius);
    }
  }
  ctx.drawImage(img, pad, pad);

  const baked = { canvas, pad, nw, nh };
  byKey.set(key, baked);
  return baked;
}

/**
 * 绘制贴图边缘高亮（可选落地阴影）
 */
export function drawSpriteWithEdgeHighlight(ctx, img, x, y, w, h, options = {}) {
  const color = options.color ?? '#ffd54a';
  const thickness = options.thickness ?? 3;
  const drawImage = options.drawImage !== false;
  const shadow = options.shadow !== false;

  if (!ctx || !img || !img.complete || !(img.naturalWidth > 0)) return;

  if (shadow) {
    drawSpriteContactShadow(ctx, x, y, w, h);
  }

  if (!drawImage) {
    const sil = getColoredSilhouette(img, color);
    const steps = 8;
    for (let radius = 1; radius <= thickness; radius++) {
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        ctx.drawImage(sil, x + Math.cos(a) * radius, y + Math.sin(a) * radius, w, h);
      }
    }
    return;
  }

  const baked = getBakedOutline(img, color, thickness);
  const sx = w / baked.nw;
  const sy = h / baked.nh;
  ctx.drawImage(
    baked.canvas,
    x - baked.pad * sx,
    y - baked.pad * sy,
    w + baked.pad * 2 * sx,
    h + baked.pad * 2 * sy
  );
}
