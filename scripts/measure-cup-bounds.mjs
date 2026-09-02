import sharp from 'sharp';

const files = [
  './assets/ui/cup3_1.png',
  './assets/ui/cup3_water.png',
  './assets/ui/cup3_coffee.png',
  './assets/ui/cup1_1.png',
  './assets/ui/cup1_water.png',
  './assets/ui/cup1_coffee.png',
  './assets/ui/cup2_1.png',
  './assets/ui/cup2_water.png',
  './assets/ui/cup2_coffee.png',
];

for (const f of files) {
  const img = sharp(f);
  const meta = await img.metadata();
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let minX = info.width, minY = info.height, maxX = 0, maxY = 0, found = false;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const a = data[(y * info.width + x) * 4 + 3];
      if (a > 8) {
        found = true;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  const cw = found ? maxX - minX + 1 : 0;
  const ch = found ? maxY - minY + 1 : 0;
  const bottomPad = found ? meta.height - 1 - maxY : '-';
  console.log(
    f.split('/').pop().padEnd(18),
    'canvas', String(meta.width + 'x' + meta.height).padEnd(10),
    'content', String(cw + 'x' + ch).padEnd(10),
    'y', `${minY}..${maxY}`,
    'bottomPad', bottomPad,
    'topPad', found ? minY : '-',
  );
}
