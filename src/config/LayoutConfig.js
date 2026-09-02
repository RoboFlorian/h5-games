// 布局配置：模式 A 存储与导出
const VERSION = 99;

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

const SHELF_PROP_SHADOW = { rxRatio: 0.42, ryRatio: 0.06, opacity: 0.3 };
const COUNTER_PROP_SHADOW = { rxRatio: 0.4, ryRatio: 0.06, opacity: 0.28 };

const DESIGN = { width: 390, height: 844 };

/** 顾客区默认布局 */
export const CUSTOMERS_DEFAULT = {
  itemScale: 0.24,
  previewSprite: 'human1.png',
  positions: [
    { id: 'cs0', x: 80, y: 347, itemScale: 0.24 },
    { id: 'cs1', x: 200, y: 347, itemScale: 0.24 },
    { id: 'cs2', x: 320, y: 347, itemScale: 0.24 },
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
    backgroundUp: './assets/ui/bgup.png',
    backgroundDown: './assets/ui/bgdown.png',
  },
  customers: cloneCustomers(),
  woodProp: {
    sprite: './assets/item/wood_1.png',
    itemScale: 0.275,
    positions: [
      { id: 'woodL', x: 80, y: 358, itemScale: 0.275 },
      { id: 'woodC', x: 200, y: 358, itemScale: 0.275 },
      { id: 'woodR', x: 320, y: 358, itemScale: 0.275 },
    ],
  },
  /** 墙上黑板：默认隐藏（配方只在右上角 ? 图鉴里） */
  blackboardProp: {
    sprite: './assets/item/blackboard.png',
    visible: false,
    itemScale: 0.26,
    positions: [
      { id: 'blackboard0', x: 308, y: 366, itemScale: 0.26 },
    ],
  },
  waterProp: {
    sprite: './assets/item/water.png',
    itemScale: 0.55,
    // 柜台三件套（空杯/牛奶/水壶）统一不画程序阴影
    withShadow: false,
    shadow: { rxRatio: 0.34, ryRatio: 0.05, opacity: 0.28, offsetXRatio: -0.08 },
    positions: [
      { id: 'water0', x: 330, y: 445, itemScale: 0.55 },
    ],
  },
  /** 柜台空杯（bottle）：水壶左侧贴墙，同 Y / 同图层；点击往圆托盘放空杯 */
  bottleProp: {
    sprite: './assets/item/bottle.png',
    visible: true,
    // 与水壶显示高度接近：228*0.55 ≈ 245*0.51
    itemScale: 0.51,
    withShadow: false,
    shadow: { rxRatio: 0.34, ryRatio: 0.05, opacity: 0.28, offsetXRatio: -0.08 },
    positions: [
      { id: 'bottle0', x: 55, y: 445, itemScale: 0.51 },
    ],
  },
  // 柜台蓝框：2 行 × 4 列共 8 格，每种原料占一格中心；同行间距约 90
  teaProp: {
    sprite: './assets/item/tea.png',
    visible: true,
    itemScale: 0.44,
    shadow: { ...SHELF_PROP_SHADOW },
    positions: [
      { id: 'tea0', x: 52, y: 525, itemScale: 0.44 },
    ],
  },
  sugarProp: {
    sprite: './assets/item/sugar.png',
    visible: true,
    itemScale: 0.44,
    shadow: { ...SHELF_PROP_SHADOW },
    positions: [
      { id: 'sugar0', x: 142, y: 628, itemScale: 0.44 },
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
      { id: 'milk0', x: 192, y: 445, itemScale: 0.55 },
    ],
  },
  lemonProp: {
    sprite: './assets/item/lemon.png',
    visible: true,
    itemScale: 0.44,
    shadow: { ...SHELF_PROP_SHADOW },
    positions: [
      { id: 'lemon0', x: 142, y: 525, itemScale: 0.44 },
    ],
  },
  starsugarProp: {
    sprite: './assets/item/starsugar.png',
    visible: true,
    itemScale: 0.44,
    shadow: { ...SHELF_PROP_SHADOW },
    positions: [
      { id: 'starsugar0', x: 52, y: 628, itemScale: 0.44 },
    ],
  },
  coffeeProp: {
    sprite: './assets/item/coffee.png',
    visible: true,
    itemScale: 0.44,
    shadow: { ...SHELF_PROP_SHADOW },
    positions: [
      { id: 'coffee0', x: 232, y: 525, itemScale: 0.44 },
    ],
  },
  babooProp: {
    sprite: './assets/item/baboo.png',
    visible: true,
    itemScale: 0.44,
    shadow: { ...SHELF_PROP_SHADOW },
    positions: [
      { id: 'baboo0', x: 232, y: 628, itemScale: 0.44 },
    ],
  },
  screamProp: {
    sprite: './assets/item/scream.png',
    visible: true,
    itemScale: 0.40,
    shadow: { ...SHELF_PROP_SHADOW },
    positions: [
      { id: 'scream0', x: 322, y: 628, itemScale: 0.40 },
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
      { id: 'shelfTray0', x: 52, y: 560, itemScale: 0.21 },
      { id: 'shelfTray1', x: 142, y: 560, itemScale: 0.21 },
      { id: 'shelfTray2', x: 232, y: 560, itemScale: 0.21 },
      { id: 'shelfTray3', x: 322, y: 560, itemScale: 0.21 },
      { id: 'shelfTray4', x: 52, y: 663, itemScale: 0.21 },
      { id: 'shelfTray5', x: 142, y: 663, itemScale: 0.21 },
      { id: 'shelfTray6', x: 232, y: 663, itemScale: 0.21 },
      { id: 'shelfTray7', x: 322, y: 663, itemScale: 0.21 },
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
      { id: 'coffeemachine0', x: 88, y: 445, itemScale: 0.30 },
    ],
  },
  /** 圆托盘杯子：空杯 bottle；成品外观由配方匹配（wb/cb/lwb…） */
  workAreas: {
    cupScale: 0.22,
    focusCupScale: 0.24,
    focusX: 195,
    focusY: 358,
    placedCupSitInset: 10,
    cupOffsetX: 0,
    cupOffsetY: 0,
    trayCupSprite: './assets/item/bottle.png',
    /** 原中间 area：拖杯子到此处删除 */
    discardArea: {
      sprite: './assets/ui/area-mid.png',
      x: 195,
      y: 800,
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

function ensureWaterProp(cfg) {
  return ensureStaticProp(cfg, 'waterProp');
}

function ensureBottleProp(cfg) {
  return ensureStaticProp(cfg, 'bottleProp');
}

function ensureTeaProp(cfg) {
  return ensureStaticProp(cfg, 'teaProp');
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
  if (!cfg.workAreas.trayCupSprite) cfg.workAreas.trayCupSprite = defaults.trayCupSprite;
  delete cfg.workAreas.trayCupWaterSprite;
  delete cfg.workAreas.trayCupCoffeeSprite;
  if (!cfg.workAreas.discardArea) {
    cfg.workAreas.discardArea = JSON.parse(JSON.stringify(defaults.discardArea));
  } else {
    const d = defaults.discardArea;
    const a = cfg.workAreas.discardArea;
    if (!a.sprite) a.sprite = d.sprite;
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
  // v26：修正工作区默认坐标（红框大区域，非屏幕最底）
  if ((out._version ?? 0) < 26) {
    out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
  }
  // v27：工作区移入底部篮筐区域
  if ((out._version ?? 0) < 27) {
    out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
  }
  // v28：左/中/右独立 area 素材
  if ((out._version ?? 0) < 28) {
    out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
  }
  // v29：缩小 area 以适配篮筐高度
  if ((out._version ?? 0) < 29) {
    out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
  }
  // v30：每个 area 内放置对应杯子
  if ((out._version ?? 0) < 30) {
    out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
  }
  // v31：马克杯按杯身视觉居中，三杯统一杯身高度
  if ((out._version ?? 0) < 31) {
    out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
  }
  // v32–v34 / v38：旧 panAreas 已废弃
  // v35：放大杯移到红区上方蓝框（focusY≈475）
  if ((out._version ?? 0) < 35) {
    if (!out.workAreas) out.workAreas = {};
    out.workAreas.focusY = DEFAULTS_A.workAreas.focusY;
  }
  // v36：缩小上方放置杯尺寸
  if ((out._version ?? 0) < 36) {
    if (!out.workAreas) out.workAreas = {};
    out.workAreas.focusCupScale = DEFAULTS_A.workAreas.focusCupScale;
  }
  // v37：预览 wood 素材（单张，便于调位置）
  if ((out._version ?? 0) < 37) {
    out.woodProp = JSON.parse(JSON.stringify(DEFAULTS_A.woodProp));
  }
  // v38：移除三个 pan 托盘（遗留字段，末尾统一删除）
  // v39：wood 对齐原 pan 的左/中/右位置与显示大小
  if ((out._version ?? 0) < 39) {
    out.woodProp = JSON.parse(JSON.stringify(DEFAULTS_A.woodProp));
  }
  // v40：预览 water 素材（单张，便于调位）
  if ((out._version ?? 0) < 40) {
    out.waterProp = JSON.parse(JSON.stringify(DEFAULTS_A.waterProp));
  }
  // v41：water 放大并移到右侧红区
  if ((out._version ?? 0) < 41) {
    out.waterProp = JSON.parse(JSON.stringify(DEFAULTS_A.waterProp));
  }
  // v42：water 上移一点
  if ((out._version ?? 0) < 42) {
    out.waterProp = JSON.parse(JSON.stringify(DEFAULTS_A.waterProp));
  }
  // v43：water 再上移一点
  if ((out._version ?? 0) < 43) {
    out.waterProp = JSON.parse(JSON.stringify(DEFAULTS_A.waterProp));
  }
  // v44：杯子素材更新后重调篮筐杯与上方放置杯尺寸
  if ((out._version ?? 0) < 44) {
    out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
  }
  // v45：wood 下移到红区蓝框位置
  if ((out._version ?? 0) < 45) {
    out.woodProp = JSON.parse(JSON.stringify(DEFAULTS_A.woodProp));
  }
  // v46：放置杯对齐 wood 托盘位置
  if ((out._version ?? 0) < 46) {
    if (!out.workAreas) out.workAreas = {};
    out.workAreas.focusY = DEFAULTS_A.workAreas.focusY;
  }
  // v47：杯底落在托盘面上
  if ((out._version ?? 0) < 47) {
    if (!out.workAreas) out.workAreas = {};
    out.workAreas.placedCupSitInset = DEFAULTS_A.workAreas.placedCupSitInset;
  }
  // v48：wood + 放置杯整体下移
  if ((out._version ?? 0) < 48) {
    out.woodProp = JSON.parse(JSON.stringify(DEFAULTS_A.woodProp));
    if (!out.workAreas) out.workAreas = {};
    out.workAreas.focusY = DEFAULTS_A.workAreas.focusY;
  }
  // v49：托盘杯改用 cupx_1，篮筐仍用 cupx
  if ((out._version ?? 0) < 49) {
    out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
  }
  // v50：预览 tea / sugar 货架原料
  if ((out._version ?? 0) < 50) {
    out.teaProp = JSON.parse(JSON.stringify(DEFAULTS_A.teaProp));
    out.sugarProp = JSON.parse(JSON.stringify(DEFAULTS_A.sugarProp));
  }
  // v51：tea / sugar 底部与 water 对齐
  if ((out._version ?? 0) < 51) {
    out.teaProp = JSON.parse(JSON.stringify(DEFAULTS_A.teaProp));
    out.sugarProp = JSON.parse(JSON.stringify(DEFAULTS_A.sugarProp));
  }
  // v52：立式道具阴影大小可单独配置
  if ((out._version ?? 0) < 52) {
    for (const key of ['waterProp', 'teaProp', 'sugarProp']) {
      if (!out[key]) out[key] = JSON.parse(JSON.stringify(DEFAULTS_A[key]));
      else if (!out[key].shadow) out[key].shadow = JSON.parse(JSON.stringify(DEFAULTS_A[key].shadow));
    }
  }
  // v53：water 阴影左偏，适配壶身视觉重心
  if ((out._version ?? 0) < 53) {
    if (!out.waterProp) out.waterProp = JSON.parse(JSON.stringify(DEFAULTS_A.waterProp));
    else out.waterProp.shadow = JSON.parse(JSON.stringify(DEFAULTS_A.waterProp.shadow));
  }
  // v54：托盘杯倒水后切换 cupx_water 贴图
  if ((out._version ?? 0) < 54) {
    if (!out.workAreas) out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
    const byId = Object.fromEntries(DEFAULTS_A.workAreas.positions.map(p => [p.id, p]));
    for (const p of out.workAreas.positions || []) {
      const d = byId[p.id];
      if (d?.trayCupWaterSprite) p.trayCupWaterSprite = d.trayCupWaterSprite;
    }
  }
  // v55：suager→sugar 拼写修正；新增 milk / starsugar / coffee / baboo 货架原料
  if ((out._version ?? 0) < 55) {
    if (out.suagerProp && !out.sugarProp) {
      out.sugarProp = out.suagerProp;
      out.sugarProp.sprite = './assets/item/sugar.png';
      if (out.sugarProp.positions?.[0]) out.sugarProp.positions[0].id = 'sugar0';
      delete out.suagerProp;
    }
    for (const key of SHELF_PROP_KEYS) {
      out[key] = JSON.parse(JSON.stringify(DEFAULTS_A[key]));
    }
  }
  // v56：货架原料略放大并整体左移
  if ((out._version ?? 0) < 56) {
    for (const key of SHELF_PROP_KEYS) {
      out[key] = JSON.parse(JSON.stringify(DEFAULTS_A[key]));
    }
  }
  // v57：托盘 wood 预览 wood_1 素材
  if ((out._version ?? 0) < 57) {
    if (!out.woodProp) out.woodProp = JSON.parse(JSON.stringify(DEFAULTS_A.woodProp));
    else out.woodProp.sprite = DEFAULTS_A.woodProp.sprite;
  }
  // v58：右侧绿墙区黑板
  if ((out._version ?? 0) < 58) {
    out.blackboardProp = JSON.parse(JSON.stringify(DEFAULTS_A.blackboardProp));
  }
  // v59：黑板上移，避免被水壶遮挡
  if ((out._version ?? 0) < 59) {
    if (!out.blackboardProp) out.blackboardProp = JSON.parse(JSON.stringify(DEFAULTS_A.blackboardProp));
    else if (out.blackboardProp.positions?.[0]) {
      out.blackboardProp.positions[0].y = DEFAULTS_A.blackboardProp.positions[0].y;
    }
  }
  // v60：黑板略缩小
  if ((out._version ?? 0) < 60) {
    if (!out.blackboardProp) out.blackboardProp = JSON.parse(JSON.stringify(DEFAULTS_A.blackboardProp));
    else {
      out.blackboardProp.itemScale = DEFAULTS_A.blackboardProp.itemScale;
      if (out.blackboardProp.positions?.[0]) {
        out.blackboardProp.positions[0].itemScale = DEFAULTS_A.blackboardProp.positions[0].itemScale;
      }
    }
  }
  // v61：黑板再缩小并上移，避免遮挡顾客面部
  if ((out._version ?? 0) < 61) {
    out.blackboardProp = JSON.parse(JSON.stringify(DEFAULTS_A.blackboardProp));
  }
  // v62：黑板放入顶部绿墙区域（y≈327–405）
  if ((out._version ?? 0) < 62) {
    out.blackboardProp = JSON.parse(JSON.stringify(DEFAULTS_A.blackboardProp));
  }
  // v63：默认隐藏黑板
  if ((out._version ?? 0) < 63) {
    if (!out.blackboardProp) out.blackboardProp = JSON.parse(JSON.stringify(DEFAULTS_A.blackboardProp));
    out.blackboardProp.visible = false;
  }
  // v64：托盘杯加咖啡后切换 cupx_coffee 贴图
  if ((out._version ?? 0) < 64) {
    if (!out.workAreas) out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
    const byId = Object.fromEntries(DEFAULTS_A.workAreas.positions.map(p => [p.id, p]));
    for (const p of out.workAreas.positions || []) {
      const d = byId[p.id];
      if (d?.trayCupCoffeeSprite) p.trayCupCoffeeSprite = d.trayCupCoffeeSprite;
    }
  }
  // v65：移除合成区 / 制作区 / 旧 panAreas（只保留托盘冲泡）
  delete out.materialItem;
  delete out.stations;
  delete out.panAreas;
  // v66：隐藏六罐原料；柜台放入咖啡机 / 叠杯 / 单杯
  if ((out._version ?? 0) < 66) {
    for (const key of SHELF_PROP_KEYS) {
      if (!out[key]) out[key] = JSON.parse(JSON.stringify(DEFAULTS_A[key]));
      else out[key].visible = false;
    }
    for (const key of COUNTER_PROP_KEYS) {
      out[key] = JSON.parse(JSON.stringify(DEFAULTS_A[key]));
    }
  }
  // v67：三块木托盘上移到电热水壶上方
  if ((out._version ?? 0) < 67) {
    out.woodProp = JSON.parse(JSON.stringify(DEFAULTS_A.woodProp));
    if (!out.workAreas) out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
    out.workAreas.focusY = DEFAULTS_A.workAreas.focusY;
  }
  // v68：托盘再上移进窗外绿色区域
  if ((out._version ?? 0) < 68) {
    out.woodProp = JSON.parse(JSON.stringify(DEFAULTS_A.woodProp));
    if (!out.workAreas) out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
    out.workAreas.focusY = DEFAULTS_A.workAreas.focusY;
  }
  // v69：托盘略微下移微调
  if ((out._version ?? 0) < 69) {
    out.woodProp = JSON.parse(JSON.stringify(DEFAULTS_A.woodProp));
    if (!out.workAreas) out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
    out.workAreas.focusY = DEFAULTS_A.workAreas.focusY;
  }
  // v70：咖啡机上移，底边与电热水壶对齐并匹配显示高度
  if ((out._version ?? 0) < 70) {
    out.coffeemachineProp = JSON.parse(JSON.stringify(DEFAULTS_A.coffeemachineProp));
  }
  // v71：隐藏咖啡机 / 叠杯 / 单杯
  if ((out._version ?? 0) < 71) {
    for (const key of COUNTER_PROP_KEYS) {
      if (!out[key]) out[key] = JSON.parse(JSON.stringify(DEFAULTS_A[key]));
      else out[key].visible = false;
    }
  }
  // v72：缩小托盘杯、放大并上移顾客，用尺寸表现前后景深（保留杯子在前的图层）
  if ((out._version ?? 0) < 72) {
    if (!out.workAreas) out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
    out.workAreas.focusCupScale = DEFAULTS_A.workAreas.focusCupScale;
    out.customers = cloneCustomers();
  }
  // v73：顾客恢复原大小与位置，只保留托盘杯缩小
  if ((out._version ?? 0) < 73) {
    out.customers = cloneCustomers();
    if (!out.workAreas) out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
    out.workAreas.focusCupScale = DEFAULTS_A.workAreas.focusCupScale;
  }
  // v74：托盘/杯子 X 对齐顾客站位，顾客略放大
  if ((out._version ?? 0) < 74) {
    out.customers = cloneCustomers();
    out.woodProp = JSON.parse(JSON.stringify(DEFAULTS_A.woodProp));
    if (!out.workAreas) out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
    out.workAreas.focusY = DEFAULTS_A.woodProp.positions[0].y;
  }
  // v75：重新显示六个货架原料罐
  if ((out._version ?? 0) < 75) {
    for (const key of SHELF_PROP_KEYS) {
      if (!out[key]) out[key] = JSON.parse(JSON.stringify(DEFAULTS_A[key]));
      else out[key].visible = true;
    }
  }
  // v76：六个原料罐下移到柜台蓝框区域
  if ((out._version ?? 0) < 76) {
    for (const key of SHELF_PROP_KEYS) {
      out[key] = JSON.parse(JSON.stringify(DEFAULTS_A[key]));
    }
  }
  // v77：六个原料罐略上移
  if ((out._version ?? 0) < 77) {
    for (const key of SHELF_PROP_KEYS) {
      out[key] = JSON.parse(JSON.stringify(DEFAULTS_A[key]));
    }
  }
  // v78：上排三罐（茶/糖/奶）再略上移，拉开与下排间距
  if ((out._version ?? 0) < 78) {
    for (const key of ['teaProp', 'sugarProp', 'milkProp']) {
      out[key] = JSON.parse(JSON.stringify(DEFAULTS_A[key]));
    }
  }
  // v79：蓝框均分 2×4=8 格，六种原料各占一格（右列两格空出）
  if ((out._version ?? 0) < 79) {
    for (const key of SHELF_PROP_KEYS) {
      out[key] = JSON.parse(JSON.stringify(DEFAULTS_A[key]));
    }
  }
  // v80：补柠檬/奶油枪凑满 8 格；两行上移；同行间距拉开
  if ((out._version ?? 0) < 80) {
    for (const key of SHELF_PROP_KEYS) {
      out[key] = JSON.parse(JSON.stringify(DEFAULTS_A[key]));
    }
  }
  // v81：八个原料整体右移一点
  if ((out._version ?? 0) < 81) {
    for (const key of SHELF_PROP_KEYS) {
      out[key] = JSON.parse(JSON.stringify(DEFAULTS_A[key]));
    }
  }
  // v82：八个原料下方加方形木质托盘
  if ((out._version ?? 0) < 82) {
    out.shelfTrayProp = JSON.parse(JSON.stringify(DEFAULTS_A.shelfTrayProp));
  }
  // v83：适配新 wood.png 方形托盘尺寸
  if ((out._version ?? 0) < 83) {
    out.shelfTrayProp = JSON.parse(JSON.stringify(DEFAULTS_A.shelfTrayProp));
  }
  // v84：缩小托盘，避免 2×4 格子内横向重叠
  if ((out._version ?? 0) < 84) {
    out.shelfTrayProp = JSON.parse(JSON.stringify(DEFAULTS_A.shelfTrayProp));
  }
  // v85：第二行原料与托盘略上移
  if ((out._version ?? 0) < 85) {
    for (const key of ['starsugarProp', 'coffeeProp', 'babooProp', 'screamProp']) {
      out[key] = JSON.parse(JSON.stringify(DEFAULTS_A[key]));
    }
    out.shelfTrayProp = JSON.parse(JSON.stringify(DEFAULTS_A.shelfTrayProp));
  }
  // v86：第二行仅原料上移，托盘位置恢复不同步
  if ((out._version ?? 0) < 86) {
    for (const key of ['starsugarProp', 'coffeeProp', 'babooProp', 'screamProp']) {
      out[key] = JSON.parse(JSON.stringify(DEFAULTS_A[key]));
    }
    if (!out.shelfTrayProp) out.shelfTrayProp = JSON.parse(JSON.stringify(DEFAULTS_A.shelfTrayProp));
    else {
      const trays = DEFAULTS_A.shelfTrayProp.positions;
      for (let i = 4; i <= 7; i++) {
        if (out.shelfTrayProp.positions?.[i]) {
          out.shelfTrayProp.positions[i].y = trays[i].y;
        }
      }
    }
  }
  // v87：第二行原料略下移（托盘不动）
  if ((out._version ?? 0) < 87) {
    for (const key of ['starsugarProp', 'coffeeProp', 'babooProp', 'screamProp']) {
      out[key] = JSON.parse(JSON.stringify(DEFAULTS_A[key]));
    }
  }
  // v88：第一行托盘略下移（原料不动）
  if ((out._version ?? 0) < 88) {
    const trays = DEFAULTS_A.shelfTrayProp.positions;
    if (!out.shelfTrayProp) out.shelfTrayProp = JSON.parse(JSON.stringify(DEFAULTS_A.shelfTrayProp));
    else {
      for (let i = 0; i <= 3; i++) {
        if (out.shelfTrayProp.positions?.[i]) {
          out.shelfTrayProp.positions[i].y = trays[i].y;
        }
      }
    }
  }
  // v89：第一行原料-托盘间距对齐第二行（35px，仅动第一行托盘）
  if ((out._version ?? 0) < 89) {
    const trays = DEFAULTS_A.shelfTrayProp.positions;
    if (!out.shelfTrayProp) out.shelfTrayProp = JSON.parse(JSON.stringify(DEFAULTS_A.shelfTrayProp));
    else {
      for (let i = 0; i <= 3; i++) {
        if (out.shelfTrayProp.positions?.[i]) {
          out.shelfTrayProp.positions[i].y = trays[i].y;
        }
      }
    }
  }
  // v90：第一行牛奶与柠檬片位置互换
  if ((out._version ?? 0) < 90) {
    out.milkProp = JSON.parse(JSON.stringify(DEFAULTS_A.milkProp));
    out.lemonProp = JSON.parse(JSON.stringify(DEFAULTS_A.lemonProp));
  }
  // v91：柠檬片与咖啡粉位置互换
  if ((out._version ?? 0) < 91) {
    out.lemonProp = JSON.parse(JSON.stringify(DEFAULTS_A.lemonProp));
    out.coffeeProp = JSON.parse(JSON.stringify(DEFAULTS_A.coffeeProp));
  }
  // v92：柠檬片与白糖位置互换
  if ((out._version ?? 0) < 92) {
    out.sugarProp = JSON.parse(JSON.stringify(DEFAULTS_A.sugarProp));
    out.lemonProp = JSON.parse(JSON.stringify(DEFAULTS_A.lemonProp));
  }
  // v93：移除 area 篮筐；空杯改 bottle（水壶左侧）；托盘杯用 bottle/wb/cb
  if ((out._version ?? 0) < 93) {
    out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
    out.bottleProp = JSON.parse(JSON.stringify(DEFAULTS_A.bottleProp));
  }
  // v94：恢复中间 area 为丢弃区（拖杯删除，取消双击删除）
  if ((out._version ?? 0) < 94) {
    if (!out.workAreas) out.workAreas = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas));
    else out.workAreas.discardArea = JSON.parse(JSON.stringify(DEFAULTS_A.workAreas.discardArea));
  }
  // v95：牛奶移到柜台（空杯与水壶之间），倾倒加基底
  if ((out._version ?? 0) < 95) {
    out.milkProp = JSON.parse(JSON.stringify(DEFAULTS_A.milkProp));
  }
  // v96：移除已删除素材 ccp1 / coffeecup 的柜台道具配置
  if ((out._version ?? 0) < 96) {
    delete out.ccp1Prop;
    delete out.coffeecupProp;
  }
  // v97：隐藏货架原料方形托盘（杯子圆托盘保留）
  if ((out._version ?? 0) < 97) {
    if (!out.shelfTrayProp) out.shelfTrayProp = JSON.parse(JSON.stringify(DEFAULTS_A.shelfTrayProp));
    else out.shelfTrayProp.visible = false;
  }
  // v98：显示右侧黑板，并按当前配方画菜单
  if ((out._version ?? 0) < 98) {
    out.blackboardProp = JSON.parse(JSON.stringify(DEFAULTS_A.blackboardProp));
  }
  // v99：再次隐藏黑板（配方仅保留右上角 ? 图鉴）
  if ((out._version ?? 0) < 99) {
    out.blackboardProp = JSON.parse(JSON.stringify(DEFAULTS_A.blackboardProp));
  }
  out._version = VERSION;
  return ensureBottleProp(ensureShelfTrayProp(ensureBlackboardProp(ensureCounterProps(ensureShelfProps(ensureTeaProp(ensureWaterProp(ensureWoodProp(ensureWorkAreas(ensureCustomers(out))))))))));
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
