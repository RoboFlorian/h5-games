// Canvas 渲染：游戏坐标固定；屏幕用 contain 装进真实可见区
import { loadLayoutConfig } from '../config/LayoutConfig.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    const cfg = loadLayoutConfig();

    // 固定游戏坐标系（业务层位置/大小都用这套，不是屏幕像素）
    this.designWidth = cfg.design.width;
    this.designHeight = cfg.design.height;

    // 当前可见区尺寸（CSS 像素，已扣浏览器栏）
    this.screenWidth = 0;
    this.screenHeight = 0;

    // 游戏→屏幕：contain（完整可见，可能上下或左右留边）
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;

    // 供业务层读取的游戏空间宽高（恒等于设计分辨率）
    this.width = this.designWidth;
    this.height = this.designHeight;
  }

  /**
   * @param {number} screenWidth 可见区宽（CSS 像素）
   * @param {number} screenHeight 可见区高（CSS 像素）
   */
  resize(screenWidth, screenHeight) {
    this.screenWidth = Math.max(1, screenWidth);
    this.screenHeight = Math.max(1, screenHeight);

    // contain：整局 390×844 完整落入可见区，不被裁切、不被顶/底栏挡住
    this.scale = Math.min(
      this.screenWidth / this.designWidth,
      this.screenHeight / this.designHeight
    );
    this.offsetX = (this.screenWidth - this.designWidth * this.scale) / 2;
    this.offsetY = (this.screenHeight - this.designHeight * this.scale) / 2;

    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.screenWidth * dpr);
    this.canvas.height = Math.round(this.screenHeight * dpr);
    this.canvas.style.width = `${this.screenWidth}px`;
    this.canvas.style.height = `${this.screenHeight}px`;

    this.applyDesignTransform();

    this.width = this.designWidth;
    this.height = this.designHeight;
  }

  applyDesignTransform() {
    const dpr = window.devicePixelRatio || 1;
    this.ctx.setTransform(
      this.scale * dpr, 0,
      0, this.scale * dpr,
      this.offsetX * dpr,
      this.offsetY * dpr
    );
  }

  clear() {
    const dpr = window.devicePixelRatio || 1;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.fillStyle = '#1a2830';
    this.ctx.fillRect(0, 0, this.screenWidth, this.screenHeight);
    this.applyDesignTransform();
  }

  /**
   * 顾客进/离场用：设计坐标里要走出「当前屏幕可见区」多少。
   * contain 时一般不裁左右；若仍有负 offset 则补上裁切量。
   */
  getOffscreenMarginX() {
    const cropLeft = this.offsetX < 0 ? Math.ceil(-this.offsetX / this.scale) : 0;
    return Math.max(90, cropLeft + 48);
  }

  drawImage(image, x, y, w, h) {
    if (image && image.complete && image.naturalWidth > 0) {
      this.ctx.drawImage(image, x, y, w, h);
    }
  }

  drawRect(x, y, w, h, bgColor, borderColor = '#000', borderWidth = 2) {
    if (bgColor) {
      this.ctx.fillStyle = bgColor;
      this.ctx.fillRect(x, y, w, h);
    }
    if (borderColor && borderWidth > 0) {
      this.ctx.lineWidth = borderWidth;
      this.ctx.strokeStyle = borderColor;
      this.ctx.strokeRect(x, y, w, h);
    }
  }

  drawTextCenter(text, x, y, w, h, font = '16px sans-serif', color = '#333') {
    this.ctx.font = font;
    this.ctx.fillStyle = color;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(text, x + w / 2, y + h / 2);
  }

  /** 屏幕指针事件 → 游戏坐标（设计分辨率里的 x/y） */
  screenToDesign(e) {
    const rect = this.canvas.getBoundingClientRect();
    let sx;
    let sy;
    if (e.touches) {
      const t = (e.touches.length > 0)
        ? e.touches[0]
        : (e.changedTouches ? e.changedTouches[0] : null);
      if (!t) return null;
      sx = t.clientX;
      sy = t.clientY;
    } else {
      sx = e.clientX;
      sy = e.clientY;
    }
    return {
      x: (sx - rect.left - this.offsetX) / this.scale,
      y: (sy - rect.top - this.offsetY) / this.scale,
    };
  }
}
