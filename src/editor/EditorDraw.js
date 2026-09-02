// 编辑器叠加层绘制：工具栏、选中框、点位预览
import {
  loadLayoutConfig,
  saveLayoutConfig,
  resetLayoutConfig,
  exportLayoutConfig,
} from '../config/LayoutConfig.js';
import {
  cloneLayout,
  reloadGameFromEditorConfig,
  getEditorTools,
} from './layout.js';

export const HANDLE_SIZE = 14;
export const HANDLE_HALF = HANDLE_SIZE / 2;

/** @param {import('./Editor.js').Editor} editor */
export function drawEditorOverlay(editor, renderer) {
  if (!editor.active || !editor.config) return;
  if (editor.uiHidden) {
    editor.buttons = [];
    return;
  }
  drawToolbar(editor, renderer);
  if (editor.editTool === 'customer') drawCustomerSelection(editor, renderer);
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
    {
      text: '一键隐藏',
      w: 64,
      action: () => { editor.setUiHidden(true); },
    },
    { text: '退出', action: () => { editor.toggle(); } },
  ];
  cx = startX;
  for (const d of ops) {
    const w = d.w || 50;
    drawBtn(cx, opY, w, btnH, d.text, d.text === '一键隐藏' ? '#8cf' : '#ff0', d.action);
    cx += w + pad;
  }
}
