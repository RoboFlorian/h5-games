// 布局编辑器：拖拽点位、保存与导出
import {
  saveLayoutConfig,
} from '../config/LayoutConfig.js';
import { drawEditorOverlay } from './EditorDraw.js';
import {
  findCustomerPosition,
  findMaterialPosition,
  findStation,
  syncCustomerDisplay,
  syncMaterialDisplay,
  syncStationDisplay,
  getPointScale,
  setPointScale,
} from './EditorLayout.js';
import {
  cloneLayout,
  getActiveLayout,
  isToolAllowed,
  reloadGameFromEditorConfig,
} from './EditorLayoutStrategy.js';

export class Editor {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.config = null;

    // null | 'material' | 'craft' | 'deliver' | 'customer'
    this.editTool = null;

    // { type: 'item', positionId } | { type: 'station', kind, index, id } | { type: 'customer', index, id }
    this.selected = null;

    this.dragging = false;
    this.dragStart = { x: 0, y: 0 };
    this.dragStartValues = null;

    this.buttons = [];
    this._lastTouchAt = 0;

    this.onSelectionChange = null;
    this.onConfigChange = null;

    this._bindEvents();
  }

  _bindEvents() {
    const canvas = this.game.renderer.canvas;
    canvas.addEventListener('touchstart', (e) => this._onStart(e), { passive: false });
    canvas.addEventListener('touchmove',  (e) => this._onMove(e),  { passive: false });
    canvas.addEventListener('touchend',   (e) => this._onEnd(e));
    canvas.addEventListener('mousedown',  (e) => this._onStart(e));
    canvas.addEventListener('mousemove',  (e) => this._onMove(e));
    canvas.addEventListener('mouseup',    (e) => this._onEnd(e));
    canvas.addEventListener('mouseleave', (e) => this._onEnd(e));
    canvas.addEventListener('wheel',      (e) => this._onWheel(e), { passive: false });
    window.addEventListener('keydown', (e) => this._onKey(e));
  }

  _screenToDesign(e) {
    return this.game.renderer.screenToDesign(e);
  }

  _shouldIgnoreMouse(e) {
    if (e.type === 'touchstart') {
      this._lastTouchAt = Date.now();
      return false;
    }
    if (e.type === 'mousedown' && this._lastTouchAt && (Date.now() - this._lastTouchAt) < 700) {
      return true;
    }
    return false;
  }

  _onStart(e) {
    if (!this.active) return;
    if (this._shouldIgnoreMouse(e)) return;
    const pos = this._screenToDesign(e);
    if (!pos) return;

    const btn = this._hitButton(pos.x, pos.y);
    if (btn) {
      e.preventDefault();
      btn.action();
      return;
    }

    if (!this.editTool) return;

    const picked = this._pickAt(pos.x, pos.y);
    if (picked) {
      this.selected = picked;
      this.dragging = true;
      this.dragStart = pos;
      this.dragStartValues = this._captureSelectedValues();
    } else {
      this.selected = null;
      this.dragging = false;
      this.dragStartValues = null;
    }
    this._notifySelection();
    this._persist();
    this._redraw();
    e.preventDefault();
  }

  _pickAt(px, py) {
    if (this.editTool === 'material') {
      const pos = this.game.materialArea.pickPosition(
        px,
        py,
        this.selected && this.selected.type === 'item' ? this.selected.positionId : null
      );
      if (!pos) return null;
      return { type: 'item', positionId: pos.id };
    }
    if (this.editTool === 'craft' || this.editTool === 'deliver') {
      const hit = this.game.craftBoard.pickStationPoint(px, py, this.editTool);
      if (!hit) return null;
      return { type: 'station', kind: hit.kind, index: hit.index, id: hit.id };
    }
    if (this.editTool === 'customer') {
      const hit = this.game.customers.pickSlot(px, py);
      if (!hit) return null;
      return { type: 'customer', index: hit.index, id: hit.id };
    }
    return null;
  }

  _findCustomerPosition(idOrIndex) {
    return findCustomerPosition(this.config, idOrIndex);
  }

  _syncCustomerDisplay(cfgPos) {
    syncCustomerDisplay(this.game, cfgPos);
  }

  _findMaterialPosition(positionId) {
    return findMaterialPosition(this.config, positionId);
  }

  _findStation(kind, idOrIndex) {
    return findStation(this, kind, idOrIndex);
  }

  _syncMaterialDisplay(cfgPos) {
    syncMaterialDisplay(this.game, cfgPos);
  }

  _syncStationDisplay(kind, cfgPos) {
    syncStationDisplay(this, kind, cfgPos);
  }

  _getPointScale(p, fallbackKey) {
    return getPointScale(this, p, fallbackKey);
  }

  _setPointScale(p, value, sync) {
    setPointScale(p, value, sync);
  }

  _captureSelectedValues() {
    if (!this.selected) return null;
    const s = this.selected;
    if (s.type === 'item') {
      const p = this._findMaterialPosition(s.positionId);
      if (!p) return null;
      return { x: p.x ?? 0, y: p.y ?? 0, itemScale: this._getPointScale(p, 'material') };
    }
    if (s.type === 'station') {
      const p = this._findStation(s.kind, s.index);
      if (!p) return null;
      return { x: p.x ?? 0, y: p.y ?? 0, itemScale: this._getPointScale(p, 'station') };
    }
    if (s.type === 'customer') {
      const p = this._findCustomerPosition(s.index);
      if (!p) return null;
      return { x: p.x ?? 0, y: p.y ?? 0, itemScale: this._getPointScale(p, 'customer') };
    }
    return null;
  }

  _applyDrag(dx, dy, shiftKey) {
    const s = this.selected;
    const sv = this.dragStartValues;
    if (!s || !sv) return;

    if (s.type === 'item') {
      const p = this._findMaterialPosition(s.positionId);
      if (!p) return;
      if (shiftKey) {
        this._setPointScale(p, sv.itemScale + (dx + dy) / 200, (x) => this._syncMaterialDisplay(x));
      } else {
        p.x = Math.round(sv.x + dx);
        p.y = Math.round(sv.y + dy);
        this._syncMaterialDisplay(p);
      }
      return;
    }

    if (s.type === 'station') {
      const p = this._findStation(s.kind, s.index);
      if (!p) return;
      if (shiftKey) {
        this._setPointScale(p, sv.itemScale + (dx + dy) / 200, (x) => this._syncStationDisplay(s.kind, x));
      } else {
        p.x = Math.round(sv.x + dx);
        p.y = Math.round(sv.y + dy);
        this._syncStationDisplay(s.kind, p);
      }
      return;
    }

    if (s.type === 'customer') {
      const p = this._findCustomerPosition(s.index);
      if (!p) return;
      if (shiftKey) {
        this._setPointScale(p, sv.itemScale + (dx + dy) / 200, (x) => this._syncCustomerDisplay(x));
      } else {
        p.x = Math.round(sv.x + dx);
        p.y = Math.round(sv.y + dy);
        this._syncCustomerDisplay(p);
      }
    }
  }

  _onMove(e) {
    if (!this.active || !this.editTool || !this.dragging || !this.selected || !this.dragStartValues) return;
    const pos = this._screenToDesign(e);
    if (!pos) return;
    this._applyDrag(pos.x - this.dragStart.x, pos.y - this.dragStart.y, e.shiftKey);
    this._persist();
    this._notifyConfig();
    this._redraw();
    e.preventDefault();
  }

  _onEnd() {
    if (!this.active) return;
    this.dragging = false;
    this.dragStartValues = null;
  }

  _onWheel(e) {
    if (!this.active || !this.editTool || !this.selected) return;
    if (!this._screenToDesign(e)) return;
    e.preventDefault();

    const dir = (e.deltaY > 0) ? -1 : 1;
    const step = e.shiftKey ? 0.05 : 0.02;
    const s = this.selected;

    if (s.type === 'item') {
      const p = this._findMaterialPosition(s.positionId);
      if (!p) return;
      this._setPointScale(p, this._getPointScale(p, 'material') + dir * step, (x) => this._syncMaterialDisplay(x));
    } else if (s.type === 'station') {
      const p = this._findStation(s.kind, s.index);
      if (!p) return;
      this._setPointScale(p, this._getPointScale(p, 'station') + dir * step, (x) => this._syncStationDisplay(s.kind, x));
    } else if (s.type === 'customer') {
      const p = this._findCustomerPosition(s.index);
      if (!p) return;
      this._setPointScale(p, this._getPointScale(p, 'customer') + dir * step, (x) => this._syncCustomerDisplay(x));
    }

    this._persist();
    this._notifySelection();
    this._notifyConfig();
    this._redraw();
  }

  _isTypingTarget(e) {
    const t = e.target;
    if (!t || !t.tagName) return false;
    const tag = t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return !!t.isContentEditable;
  }

  _onKey(e) {
    if (!this.active || !this.editTool || !this.selected) return;
    if (this._isTypingTarget(e)) return;
    const step = e.shiftKey ? 10 : 1;
    let dx = 0, dy = 0;
    let handled = true;
    switch (e.key) {
      case 'ArrowLeft':  dx = -step; break;
      case 'ArrowRight': dx = +step; break;
      case 'ArrowUp':    dy = -step; break;
      case 'ArrowDown':  dy = +step; break;
      default: handled = false;
    }
    if (!handled) return;
    e.preventDefault();

    const s = this.selected;
    if (s.type === 'item') {
      const p = this._findMaterialPosition(s.positionId);
      if (!p) return;
      if (e.shiftKey) {
        this._setPointScale(
          p,
          this._getPointScale(p, 'material') + (e.key === 'ArrowUp' || e.key === 'ArrowRight' ? step * 0.02 : -step * 0.02),
          (x) => this._syncMaterialDisplay(x)
        );
      } else {
        p.x = Math.round((p.x ?? 0) + dx);
        p.y = Math.round((p.y ?? 0) + dy);
        this._syncMaterialDisplay(p);
      }
    } else if (s.type === 'station') {
      const p = this._findStation(s.kind, s.index);
      if (!p) return;
      if (e.shiftKey) {
        this._setPointScale(
          p,
          this._getPointScale(p, 'station') + (e.key === 'ArrowUp' || e.key === 'ArrowRight' ? step * 0.02 : -step * 0.02),
          (x) => this._syncStationDisplay(s.kind, x)
        );
      } else {
        p.x = Math.round((p.x ?? 0) + dx);
        p.y = Math.round((p.y ?? 0) + dy);
        this._syncStationDisplay(s.kind, p);
      }
    }

    this._persist();
    this._notifySelection();
    this._notifyConfig();
    this._redraw();
  }

  _hitButton(px, py) {
    for (const btn of this.buttons) {
      if (px >= btn.x && px <= btn.x + btn.w && py >= btn.y && py <= btn.y + btn.h) {
        return btn;
      }
    }
    return null;
  }

  _persist() {
    if (this.config) {
      this.config.mode = 'A';
      saveLayoutConfig(this.config);
      this.game.layoutA = this.config;
      this.game.layout = this.config;
    }
  }

  _notifySelection() {
    if (this.onSelectionChange) this.onSelectionChange(this._getSelectedSnapshot());
  }

  _notifyConfig() {
    if (this.onConfigChange) this.onConfigChange();
  }

  _getSelectedSnapshot() {
    if (!this.selected) return null;
    const s = this.selected;
    if (s.type === 'item') {
      const p = this._findMaterialPosition(s.positionId);
      if (!p) return null;
      return {
        type: 'item',
        label: `放置点 ${p.id}`,
        positionId: p.id,
        fields: [
          { key: 'x', label: 'x', value: Math.round(p.x ?? 0), step: 1 },
          { key: 'y', label: 'y', value: Math.round(p.y ?? 0), step: 1 },
          { key: 'itemScale', label: 'scale', value: this._getPointScale(p, 'material'), min: 0.1, max: 5, step: 0.02 },
        ]
      };
    }
    if (s.type === 'station') {
      const p = this._findStation(s.kind, s.index);
      if (!p) return null;
      const title = s.kind === 'deliver'
        ? '交付点'
        : (p.id === 'craftResult'
          ? '成品位'
          : (String(p.id).startsWith('craftL')
            ? '左合成位'
            : (String(p.id).startsWith('craftR') ? '右合成位' : '合成点')));
      return {
        type: 'station',
        label: `${title} ${p.id}`,
        fields: [
          { key: 'x', label: 'x', value: Math.round(p.x ?? 0), step: 1 },
          { key: 'y', label: 'y', value: Math.round(p.y ?? 0), step: 1 },
          { key: 'itemScale', label: 'scale', value: this._getPointScale(p, 'station'), min: 0.1, max: 5, step: 0.02 },
        ]
      };
    }
    if (s.type === 'customer') {
      const p = this._findCustomerPosition(s.index);
      if (!p) return null;
      return {
        type: 'customer',
        label: `顾客位 ${p.id}`,
        fields: [
          { key: 'x', label: 'x', value: Math.round(p.x ?? 0), step: 1 },
          { key: 'y', label: 'y', value: Math.round(p.y ?? 0), step: 1 },
          { key: 'itemScale', label: 'scale', value: this._getPointScale(p, 'customer'), min: 0.1, max: 5, step: 0.02 },
        ]
      };
    }
    return null;
  }

  setSelectedField(fieldKey, rawValue) {
    if (!this.selected) return;
    const s = this.selected;
    let value;
    if (typeof rawValue === 'string') {
      value = (rawValue === '') ? rawValue : (isNaN(parseFloat(rawValue)) ? rawValue : parseFloat(rawValue));
    } else {
      value = rawValue;
    }

    if (s.type === 'item') {
      const p = this._findMaterialPosition(s.positionId);
      if (!p) return;
      if (fieldKey === 'itemScale') {
        this._setPointScale(p, value, (x) => this._syncMaterialDisplay(x));
      } else {
        p[fieldKey] = (fieldKey === 'x' || fieldKey === 'y') && typeof value === 'number' ? Math.round(value) : value;
        this._syncMaterialDisplay(p);
      }
    } else if (s.type === 'station') {
      const p = this._findStation(s.kind, s.index);
      if (!p) return;
      if (fieldKey === 'itemScale') {
        this._setPointScale(p, value, (x) => this._syncStationDisplay(s.kind, x));
      } else {
        p[fieldKey] = (fieldKey === 'x' || fieldKey === 'y') && typeof value === 'number' ? Math.round(value) : value;
        this._syncStationDisplay(s.kind, p);
      }
    } else if (s.type === 'customer') {
      const p = this._findCustomerPosition(s.index);
      if (!p) return;
      if (fieldKey === 'itemScale') {
        this._setPointScale(p, value, (x) => this._syncCustomerDisplay(x));
      } else {
        p[fieldKey] = (fieldKey === 'x' || fieldKey === 'y') && typeof value === 'number' ? Math.round(value) : value;
        this._syncCustomerDisplay(p);
      }
    }

    this._persist();
    this._notifySelection();
    this._notifyConfig();
    this._redraw();
  }

  draw(renderer) {
    drawEditorOverlay(this, renderer);
  }

  _setTool(tool) {
    if (!isToolAllowed('A', tool)) tool = 'craft';
    this.editTool = (this.editTool === tool) ? null : tool;
    this.selected = null;
    this.dragging = false;
    this.dragStartValues = null;
    this._notifySelection();
    this._redraw();
  }

  toggle() {
    // 正式开局禁止打开编辑器（关闭仍允许，便于强制收起）
    if (!this.active && this.game && this.game.mode === 'play') return;

    this.active = !this.active;
    if (this.active) {
      this.config = cloneLayout(getActiveLayout(this.game));
      this.config.mode = 'A';
      reloadGameFromEditorConfig(this.game, this.config);
      this.editTool = null;
      this.selected = null;
    } else {
      this.config = null;
      this.editTool = null;
      this.selected = null;
      this.dragging = false;
      this.dragStartValues = null;
      this.buttons = [];
    }
    this._notifySelection();
    this._redraw();
  }

  _redraw() {
    this.game.requestDraw();
  }
}
