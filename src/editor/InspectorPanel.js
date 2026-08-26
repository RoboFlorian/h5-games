// 编辑器调试面板：用 DOM 改选中点的数值
export class InspectorPanel {
  constructor(editor) {
    this.editor = editor;
    this.current = null;

    this.root = document.getElementById('inspectorPanel');
    if (!this.root) {
      this.root = document.createElement('div');
      this.root.id = 'inspectorPanel';
      document.body.appendChild(this.root);
    }

    this.hide();
    this._bindPanelEvents();

    this.editor.onSelectionChange = (snap) => this.render(snap);
    this.editor.onConfigChange = () => {
      if (this.current) this.render(this.editor._getSelectedSnapshot());
    };
  }

  _bindPanelEvents() {
    const stop = (e) => e.stopPropagation();
    this.root.addEventListener('keydown', stop);
    this.root.addEventListener('keyup', stop);
    this.root.addEventListener('keypress', stop);
    this.root.addEventListener('mousedown', stop);
    this.root.addEventListener('pointerdown', stop);
    this.root.addEventListener('wheel', stop, { passive: true });
  }

  show() { this.root.style.display = 'block'; }
  hide() {
    this.root.style.display = 'none';
    this.current = null;
  }

  _sameTarget(snapshot) {
    if (!this.current || !snapshot) return false;
    return this.current.type === snapshot.type && this.current.positionId === snapshot.positionId;
  }

  _isEditingField() {
    const el = document.activeElement;
    if (!el || !this.root.contains(el)) return false;
    return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
  }

  render(snapshot) {
    if (!snapshot) { this.hide(); return; }
    this.show();

    if (this._sameTarget(snapshot) && this.root.querySelector('.ins-body')) {
      this.current = snapshot;
      const active = this._isEditingField() ? document.activeElement : null;
      const header = this.root.querySelector('.ins-header');
      if (header) header.textContent = snapshot.label;
      for (const f of snapshot.fields) {
        const el = document.getElementById(`ins-${f.key}`);
        if (!el || el === active) continue;
        const val = this._displayValue(f);
        if (el.value !== String(val)) el.value = val;
      }
      return;
    }

    this.current = snapshot;
    this._rebuild(snapshot);
  }

  _rebuild(snapshot) {
    const html = [];
    html.push(`<div class="ins-header">${this._escape(snapshot.label)}</div>`);
    html.push(`<div class="ins-body">`);
    for (const f of snapshot.fields) {
      html.push(this._renderField(f));
    }
    html.push(`</div>`);
    this.root.innerHTML = html.join('');

    for (const f of snapshot.fields) {
      if (f.readonly) continue;
      const el = document.getElementById(`ins-${f.key}`);
      if (!el) continue;
      if (f.type === 'color') {
        el.addEventListener('change', (e) => {
          this.editor.setSelectedField(f.key, e.target.value);
        });
      } else {
        el.addEventListener('input', (e) => {
          const raw = e.target.value;
          if (raw === '' || raw === '-' || raw === '.' || raw === '-.') return;
          const v = parseFloat(raw);
          if (!isNaN(v)) this.editor.setSelectedField(f.key, v);
        });
        el.addEventListener('change', (e) => {
          const v = parseFloat(e.target.value);
          if (!isNaN(v)) this.editor.setSelectedField(f.key, v);
        });
      }
    }
  }

  _displayValue(f) {
    if (typeof f.value !== 'number') return this._escape(String(f.value ?? ''));
    if (f.step && f.step < 1) return f.value.toFixed(2);
    return String(Math.round(f.value));
  }

  _renderField(f) {
    const readonlyCls = f.readonly ? ' ins-readonly' : '';
    if (f.type === 'color') {
      return `
        <div class="ins-row">
          <label>${this._escape(f.label)}</label>
          <input type="color" id="ins-${f.key}" value="${this._colorStr(f.value)}" />
        </div>`;
    }
    const attrs = [];
    if (typeof f.min === 'number') attrs.push(`min="${f.min}"`);
    if (typeof f.max === 'number') attrs.push(`max="${f.max}"`);
    if (typeof f.step === 'number') attrs.push(`step="${f.step}"`);
    if (f.readonly) attrs.push('disabled');
    return `
      <div class="ins-row${readonlyCls}">
        <label>${this._escape(f.label)}</label>
        <input type="number" id="ins-${f.key}" value="${this._displayValue(f)}" ${attrs.join(' ')} />
      </div>`;
  }

  _colorStr(v) {
    if (!v) return '#808080';
    const m = /rgba?\(([^\)]+)\)/.exec(String(v));
    if (m) {
      const parts = m[1].split(',').map(s => s.trim());
      const r = Math.max(0, Math.min(255, parseInt(parts[0], 10) || 0));
      const g = Math.max(0, Math.min(255, parseInt(parts[1], 10) || 0));
      const b = Math.max(0, Math.min(255, parseInt(parts[2], 10) || 0));
      return '#' + [r, g, b].map(n => n.toString(16).padStart(2, '0')).join('');
    }
    if (/^#/.test(v)) return v;
    return '#808080';
  }

  _escape(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }
}
