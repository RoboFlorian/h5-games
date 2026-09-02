/**
 * 托盘杯状态图对齐：以 cupX_1 为空杯基准，
 * 把 water / coffee 贴图放到同尺寸画布，底边与水平中心对齐，
 * 并按空杯内容宽度等比缩放，避免状态切换时杯子「变高」。
 */
import sharp from 'sharp';
import path from 'path';

const ALPHA = 8;
const FAMILIES = [
  {
    empty: './assets/ui/cup1_1.png',
    variants: ['./assets/ui/cup1_water.png', './assets/ui/cup1_coffee.png'],
  },
  {
    empty: './assets/ui/cup2_1.png',
    variants: ['./assets/ui/cup2_water.png', './assets/ui/cup2_coffee.png'],
  },
  {
    empty: './assets/ui/cup3_1.png',
    variants: ['./assets/ui/cup3_water.png', './assets/ui/cup3_coffee.png'],
  },
];

async function contentBounds(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let minX = info.width;
  let minY = info.height;
  let maxX = 0;
  let maxY = 0;
  let found = false;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] > ALPHA) {
        found = true;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (!found) throw new Error(`no content: ${file}`);
  return {
    minX,
    minY,
    maxX,
    maxY,
    w: maxX - minX + 1,
    h: maxY - minY + 1,
    cx: (minX + maxX + 1) / 2,
    canvasW: info.width,
    canvasH: info.height,
  };
}

async function alignVariant(emptyPath, variantPath) {
  const emptyMeta = await sharp(emptyPath).metadata();
  const empty = await contentBounds(emptyPath);
  const variant = await contentBounds(variantPath);

  const canvasW = emptyMeta.width;
  const canvasH = emptyMeta.height;

  // 缩放到不超过空杯内容框，保证杯身高度与空杯一致（状态切换不「变高」）
  const scale = Math.min(empty.w / variant.w, empty.h / variant.h);
  const scaledW = Math.max(1, Math.round(variant.w * scale));
  const scaledH = Math.max(1, Math.round(variant.h * scale));

  const extracted = await sharp(variantPath)
    .extract({
      left: variant.minX,
      top: variant.minY,
      width: variant.w,
      height: variant.h,
    })
    .resize(scaledW, scaledH, { fit: 'fill', kernel: 'lanczos3' })
    .ensureAlpha()
    .png()
    .toBuffer();

  // 底边对齐空杯内容底；水平中心对齐空杯内容中心
  const destBottom = empty.maxY + 1;
  let left = Math.round(empty.cx - scaledW / 2);
  let top = destBottom - scaledH;
  left = Math.max(0, Math.min(left, canvasW - scaledW));
  top = Math.max(0, Math.min(top, canvasH - scaledH));

  await sharp({
    create: {
      width: canvasW,
      height: canvasH,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: extracted, left, top }])
    .png()
    .toFile(variantPath);

  const after = await contentBounds(variantPath);
  console.log(
    path.basename(variantPath),
    '→ canvas', `${canvasW}x${canvasH}`,
    'content', `${after.w}x${after.h}`,
    `y ${after.minY}..${after.maxY}`,
    'bottomPad', canvasH - 1 - after.maxY,
    '(empty bottomPad', canvasH - 1 - empty.maxY, ')',
  );
}

for (const fam of FAMILIES) {
  console.log('---', path.basename(fam.empty), '---');
  for (const v of fam.variants) {
    await alignVariant(fam.empty, v);
  }
}
