import { MATERIALS, DRINKS, isDrinkEnabled, allTrayCupSpriteUrls } from '../config/GameConfig.js';
import { SHELF_PROP_KEYS, COUNTER_PROP_KEYS } from '../config/LayoutConfig.js';
import { itemUrl, loadImage, loadImages } from './AssetCache.js';

const CUSTOMER_SPRITES = [
  'human1.png',
  'human2.png',
  'human_speak.png',
  'anger1.png',
  'anger2.png',
];

/** 图鉴 / 顾客气泡用的饮品与原料贴图 */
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

export function woodPropUrls(layout) {
  const urls = [];
  const block = layout?.woodProp;
  if (block?.sprite) urls.push(block.sprite);
  return [...new Set(urls.filter(Boolean))];
}

export function waterPropUrls(layout) {
  const urls = [];
  const block = layout?.waterProp;
  if (block?.sprite) urls.push(block.sprite);
  return [...new Set(urls.filter(Boolean))];
}

export function staticPropUrls(layout, key) {
  const urls = [];
  const block = layout?.[key];
  if (block?.sprite) urls.push(block.sprite);
  return urls;
}

export function workAreaUrls(layout) {
  const urls = [];
  const block = layout?.workAreas;
  if (block?.trayCupSprite) urls.push(block.trayCupSprite);
  if (block?.discardArea?.sprite) urls.push(block.discardArea.sprite);
  urls.push('./assets/item/trash.png');
  for (const url of Object.values(block?.trayVisuals || {})) {
    if (url) urls.push(url);
  }
  return [...new Set([...urls, ...allTrayCupSpriteUrls()].filter(Boolean))];
}

/** 点击原料飞向杯子的小料贴图（{kind}1.png） */
/** 点击原料飞向杯子的小料贴图（{kind}1.png；scream 无 scream1，不预载） */
const MATERIAL_FLY_KINDS = ['tea', 'sugar', 'starsugar', 'coffee', 'baboo', 'lemon'];

export function materialFlyUrls() {
  return MATERIAL_FLY_KINDS.map((kind) => `./assets/item/${kind}1.png`);
}

export function layoutBackgroundUrls(layout) {
  const urls = [];
  if (layout?.assets?.backgroundUp) urls.push(layout.assets.backgroundUp);
  if (layout?.assets?.backgroundDown) urls.push(layout.assets.backgroundDown);
  return [...new Set([
    ...urls,
    ...workAreaUrls(layout),
    ...woodPropUrls(layout),
    ...staticPropUrls(layout, 'blackboardProp'),
    ...waterPropUrls(layout),
    ...staticPropUrls(layout, 'bottleProp'),
    ...SHELF_PROP_KEYS.flatMap(key => staticPropUrls(layout, key)),
    ...staticPropUrls(layout, 'shelfTrayProp'),
    ...COUNTER_PROP_KEYS.flatMap(key => staticPropUrls(layout, key)),
    ...materialFlyUrls(),
  ].filter(Boolean))];
}

/** 开局前必须就绪的资源 */
export function allBootUrls(layout) {
  return [...new Set([
    ...layoutBackgroundUrls(layout),
    ...customerUrls(),
    ...modeAItemUrls(),
  ])];
}

/**
 * 菜单阶段预载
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
}

/** 模式 A 全量等待 */
export function preloadModeA({ bgUp, bgDown } = {}) {
  return loadImages([bgUp, bgDown, ...customerUrls(), ...modeAItemUrls()].filter(Boolean), { bake: false });
}
