// 拦截浏览器默认菜单/选中/手势，避免影响游戏（尤其长按补货）
const INSPECTOR = '#inspectorPanel';

function isInspectorTarget(target) {
  if (!target || !(target instanceof Element)) return false;
  return !!target.closest(INSPECTOR);
}

function isGameSurface(target, canvas) {
  if (!target || !(target instanceof Node)) return false;
  if (isInspectorTarget(target)) return false;
  return target === canvas || canvas.contains(target);
}

/**
 * 绑定一次：canvas 与 document 级拦截；Debug 面板内不拦。
 * @param {HTMLCanvasElement} canvas
 */
export function bindBrowserGuard(canvas) {
  if (!canvas || canvas._browserGuardBound) return;
  canvas._browserGuardBound = true;

  const blockIfGame = (e) => {
    if (isInspectorTarget(e.target)) return;
    if (isGameSurface(e.target, canvas)) {
      e.preventDefault();
    }
  };

  const blockCanvasTouch = (e) => {
    if (isInspectorTarget(e.target)) return;
    e.preventDefault();
  };

  // Android / 桌面：右键、长按菜单
  canvas.addEventListener('contextmenu', blockIfGame);
  document.addEventListener('contextmenu', blockIfGame);

  // 文字选中、拖拽
  canvas.addEventListener('selectstart', blockIfGame);
  document.addEventListener('selectstart', blockIfGame);
  canvas.addEventListener('dragstart', blockIfGame);
  document.addEventListener('dragstart', blockIfGame);

  // iOS：双指缩放
  const gestureOpts = { passive: false };
  document.addEventListener('gesturestart', blockIfGame, gestureOpts);
  document.addEventListener('gesturechange', blockIfGame, gestureOpts);
  document.addEventListener('gestureend', blockIfGame, gestureOpts);

  // iOS：长按 callout 关键 — 捕获阶段先 preventDefault，游戏逻辑仍可收到 touch
  const touchOpts = { passive: false, capture: true };
  canvas.addEventListener('touchstart', blockCanvasTouch, touchOpts);
  canvas.addEventListener('touchmove', blockCanvasTouch, touchOpts);
}
