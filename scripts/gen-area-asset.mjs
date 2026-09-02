import sharp from 'sharp';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { join, dirname } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'assets', 'ui', 'area.png');
const w = 220;
const h = 160;

// 外框 + 内层：外深内亮，中间留一圈凹槽，双层对比更明显
const svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="outer" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#6b3828"/>
      <stop offset="100%" stop-color="#3d1f14"/>
    </linearGradient>
    <linearGradient id="groove" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#2a120c"/>
      <stop offset="100%" stop-color="#1a0a06"/>
    </linearGradient>
    <linearGradient id="inner" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#e87858"/>
      <stop offset="55%" stop-color="#d4563f"/>
      <stop offset="100%" stop-color="#b84232"/>
    </linearGradient>
  </defs>

  <!-- 外面一层：厚外框 -->
  <rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="20" fill="url(#outer)" stroke="#241008" stroke-width="4"/>

  <!-- 外框内缘高光，强调外框厚度 -->
  <rect x="10" y="10" width="${w - 20}" height="${h - 20}" rx="15" fill="none" stroke="#9a5840" stroke-width="2" opacity="0.55"/>

  <!-- 凹槽：外框与内层之间的暗缝 -->
  <rect x="16" y="16" width="${w - 32}" height="${h - 32}" rx="12" fill="url(#groove)" stroke="#120604" stroke-width="2"/>

  <!-- 里面一层：内嵌面板 -->
  <rect x="24" y="24" width="${w - 48}" height="${h - 48}" rx="10" fill="url(#inner)" stroke="#8c3024" stroke-width="3"/>

  <!-- 内层顶部微高光，让内凹感更强 -->
  <rect x="28" y="26" width="${w - 56}" height="8" rx="4" fill="#f09878" opacity="0.45"/>
</svg>`;

await sharp(Buffer.from(svg)).png().toFile(out);
console.log('created', out, fs.statSync(out).size);
