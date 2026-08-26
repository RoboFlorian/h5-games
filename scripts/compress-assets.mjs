// 压缩实际会加载的 PNG（原地覆盖，路径不变）
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..');

/** 开局/局内会请求的资源；未列出的大图可删 */
const KEEP = [
  'assets/ui/bgup.png',
  'assets/ui/bgdown.png',
  'assets/animation/fox1.png',
  'assets/animation/fox2.png',
  'assets/animation/fox3.png',
  'assets/animation/fox4.png',
  'assets/item/human1.png',
  'assets/item/human2.png',
  'assets/item/human_speak.png',
  'assets/item/anger1.png',
  'assets/item/anger2.png',
  'assets/item/pl_cocoa.png',
  'assets/item/pl_coffee.png',
  'assets/item/pl_lemon.png',
  'assets/item/pl_mango.png',
  'assets/item/pl_milk.png',
  'assets/item/pl_peach.png',
  'assets/item/pl_strawberry.png',
  'assets/item/pl_tea.png',
  'assets/item/pl_water.png',
  'assets/item/sp_cocoa.png',
  'assets/item/sp_coffee.png',
  'assets/item/sp_latté.png',
  'assets/item/sp_lemonwater.png',
  'assets/item/sp_milktea.png',
  'assets/item/sp_mmilk.png',
  'assets/item/sp_peachwater.png',
  'assets/item/sp_smilk.png',
  'assets/item/sp_tea.png',
];

const REMOVE = [
  'assets/ui/bg.png',
  'assets/ui/bg1.png',
  'assets/ui/bgdown1.png',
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
  // 若调色板反而更大，再试标准有损压缩级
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

for (const rel of REMOVE) {
  const file = path.join(ROOT, rel);
  if (fs.existsSync(file)) {
    fs.unlinkSync(file);
    console.log('removed', rel);
  }
}

for (const rel of KEEP) {
  await compressOne(rel);
}
