// 模式 A 合成特效：直接播放 fox 序列帧（fox1–fox4），无原料飞入/阴影
import { loadImage, getCachedImage } from './AssetCache.js';
import { foxUrls } from './AssetManifest.js';

function clamp01(t) {
  return Math.max(0, Math.min(1, t));
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

const FOX_FRAME_URLS = foxUrls();
const DEFAULT_FOX_SCALE = 0.25;

// fox 序列帧 720ms + 成品弹出 280ms = 1s 后可拖动
const PHASES = [
  { name: 'fox', duration: 720 },
  { name: 'reveal', duration: 280 },
];

let sharedFoxImages = null;
let foxLoadPromise = null;

/** 固定长度数组，加载完成后原地写入，避免 VFX 实例持有过期引用 */
function ensureFoxImageSlots() {
  if (!sharedFoxImages) {
    sharedFoxImages = FOX_FRAME_URLS.map((src) => getCachedImage(src) || null);
  }
  return sharedFoxImages;
}

function loadFoxImages() {
  const slots = ensureFoxImageSlots();
  if (!foxLoadPromise) {
    foxLoadPromise = Promise.all(FOX_FRAME_URLS.map((src) => loadImage(src))).then((imgs) => {
      imgs.forEach((img, i) => {
        slots[i] = img;
      });
      return slots;
    });
  }
  return slots;
}

/** 预加载 fox 帧 */
export function warmupCombineVfx() {
  loadFoxImages();
  return foxLoadPromise || Promise.resolve(sharedFoxImages);
}

export class CombineImpactVFX {
  constructor(options = {}) {
    this.drawResult = options.drawResult || null;
    this.foxScale = options.foxScale ?? DEFAULT_FOX_SCALE;
    loadFoxImages();
    this.active = false;
    this.done = false;
    this.configure(options);
  }

  configure(options = {}) {
    this.mid = options.mid || { x: 0, y: 0 };
    this.resultPos = options.resultPos || { ...this.mid };
    if (options.drawResult) this.drawResult = options.drawResult;
    if (options.foxScale != null) this.foxScale = options.foxScale;
    this.onComplete = options.onComplete || null;
    this._resetState();
  }

  _resetState() {
    this.phaseIndex = 0;
    this.phaseT0 = 0;
    this.foxFrame = 0;
    this.foxAlpha = 0;
    this.showResult = false;
    this.resultScale = 0;
    this.done = false;
  }

  start() {
    this._resetState();
    this.active = true;
    this.phaseT0 = performance.now();
  }

  stop() {
    this.active = false;
    this.done = false;
    this.showResult = false;
    this.onComplete = null;
  }

  get phase() {
    return PHASES[this.phaseIndex]?.name || 'done';
  }

  tick(now = performance.now()) {
    if (!this.active) return;

    const phase = PHASES[this.phaseIndex];
    if (!phase) {
      this._finish();
      return;
    }

    const elapsed = now - this.phaseT0;
    const t = clamp01(elapsed / phase.duration);
    this._updatePhase(phase.name, t);

    if (elapsed >= phase.duration) {
      this.phaseIndex += 1;
      this.phaseT0 = now;
      if (this.phaseIndex >= PHASES.length) {
        this._finish();
      }
    }
  }

  _finish() {
    if (!this.active) return;
    this.active = false;
    this.done = true;
    this.showResult = false;
    this.foxAlpha = 0;
    const cb = this.onComplete;
    this.onComplete = null;
    if (cb) cb();
  }

  _updatePhase(name, t) {
    if (name === 'fox') {
      const n = FOX_FRAME_URLS.length;
      this.foxFrame = Math.min(n - 1, Math.floor(t * n));
      this.foxAlpha = 1;
      this.showResult = false;
      return;
    }

    if (name === 'reveal') {
      this.foxFrame = -1;
      this.foxAlpha = 0;
      this.showResult = true;
      if (t < 0.55) {
        this.resultScale = lerp(0.8, 1.1, easeOutBack(t / 0.55));
      } else {
        this.resultScale = lerp(1.1, 1.0, easeOutCubic((t - 0.55) / 0.45));
      }
    }
  }

  draw(ctx) {
    if (!this.active) return;

    if (this.foxAlpha > 0 && this.foxFrame >= 0) {
      this._drawFoxFrame(ctx, this.mid.x, this.mid.y, this.foxFrame, this.foxAlpha);
    }

    if (this.showResult && this.drawResult) {
      this.drawResult(ctx, this.resultPos.x, this.resultPos.y, this.resultScale);
    }
  }

  _drawFoxFrame(ctx, cx, cy, frameIndex, alpha) {
    const img = loadFoxImages()[frameIndex];
    if (!img || !img.complete || img.naturalWidth <= 0) return;
    const w = img.naturalWidth * this.foxScale;
    const h = img.naturalHeight * this.foxScale;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
    ctx.restore();
  }
}
