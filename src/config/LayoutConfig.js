// 布局配置：模式 A 存储与导出
const VERSION = 23;

const DESIGN = { width: 390, height: 844 };

/** 顾客区默认布局 */
export const CUSTOMERS_DEFAULT = {
  itemScale: 0.2,
  previewSprite: 'human1.png',
  positions: [
    { id: 'cs0', x: 80, y: 347, itemScale: 0.2 },
    { id: 'cs1', x: 200, y: 347, itemScale: 0.2 },
    { id: 'cs2', x: 320, y: 347, itemScale: 0.2 },
  ],
};

/** 旧 craft0/craft1 → 单组两槽 + 成品位（唯一迁移入口） */
export function normalizeCraftSlots(list) {
  const arr = (list || []).map(p => ({ ...p }));
  if (arr.some(s => s.id === 'craftL0')) {
    const l0 = arr.find(s => s.id === 'craftL0');
    const l1 = arr.find(s => s.id === 'craftL1');
    const result = arr.find(s => s.id === 'craftResult') || {
      id: 'craftResult', x: 195, y: 455, itemScale: 0.28,
    };
    const y = l0?.y ?? l1?.y ?? 455;
    const scale = l0?.itemScale ?? l1?.itemScale ?? 0.22;
    const cx = l0 && l1 ? (l0.x + l1.x) / 2 : 195;
    return [
      l0 || { id: 'craftL0', x: cx - 50, y, itemScale: scale },
      l1 || { id: 'craftL1', x: cx + 50, y, itemScale: scale },
      { ...result, id: 'craftResult' },
    ];
  }
  const c0 = arr.find(s => s.id === 'craft0');
  const c1 = arr.find(s => s.id === 'craft1');
  const result = arr.find(s => s.id === 'craftResult') || {
    id: 'craftResult', x: 195, y: 455, itemScale: 0.28,
  };
  const lx = c0?.x ?? 95;
  const ly = c0?.y ?? 455;
  const ls = c0?.itemScale ?? 0.22;
  return [
    { id: 'craftL0', x: lx - 50, y: ly, itemScale: ls },
    { id: 'craftL1', x: lx + 50, y: ly, itemScale: ls },
    { ...result, id: 'craftResult' },
  ];
}

function cloneCustomers() {
  return JSON.parse(JSON.stringify(CUSTOMERS_DEFAULT));
}

function ensureCustomers(cfg) {
  if (!cfg.customers || !Array.isArray(cfg.customers.positions)) {
    cfg.customers = cloneCustomers();
  }
  return cfg;
}

/** 默认布局 */
export const DEFAULTS_A = {
  _version: VERSION,
  mode: 'A',
  design: { ...DESIGN },
  assets: {
    backgroundUp: './assets/ui/bgup.png',
    backgroundDown: './assets/ui/bgdown.png',
  },
  materialItem: {
    sprite: 'pl_water.png',
    itemScale: 0.25,
    positions: [
      { id: 'mp0', x: 56, y: 575, itemScale: 0.25 },
      { id: 'mp1', x: 149, y: 575, itemScale: 0.25 },
      { id: 'mp2', x: 242, y: 575, itemScale: 0.25 },
      { id: 'mp3', x: 336, y: 575, itemScale: 0.25 },
      { id: 'mp4', x: 57, y: 666, itemScale: 0.25 },
      { id: 'mp5', x: 149, y: 666, itemScale: 0.25 },
      { id: 'mp6', x: 242, y: 666, itemScale: 0.25 },
      { id: 'mp7', x: 335, y: 666, itemScale: 0.25 },
      { id: 'mp8', x: 57, y: 760, itemScale: 0.25 },
      { id: 'mp9', x: 150, y: 760, itemScale: 0.25 },
      { id: 'mp10', x: 242, y: 760, itemScale: 0.25 },
      { id: 'mp11', x: 335, y: 760, itemScale: 0.25 },
    ],
  },
  customers: cloneCustomers(),
  stations: {
    itemScale: 0.22,
    deliverSprite: 'sp_tea.png',
    craftResultSprite: 'sp_tea.png',
    craft: [
      { id: 'craftL0', x: 145, y: 455, itemScale: 0.22 },
      { id: 'craftL1', x: 245, y: 455, itemScale: 0.22 },
      { id: 'craftResult', x: 195, y: 455, itemScale: 0.28 },
    ],
    deliver: [
      { id: 'deliver0', x: 40, y: 337, itemScale: 0.35 },
      { id: 'deliver1', x: 120, y: 337, itemScale: 0.35 },
      { id: 'deliver2', x: 200, y: 337, itemScale: 0.35 },
      { id: 'deliver3', x: 280, y: 337, itemScale: 0.35 },
      { id: 'deliver4', x: 360, y: 337, itemScale: 0.35 },
    ],
  },
};

const STORAGE_KEY_A = 'shawarma_layout_config_a';
const LEGACY_STORAGE_KEY = 'shawarma_layout_config';
const FILE_A = './layout-config-a.json';

function cloneDefaults() {
  return JSON.parse(JSON.stringify(DEFAULTS_A));
}

function isValidA(cfg) {
  return !!(cfg &&
    cfg.design &&
    cfg.materialItem &&
    Array.isArray(cfg.materialItem.positions) &&
    cfg.stations &&
    Array.isArray(cfg.stations.craft) &&
    Array.isArray(cfg.stations.deliver) &&
    cfg.customers &&
    Array.isArray(cfg.customers.positions));
}

export function normalizeLayoutA(cfg) {
  if (!cfg || !isValidA(cfg)) return cloneDefaults();
  const out = JSON.parse(JSON.stringify(cfg));
  out.mode = 'A';
  out._version = VERSION;
  delete out.modeB;
  if (!out.stations) out.stations = {};
  delete out.stations.holding;
  if (out.stations.craft) {
    out.stations.craft = normalizeCraftSlots(out.stations.craft);
  }
  return ensureCustomers(out);
}

export function loadLayoutConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_A);
    if (raw) {
      const saved = JSON.parse(raw);
      if (isValidA(saved)) return normalizeLayoutA(saved);
    }
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy) {
      const saved = JSON.parse(legacy);
      if (isValidA(saved)) return normalizeLayoutA(saved);
    }
  } catch (e) { /* ignore */ }
  return cloneDefaults();
}

/**
 * 启动时拉取 layout-config-a.json
 * @returns {Promise<{ layoutA: object }>}
 */
export async function hydrateLayoutFromFile() {
  const layoutA = await hydrateOne();
  return { layoutA };
}

async function hydrateOne() {
  try {
    const res = await fetch(FILE_A);
    if (!res.ok) {
      return loadLayoutConfig();
    }
    const fileCfg = await res.json();
    const normalized = normalizeLayoutA(fileCfg);
    if (!isValidA(normalized)) return loadLayoutConfig();
    saveLayoutConfig(normalized);
    return normalized;
  } catch (e) {
    return loadLayoutConfig();
  }
}

export function saveLayoutConfig(config) {
  localStorage.setItem(STORAGE_KEY_A, JSON.stringify(config));
}

export function resetLayoutConfig() {
  localStorage.removeItem(STORAGE_KEY_A);
}

export function exportLayoutConfig(config) {
  const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'layout-config-a.json';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
