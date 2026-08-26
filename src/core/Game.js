// 游戏总控：场景切换、回合、顾客与输入路由
import { Renderer } from './Renderer.js';
import { Editor } from '../editor/Editor.js';
import { loadLayoutConfig, hydrateLayoutFromFile } from '../config/LayoutConfig.js';
import { RecipeBook } from '../resources/RecipeBook.js';
import { CustomerManager, nextSpawnAfterLeave, nextSpawnAfterAttempt, randRange } from '../systems/customers.js';
import { StartMenuScene } from '../scenes/StartMenuScene.js';
import { SettlementScene } from '../scenes/SettlementScene.js';
import { PlayScene } from '../scenes/PlayScene.js';
import { onAssetsChanged } from '../resources/AssetCache.js';
import { preloadModeA, preloadAllGameAssets } from '../resources/AssetManifest.js';
import { bindPlayPointer } from './PlayInput.js';
import { drawGameFrame } from './GameDraw.js';
import { countOrderDemandFromCustomers } from '../systems/MaterialSpawnPolicy.js';

const ROUND_MS = 3 * 60 * 1000;

export class Game {
  constructor(canvas) {
    this.renderer = new Renderer(canvas);

    this.config = {
      hasLevel3Drink: true
    };

    this.layout = loadLayoutConfig();
    this.layoutA = this.layout;

    this.customers = new CustomerManager(() => this.requestDraw());
    this.customers.onOrderComplete = (ev) => this._onOrderComplete(ev);
    this.customers.onCustomerLeft = () => {
      if (this.isPlaying) this._scheduleSpawnAfterLeave(performance.now());
    };
    // 顾客动画交给主循环驱动，避免双 RAF 抢画导致走路卡顿
    this.customers.onNeedGameTick = () => this._ensureGameLoop();

    // 玩法场景（原模式 A）
    this.playSceneA = new PlayScene(this);
    this.craftMode = 'A';

    // 点单看原料桌；补货看场上订单缺什么
    this.customers.getMaterialStock = () => {
      return this.playSceneA.materialArea?.getStockCounts?.() || {};
    };
    this.customers.getDesignWidth = () => this.renderer.designWidth;
    this.customers.getOffscreenMarginX = () => this.renderer.getOffscreenMarginX();
    this.playSceneA.materialArea.getOrderDemand = () => {
      return countOrderDemandFromCustomers(this.customers.customers);
    };

    this.recipeBook = new RecipeBook(() => this.requestDraw());
    this._bookUnderlayCanvas = null;
    this._bookUnderlayOk = false;
    this._drawing = false;
    this._drawQueued = false;
    this._drawRaf = 0;
    this.editor = new Editor(this);
    this.startMenuScene = new StartMenuScene();
    this.settlementScene = new SettlementScene();
    this._lastTouchAt = 0;

    this.mode = 'menu'; // menu | play | test
    this.roundState = 'idle'; // idle | playing | ended（仅 play 模式）
    this.roundRemainMs = ROUND_MS;
    this.roundT0 = 0;
    this._pauseTotal = 0;
    this._pauseStarted = 0;
    this.stats = { success: 0, fail: 0 };
    this._spawnAt = 0;
    this._loopRaf = 0;
    this._craftPointerBound = false;
    this._playDirty = true;
    this._waitRedrawBucket = -1;
    this._timerRedrawSec = -1;
    /** 菜单预载完成前禁止开局 */
    this.assetsReady = false;
    this._preloadPromise = null;

    this.handleResize();
    this._bindVisibleViewport();
    this.recipeBook.bindInput(canvas, (e) => this._screenToDesign(e));
    this.customers.setSpawnLocked(true);

    // 资源就绪合并通知 → 每帧最多重绘一次
    this._unsubAssets = onAssetsChanged(() => this.requestDraw());
  }

  /**
   * 读取浏览器「真正看得见」的宽高（扣掉地址栏/底栏后的区域）。
   * @returns {{ w: number, h: number, left: number, top: number }}
   */
  _getVisibleViewport() {
    const vv = window.visualViewport;
    if (vv && vv.width > 0 && vv.height > 0) {
      return {
        w: Math.round(vv.width),
        h: Math.round(vv.height),
        left: vv.offsetLeft || 0,
        top: vv.offsetTop || 0,
      };
    }
    return {
      w: Math.round(window.innerWidth || 1),
      h: Math.round(window.innerHeight || 1),
      left: 0,
      top: 0,
    };
  }

  /** 监听可见区变化：旋转、地址栏显隐、visualViewport 滚动 */
  _bindVisibleViewport() {
    if (this._viewportBound) return;
    this._viewportBound = true;
    const onChange = () => this.handleResize();
    window.addEventListener('resize', onChange);
    window.addEventListener('orientationchange', onChange);
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', onChange);
      vv.addEventListener('scroll', onChange);
    }
  }

  /**
   * 标记需要重绘；同一帧内多次调用只真正画一次。
   * 回合进行中主循环每帧都会 draw，再排队 RAF 会造成同帧双绘卡顿。
   */
  requestDraw() {
    this._playDirty = true;
    if (this._loopRaf && this.isPlaying) return;
    if (this._drawQueued) return;
    this._drawQueued = true;
    this._drawRaf = requestAnimationFrame(() => {
      this._drawQueued = false;
      this._drawRaf = 0;
      this.draw();
    });
  }

  /**
   * 进菜单时完整预载资源；未完成前按钮不可点。
   * @returns {Promise<void>}
   */
  preloadBootAssets() {
    if (this._preloadPromise) return this._preloadPromise;

    const layoutA = this.layoutA || loadLayoutConfig();
    this.assetsReady = false;
    this.startMenuScene.setLoadProgress(0, 1, false);
    this.requestDraw();

    this._preloadPromise = preloadAllGameAssets({
      layout: layoutA,
      onProgress: (done, total) => {
        this.startMenuScene.setLoadProgress(done, total, false);
        this.requestDraw();
      },
    }).then(() => {
      this.playSceneA.ensureAssets();
      this.customers.ensureAssets();
      this.assetsReady = true;
      this.startMenuScene.setLoadProgress(
        this.startMenuScene.loadTotal || 1,
        this.startMenuScene.loadTotal || 1,
        true
      );
      this.requestDraw();
    }).catch((err) => {
      console.error('[Game.preloadBootAssets]', err);
      this.assetsReady = true;
      this.startMenuScene.setLoadProgress(1, 1, true);
      this.requestDraw();
    });

    return this._preloadPromise;
  }

  /** 确保本局资源已绑定（通常已在菜单预载完成） */
  ensureModeAssets() {
    const scene = this.playSceneA;
    scene.ensureBackgroundAssets();
    this.customers.ensureAssets();
    scene.ensureAssets();
    preloadModeA({
      bgUp: scene._bgUpUrl,
      bgDown: scene._bgDownUrl,
    });
  }

  /** 开局前若预载未完，等完再进 */
  async ensureAssetsReady() {
    if (this.assetsReady) return true;
    if (this._preloadPromise) {
      await this._preloadPromise;
      return this.assetsReady;
    }
    await this.preloadBootAssets();
    return this.assetsReady;
  }

  /** 当前玩法场景 */
  get playScene() {
    return this.playSceneA;
  }

  /** 编辑器兼容：当前制作板 */
  get craftBoard() {
    return this.playSceneA.craftBoard;
  }

  /** 编辑器兼容：原料区 */
  get materialArea() {
    return this.playSceneA.materialArea;
  }

  get craftA() {
    return this.playSceneA.craftBoard;
  }

  async applyLayoutFromFile() {
    const { layoutA } = await hydrateLayoutFromFile();
    this.layoutA = layoutA;
    this.layout = layoutA;
    this.playSceneA.reloadFromConfig(layoutA);
    this.customers.reloadFromConfig(this.layout);
    this.draw();
    return { layoutA };
  }

  /** 同步正在使用的布局引用 */
  _syncActiveLayout() {
    this.layout = this.layoutA || loadLayoutConfig();
  }

  handleResize() {
    const { w, h, left, top } = this._getVisibleViewport();
    const bs = getComputedStyle(document.body);
    const padL = parseFloat(bs.paddingLeft) || 0;
    const padR = parseFloat(bs.paddingRight) || 0;
    const padT = parseFloat(bs.paddingTop) || 0;
    const padB = parseFloat(bs.paddingBottom) || 0;
    const canvas = this.renderer.canvas;
    // 贴住 visualViewport，并再让出刘海/底部安全区
    canvas.style.position = 'fixed';
    canvas.style.left = `${left + padL}px`;
    canvas.style.top = `${top + padT}px`;
    canvas.style.right = 'auto';
    canvas.style.bottom = 'auto';
    this.renderer.resize(
      Math.max(1, w - padL - padR),
      Math.max(1, h - padT - padB)
    );
    this._bookUnderlayOk = false;
    this.draw();
  }

  get isPlaying() {
    return this.mode === 'play' && this.roundState === 'playing';
  }

  get isTestMode() {
    return this.mode === 'test';
  }

  get canUseEditor() {
    return this.mode === 'test';
  }

  enterMenu() {
    this.mode = 'menu';
    this.roundState = 'idle';
    this.customers.freezeAndClear();
    this._resetCraftPlay();
    this._forceCloseEditor();
    if (this.recipeBook?.open) this.recipeBook.close();
    this.startMenuScene.setLoadProgress(
      this.startMenuScene.loadTotal || (this.assetsReady ? 1 : 0),
      this.startMenuScene.loadTotal || 1,
      this.assetsReady
    );
    if (!this.assetsReady) this.preloadBootAssets();
    this.draw();
  }

  startRound() {
    if (!this.assetsReady) {
      void this.ensureAssetsReady().then(() => this.startRound());
      return;
    }
    try {
      this.craftMode = 'A';
      this._syncActiveLayout();
      this.ensureModeAssets();
      this.customers.reloadFromConfig(this.layout);
      this.mode = 'play';
      this.roundState = 'playing';
      this._forceCloseEditor();
      if (this.recipeBook?.open) this.recipeBook.close();
      this.roundT0 = performance.now();
      this._pauseTotal = 0;
      this._pauseStarted = 0;
      this.roundRemainMs = ROUND_MS;
      this.stats = { success: 0, fail: 0 };
      this._playDirty = true;
      this._timerRedrawSec = -1;
      this._resetCraftPlay();
      this.customers.setSpawnLocked(false);
      this.customers.clearAll();
      this._spawnAt = performance.now() + randRange(500, 1400);
    } catch (err) {
      console.error('[Game.startRound]', err);
      this.mode = 'play';
      this.roundState = 'playing';
      this.customers.setSpawnLocked(false);
      if (!this._spawnAt) this._spawnAt = performance.now() + 800;
    }
    this._ensureGameLoop();
    try {
      this.draw();
    } catch (err) {
      console.error('[Game.startRound.draw]', err);
    }
  }

  enterTestMode() {
    if (!this.assetsReady) {
      void this.ensureAssetsReady().then(() => this.enterTestMode());
      return;
    }
    this.craftMode = 'A';
    this._syncActiveLayout();
    this.ensureModeAssets();
    this.customers.reloadFromConfig(this.layout);
    this.mode = 'test';
    this.roundState = 'idle';
    this._resetCraftPlay();
    this.customers.freezeAndClear();
    this._ensureGameLoop();
    this.draw();
  }

  endRound() {
    if (this.mode !== 'play' || this.roundState === 'ended') return;
    this.roundState = 'ended';
    this.roundRemainMs = 0;
    this.customers.freezeAndClear();
    this._resetCraftPlay();
    this.draw();
  }

  _scheduleSpawnAfterLeave(now) {
    const at = nextSpawnAfterLeave(now, this.customers.getFreeSlotCount(), this._spawnAt);
    if (at != null) this._spawnAt = at;
  }

  _scheduleSpawnAfterAttempt(now, spawned) {
    this._spawnAt = nextSpawnAfterAttempt(now, {
      spawned,
      occupied: this.customers.getOccupiedCount(),
      free: this.customers.getFreeSlotCount(),
    });
  }

  _forceCloseEditor() {
    if (this.editor && this.editor.active) this.editor.toggle();
  }

  _resetCraftPlay() {
    this.playScene.resetPlay();
  }

  _onOrderComplete(ev) {
    if (!this.isPlaying) return;
    if (ev.success) this.stats.success += 1;
    else this.stats.fail += 1;
  }

  _ensureGameLoop() {
    if (this._loopRaf) return;
    const tick = (now) => {
      this._loopRaf = requestAnimationFrame(tick);
      this._tickRound(now);
    };
    this._loopRaf = requestAnimationFrame(tick);
  }

  _needsPlayRedraw(now) {
    const timerSec = Math.ceil(this.roundRemainMs / 1000);
    if (timerSec !== this._timerRedrawSec) {
      this._timerRedrawSec = timerSec;
      return true;
    }
    if (this.craftA?.combineVfx?.active) return true;
    if (this.playScene.craftBoard?.hasActiveToast?.()) return true;
    if (this.playScene.tickGameplay?.(now)) return true;
    if (this.playSceneA.drag || this.playSceneA.hasActiveLongPress) return true;
    for (const c of this.customers.customers) {
      if (c.phase === 'enter' || c.phase === 'leave' || c.phase === 'speak' || c.phase === 'success') return true;
    }
    if (this.customers.customers.some(c => c.phase === 'wait')) {
      const bucket = Math.floor(now / 500);
      if (bucket !== this._waitRedrawBucket) {
        this._waitRedrawBucket = bucket;
        return true;
      }
    }
    return this._playDirty;
  }

  _tickRound(now) {
    const playing = this.mode === 'play' && this.roundState === 'playing';
    const testing = this.mode === 'test';
    const hasCustomers = this.customers.customers.length > 0;
    const sceneAnim = this.playScene.tickGameplay?.(now) ?? false;

    // 先更新顾客位置，再画，保证本帧走动是连续的
    if (hasCustomers) {
      try {
        this.customers.tick(now);
      } catch (err) {
        console.error('[Game.customers.tick]', err);
      }
    }

    if (!playing) {
      // 测试 / 编辑演示：有人在走或场景动画（如长按环）也要重绘
      if (testing && (hasCustomers || sceneAnim)) {
        try { this.draw(); } catch (err) { console.error('[Game.draw]', err); }
      }
      return;
    }

    try {
      this.roundRemainMs = Math.max(0, ROUND_MS - (now - this.roundT0 - this._pauseTotal));
      if (this.roundRemainMs <= 0) {
        this.endRound();
        return;
      }

      if (now >= this._spawnAt) {
        const spawned = this.customers.trySpawnRandom();
        this._scheduleSpawnAfterAttempt(now, spawned);
      }

      this._tryMatchDeliveries();
    } catch (err) {
      console.error('[Game._tickRound]', err);
    }

    if (this._needsPlayRedraw(now)) {
      this._playDirty = false;
      try {
        this.draw();
      } catch (err) {
        console.error('[Game.draw]', err);
      }
    }
  }

  _tryMatchDeliveries() {
    if (!this.isPlaying) return;
    const waiting = this.customers.getWaitingCustomers();
    if (!waiting.length) return;

    let matched = true;
    while (matched) {
      matched = false;
      const stillWaiting = this.customers.getWaitingCustomers();
      for (const c of stillWaiting) {
        const items = c.order?.items || (c.order?.id ? [{ id: c.order.id, delivered: false }] : []);
        for (const item of items) {
          if (!item || item.delivered || !item.id) continue;
          const taken = this.playScene.takeDeliverMatching(item.id);
          if (!taken) continue;
          this.customers.tryFulfillCustomer(c, item.id);
          matched = true;
          break;
        }
        if (matched) break;
      }
    }
  }

  draw() {
    // 防止合成 / 补货 / 顾客多路 RAF 同步重入把主线程打爆
    if (this._drawing) return;
    this._drawing = true;
    try {
      drawGameFrame(this);
    } finally {
      this._drawing = false;
    }
  }

  _ensurePlayPointerBound() {
    bindPlayPointer(this);
  }

  _screenToDesign(e) {
    return this.renderer.screenToDesign(e);
  }

  start() {
    this.enterMenu();
  }
}
