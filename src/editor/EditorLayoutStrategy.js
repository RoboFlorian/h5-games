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
