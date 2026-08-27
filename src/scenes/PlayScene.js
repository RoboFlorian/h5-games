// 玩法场景（原 PlaySceneA + PlaySceneBase + drawSplitBackground）
import { MaterialArea } from '../systems/MaterialArea.js';
import { CraftBoard, CRAFT_SIDES } from '../systems/CraftBoard.js';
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

  tickGameplay() {
    return false;
  }
}

const REFILL_MS = 3000;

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
    /** @type {Map<string, { startAt: number }>} 按格子 id 记录补货倒计时 */
    this.refills = new Map();
  }

  get isDragging() {
    return false;
  }

  get hasActiveLongPress() {
    return this.refills.size > 0;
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

  resetPlay() {
    this.refills.clear();
    this.craftBoard.resetPlay();
    this.materialArea.resetPlay();
  }

  /** 点击空罐启动补货；满 REFILL_MS 后补满，过程中不会被打断 */
  tickGameplay(now = performance.now()) {
    let needsRedraw = false;
    if (this.refills.size) {
      let changed = false;
      for (const [positionId, rf] of [...this.refills.entries()]) {
        if (now - rf.startAt >= REFILL_MS) {
          this.materialArea.restoreUses(positionId);
          this.refills.delete(positionId);
          changed = true;
        }
      }
      needsRedraw = changed || this.refills.size > 0;
    }
    if (this.materialArea.hasDepletedAwaitingRefill(this.refills)) {
      needsRedraw = true;
    }
    return needsRedraw;
  }

  takeDeliverMatching(drinkId) {
    return this.craftBoard.takeDeliverMatching(drinkId);
  }

  /** 点击顾客：优先用成品区待交付饮料，否则从交付区取 */
  drawGameplay(renderer, options = {}) {
    const tool = options.editTool || null;
    const now = performance.now();
    this.craftBoard.draw(renderer, {
      hideGameplay: false,
      showMarkers: tool === 'craft' || tool === 'deliver',
      markerKinds: tool === 'craft' ? ['craft'] : (tool === 'deliver' ? ['deliver'] : []),
    });
    this.materialArea.draw(renderer, {
      hideGameplay: tool === 'material',
      refills: this.refills,
      refillMs: REFILL_MS,
      now,
    });
    this.craftBoard.drawOverlay(renderer);
  }

  _startRefill(positionId) {
    if (this.refills.has(positionId)) return;
    this.refills.set(positionId, { startAt: performance.now() });
  }

  /** 点击顾客：优先用成品区待交付饮料，否则从交付区取 */
  _tryClickDeliverToCustomer(pos) {
    const customers = this.game.customers;

    for (const side of CRAFT_SIDES) {
      const pending = this.craftBoard.pendingBySide[side];
      const drinkId = pending?.drink?.id || pending?.drink?.drinkId;
      if (!drinkId) continue;
      const c = customers.pickWaitingCustomerAt(pos.x, pos.y, drinkId);
      if (c) {
        this.craftBoard.clearPending(side);
        customers.tryFulfillCustomer(c, drinkId);
        return true;
      }
    }

    const c = customers.pickWaitingCustomerAt(pos.x, pos.y);
    if (!c) return false;

    const items = c.order?.items || (c.order?.id ? [{ id: c.order.id, delivered: false }] : []);
    for (const item of items) {
      if (!item || item.delivered || !item.id) continue;
      const taken = this.craftBoard.takeDeliverMatching(item.id);
      if (taken) {
        customers.tryFulfillCustomer(c, item.id);
        return true;
      }
    }
    return false;
  }

  onPointerDown(pos, redraw, _pointerId = 0) {
    // 点击顾客 → 交付
    if (this._tryClickDeliverToCustomer(pos)) {
      if (redraw) redraw();
      return { handled: true, delivered: true };
    }

    // 点击成品 → 放入交付区（从左到右第一个空位）
    const hitPending = this.craftBoard.pickPendingResult(pos.x, pos.y);
    if (hitPending) {
      const placed = this.craftBoard.trySendPendingToDeliver(redraw, null, hitPending.side);
      if (redraw) redraw();
      return { handled: true, delivered: !!(placed && placed.target === 'deliver') };
    }

    // 点击制作区原料 → 撤回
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
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }

    // 点击原料罐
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
        }
      } else {
        // 用尽：点击启动补货（3 秒），进行中不会因其他操作中断
        this._startRefill(hitMat.positionId);
      }
      if (redraw) redraw();
      return { handled: true, delivered: false };
    }

    this.materialArea.selectedPositionId = null;
    this.materialArea.selectedMaterialId = null;
    if (redraw) redraw();
    return { handled: true, delivered: false };
  }

  onPointerMove() {
    return false;
  }

  onPointerUp() {
    return { handled: true, delivered: false };
  }
}
