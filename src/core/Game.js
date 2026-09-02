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
import { FAIL_CUP_VISUAL } from '../config/GameConfig.js';
import { getDifficultyTier } from '../systems/MaterialSpawnPolicy.js';

/** 开局生命（心） */
export const MAX_HP = 3;
/** 扣血边缘闪红时长 */
export const HURT_FLASH_MS = 520;
/** 心空后稍留闪红再进结算 */
const GAME_OVER_DELAY_MS = 480;

export class Game {
  constructor(canvas) {
    this.renderer = new Renderer(canvas);

    this.config = {};

    this.layout = loadLayoutConfig();
    this.layoutA = this.layout;

    this.customers = new CustomerManager(() => this.requestDraw());
    this.customers.onOrderComplete = (ev) => this._onOrderComplete(ev);
    this.customers.onCustomerLeft = () => {
      if (this.isPlaying) this._scheduleSpawnAfterLeave(performance.now());
    };
    // 顾客动画交给主循环驱动，避免双 RAF 抢画导致走路卡顿
    this.customers.onNeedGameTick = () => this._ensureGameLoop();

    // 玩法场景（托盘冲泡）
    this.playSceneA = new PlayScene(this);
    this.craftMode = 'A';

    this.customers.getMaterialStock = () => ({});
    this.customers.getDifficultyTier = () => {
      if (this.mode === 'play' && this.roundState === 'playing') {
        return getDifficultyTier(this.stats?.success || 0);
      }
      // 编辑器演示 / 测试：不限制订单池
      return 3;
    };
    this.customers.getDesignWidth = () => this.renderer.designWidth;
    this.customers.getOffscreenMarginX = () => this.renderer.getOffscreenMarginX();
    this.customers.getSelectedCupState = () => {
      const scene = this.playScene;
      const slot = scene?.workAreas?.selectedSlot ?? -1;
      if (slot < 0) return null;
      return scene.cupBrew?.cupState?.[slot] || null;
    };
    this.customers.getCupViewForSlot = (slotIndex) => {
      const scene = this.playScene;
      if (slotIndex == null || slotIndex < 0) {
        return { cupState: null, isFail: false };
      }
      const cupState = scene?.cupBrew?.cupState?.[slotIndex] || null;
      const visual = scene?.workAreas?.slotVisual?.[slotIndex];
      return {
        cupState,
        isFail: visual === 'fail' || visual === FAIL_CUP_VISUAL,
      };
    };
    this.playSceneA.cupBrew.onSlotBrewFail = (slotIndex, failed) => {
      this.customers.setBrewFailAtSlot(slotIndex, failed);
    };
    // 提交/移除后自动顺延目标：有客人且对应托盘有杯 → 切到快截止的那位；否则不选中
    this.playSceneA.workAreas.getPreferredSelectSlot = () => {
      const wa = this.playScene?.workAreas;
      if (!wa) return -1;
      return this.customers.getMostUrgentSelectableTraySlot((slot) => (
        !!wa.placedSlots[slot] && !wa.deliveringSlots[slot]
      ));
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
    this.roundT0 = 0;
    this._pauseTotal = 0;
    this._pauseStarted = 0;
    this.stats = { success: 0, fail: 0 };
    this.hp = MAX_HP;
    this._hurtFlashT0 = 0;
    this._pendingGameOverAt = 0;
    this._spawnAt = 0;
    this._loopRaf = 0;
    this._craftPointerBound = false;
    this._playDirty = true;
    this._waitRedrawBucket = -1;
    /** 菜单预载完成前禁止开局 */
    this.assetsReady = false;
    this._preloadPromise = null;

    this.handleResize();
    this._bindVisibleViewport();
    this._scheduleViewportSync();
    this.recipeBook.bindInput(canvas, (e) => this._screenToDesign(e));
    this.customers.setSpawnLocked(true);

    // 资源就绪合并通知 → 每帧最多重绘一次
    this._unsubAssets = onAssetsChanged(() => this.requestDraw());
  }

  /**
   * 是否处于「沉浸」显示：系统全屏 / 添加到主屏幕。
   * 普通浏览器页不算，需要按小视口给顶栏底栏让路。
   */
  _isImmersiveDisplay() {
    if (document.fullscreenElement || document.webkitFullscreenElement) return true;
    if (window.navigator.standalone) return true;
    try {
      if (window.matchMedia('(display-mode: standalone)').matches) return true;
      if (window.matchMedia('(display-mode: fullscreen)').matches) return true;
    } catch (_) { /* ignore */ }
    return false;
  }

  /** 读取 CSS env(safe-area-inset-*)，单位 CSS 像素 */
  _getSafeAreaInsets() {
    const root = getComputedStyle(document.documentElement);
    const read = (name) => {
      const v = parseFloat(root.getPropertyValue(name));
      return Number.isFinite(v) ? v : 0;
    };
    return {
      top: read('--sat'),
      right: read('--sar'),
      bottom: read('--sab'),
      left: read('--sal'),
    };
  }

  /** 用隐藏探针量 100svw×100svh（浏览器栏展开时的小视口） */
  _getSmallViewportSize() {
    const probe = document.getElementById('vvProbe');
    if (!probe) return null;
    const r = probe.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return null;
    return { w: Math.round(r.width), h: Math.round(r.height) };
  }

  /**
   * 读取浏览器「真正看得见」的宽高（扣掉地址栏/底栏后的区域）。
   * 非全屏时取 visualViewport / inner / svh 的较小值，避免 UI 被浏览器栏挡住。
   * @returns {{ w: number, h: number, left: number, top: number }}
   */
  _getVisibleViewport() {
    const iw = Math.round(window.innerWidth || 1);
    const ih = Math.round(window.innerHeight || 1);
    const doc = document.documentElement;
    const cw = Math.round(doc?.clientWidth || iw);
    const ch = Math.round(doc?.clientHeight || ih);

    let w = Math.min(iw, cw);
    let h = Math.min(ih, ch);
    let left = 0;
    let top = 0;

    const vv = window.visualViewport;
    if (vv && vv.width > 0 && vv.height > 0) {
      w = Math.min(w, Math.round(vv.width));
      h = Math.min(h, Math.round(vv.height));
      left = vv.offsetLeft || 0;
      top = vv.offsetTop || 0;
    }

    // 普通浏览器页：再与 svh 取较小值（部分机型退出全屏后 vv 仍偏大）
    if (!this._isImmersiveDisplay()) {
      const sv = this._getSmallViewportSize();
      if (sv) {
        w = Math.min(w, sv.w);
        h = Math.min(h, sv.h);
      }
    }

    return {
      w: Math.max(1, w),
      h: Math.max(1, h),
      left,
      top,
    };
  }

  /** 监听可见区变化：旋转、地址栏显隐、全屏进出、visualViewport 滚动 */
  _bindVisibleViewport() {
    if (this._viewportBound) return;
    this._viewportBound = true;
    const onChange = () => this._scheduleViewportSync();
    window.addEventListener('resize', onChange);
    window.addEventListener('orientationchange', onChange);
    window.addEventListener('pageshow', onChange);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') onChange();
    });
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', onChange);
      vv.addEventListener('scroll', onChange);
    }
  }

  /**
   * 浏览器顶/底栏动画未完成时尺寸会抖，连续同步几次。
   */
  _scheduleViewportSync() {
    this.handleResize();
    if (this._vpSyncTimers) {
      for (const t of this._vpSyncTimers) clearTimeout(t);
    }
    this._vpSyncTimers = [
      setTimeout(() => this.handleResize(), 50),
      setTimeout(() => this.handleResize(), 150),
      setTimeout(() => this.handleResize(), 400),
    ];
  }

  handleResize() {
    try {
      window.scrollTo(0, 0);
    } catch (_) { /* ignore */ }

    const { w, h, left, top } = this._getVisibleViewport();
    const inset = this._getSafeAreaInsets();
    const canvas = this.renderer.canvas;

    // 沉浸模式扣刘海/Home 条；普通浏览器页靠 visualViewport/svh 躲地址栏
    const immersive = this._isImmersiveDisplay();
    const padL = immersive ? inset.left : 0;
    const padR = immersive ? inset.right : 0;
    const padT = immersive ? inset.top : 0;
    // 非沉浸仍可能有手势条 inset，略留一点底边
    const bottomPad = immersive ? inset.bottom : Math.min(inset.bottom, 24);

    canvas.style.position = 'fixed';
    canvas.style.left = `${left + padL}px`;
    canvas.style.top = `${top + padT}px`;
    canvas.style.right = 'auto';
    canvas.style.bottom = 'auto';
    canvas.style.margin = '0';
    canvas.style.maxWidth = 'none';
    canvas.style.maxHeight = 'none';

    this.renderer.resize(
      Math.max(1, w - padL - padR),
      Math.max(1, h - padT - bottomPad)
    );
    this._bookUnderlayOk = false;
    this.draw();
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
    this._resetPlayScene();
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
      this.stats = { success: 0, fail: 0 };
      this.hp = MAX_HP;
      this._hurtFlashT0 = 0;
      this._pendingGameOverAt = 0;
      this._playDirty = true;
      this._resetPlayScene();
      this.customers.setSpawnLocked(false);
      this.customers.clearAll();
      this.playScene?.syncShelfForDifficulty?.(true);
      // 开局稍等一下再来第一位（略缩短，避免干等太久）
      this._spawnAt = performance.now() + randRange(500, 1000);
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
    this._resetPlayScene();
    this.customers.freezeAndClear();
    this._ensureGameLoop();
    this.draw();
  }

  endRound() {
    if (this.mode !== 'play' || this.roundState === 'ended') return;
    this.roundState = 'ended';
    this._pendingGameOverAt = 0;
    this.customers.freezeAndClear();
    this._resetPlayScene();
    this.draw();
  }

  _scheduleSpawnAfterLeave(now) {
    const tier = this.customers._resolveDifficultyTier();
    const at = nextSpawnAfterLeave(
      now,
      this.customers.getSpawnRoom(),
      this._spawnAt,
      tier,
    );
    if (at != null) this._spawnAt = at;
  }

  _scheduleSpawnAfterAttempt(now, spawned) {
    const tier = this.customers._resolveDifficultyTier();
    this._spawnAt = nextSpawnAfterAttempt(now, {
      spawned,
      occupied: this.customers.getOccupiedCount(),
      free: this.customers.getSpawnRoom(),
      tier,
    });
  }

  _forceCloseEditor() {
    if (this.editor && this.editor.active) this.editor.toggle();
  }

  _resetPlayScene() {
    this.playScene.resetPlay();
  }

  _onOrderComplete(ev) {
    if (!this.isPlaying) return;
    if (ev.success) {
      this.stats.success += 1;
      // 升档后重算托盘杯外观 + 货架原料
      this.playScene?.cupBrew?.resyncAllSlotVisuals?.();
      this.playScene?.syncShelfForDifficulty?.();
      return;
    }
    this.stats.fail += 1;
    this._loseHeart();
  }

  /** 订单失败扣 1 心；屏幕边缘闪红；心空则结束本局 */
  _loseHeart() {
    if (this.hp <= 0) return;
    this.hp = Math.max(0, this.hp - 1);
    this._hurtFlashT0 = performance.now();
    this._playDirty = true;
    if (this.hp <= 0 && !this._pendingGameOverAt) {
      this._pendingGameOverAt = performance.now() + GAME_OVER_DELAY_MS;
    }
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
    if (this._hurtFlashT0 && now - this._hurtFlashT0 < HURT_FLASH_MS) return true;
    if (this._pendingGameOverAt) return true;
    if (this.playScene.tickGameplay?.(now)) return true;
    for (const c of this.customers.customers) {
      if (
        c.phase === 'enter'
        || c.phase === 'leave'
        || c.phase === 'speak'
        || c.phase === 'success'
        || c.phase === 'wait' // 耐心条持续缩短，需要每帧重绘
      ) return true;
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
      if (this._pendingGameOverAt && now >= this._pendingGameOverAt) {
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

    // 一对一提交：顾客站位 ↔ 面前木托盘格；符合订单才飞交
    let matched = true;
    while (matched) {
      matched = false;
      const stillWaiting = this.customers.getWaitingCustomers();
      for (const c of stillWaiting) {
        const traySlot = c.slotIndex;
        if (traySlot == null || traySlot < 0 || traySlot > 2) continue;
        if (this.playScene.isSlotDelivering?.(traySlot)) continue;

        const drinkId = this.playScene.getTrayDrinkId(traySlot);
        if (!drinkId) continue;

        const items = c.order?.items || (c.order?.id ? [{ id: c.order.id, delivered: false }] : []);
        const active = items.find(item => item && !item.delivered);
        if (!active || active.id !== drinkId) continue;

        const body = this.customers.getCustomerBodyRect(c);
        if (!body) continue;

        const started = this.playScene.startDeliverFly({
          slotIndex: traySlot,
          drinkId,
          toX: body.cx,
          toY: body.y + body.h * 0.28,
          onComplete: () => {
            if (c.phase === 'wait') {
              this.customers.tryFulfillCustomer(c, drinkId);
            }
          },
        });
        if (!started) continue;

        matched = true;
        break;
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
