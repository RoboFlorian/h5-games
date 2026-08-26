// Canvas 渲染：设计分辨率适配与绘制工具
import { loadLayoutConfig } from '../config/LayoutConfig.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    const cfg = loadLayoutConfig();

    // 固定游戏坐标系（从配置读取）
    this.designWidth = cfg.design.width;
    this.designHeight = cfg.design.height;

    // 当前屏幕实际尺寸（CSS 像素）
    this.screenWidth = 0;
    this.screenHeight = 0;

    // 游戏→屏幕：cover 模式（铺满屏幕，可能裁切上下或左右）
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;

    // 供业务层读取的游戏空间宽高
    this.width = this.designWidth;
    this.height = this.designHeight;
  }

  resize(screenWidth, screenHeight) {
    this.screenWidth = screenWidth;
    this.screenHeight = screenHeight;

    // cover：整局内容一起铺满，背景与 UI 对齐，不再左右留黑边
    this.scale = Math.max(screenWidth / this.designWidth, screenHeight / this.designHeight);
    this.offsetX = (screenWidth - this.designWidth * this.scale) / 2;
    this.offsetY = (screenHeight - this.designHeight * this.scale) / 2;

    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = screenWidth * dpr;
    this.canvas.height = screenHeight * dpr;
    this.canvas.style.width = `${screenWidth}px`;
    this.canvas.style.height = `${screenHeight}px`;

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
   * 顾客进/离场用：设计坐标里要走出「当前屏幕可见区」多少像素。
   * cover 裁切左右时，可见左缘在 -offsetX/scale。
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

  /** 屏幕指针事件 → 设计坐标（游戏里的 x/y） */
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
