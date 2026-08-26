// 模式相关资源清单与预加载
import { MATERIALS, DRINKS, isDrinkEnabled } from '../config/GameConfig.js';
import { itemUrl, loadImage, loadImages } from './AssetCache.js';

const FOX_FRAMES = [
  './assets/animation/fox1.png',
  './assets/animation/fox2.png',
  './assets/animation/fox3.png',
  './assets/animation/fox4.png',
];

const CUSTOMER_SPRITES = [
  'human1.png',
  'human2.png',
  'human_speak.png',
  'anger1.png',
  'anger2.png',
];

export function modeAItemUrls() {
  const urls = [];
  for (const m of MATERIALS) {
    if (m.sprite) urls.push(itemUrl(m.sprite));
  }
  for (const d of DRINKS) {
    if (isDrinkEnabled(d.id)) urls.push(itemUrl(d.sprite));
  }
  return urls;
}

export function customerUrls() {
  return CUSTOMER_SPRITES.map((f) => itemUrl(f));
}

export function foxUrls() {
  return [...FOX_FRAMES];
}

export function layoutBackgroundUrls(layout) {
  const urls = [];
  if (layout?.assets?.backgroundUp) urls.push(layout.assets.backgroundUp);
  if (layout?.assets?.backgroundDown) urls.push(layout.assets.backgroundDown);
  return [...new Set(urls.filter(Boolean))];
}

/** 开局前必须就绪的资源（不含狐狸特效） */
export function allBootUrls(layout) {
  return [...new Set([
    ...layoutBackgroundUrls(layout),
    ...customerUrls(),
    ...modeAItemUrls(),
  ])];
}

/**
 * 菜单阶段预载：可玩资源等齐；狐狸帧后台加载不挡开始
 * @param {{ layout?: object, onProgress?: (done: number, total: number) => void }} opts
 */
export async function preloadAllGameAssets(opts = {}) {
  const urls = allBootUrls(opts.layout);
  const total = urls.length;
  if (!total) {
    opts.onProgress?.(0, 0);
  } else {
    let done = 0;
    opts.onProgress?.(0, total);
    await Promise.all(urls.map(async (url) => {
      await loadImage(url, { bake: false });
      done += 1;
      opts.onProgress?.(done, total);
    }));
  }

  // 合成狐狸动画：后台预热，失败不影响开局
  void loadImages(foxUrls(), { bake: false });
}

/** 模式 A 全量等待 */
export function preloadModeA({ bgUp, bgDown } = {}) {
  return loadImages([bgUp, bgDown, ...customerUrls(), ...modeAItemUrls(), ...foxUrls()].filter(Boolean), { bake: false });
}
