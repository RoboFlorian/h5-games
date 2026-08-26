// 编辑器布局（原 EditorLayoutStrategy + EditorLayout）

// 编辑器：布局策略（工具栏、点位列表、运行时同步）
import { loadLayoutConfig } from '../config/LayoutConfig.js';

export function getEditorTools() {
  return [
    { key: 'material', label: '原料区', on: '#0f8' },
    { key: 'craft', label: '制作区', on: '#0ff' },
    { key: 'deliver', label: '交付区', on: '#fa0' },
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
  game.materialArea.reloadFromConfig(config);
  game.craftA.reloadFromConfig(config);
  game.craftA.resetPlay();
  game.customers.reloadFromConfig(config);
}

export function findStationList(editor, kind) {
  const config = editor.config;
  if (kind === 'deliver') return config?.stations?.deliver || [];
  return config?.stations?.craft || [];
}

export function getStationDefaultScale(editor, fallbackKey) {
  const config = editor.config;
  if (fallbackKey === 'station') {
    return config?.stations?.itemScale ?? 1;
  }
  if (fallbackKey === 'customer') return config?.customers?.itemScale ?? 1;
  return config?.materialItem?.itemScale ?? 1;
}

// 编辑器：从布局配置找点位，并同步到运行时显示对象

export function findCustomerPosition(config, idOrIndex) {
  const list = config?.customers?.positions;
  if (!list) return null;
  if (typeof idOrIndex === 'number') return list[idOrIndex] || null;
  return list.find(p => p.id === idOrIndex) || null;
}

export function findMaterialPosition(config, positionId) {
  const list = config?.materialItem?.positions;
  if (!list) return null;
  return list.find(p => p.id === positionId) || null;
}

export function findStation(editor, kind, idOrIndex) {
  const list = findStationList(editor, kind);
  if (!list.length) return null;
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

export function syncMaterialDisplay(game, cfgPos) {
  const live = game.materialArea.getPosition(cfgPos.id);
  if (!live) return;
  live.x = cfgPos.x ?? 0;
  live.y = cfgPos.y ?? 0;
  live.itemScale = cfgPos.itemScale;
}

export function syncStationDisplay(editor, kind, cfgPos) {
  const list = kind === 'deliver'
    ? editor.game.craftBoard.deliverSlots
    : editor.game.craftBoard.craftSlots;
  const live = list?.find(p => p.id === cfgPos.id);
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
