// 贴图边缘高亮：预烘焙描边（避免每帧数十次 drawImage + shadowBlur）
import { drawSpriteContactShadow } from './SpriteShadow.js';

const SILHOUETTE_CACHE = new WeakMap();
const OUTLINE_BAKE_CACHE = new WeakMap();
const ALPHA_MIN = 24;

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
