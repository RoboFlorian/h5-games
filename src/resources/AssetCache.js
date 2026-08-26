// 全局图片资源池：同路径只加载一次，onload 合并通知
import { prebakeDarkSilhouette } from '../resources/sprite.js';

/** @type {Map<string, { img: HTMLImageElement, promise: Promise<HTMLImageElement>, ready: boolean }>} */
const CACHE = new Map();

const listeners = new Set();
let notifyRaf = 0;
const bakeQueue = [];
let bakeScheduled = false;

function scheduleNotify() {
  if (notifyRaf) return;
  notifyRaf = requestAnimationFrame(() => {
    notifyRaf = 0;
    for (const fn of listeners) {
      try { fn(); } catch (_) { /* ignore */ }
    }
  });
}

function scheduleBake(img) {
  if (!img || !(img.naturalWidth > 0)) return;
  bakeQueue.push(img);
  if (bakeScheduled) return;
  bakeScheduled = true;
  const run = () => {
    bakeScheduled = false;
    let n = 0;
    while (bakeQueue.length && n < 2) {
      const next = bakeQueue.shift();
      try { prebakeDarkSilhouette(next); } catch (_) { /* ignore */ }
      n += 1;
    }
    if (bakeQueue.length) {
      bakeScheduled = true;
      if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(run, { timeout: 200 });
      } else {
        requestAnimationFrame(run);
      }
    }
  };
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(run, { timeout: 200 });
  } else {
    requestAnimationFrame(run);
  }
}

/** 订阅资源就绪（同一帧内多次加载只通知一次） */
export function onAssetsChanged(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** 拼 item 目录路径 */
export function itemUrl(filename) {
  if (!filename) return null;
  if (filename.startsWith('./') || filename.startsWith('/') || filename.startsWith('http')) {
    return filename;
  }
  return `./assets/item/${filename}`;
}

/** 已缓存则立刻返回 Image，否则 null */
export function getCachedImage(url) {
  if (!url) return null;
  return CACHE.get(url)?.img || null;
}

/**
 * 加载图片（全局去重）
 * @param {string} url
 * @returns {Promise<HTMLImageElement|null>}
 */
export function loadImage(url, options = {}) {
  if (!url) return Promise.resolve(null);
  const bake = options.bake !== false;
  const hit = CACHE.get(url);
  if (hit) return hit.promise;

  const img = new Image();
  const entry = { img, promise: null, ready: false };
  entry.promise = new Promise((resolve) => {
    img.onload = () => {
      entry.ready = true;
      if (bake) scheduleBake(img);
      scheduleNotify();
      resolve(img);
    };
    img.onerror = () => {
      entry.ready = false;
      scheduleNotify();
      resolve(img);
    };
    img.src = url;
  });
  CACHE.set(url, entry);

  if (img.complete && img.naturalWidth > 0) {
    entry.ready = true;
    if (bake) scheduleBake(img);
  }
  return entry.promise;
}

/** 批量加载 */
export function loadImages(urls, options = {}) {
  const list = [...new Set((urls || []).filter(Boolean))];
  return Promise.all(list.map((u) => loadImage(u, options)));
}

/**
 * 先加载关键资源（背景/顾客等），其余后台加载
 * @param {string[]} critical
 * @param {string[]} rest
 */
export async function loadImagesTiered(critical = [], rest = [], options = {}) {
  const crit = [...new Set((critical || []).filter(Boolean))];
  const tail = [...new Set((rest || []).filter(Boolean))];
  if (crit.length) {
    await Promise.all(crit.map((u) => loadImage(u, options)));
  }
  if (tail.length) {
    loadImages(tail, { ...options, bake: options.bake ?? false });
  }
  return crit.length ? crit : tail;
}

/**
 * 把图片 URL 绑定到 target.images[key]（去重加载）
 * @param {{ images?: Record<string, HTMLImageElement> }} target
 * @param {Array<{ key: string, url: string|null, onLoad?: (img: HTMLImageElement, key: string) => void }>} entries
 */
export function bindImages(target, entries) {
  if (!target.images) target.images = {};
  for (const entry of entries || []) {
    const { key, url, onLoad } = entry;
    if (!key || !url) continue;
    target.images[key] = getCachedImage(url);
    loadImage(url).then((img) => {
      target.images[key] = img;
      if (onLoad) onLoad(img, key);
    });
  }
}

/** 是否全部就绪 */
export function areReady(urls) {
  return (urls || []).every((u) => {
    if (!u) return true;
    const e = CACHE.get(u);
    return !!(e && e.ready && e.img.naturalWidth > 0);
  });
}
