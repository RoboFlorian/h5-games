// 压缩实际会加载的 PNG（原地覆盖，路径不变）
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..');

/** 开局/局内会请求的资源 */
const KEEP = [
  'assets/ui/bgup-1.png',
  'assets/ui/bgdown-1.png',
  'assets/item/human1.png',
  'assets/item/human2.png',
  'assets/item/human_speak.png',
  'assets/item/anger1.png',
  'assets/item/anger2.png',
  'assets/item/water.png',
  'assets/item/milk.png',
  'assets/item/touming.png',
  'assets/item/mask.png',
  'assets/item/wood_1.png',
  'assets/item/wood.png',
  'assets/item/blackboard.png',
  'assets/item/coffeemachine.png',
  'assets/item/tea.png',
  'assets/item/sugar.png',
  'assets/item/lemon.png',
  'assets/item/starsugar.png',
  'assets/item/coffee.png',
  'assets/item/baboo.png',
  'assets/item/scream.png',
  'assets/item/tea1.png',
  'assets/item/sugar1.png',
  'assets/item/lemon1.png',
  'assets/item/starsugar1.png',
  'assets/item/coffee1.png',
  'assets/item/baboo1.png',
  'assets/item/wb.png',
  'assets/item/tb.png',
  'assets/item/cb.png',
  'assets/item/lwb.png',
  'assets/item/lwb1.png',
  'assets/item/mb.png',
  'assets/item/mb-1.png',
  'assets/item/mt.png',
  'assets/item/mtb.png',
  'assets/item/lb.png',
  'assets/item/lb1.png',
  'assets/item/failb.png',
];

async function compressOne(rel) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) {
    console.warn('skip missing', rel);
    return;
  }
  const before = fs.statSync(file).size;
  const buf = await sharp(file)
    .png({ compressionLevel: 9, palette: true, quality: 80, effort: 10 })
    .toBuffer();
  let out = buf;
  if (buf.length >= before) {
    out = await sharp(file).png({ compressionLevel: 9, quality: 80 }).toBuffer();
  }
  if (out.length < before) {
    fs.writeFileSync(file, out);
    console.log(
      `ok ${rel} ${(before / 1024).toFixed(1)}KB -> ${(out.length / 1024).toFixed(1)}KB`
    );
  } else {
    console.log(`keep ${rel} ${(before / 1024).toFixed(1)}KB (no win)`);
  }
}

for (const rel of KEEP) {
  await compressOne(rel);
}
