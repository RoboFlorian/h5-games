// 编辑器布局（工具栏、点位列表、运行时同步）
import { loadLayoutConfig } from '../config/LayoutConfig.js';

export function getEditorTools() {
  return [
    { key: 'customer', label: '顾客区', on: '#c8f' },
  ];
}

export function isToolAllowed(_mode, _tool) {
  return true;
}

/** 打开编辑器时用内存中的布局，避免与 JSON / localStorage 脱节 */
export function getActiveLayout(game) {
  return game.layoutA || loadLayoutConfig();
}

export function cloneLayout(config) {
  return JSON.parse(JSON.stringify(config || {}));
}

export function reloadGameFromEditorConfig(game, config) {
  game.layout = config;
  game.layoutA = config;
  game.playSceneA.reloadFromConfig(config);
  game.customers.reloadFromConfig(config);
}

export function getStationDefaultScale(editor, fallbackKey) {
  const config = editor.config;
  if (fallbackKey === 'customer') return config?.customers?.itemScale ?? 1;
  return 1;
}

export function findCustomerPosition(config, idOrIndex) {
  const list = config?.customers?.positions;
  if (!list) return null;
  if (typeof idOrIndex === 'number') return list[idOrIndex] || null;
  return list.find(p => p.id === idOrIndex) || null;
}

export function syncCustomerDisplay(game, cfgPos) {
  const live = game.customers.getSlot(cfgPos.id);
  if (!live) return;
  live.x = cfgPos.x ?? 0;
  live.y = cfgPos.y ?? 0;
  live.itemScale = cfgPos.itemScale;
}

export function getPointScale(editor, p, fallbackKey) {
  if (p && p.itemScale != null) return p.itemScale;
  return getStationDefaultScale(editor, fallbackKey);
}

export function setPointScale(p, value, sync) {
  if (!p) return;
  p.itemScale = Math.max(0.1, Math.min(5, value));
  if (sync) sync(p);
}
