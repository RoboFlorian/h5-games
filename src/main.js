// 入口：创建 Game、加载布局并启动
import { Game } from './core/Game.js';
import { InspectorPanel } from './editor/InspectorPanel.js';
import { bindBrowserGuard } from './core/BrowserGuard.js';

document.addEventListener('DOMContentLoaded', async () => {
  const canvas = document.getElementById('gameCanvas');
  bindBrowserGuard(canvas);
  const game = new Game(canvas);

  // 以 layout-config-a/b.json 为准，避免各浏览器 localStorage 各用各的旧配置
  await game.applyLayoutFromFile();

  // Debug 面板：仅在编辑器激活时显示
  const panel = new InspectorPanel(game.editor);
  const origToggle = game.editor.toggle.bind(game.editor);
  game.editor.toggle = () => {
    origToggle();
    if (game.editor.active) {
      panel.render(game.editor._getSelectedSnapshot());
    } else {
      panel.hide();
    }
  };

  // 先显示菜单 + 加载进度，资源全部就绪后才可点开始
  game.start();
  void game.preloadBootAssets();
});
