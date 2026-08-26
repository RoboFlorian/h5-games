// 编辑器叠加层绘制：工具栏、选中框、点位预览
import {
  loadLayoutConfig,
  saveLayoutConfig,
  resetLayoutConfig,
  exportLayoutConfig,
} from '../config/LayoutConfig.js';
import {
  cloneLayout,
  getActiveLayout,
  isToolAllowed,
  reloadGameFromEditorConfig,
  getEditorTools,
} from './layout.js';

export const HANDLE_SIZE = 14;
export const HANDLE_HALF = HANDLE_SIZE / 2;

/** @param {import('./Editor.js').Editor} editor */
export function drawEditorOverlay(editor, renderer) {
  if (!editor.active || !editor.config) return;
  drawToolbar(editor, renderer);
  if (editor.editTool === 'material') drawMaterialItems(editor, renderer);
  if (editor.editTool === 'craft' || editor.editTool === 'deliver') {
    drawStationSelection(editor, renderer);
  }
  if (editor.editTool === 'customer') drawCustomerSelection(editor, renderer);
}

function drawMaterialItems(editor, renderer) {
  const layer = editor.game.materialArea;
  const selectedId = editor.selected && editor.selected.type === 'item'
    ? editor.selected.positionId
    : null;

  for (const pos of layer.positions) {
    const cfgPos = editor._findMaterialPosition(pos.id);
    const cx = cfgPos?.x ?? pos.x;
    const cy = cfgPos?.y ?? pos.y;
    const isSel = selectedId === pos.id;

    renderer.ctx.save();
    renderer.ctx.strokeStyle = isSel ? '#0ff' : 'rgba(255,255,255,0.45)';
    renderer.ctx.fillStyle = isSel ? 'rgba(0,255,255,0.25)' : 'rgba(255,255,255,0.12)';
    renderer.ctx.lineWidth = isSel ? 2 : 1;
    renderer.ctx.beginPath();
    renderer.ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    renderer.ctx.fill();
    renderer.ctx.stroke();
    renderer.ctx.font = '9px sans-serif';
    renderer.ctx.fillStyle = isSel ? '#0ff' : 'rgba(255,255,255,0.65)';
    renderer.ctx.textAlign = 'center';
    renderer.ctx.fillText(pos.id, cx, cy - 14);
    renderer.ctx.restore();
  }

  if (selectedId) {
    const pos = layer.getPosition(selectedId) || editor._findMaterialPosition(selectedId);
    const item = layer.getPositionScreen(pos);
    if (item && item.img) {
      renderer.drawImage(item.img, item.x, item.y, item.w, item.h);
      drawSelectionBox(editor, renderer, item, selectedId, editor._findMaterialPosition(selectedId), 'material');
    }
  }
}

function drawStationSelection(editor, renderer) {
  if (!editor.selected || editor.selected.type !== 'station') return;
  const p = editor._findStation(editor.selected.kind, editor.selected.index);
  if (!p) return;

  if (editor.selected.kind === 'deliver') {
    const item = editor.game.craftBoard.getDeliverPreviewScreen(p);
    if (item && item.img) {
      drawSelectionBox(editor, renderer, item, p.id, p, 'station');
      return;
    }
  }

  if (editor.selected.kind === 'craft' && p.id === 'craftResult') {
    const item = editor.game.craftBoard.getCraftResultPreviewScreen(p);
    if (item && item.img) {
      drawSelectionBox(editor, renderer, item, p.id, p, 'station');
      return;
    }
  }

  // craftL*/craftR*：用原料罐预览，缩放手柄才会跟着变大变小
  if (editor.selected.kind === 'craft') {
    const item = editor.game.craftBoard.getCraftIngredientPreviewScreen?.(p);
    if (item && item.img) {
      drawSelectionBox(editor, renderer, item, p.id, p, 'station');
      return;
    }
  }

  const scale = editor._getPointScale(p, 'station');
  const r = Math.max(16, 40 * (scale / 0.25));
  renderer.ctx.save();
  renderer.ctx.strokeStyle = editor.selected.kind === 'deliver' ? '#fa0' : '#0ff';
  renderer.ctx.lineWidth = 2;
  renderer.ctx.setLineDash([4, 2]);
  renderer.ctx.strokeRect(p.x - r, p.y - r, r * 2, r * 2);
  renderer.ctx.setLineDash([]);
  renderer.ctx.beginPath();
  renderer.ctx.arc(p.x + r, p.y + r, HANDLE_HALF, 0, Math.PI * 2);
  renderer.ctx.fillStyle = renderer.ctx.strokeStyle;
  renderer.ctx.fill();
  renderer.ctx.font = '9px sans-serif';
  renderer.ctx.textAlign = 'center';
  renderer.ctx.fillText(`${p.id} ${Math.round(p.x)},${Math.round(p.y)} s=${scale.toFixed(2)}`, p.x, p.y - r - 8);
  renderer.ctx.restore();
}

function drawCustomerSelection(editor, renderer) {
  if (!editor.selected || editor.selected.type !== 'customer') return;
  const p = editor._findCustomerPosition(editor.selected.index);
  if (!p) return;
  const item = editor.game.customers.getPreviewScreen(p);
  if (item && item.img) {
    drawSelectionBox(editor, renderer, item, p.id, p, 'customer');
    return;
  }
  const scale = editor._getPointScale(p, 'customer');
  const r = 20;
  renderer.ctx.save();
  renderer.ctx.strokeStyle = '#c8f';
  renderer.ctx.lineWidth = 2;
  renderer.ctx.setLineDash([4, 2]);
  renderer.ctx.strokeRect(p.x - r, p.y - r, r * 2, r * 2);
  renderer.ctx.setLineDash([]);
  renderer.ctx.beginPath();
  renderer.ctx.arc(p.x + r, p.y + r, HANDLE_HALF, 0, Math.PI * 2);
  renderer.ctx.fillStyle = '#c8f';
  renderer.ctx.fill();
  renderer.ctx.font = '9px sans-serif';
  renderer.ctx.textAlign = 'center';
  renderer.ctx.fillText(`${p.id} ${Math.round(p.x)},${Math.round(p.y)} s=${scale.toFixed(2)}`, p.x, p.y - r - 8);
  renderer.ctx.restore();
}

function drawSelectionBox(editor, renderer, item, id, cfgPos, kind) {
  renderer.ctx.save();
  renderer.ctx.strokeStyle = '#0ff';
  renderer.ctx.lineWidth = 2;
  renderer.ctx.setLineDash([4, 2]);
  renderer.ctx.strokeRect(item.x, item.y, item.w, item.h);
  renderer.ctx.setLineDash([]);
  renderer.ctx.fillStyle = '#0ff';
  renderer.ctx.strokeStyle = '#000';
  renderer.ctx.lineWidth = 1.5;
  renderer.ctx.beginPath();
  renderer.ctx.arc(item.x + item.w, item.y + item.h, HANDLE_HALF, 0, Math.PI * 2);
  renderer.ctx.fill();
  renderer.ctx.stroke();
  renderer.ctx.font = '9px sans-serif';
  renderer.ctx.fillStyle = '#0ff';
  renderer.ctx.textAlign = 'center';
  const scale = editor._getPointScale(cfgPos, kind).toFixed(2);
  renderer.ctx.fillText(
    `${id} ${Math.round(cfgPos?.x ?? 0)},${Math.round(cfgPos?.y ?? 0)} s=${scale}`,
    item.x + item.w / 2,
    item.y - 8
  );
  renderer.ctx.restore();
}

function drawToolbar(editor, renderer) {
  editor.buttons = [];
  const pad = 6;
  const btnH = 26;
  const startX = 6;
  const startY = 6;
  const ctx = renderer.ctx;

  const drawBtn = (x, y, w, h, text, color, action, active = false) => {
    editor.buttons.push({ x, y, w, h, action });
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = color;
    ctx.lineWidth = active ? 2 : 1.5;
    ctx.strokeRect(x, y, w, h);
    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + w / 2, y + h / 2);
  };

  let cx = startX;
  const tools = getEditorTools();
  for (const t of tools) {
    const active = editor.editTool === t.key;
    drawBtn(cx, startY, 60, btnH, t.label, active ? t.on : 'rgba(255,255,255,0.7)', () => editor._setTool(t.key), active);
    cx += 60 + pad;
  }

  const demoY = startY + btnH + pad;
  drawBtn(startX, demoY, 72, btnH, '正常流程', '#8f8', () => {
    editor.game.customers.playDemo('normal');
  });
  drawBtn(startX + 72 + pad, demoY, 72, btnH, '生气流程', '#f88', () => {
    editor.game.customers.playDemo('angry');
  });

  // 保存 / 导出 / 重置 / 退出：编辑中始终可用（不必先点选某个点位）
  const opY = demoY + btnH + pad;
  const ops = [
    {
      text: '保存',
      action: () => {
        editor.config.mode = 'A';
        saveLayoutConfig(editor.config);
        editor.game.layoutA = editor.config;
        editor.game.layout = editor.config;
        editor.toggle();
      },
    },
    {
      text: '导出',
      action: () => {
        editor.config.mode = 'A';
        saveLayoutConfig(editor.config);
        editor.game.layoutA = editor.config;
        editor.game.layout = editor.config;
        exportLayoutConfig(editor.config);
      },
    },
    {
      text: '重置',
      action: () => {
        resetLayoutConfig();
        editor.config = cloneLayout(loadLayoutConfig());
        reloadGameFromEditorConfig(editor.game, editor.config);
        editor.game.customers.clearAll();
        editor.selected = null;
        editor._notifySelection();
        editor._redraw();
      },
    },
    { text: '退出', action: () => { editor.toggle(); } },
  ];
  cx = startX;
  for (const d of ops) {
    drawBtn(cx, opY, 50, btnH, d.text, '#ff0', d.action);
    cx += 50 + pad;
  }
}
