// 配方图鉴 UI：展示可合成配方列表（始终跟 GameConfig 当前配方走）
import {
  MATERIALS,
  getItem,
  getCraftableRecipes,
  isDrinkEnabled,
  DRINKS,
  formatRecipeIngredientNames,
  BASE_INGREDIENTS,
} from '../config/GameConfig.js';
import { itemUrl, loadImage, getCachedImage } from './AssetCache.js';

function recipeSortKey(recipe) {
  const ings = recipe?.ingredients || [];
  const addons = ings.filter((id) => !BASE_INGREDIENTS.has(id)).length;
  return addons * 100 + ings.length;
}

export class RecipeBook {
  constructor(onChange) {
    this.onChange = onChange;
    this.open = false;
    this.images = {};
    this.scrollY = 0;
    this._maxScroll = 0;
    this._dragging = false;
    this._dragLastY = 0;
    this._dragMoved = false;
    this._panel = { x: 16, y: 56, w: 358, h: 760 };
    this._listRect = null;
    this._closeRect = null;
    this._bound = false;
    this._imagesRequested = false;
  }

  toggle() {
    this.open = !this.open;
    if (this.open) {
      this.scrollY = 0;
      this.ensureImages();
    } else {
      this._dragging = false;
    }
    if (this.onChange) this.onChange();
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this._dragging = false;
    if (this.onChange) this.onChange();
  }

  _imageItems() {
    return [
      ...MATERIALS,
      ...DRINKS.filter(d => isDrinkEnabled(d.id)),
    ];
  }

  /** 首次打开图鉴时再加载（与玩法共用 AssetCache） */
  ensureImages() {
    if (this._imagesRequested) {
      this._syncFromCache();
      return;
    }
    this._imagesRequested = true;
    for (const item of this._imageItems()) {
      if (!item.sprite) continue;
      const url = itemUrl(item.sprite);
      this.images[item.id] = getCachedImage(url);
      loadImage(url).then((img) => {
        this.images[item.id] = img;
      });
    }
  }

  _syncFromCache() {
    for (const item of this._imageItems()) {
      if (!item.sprite) continue;
      const url = itemUrl(item.sprite);
      const img = getCachedImage(url);
      if (img) this.images[item.id] = img;
    }
  }

  _loadImages() {
    this.ensureImages();
  }

  /** 绑定滚轮 / 拖拽滑动（设计坐标由 screenToDesign 转换） */
  bindInput(canvas, screenToDesign) {
    if (this._bound) return;
    this._bound = true;

    const getPos = (e) => screenToDesign(e);

    canvas.addEventListener('wheel', (e) => {
      if (!this.open) return;
      const pos = getPos(e);
      if (!pos || !this._listRect || !this._inRect(pos.x, pos.y, this._listRect)) return;
      e.preventDefault();
      this._scrollBy(e.deltaY * 0.6);
    }, { passive: false });

    const onDown = (e) => {
      if (!this.open) return;
      if (e.type === 'mousedown' && e.button !== 0) return;
      const pos = getPos(e);
      if (!pos) return;
      if (this._closeRect && this._inRect(pos.x, pos.y, this._closeRect)) return;
      if (!this._listRect || !this._inRect(pos.x, pos.y, this._listRect)) return;
      this._dragging = true;
      this._dragMoved = false;
      this._dragLastY = pos.y;
      e.preventDefault();
    };

    const onMove = (e) => {
      if (!this.open || !this._dragging) return;
      const pos = getPos(e);
      if (!pos) return;
      const dy = this._dragLastY - pos.y;
      if (Math.abs(dy) > 1) this._dragMoved = true;
      this._dragLastY = pos.y;
      this._scrollBy(dy);
      e.preventDefault();
    };

    const onUp = () => {
      this._dragging = false;
    };

    canvas.addEventListener('mousedown', onDown);
    canvas.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    canvas.addEventListener('touchstart', onDown, { passive: false });
    canvas.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onUp);
    window.addEventListener('touchcancel', onUp);
  }

  _scrollBy(dy) {
    const next = Math.max(0, Math.min(this._maxScroll, this.scrollY + dy));
    if (next === this.scrollY) return;
    this.scrollY = next;
    this._requestRedraw();
  }

  _requestRedraw() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      if (this.onChange) this.onChange();
    });
  }

  /** @returns {'help'|'close'|'panel'|null} */
  hitTest(x, y, helpBtnRect) {
    if (helpBtnRect && this._inRect(x, y, helpBtnRect)) return 'help';
    if (!this.open) return null;
    if (this._closeRect && this._inRect(x, y, this._closeRect)) return 'close';
    if (this._inRect(x, y, this._panel)) {
      if (this._dragMoved) return 'panel';
      return 'panel';
    }
    return 'close';
  }

  _inRect(x, y, r) {
    return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  draw(renderer) {
    if (!this.open) return;
    const ctx = renderer.ctx;
    const W = renderer.designWidth;
    const H = renderer.designHeight;
    const recipes = getCraftableRecipes()
      .slice()
      .sort((a, b) => recipeSortKey(a) - recipeSortKey(b));
    const p = this._panel;

    const headerH = 52;
    const listPad = 10;
    const rowH = 118;
    const drawScaleMat = 0.15;
    const drawScaleDrink = 0.22;
    const listTop = p.y + headerH;
    const listBottom = p.y + p.h - 14;
    const listH = listBottom - listTop;
    const contentH = recipes.length * rowH + 8;
    this._maxScroll = Math.max(0, contentH - listH);
    this.scrollY = Math.max(0, Math.min(this._maxScroll, this.scrollY));
    this._listRect = { x: p.x + 8, y: listTop, w: p.w - 16, h: listH };

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = 'rgba(32, 24, 18, 0.97)';
    ctx.strokeStyle = '#e8c47a';
    ctx.lineWidth = 2.5;
    this._roundRect(ctx, p.x, p.y, p.w, p.h, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffe7a8';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('合成配方', p.x + p.w / 2, p.y + headerH / 2);

    const cx = p.x + p.w - 30;
    const cy = p.y + headerH / 2;
    this._closeRect = { x: cx - 16, y: cy - 16, w: 32, h: 32 };
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.arc(cx, cy, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 6, cy - 6);
    ctx.lineTo(cx + 6, cy + 6);
    ctx.moveTo(cx + 6, cy - 6);
    ctx.lineTo(cx - 6, cy + 6);
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.rect(this._listRect.x, this._listRect.y, this._listRect.w, this._listRect.h);
    ctx.clip();

    let y = listTop - this.scrollY + 4;
    for (const recipe of recipes) {
      const rowBottom = y + rowH;
      if (rowBottom < listTop - 4 || y > listBottom + 4) {
        y += rowH;
        continue;
      }

      const ings = recipe.ingredients || [];
      const result = getItem(recipe.result);
      const nameR = result?.name || recipe.name;
      const formula = formatRecipeIngredientNames(recipe);

      const cardY = y;
      const cardH = rowH - 8;
      const cardX = p.x + listPad;
      const cardW = p.w - listPad * 2;
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      this._roundRect(ctx, cardX, cardY, cardW, cardH, 12);
      ctx.fill();

      // 左侧成品
      const drinkX = cardX + 44;
      const drinkY = cardY + cardH * 0.48;
      this._drawItem(ctx, recipe.result, drinkX, drinkY, drawScaleMat, drawScaleDrink);

      // 右侧：名称 + 配方文字 + 原料小图标
      const textLeft = cardX + 88;
      ctx.fillStyle = '#ffe7a8';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(nameR, textLeft, cardY + 22);

      ctx.fillStyle = 'rgba(245,230,200,0.92)';
      ctx.font = '12px sans-serif';
      let formulaLine = formula || '';
      const maxFormulaW = cardW - 100;
      if (ctx.measureText(formulaLine).width > maxFormulaW) {
        while (formulaLine.length > 1 && ctx.measureText(`${formulaLine}…`).width > maxFormulaW) {
          formulaLine = formulaLine.slice(0, -1);
        }
        formulaLine = `${formulaLine}…`;
      }
      ctx.fillText(formulaLine, textLeft, cardY + 46);

      const iconY = cardY + cardH - 28;
      const iconAreaRight = cardX + cardW - 14;
      const n = Math.max(1, ings.length);
      const iconGap = Math.min(52, (iconAreaRight - textLeft) / n);
      for (let i = 0; i < ings.length; i++) {
        const id = ings[i];
        const ix = textLeft + 18 + iconGap * i;
        this._drawItem(ctx, id, ix, iconY, drawScaleMat, drawScaleDrink);
        if (i < ings.length - 1) {
          ctx.fillStyle = '#ffd54a';
          ctx.font = 'bold 14px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('+', ix + iconGap / 2, iconY);
        }
      }

      y += rowH;
    }
    ctx.restore();

    if (this._maxScroll > 0) {
      const trackX = p.x + p.w - 10;
      const trackY = listTop + 4;
      const trackH = listH - 8;
      const thumbH = Math.max(28, trackH * (listH / contentH));
      const thumbY = trackY + (trackH - thumbH) * (this.scrollY / this._maxScroll);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      this._roundRect(ctx, trackX, trackY, 4, trackH, 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 213, 74, 0.75)';
      this._roundRect(ctx, trackX, thumbY, 4, thumbH, 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawLabel(ctx, text, cx, y, maxW, color, font) {
    ctx.fillStyle = color;
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let label = text || '';
    if (ctx.measureText(label).width > maxW) {
      while (label.length > 1 && ctx.measureText(`${label}…`).width > maxW) {
        label = label.slice(0, -1);
      }
      label = `${label}…`;
    }
    ctx.fillText(label, cx, y);
  }

  _drawItem(ctx, id, cx, cy, scaleMat, scaleDrink) {
    const img = this.images[id];
    const item = getItem(id);
    if (!img || !img.complete || img.naturalWidth <= 0) {
      ctx.fillStyle = 'rgba(255,213,74,0.25)';
      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    const scale = item?.kind === 'drink' ? scaleDrink : scaleMat;
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  }

  _roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
}
