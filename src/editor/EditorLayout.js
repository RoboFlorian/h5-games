// 编辑器：从布局配置找点位，并同步到运行时显示对象
import { findStationList, getStationDefaultScale } from './EditorLayoutStrategy.js';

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
