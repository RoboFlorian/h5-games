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
  const cx = x + w / 2;
  const cy = y + h * (options.anchorY ?? 0.92);
  const rx = w * (options.rxRatio ?? 0.36);
  const ry = Math.max(2.5, h * (options.ryRatio ?? 0.055));

  ctx.save();
  ctx.fillStyle = `rgba(20, 10, 8, ${opacity})`;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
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
