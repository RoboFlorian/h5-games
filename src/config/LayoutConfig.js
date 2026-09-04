// 布局配置：模式 A 存储与导出
const VERSION = 116;

/** 货架原料罐（与 tea / sugar 相同交互） */
export const SHELF_PROP_KEYS = [
  'teaProp',
  'sugarProp',
  'milkProp',
  'starsugarProp',
  'coffeeProp',
  'babooProp',
  'lemonProp',
  'screamProp',
];

/** 柜台咖啡设备（咖啡机；ccp1 / coffeecup 素材已移除） */
export const COUNTER_PROP_KEYS = [
  'coffeemachineProp',
];

const SHELF_PROP_SHADOW = { rxRatio: 0.42, ryRatio: 0.05, opacity: 0.22 };
const COUNTER_PROP_SHADOW = { rxRatio: 0.4, ryRatio: 0.06, opacity: 0.28 };

const DESIGN = { width: 390, height: 844 };

/** 顾客区默认布局（脚底落在新背景绿台近木梁处） */
export const CUSTOMERS_DEFAULT = {
  itemScale: 0.20,
  previewSprite: 'human1.png',
  positions: [
    { id: 'cs0', x: 80, y: 250, itemScale: 0.20 },
    { id: 'cs1', x: 200, y: 250, itemScale: 0.20 },
    { id: 'cs2', x: 320, y: 250, itemScale: 0.20 },
  ],
};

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
    backgroundUp: './assets/ui/bgup-1.png',
    backgroundDown: './assets/ui/bgdown-1.png',
  },
  customers: cloneCustomers(),
  woodProp: {
    sprite: './assets/item/wood_1.png',
    itemScale: 0.275,
    positions: [
      { id: 'woodL', x: 80, y: 280, itemScale: 0.275 },
      { id: 'woodC', x: 200, y: 280, itemScale: 0.275 },
      { id: 'woodR', x: 320, y: 280, itemScale: 0.275 },
    ],
  },
  /** 墙上黑板：默认隐藏（配方只在右上角 ? 图鉴里） */
  blackboardProp: {
    sprite: './assets/item/blackboard.png',
    visible: false,
    itemScale: 0.26,
    positions: [
      { id: 'blackboard0', x: 308, y: 310, itemScale: 0.26 },
    ],
  },
  waterProp: {
    sprite: './assets/item/water.png',
    itemScale: 0.55,
    // 柜台三件套（空杯/牛奶/水壶）统一不画程序阴影
    withShadow: false,
    shadow: { rxRatio: 0.34, ryRatio: 0.05, opacity: 0.28, offsetXRatio: -0.08 },
    positions: [
      { id: 'water0', x: 330, y: 395, itemScale: 0.55 },
    ],
  },
  /** 柜台空杯（透明杯 touming）：水壶左侧；拖到圆托盘放空杯 */
  bottleProp: {
    sprite: './assets/item/touming.png',
    visible: true,
    // 与水壶显示高度接近：228*0.55 ≈ 245*0.51
    itemScale: 0.51,
    withShadow: false,
    shadow: { rxRatio: 0.34, ryRatio: 0.05, opacity: 0.28, offsetXRatio: -0.08 },
    positions: [
      { id: 'bottle0', x: 55, y: 395, itemScale: 0.51 },
    ],
  },
  // 红工作区货架：2 行 × 4 列；上下行拉开，避免同列黏连
  teaProp: {
    sprite: './assets/item/tea.png',
    visible: true,
    itemScale: 0.44,
    shadow: { ...SHELF_PROP_SHADOW },
    positions: [
      { id: 'tea0', x: 52, y: 498, itemScale: 0.44 },
    ],
  },
  sugarProp: {
    sprite: './assets/item/sugar.png',
    visible: true,
    itemScale: 0.44,
    shadow: { ...SHELF_PROP_SHADOW },
    positions: [
      { id: 'sugar0', x: 322, y: 498, itemScale: 0.44 },
    ],
  },
  /** 柜台牛奶：空杯与电热水壶之间，同 Y / 同图层；点击倾倒加牛奶基底 */
  milkProp: {
    sprite: './assets/item/milk.png',
    visible: true,
    // 显示高度接近水壶：220*0.55 ≈ 121（水壶约 125）
    itemScale: 0.55,
    withShadow: false,
    shadow: {
      rxRatio: 0.32,
      ryRatio: 0.042,
      opacity: 0.28,
      offsetXRatio: 0.03,
      offsetYRatio: -0.01,
      anchorY: 0.90,
    },
    positions: [
      // bottle0(55) 与 water0(330) 中间
      { id: 'milk0', x: 192, y: 395, itemScale: 0.55 },
    ],
  },
  lemonProp: {
    sprite: './assets/item/lemon.png',
    visible: true,
    itemScale: 0.44,
    shadow: { ...SHELF_PROP_SHADOW },
    positions: [
      { id: 'lemon0', x: 232, y: 498, itemScale: 0.44 },
    ],
  },
  starsugarProp: {
    sprite: './assets/item/starsugar.png',
    visible: true,
    itemScale: 0.44,
    shadow: { ...SHELF_PROP_SHADOW },
    positions: [
      { id: 'starsugar0', x: 232, y: 628, itemScale: 0.44 },
    ],
  },
  coffeeProp: {
    sprite: './assets/item/coffee.png',
    visible: true,
    itemScale: 0.44,
    shadow: { ...SHELF_PROP_SHADOW },
    positions: [
      { id: 'coffee0', x: 142, y: 498, itemScale: 0.44 },
    ],
  },
  babooProp: {
    sprite: './assets/item/baboo.png',
    visible: true,
    itemScale: 0.44,
    shadow: { ...SHELF_PROP_SHADOW },
    positions: [
      { id: 'baboo0', x: 52, y: 628, itemScale: 0.44 },
    ],
  },
  screamProp: {
    sprite: './assets/item/scream.png',
    visible: true,
    itemScale: 0.40,
    shadow: { ...SHELF_PROP_SHADOW },
    positions: [
      { id: 'scream0', x: 142, y: 628, itemScale: 0.40 },
    ],
  },
  /** 货架原料下方的方形木质托盘（已隐藏；杯子圆托盘仍用 woodProp） */
  shelfTrayProp: {
    sprite: './assets/item/wood.png',
    visible: false,
    // 列间距 90px，407 宽素材 → 0.21 约 85px，避免相邻托盘重叠
    itemScale: 0.21,
    shadow: { rxRatio: 0.4, ryRatio: 0.08, opacity: 0.22 },
    positions: [
      { id: 'shelfTray0', x: 52, y: 540, itemScale: 0.21 },
      { id: 'shelfTray1', x: 142, y: 540, itemScale: 0.21 },
      { id: 'shelfTray2', x: 232, y: 540, itemScale: 0.21 },
      { id: 'shelfTray3', x: 322, y: 540, itemScale: 0.21 },
      { id: 'shelfTray4', x: 52, y: 633, itemScale: 0.21 },
      { id: 'shelfTray5', x: 142, y: 633, itemScale: 0.21 },
      { id: 'shelfTray6', x: 232, y: 633, itemScale: 0.21 },
      { id: 'shelfTray7', x: 322, y: 633, itemScale: 0.21 },
    ],
  },
  /** 柜台：咖啡机（底边与电热水壶对齐；当前隐藏） */
  coffeemachineProp: {
    sprite: './assets/item/coffeemachine.png',
    visible: false,
    // 显示高度约等于水壶：228*0.55 ≈ 417*0.30
    itemScale: 0.30,
    shadow: { ...COUNTER_PROP_SHADOW },
    positions: [
      // 与 water0 同中心 Y → 底边对齐（两图缩放后高度接近）
      { id: 'coffeemachine0', x: 88, y: 395, itemScale: 0.30 },
    ],
  },
  /** 圆托盘杯子：空杯 bottle；成品外观由配方匹配（wb/cb/lwb…） */
  workAreas: {
    cupScale: 0.22,
    focusCupScale: 0.24,
    focusX: 195,
    focusY: 280,
    placedCupSitInset: 10,
    cupOffsetX: 0,
    cupOffsetY: 0,
    trayCupSprite: './assets/item/touming.png',
    cupMaskSprite: './assets/item/mask.png',
    /** 底部丢弃热区：拖杯子到此处删除（不再绘制 area / 垃圾桶） */
    discardArea: {
      x: 195,
      y: 755,
      itemScale: 0.75,
    },
    positions: [],
  },
};

const STORAGE_KEY_A = 'shawarma_layout_config_a';
const LEGACY_STORAGE_KEY = 'shawarma_layout_config';
const FILE_A = './layout-config-a.json';

function cloneDefaults() {
  return JSON.parse(JSON.stringify(DEFAULTS_A));
}

function ensureWoodProp(cfg) {
  const defaults = DEFAULTS_A.woodProp;
  if (!cfg.woodProp || !Array.isArray(cfg.woodProp.positions) || !cfg.woodProp.positions.length) {
    cfg.woodProp = JSON.parse(JSON.stringify(defaults));
    return cfg;
  }
  if (!cfg.woodProp.sprite) cfg.woodProp.sprite = defaults.sprite;
  if (cfg.woodProp.itemScale == null) cfg.woodProp.itemScale = defaults.itemScale;
  for (const p of cfg.woodProp.positions) {
    if (p.itemScale == null) p.itemScale = cfg.woodProp.itemScale;
  }
  return cfg;
}

function ensureStaticProp(cfg, key) {
  const defaults = DEFAULTS_A[key];
  if (!defaults) return cfg;
  if (!cfg[key] || !Array.isArray(cfg[key].positions) || !cfg[key].positions.length) {
    cfg[key] = JSON.parse(JSON.stringify(defaults));
    return cfg;
  }
  if (!cfg[key].sprite) cfg[key].sprite = defaults.sprite;
  if (cfg[key].itemScale == null) cfg[key].itemScale = defaults.itemScale;
  if (cfg[key].visible == null && defaults.visible != null) cfg[key].visible = defaults.visible;
  if (cfg[key].withShadow == null && defaults.withShadow != null) cfg[key].withShadow = defaults.withShadow;
  if (!cfg[key].shadow && defaults.shadow) {
    cfg[key].shadow = JSON.parse(JSON.stringify(defaults.shadow));
  } else if (cfg[key].shadow && defaults.shadow) {
    if (cfg[key].shadow.rxRatio == null) cfg[key].shadow.rxRatio = defaults.shadow.rxRatio;
    if (cfg[key].shadow.ryRatio == null) cfg[key].shadow.ryRatio = defaults.shadow.ryRatio;
    if (cfg[key].shadow.opacity == null) cfg[key].shadow.opacity = defaults.shadow.opacity;
    if (cfg[key].shadow.offsetXRatio == null && defaults.shadow.offsetXRatio != null) {
      cfg[key].shadow.offsetXRatio = defaults.shadow.offsetXRatio;
    }
    if (cfg[key].shadow.offsetYRatio == null && defaults.shadow.offsetYRatio != null) {
      cfg[key].shadow.offsetYRatio = defaults.shadow.offsetYRatio;
    }
    if (cfg[key].shadow.anchorY == null && defaults.shadow.anchorY != null) {
      cfg[key].shadow.anchorY = defaults.shadow.anchorY;
    }
  }
  for (const p of cfg[key].positions) {
    if (p.itemScale == null) p.itemScale = cfg[key].itemScale;
  }
  return cfg;
}

function ensureBlackboardProp(cfg) {
  return ensureStaticProp(cfg, 'blackboardProp');
}

function ensureShelfTrayProp(cfg) {
  return ensureStaticProp(cfg, 'shelfTrayProp');
}

function ensureShelfProps(cfg) {
  for (const key of SHELF_PROP_KEYS) {
    cfg = ensureStaticProp(cfg, key);
  }
  return cfg;
}

function ensureCounterProps(cfg) {
  for (const key of COUNTER_PROP_KEYS) {
    cfg = ensureStaticProp(cfg, key);
  }
  return cfg;
}

/** 补齐静态道具块（水壶 / 空杯 / 货架罐 / 柜台设备等） */
function ensureAllStaticProps(cfg) {
  cfg = ensureStaticProp(cfg, 'waterProp');
  cfg = ensureStaticProp(cfg, 'bottleProp');
  cfg = ensureShelfTrayProp(cfg);
  cfg = ensureBlackboardProp(cfg);
  cfg = ensureShelfProps(cfg);
  cfg = ensureCounterProps(cfg);
  return cfg;
}

function ensureWorkAreas(cfg) {
  const defaults = DEFAULTS_A.workAreas;
  if (!cfg.workAreas || typeof cfg.workAreas !== 'object') {
    cfg.workAreas = JSON.parse(JSON.stringify(defaults));
    return cfg;
  }
  if (cfg.workAreas.cupScale == null) cfg.workAreas.cupScale = defaults.cupScale;
  if (cfg.workAreas.focusCupScale == null) cfg.workAreas.focusCupScale = defaults.focusCupScale;
  if (cfg.workAreas.focusX == null) cfg.workAreas.focusX = defaults.focusX;
  if (cfg.workAreas.focusY == null) cfg.workAreas.focusY = defaults.focusY;
  if (cfg.workAreas.placedCupSitInset == null) cfg.workAreas.placedCupSitInset = defaults.placedCupSitInset;
  if (cfg.workAreas.cupOffsetX == null) cfg.workAreas.cupOffsetX = defaults.cupOffsetX;
  if (cfg.workAreas.cupOffsetY == null) cfg.workAreas.cupOffsetY = defaults.cupOffsetY;
  if (!cfg.workAreas.trayCupSprite
    || String(cfg.workAreas.trayCupSprite).includes('bottle.png')) {
    cfg.workAreas.trayCupSprite = defaults.trayCupSprite;
  }
  if (!cfg.workAreas.cupMaskSprite) {
    cfg.workAreas.cupMaskSprite = defaults.cupMaskSprite || './assets/item/mask.png';
  }
  delete cfg.workAreas.trayCupWaterSprite;
  delete cfg.workAreas.trayCupCoffeeSprite;
  if (!cfg.workAreas.discardArea) {
    cfg.workAreas.discardArea = JSON.parse(JSON.stringify(defaults.discardArea));
  } else {
    const d = defaults.discardArea;
    const a = cfg.workAreas.discardArea;
    delete a.sprite;
    if (a.x == null) a.x = d.x;
    if (a.y == null) a.y = d.y;
    if (a.itemScale == null) a.itemScale = d.itemScale;
  }
  // 左右 area 篮筐已移除：忽略遗留 positions
  cfg.workAreas.positions = [];
  return cfg;
}

function isValidA(cfg) {
  return !!(cfg &&
    cfg.design &&
    cfg.customers &&
    Array.isArray(cfg.customers.positions));
}

export function normalizeLayoutA(cfg) {
  if (!cfg || !isValidA(cfg)) return cloneDefaults();
  const out = JSON.parse(JSON.stringify(cfg));
  out.mode = 'A';
  delete out.modeB;
  // 历史遗留字段（合成区 / 篮筐 / 拼写错误 / 已删柜台道具）
  delete out.materialItem;
  delete out.stations;
  delete out.panAreas;
  delete out.suagerProp;
  delete out.ccp1Prop;
  delete out.coffeecupProp;

  // 冻结迁移：版本落后于当前默认布局时，整表对齐 DEFAULTS_A
  // （本项目以 DEFAULTS_A / layout-config-a.json 为准；不再逐步重放 v26–v115）
  if ((out._version ?? 0) < VERSION) {
    return cloneDefaults();
  }

  out._version = VERSION;
  return ensureAllStaticProps(ensureWoodProp(ensureWorkAreas(ensureCustomers(out))));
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
