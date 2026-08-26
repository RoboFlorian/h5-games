// 玩法场景（原 PlaySceneA + PlaySceneBase + drawSplitBackground）
import { MaterialArea } from '../systems/MaterialArea.js';
import { CraftBoard } from '../systems/CraftBoard.js';
import { loadLayoutConfig } from '../config/LayoutConfig.js';
import { loadImage, getCachedImage } from '../resources/AssetCache.js';


// 上下分屏背景：上图 → 顾客层 → 下图

/**
 * @param {import('./Renderer.js').Renderer} renderer
 * @param {HTMLImageElement|null} bgUp
 * @param {HTMLImageElement|null} bgDown
 * @param {{
 *   customers?: { draw: Function, drawMarkers: Function } | null,
 *   hideCustomers?: boolean,
 *   showCustomerMarkers?: boolean,
 *   layer?: 'all' | 'up' | 'down',
 * }} [options]
 */
function drawSplitBackground(renderer, bgUp, bgDown, options = {}) {
  const W = renderer.designWidth;
  const H = renderer.designHeight;
  const layer = options.layer || 'all';
  const upOk = bgUp && bgUp.complete && bgUp.naturalWidth > 0;
  const downOk = bgDown && bgDown.complete && bgDown.naturalWidth > 0;

  let upH = H * 0.4;
  let downY = upH;
  let downH = H - upH;
  if (upOk && downOk) {
    const total = bgUp.naturalHeight + bgDown.naturalHeight;
    upH = H * (bgUp.naturalHeight / total);
    downY = upH;
    downH = H - upH;
  }

  if (layer === 'all' || layer === 'up') {
    if (upOk) renderer.drawImage(bgUp, 0, 0, W, upH);
    else if (!downOk && layer === 'up') return;
  }

  if (layer === 'all') {
    if (!options.hideCustomers && options.customers) {
      options.customers.draw(renderer);
    }
    if (options.showCustomerMarkers && options.customers) {
      options.customers.drawMarkers(renderer);
    }
  }

  if (layer === 'all' || layer === 'down') {
    if (downOk) renderer.drawImage(bgDown, 0, downY, W, downH);
  }
}


class PlaySceneBase {
  constructor(game, mode) {
    this.game = game;
    this.id = mode;
    this.bgUpImage = null;
    this.bgDownImage = null;
    this._bgUpUrl = null;
    this._bgDownUrl = null;
  }

  _setBackgrounds(upUrl, downUrl) {
    this._bgUpUrl = upUrl;
    this._bgDownUrl = downUrl;
    this.bgUpImage = getCachedImage(upUrl);
    this.bgDownImage = getCachedImage(downUrl);
  }

  applyBackgroundFromConfig(cfg, defaults = {}) {
    const up = cfg?.assets?.backgroundUp || defaults.up || './assets/ui/bgup.png';
    const down = cfg?.assets?.backgroundDown || defaults.down || './assets/ui/bgdown.png';
    this._setBackgrounds(up, down);
  }

  ensureBackgroundAssets() {
    if (this._bgUpUrl) {
      loadImage(this._bgUpUrl).then((img) => { this.bgUpImage = img; });
    }
    if (this._bgDownUrl) {
      loadImage(this._bgDownUrl).then((img) => { this.bgDownImage = img; });
    }
  }

  drawBackground(renderer, options = {}) {
    drawSplitBackground(renderer, this.bgUpImage, this.bgDownImage, options);
  }

  /** 子类可覆盖：返回 true 表示本帧需要重绘（如长按进度环） */
  tickGameplay() {
    return false;
  }
}


const LONG_PRESS_MS = 3000;
/** 拖成品：较小阈值，稍动即视为拖动 */
const DRAG_SLOP = 10;
/** 长按补货：允许手指自然抖动，轻微滑动不取消 */
const LONG_PRESS_MOVE_SLOP = 36;

export class PlayScene extends PlaySceneBase {
  constructor(game) {
    super(game, 'A');

    const layout = game.layoutA || game.layout || loadLayoutConfig('A');
    this.applyBackgroundFromConfig(layout, {
      down: './assets/ui/bgdown.png',
    });

    const redraw = () => this.game.requestDraw();
    this.materialArea = new MaterialArea(game.config?.hasLevel3Drink !== false, redraw);
    this.craftBoard = new CraftBoard(redraw);

    /** @type {null | { type: 'pending', side: string, startX: number, startY: number, x: number, y: number, moved: boolean, pointerId: number }} */
    this.drag = null;
    /** @type {Map<number, { positionId: string, startAt: number, x: number, y: number }>} */
    this.longPresses = new Map();
    /** @type {'L'|'R'|null} 当前自动选中的合成侧（仅高亮提示） */
    this.selectedCraftSide = null;
  }

  get isDragging() {
    return !!(this.drag && this.drag.moved);
  }

  reloadFromConfig(cfg) {
    this.materialArea.reloadFromConfig(cfg);
    this.craftBoard.reloadFromConfig(cfg);
    this.applyBackgroundFromConfig(cfg, {
      down: './assets/ui/bgdown.png',
    });
  }

  ensureAssets() {
    this.ensureBackgroundAssets();
    this.materialArea._loadMaterialImages();
    this.materialArea._loadPreviewImage();
    this.craftBoard._loadImages();
    this.craftBoard._loadDeliverPreview();
    this.craftBoard._loadCraftResultPreview();
  }

  get hasActiveLongPress() {
    return this.longPresses.size > 0;
  }

  resetPlay() {
    this._clearLongPresses();
    this.drag = null;
    this.selectedCraftSide = null;
    this.craftBoard.resetPlay();
    this.materialArea.resetPlay();
  }

  takeDeliverMatching(drinkId) {
    return this.craftBoard.takeDeliverMatching(drinkId);
  }

  /** 按左右占用情况自动刷新当前合成侧高亮 */
  _syncAutoSide() {
    this.selectedCraftSide = this.craftBoard.pickAutoFillSide();
  }

  /** 由 Game 主循环驱动长按：满 3 秒且仍按住时立刻补满；提前松手则进度清零 */
  tickGameplay(now = performance.now()) {
    if (!this.longPresses.size) return false;
    let changed = false;
    for (const [pointerId, lp] of [...this.longPresses.entries()]) {
      if (now - lp.startAt >= LONG_PRESS_MS) {
        this.materialArea.restoreUses(lp.positionId);
        this.longPresses.delete(pointerId);
        changed = true;
      }
    }
    return changed || this.longPresses.size > 0;
  }

  drawGameplay(renderer, options = {}) {
    const tool = options.editTool || null;
    this._syncAutoSide();
    this.craftBoard.draw(renderer, {
      hideGameplay: false,
      showMarkers: tool === 'craft' || tool === 'deliver',
      markerKinds: tool === 'craft' ? ['craft'] : (tool === 'deliver' ? ['deliver'] : []),
      showCraftPads: !tool,
      selectedCraftSide: tool ? null : this.selectedCraftSide,
    });
    this.materialArea.draw(renderer, {
      hideGameplay: tool === 'material',
    });
    this._drawLongPressRing(renderer);
    this.craftBoard.drawOverlay(renderer);
  }

  _drawLongPressRing(renderer) {
    if (!this.longPresses.size) return;
    const ctx = renderer.ctx;
    const now = performance.now();
    for (const lp of this.longPresses.values()) {
      const slot = this.materialArea.getSlot(lp.positionId);
      const pos = this.materialArea.getPosition(lp.positionId);
      if (!slot || !pos) continue;
      const t = Math.min(1, (now - lp.startAt) / LONG_PRESS_MS);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#7dcea0';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 22, -Math.PI / 2, -Math.PI / 2 + t * Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  _clearLongPresses() {
    this.longPresses.clear();
  }

  _endLongPress(pointerId) {
    const lp = this.longPresses.get(pointerId);
    if (!lp) return null;
    this.longPresses.delete(pointerId);
    return lp;
  }

  onPointerDown(pos, redraw, pointerId = 0) {
    this._syncAutoSide();

    // 优先拖成品（合成完成后）
    const hitPending = this.craftBoard.pickPendingResult(pos.x, pos.y);
    if (hitPending && !this.drag) {
      this.drag = {
        type: 'pending',
        side: hitPending.side,
        startX: pos.x,
        startY: pos.y,
        x: pos.x,
        y: pos.y,
        moved: false,
        pointerId,
      };
      return { handled: true, delivered: false };
    }

    // 点击制作区已放入的原料：合成前可撤回并归还次数
    const hitCraftMat = this.craftBoard.pickOccupiedCraftSlot(pos.x, pos.y);
    if (hitCraftMat) {
      const r = this.craftBoard.withdrawCraftMaterial(hitCraftMat.index, redraw);
      if (r.ok) {
        if (r.positionId) {
          this.materialArea.restoreUse(r.positionId);
        } else if (r.materialId) {
          this.materialArea.restoreUseByMaterialId(r.materialId);
        }
      }
      this._syncAutoSide();
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }

    // 点原料：自动填入空闲合成侧（优先左；左忙则右；半成品侧优先凑齐）
    const hitMat = this.materialArea.pickMaterial(pos.x, pos.y);
    if (hitMat) {
      if (hitMat.uses > 0) {
        if (this.materialArea.canUse(hitMat.positionId)) {
          const r = this.craftBoard.fillMaterialAuto(
            hitMat.materialId,
            redraw,
            hitMat.positionId
          );
          if (r.ok && r.consumed) {
            this.materialArea.consumeUse(hitMat.positionId);
          }
          this._syncAutoSide();
        }
        if (redraw) redraw();
        return { handled: true, delivered: false };
      }

      // 用尽：长按 3 秒恢复（支持多指同时按多个原料）
      if (!this.longPresses.has(pointerId)) {
        this.longPresses.set(pointerId, {
          positionId: hitMat.positionId,
          startAt: performance.now(),
          x: pos.x,
          y: pos.y,
        });
      }
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }

    this.materialArea.selectedPositionId = null;
    this.materialArea.selectedMaterialId = null;
    if (redraw) redraw();
    return { handled: true, delivered: false };
  }

  onPointerMove(pos, redraw, pointerId = 0) {
    const lp = this.longPresses.get(pointerId);
    if (lp) {
      const dx = pos.x - lp.x;
      const dy = pos.y - lp.y;
      if (dx * dx + dy * dy > LONG_PRESS_MOVE_SLOP * LONG_PRESS_MOVE_SLOP) {
        this.longPresses.delete(pointerId);
        if (redraw) redraw();
      }
    }

    if (this.drag?.type === 'pending' && this.drag.pointerId === pointerId) {
      const dx = pos.x - this.drag.startX;
      const dy = pos.y - this.drag.startY;
      if (!this.drag.moved && dx * dx + dy * dy > DRAG_SLOP * DRAG_SLOP) {
        this.drag.moved = true;
      }
      if (this.drag.moved) {
        this.drag.x = pos.x;
        this.drag.y = pos.y;
        const p = this.craftBoard.pendingBySide[this.drag.side];
        if (p) {
          p.x = pos.x;
          p.y = pos.y;
        }
        if (redraw) redraw();
        return true;
      }
    }
    return false;
  }

  onPointerUp(pos, redraw, pointerId = 0) {
    const endedLongPress = this._endLongPress(pointerId);
    if (endedLongPress) {
      const elapsed = performance.now() - endedLongPress.startAt;
      if (elapsed >= LONG_PRESS_MS) {
        this.materialArea.restoreUses(endedLongPress.positionId);
      }
      if (!this.drag || this.drag.pointerId !== pointerId) {
        if (redraw) redraw();
        return { handled: true, delivered: false };
      }
    }

    if (!this.drag || this.drag.pointerId !== pointerId) {
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }

    const drag = this.drag;
    this.drag = null;

    if (!drag.moved) {
      if (drag.type === 'pending') {
        this.craftBoard.resetPendingHome(drag.side);
      }
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }

    if (drag.type === 'pending') {
      if (drag.moved) {
        const pending = this.craftBoard.pendingBySide[drag.side];
        const drinkId = pending?.drink?.id || pending?.drink?.drinkId;

        if (drinkId) {
          const customer = this.game.customers.pickWaitingCustomerAt(pos.x, pos.y, drinkId);
          if (customer) {
            this.craftBoard.clearPending(drag.side);
            this.game.customers.tryFulfillCustomer(customer, drinkId);
            if (redraw) redraw();
            return { handled: true, delivered: true };
          }
        }

        const slot = this.craftBoard.pickDeliverSlotForDrop(pos.x, pos.y);
        if (slot) {
          const placed = this.craftBoard.trySendPendingToDeliver(redraw, slot.index, drag.side);
          if (redraw) redraw();
          return { handled: true, delivered: !!(placed && placed.target === 'deliver') };
        }

        if (this.craftBoard.isInDeliverZone(pos.x, pos.y)) {
          this.craftBoard.showToast('交付区已满', redraw);
        }
      }
      this.craftBoard.resetPendingHome(drag.side);
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }

    return { handled: true, delivered: false };
  }
}
