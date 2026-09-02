// 原料开局/补货与点单偏好（中等难度）：
// 有规划空间，偶尔紧缺；不保姆，也不纯看脸
import {
  MATERIALS,
  getCraftableRecipes,
  getItem,
  BASE_INGREDIENTS,
  getPathRecipesForTier,
  isRecipeAllowedForTier,
} from '../config/GameConfig.js';

/** 场上同款订单同时最多 2 个（不允许 3 个完全相同） */
export const MAX_SAME_ORDER_ON_FIELD = 2;

/** 前 N 位顾客只点 1 杯；之后才可能点 2 杯（且需难度档位允许） */
export const SINGLE_ORDER_SPAWN_LIMIT = 6;

/** 第 N+1 位起，点双杯的概率 */
export const DUAL_ORDER_CHANCE = 0.5;

/**
 * 难度节点：完成成功订单数 → 升档
 * 0: 仅基底（白水/牛奶），最多 1 客
 * 1: +1 原料（茶/咖啡/柠檬/糖等，不含珍珠），最多 2 客
 * 2: +2 原料 + 珍珠，最多 3 客
 * 3: 全菜单（含拿铁星等），最多 3 客、刷得更快
 */
export const DIFFICULTY_SUCCESS_GATES = [10, 30, 50];

/** 点单：约 65% 点桌上能做的，其余可能刁难 → 有压力但不绝望 */
const CRAFTABLE_ORDER_BIAS = 0.65;

/** 枢纽原料：仅在「桌上为 0」时小幅抬权，不再维持常驻 2 份 */
const HUB_MATERIALS = new Set(['water', 'milk']);

/**
 * 订单软保底（温和）：缺料时略提高补到的机会，有上限，不是必出
 */
const ORDER_PITY_CHANCE_BASE = 0.18;
const ORDER_PITY_CHANCE_CAP = 0.28;
const ORDER_PITY_PER_EXTRA_SHORT = 0.04;

/** 成功订单数 → 难度档 0～3 */
export function getDifficultyTier(successCount = 0) {
  const n = Math.max(0, successCount | 0);
  if (n >= DIFFICULTY_SUCCESS_GATES[2]) return 3;
  if (n >= DIFFICULTY_SUCCESS_GATES[1]) return 2;
  if (n >= DIFFICULTY_SUCCESS_GATES[0]) return 1;
  return 0;
}

/** 配方额外原料数（不含水/牛奶基底） */
export function getRecipeAddonCount(recipe) {
  const ings = recipe?.ingredients || [];
  return ings.filter((id) => !BASE_INGREDIENTS.has(id)).length;
}

/** 该档位允许的最大额外原料数 */
export function getMaxAddonForTier(tier = 0) {
  const t = Math.max(0, Math.min(3, tier | 0));
  return t; // 0/1/2/3
}

/** 该档位场上最多同时几位顾客 */
export function getMaxCustomersForTier(tier = 0) {
  const t = Math.max(0, Math.min(3, tier | 0));
  return [1, 2, 3, 3][t];
}

/**
 * 刷怪间隔倍率（>1 更慢，<1 更快）
 * 档位越高刷得越勤
 */
export function getSpawnDelayScaleForTier(tier = 0) {
  const t = Math.max(0, Math.min(3, tier | 0));
  // 开局档略缩短间隔，后面仍逐步加快
  return [1.4, 1.15, 0.85, 0.58][t];
}

/** 双杯订单：第 3 档（完成 50 单）起才开放 */
export function canDualOrderForTier(tier = 0) {
  return (tier | 0) >= 3;
}

/**
 * 货架原料展示顺序（左→右、上→下填 8 格；水/牛奶在柜台，不占货架）
 * 按解锁先后排列
 */
export const SHELF_MATERIAL_KIND_ORDER = [
  'tea',
  'coffee',
  'lemon',
  'sugar',
  'baboo',
  'scream',
  'starsugar',
];

/**
 * 当前难度档货架上应出现的原料 kind 列表（已按格子填充顺序排好）
 * @param {number} [tier=0]
 * @returns {string[]}
 */
export function getShelfMaterialKindsForTier(tier = 0) {
  const needed = new Set();
  for (const r of getPathRecipesForTier(tier)) {
    for (const id of r.ingredients || []) {
      if (!BASE_INGREDIENTS.has(id)) needed.add(id);
    }
  }
  return SHELF_MATERIAL_KIND_ORDER.filter((k) => needed.has(k));
}

/** 当前档位可点的配方（额外料上限 + 珍珠解锁档） */
export function getRecipesForDifficultyTier(tier = 0) {
  return getCraftableRecipes().filter((r) => isRecipeAllowedForTier(r, tier));
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i];
    arr[i] = arr[j];
    arr[j] = t;
  }
  return arr;
}

/**
 * 每种原料在开放菜单里被用到的次数（需求）
 * 例：水 4、牛奶 3、柠檬 1 …
 */
export function getMaterialDemandCounts() {
  const demand = new Map(MATERIALS.map(m => [m.id, 0]));
  for (const r of getCraftableRecipes()) {
    for (const ing of r.ingredients || []) {
      if (!demand.has(ing)) continue;
      demand.set(ing, demand.get(ing) + 1);
    }
  }
  return demand;
}

/**
 * 基础刷新权重：按需求线性（中等差距）
 * 水 4、奶 3、水果等 1 —— 不再用平方把水抬到碾压
 */
export function getMaterialWeights() {
  const demand = getMaterialDemandCounts();
  const weights = new Map();
  for (const [id, d] of demand) {
    const w = d > 0 ? d : 0.25;
    weights.set(id, w);
  }
  return weights;
}

function weightedPick(entries) {
  let total = 0;
  for (const e of entries) total += e.w;
  if (total <= 0) {
    return MATERIALS[Math.floor(Math.random() * MATERIALS.length)].id;
  }
  let roll = Math.random() * total;
  for (const e of entries) {
    roll -= e.w;
    if (roll <= 0) return e.id;
  }
  return entries[entries.length - 1].id;
}

function recipeForResult(resultId) {
  if (!resultId) return null;
  return getCraftableRecipes().find(r => r.result === resultId) || null;
}

/**
 * 从顾客列表汇总「订单还缺的原料」次数（speak/wait 都算）
 * @param {Array<{ phase?: string, order?: object, fulfilling?: boolean }>} customers
 */
export function countOrderDemandFromCustomers(customers = []) {
  /** @type {Record<string, number>} */
  const demand = {};
  for (const c of customers) {
    if (c.phase !== 'speak' && c.phase !== 'wait') continue;
    if (c.fulfilling) continue;
    for (const item of getOrderItems(c.order)) {
      if (item.delivered) continue;
      const recipe = recipeForResult(item.id);
      if (!recipe) continue;
      for (const ing of recipe.ingredients || []) {
        demand[ing] = (demand[ing] || 0) + 1;
      }
    }
  }
  return demand;
}

/**
 * 开局填格（中等）：全部按菜单需求加权随机
 * 不强制「每种都有 / 水奶各 2」，允许开局就有偏向与缺口
 */
export function buildOpeningMaterialIds(slotCount) {
  const n = Math.max(0, slotCount | 0);
  if (!n) return [];

  const weights = getMaterialWeights();
  const entries = [...weights.entries()].map(([id, w]) => ({ id, w }));
  const ids = [];
  for (let i = 0; i < n; i++) {
    ids.push(weightedPick(entries));
  }
  return shuffleInPlace(ids);
}

/**
 * 补货（中等）：
 * - 菜单线性权重 + 温和存量调节
 * - 枢纽仅在为 0 时小幅抬权
 * - 订单缺料软保底约 18%～28%
 *
 * @param {Record<string, number>} stockCounts
 * @param {Record<string, number>} orderDemand
 */
export function pickRefillMaterialId(stockCounts = {}, orderDemand = {}) {
  const menuWeights = getMaterialWeights();
  const baseEntries = [];
  const shortEntries = [];

  for (const [id, base] of menuWeights) {
    const have = stockCounts[id] || 0;
    const needByOrders = orderDemand[id] || 0;
    const short = Math.max(0, needByOrders - have);

    // 存量：空了略抬；堆太多略压（幅度比「保姆版」弱）
    let stockMult = 1;
    const softCap = HUB_MATERIALS.has(id) ? 3 : 2;
    if (have === 0) stockMult = 1.35;
    else if (have === 1) stockMult = 1.05;
    else if (have >= softCap) stockMult = 0.45;
    else if (have >= 2) stockMult = 0.75;

    // 枢纽：只有桌上为 0 时小抬，不维持「至少 2」
    let hubMult = 1;
    if (HUB_MATERIALS.has(id) && have === 0) {
      hubMult = 1.4;
    }

    baseEntries.push({ id, w: Math.max(0.01, base * stockMult * hubMult) });

    if (short > 0) {
      const shortW = base * (1 + Math.min(short, 3) * 0.3);
      shortEntries.push({ id, w: shortW });
    }
  }

  if (shortEntries.length) {
    const pityChance = Math.min(
      ORDER_PITY_CHANCE_CAP,
      ORDER_PITY_CHANCE_BASE + (shortEntries.length - 1) * ORDER_PITY_PER_EXTRA_SHORT
    );
    if (Math.random() < pityChance) {
      return weightedPick(shortEntries);
    }
  }

  return weightedPick(baseEntries);
}

/** 当前桌上原料数量（仅统计已放上的格） */
export function countStockFromSlots(slots) {
  /** @type {Record<string, number>} */
  const counts = {};
  if (!slots) return counts;
  for (const s of slots) {
    if (!s?.materialId) continue;
    counts[s.materialId] = (counts[s.materialId] || 0) + 1;
  }
  return counts;
}

/** 用当前库存能否做出该配方（支持 1～N 种原料） */
export function recipeDoableWithStock(recipe, stockCounts = {}) {
  const ings = recipe?.ingredients || [];
  if (!ings.length) return false;
  /** @type {Record<string, number>} */
  const need = {};
  for (const id of ings) {
    need[id] = (need[id] || 0) + 1;
  }
  for (const [id, n] of Object.entries(need)) {
    if ((stockCounts[id] || 0) < n) return false;
  }
  return true;
}

function filterRecipesByOrderCap(pool, orderCounts, maxSame) {
  if (!Number.isFinite(maxSame)) return pool;
  return pool.filter(r => (orderCounts[r.result] || 0) < maxSame);
}

function pickRecipeFromPools(list, stockCounts, orderCounts, maxSame) {
  if (!list.length) return null;

  const doable = list.filter(r => recipeDoableWithStock(r, stockCounts));
  let pool = list;
  if (doable.length && Math.random() < CRAFTABLE_ORDER_BIAS) {
    const cappedDoable = filterRecipesByOrderCap(doable, orderCounts, maxSame);
    const cappedAll = filterRecipesByOrderCap(list, orderCounts, maxSame);
    pool = cappedDoable.length ? cappedDoable : cappedAll;
  } else {
    pool = filterRecipesByOrderCap(list, orderCounts, maxSame);
  }

  if (!pool.length) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * 统计场上未交付的同款饮品需求数
 * @param {Array<{ phase?: string, order?: object, fulfilling?: boolean }>} customers
 */
export function countActiveOrdersByDrink(customers = []) {
  /** @type {Record<string, number>} */
  const counts = {};
  for (const c of customers) {
    if (c.phase === 'leave' || c.phase === 'done' || c.phase === 'success') continue;
    if (c.fulfilling) continue;
    for (const item of getOrderItems(c.order)) {
      if (item.delivered || !item.id) continue;
      counts[item.id] = (counts[item.id] || 0) + 1;
    }
  }
  return counts;
}

/** @returns {{ id: string, name: string, delivered: boolean }[]} */
export function getOrderItems(order) {
  if (!order) return [];
  if (Array.isArray(order.items) && order.items.length) {
    return order.items;
  }
  if (order.id) {
    return [{ id: order.id, name: order.name || order.id, delivered: !!order.delivered }];
  }
  return [];
}

export function orderNeedsDrink(order, drinkId) {
  if (!drinkId) return false;
  return getOrderItems(order).some((item) => !item.delivered && item.id === drinkId);
}

export function isOrderComplete(order) {
  const items = getOrderItems(order);
  return items.length > 0 && items.every((item) => item.delivered);
}

/** @returns {boolean} 是否成功标记一件 */
export function markOrderItemDelivered(order, drinkId) {
  const item = getOrderItems(order).find((i) => !i.delivered && i.id === drinkId);
  if (!item) return false;
  item.delivered = true;
  return true;
}

/**
 * 点单：优先桌上能做的成品（中等偏好）
 * @param {Record<string, number>} stockCounts
 * @param {{ orderCounts?: Record<string, number>, maxSameOrder?: number, maxAddonCount?: number, difficultyTier?: number }} [options]
 * @returns {{ id: string, name: string } | null}
 */
export function pickOrderFromStock(stockCounts = {}, options = {}) {
  let list;
  if (options.difficultyTier != null) {
    list = getRecipesForDifficultyTier(options.difficultyTier);
  } else if (options.maxAddonCount != null) {
    list = getCraftableRecipes().filter((r) => getRecipeAddonCount(r) <= options.maxAddonCount);
  } else {
    list = getCraftableRecipes();
  }
  if (!list.length) {
    list = getCraftableRecipes().filter((r) => getRecipeAddonCount(r) === 0);
  }
  if (!list.length) return { id: 'plain_water', name: '白水' };

  const orderCounts = options.orderCounts || {};
  const maxSame = options.maxSameOrder ?? MAX_SAME_ORDER_ON_FIELD;
  const recipe = pickRecipeFromPools(list, stockCounts, orderCounts, maxSame);
  if (!recipe) return null;

  const item = getItem(recipe.result);
  return { id: recipe.result, name: item?.name || recipe.name || recipe.result };
}

/**
 * 生成完整顾客订单（1～2 杯）
 * @param {Record<string, number>} stockCounts
 * @param {Record<string, number>} orderCounts
 * @param {{ allowDual?: boolean, difficultyTier?: number, maxAddonCount?: number }} [options]
 * @returns {{ items: Array<{id:string,name:string,delivered:boolean}>, id: string, name: string } | null}
 */
export function pickCustomerOrder(stockCounts = {}, orderCounts = {}, options = {}) {
  const tierOpts = {
    orderCounts,
    difficultyTier: options.difficultyTier,
    maxAddonCount: options.maxAddonCount,
  };
  const first = pickOrderFromStock(stockCounts, tierOpts);
  if (!first) return null;

  const items = [{ id: first.id, name: first.name, delivered: false }];
  const allowDual = !!options.allowDual;
  if (allowDual && Math.random() < DUAL_ORDER_CHANCE) {
    const nextCounts = {
      ...orderCounts,
      [first.id]: (orderCounts[first.id] || 0) + 1,
    };
    const second = pickOrderFromStock(stockCounts, { ...tierOpts, orderCounts: nextCounts });
    if (second) {
      items.push({ id: second.id, name: second.name, delivered: false });
    }
  }

  return {
    items,
    id: items[0].id,
    name: items[0].name,
  };
}
