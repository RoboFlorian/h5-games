/**
 * 二次微调：在底边已对齐的前提下，把 water/coffee 内容宽度拉到与空杯一致
 *（仅水平居中缩放宽度，高度保持与空杯内容同高，避免再次变高）
 */
import sharp from 'sharp';

const ALPHA = 8;
const PAIRS = [
  ['./assets/ui/cup1_1.png', './assets/ui/cup1_water.png'],
  ['./assets/ui/cup1_1.png', './assets/ui/cup1_coffee.png'],
  ['./assets/ui/cup2_1.png', './assets/ui/cup2_water.png'],
  ['./assets/ui/cup2_1.png', './assets/ui/cup2_coffee.png'],
  ['./assets/ui/cup3_1.png', './assets/ui/cup3_water.png'],
  ['./assets/ui/cup3_1.png', './assets/ui/cup3_coffee.png'],
];

async function bounds(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let minX = info.width, minY = info.height, maxX = 0, maxY = 0;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] > ALPHA) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  return {
    minX, minY, maxX, maxY,
    w: maxX - minX + 1,
    h: maxY - minY + 1,
    cx: (minX + maxX + 1) / 2,
    canvasW: info.width,
    canvasH: info.height,
  };
}

for (const [emptyPath, variantPath] of PAIRS) {
  const empty = await bounds(emptyPath);
  const v = await bounds(variantPath);
  if (Math.abs(v.w - empty.w) <= 1 && v.minY === empty.minY && v.maxY === empty.maxY) {
    console.log('skip', variantPath);
    continue;
  }

  // 目标：与空杯同宽同高的内容框，底边/顶边与空杯一致
  const targetW = empty.w;
  const targetH = empty.h;
  const extracted = await sharp(variantPath)
    .extract({ left: v.minX, top: v.minY, width: v.w, height: v.h })
    .resize(targetW, targetH, { fit: 'fill', kernel: 'lanczos3' })
    .ensureAlpha()
    .png()
    .toBuffer();

  const left = Math.round(empty.cx - targetW / 2);
  const top = empty.minY;

  await sharp({
    create: {
      width: empty.canvasW,
      height: empty.canvasH,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: extracted, left: Math.max(0, left), top }])
    .png()
    .toFile(variantPath);

  const after = await bounds(variantPath);
  console.log(
    variantPath.split('/').pop(),
    `content ${after.w}x${after.h}`,
    `y ${after.minY}..${after.maxY}`,
    'vs empty',
    `${empty.w}x${empty.h}`,
    `y ${empty.minY}..${empty.maxY}`,
  );
}
