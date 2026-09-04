// 玩法配置：原料 / 成品实体与合成配方表

/**
 * 货架原料（与 CupBrew / 货架贴图 id 一致）
 * sprite 相对 assets/item/
 */
export const MATERIALS = [
  { id: 'water', name: '水', sprite: 'water.png' },
  { id: 'tea', name: '茶叶', sprite: 'tea.png' },
  { id: 'coffee', name: '咖啡粉', sprite: 'coffee.png' },
  { id: 'milk', name: '牛奶', sprite: 'milk.png' },
  { id: 'lemon', name: '柠檬', sprite: 'lemon.png' },
  { id: 'baboo', name: '珍珠', sprite: 'baboo.png' },
  { id: 'scream', name: '奶油', sprite: 'scream.png' },
  { id: 'starsugar', name: '星星糖', sprite: 'starsugar.png' },
  { id: 'sugar', name: '白糖', sprite: 'sugar.png' },
];

/**
 * 饮品实体
 * tier: 'product' = 成品（进交付区出餐）
 * enabled: false = 暂时不进游戏（不合成、不图鉴、不刷顾客订单）
 * sprite 为托盘杯成品贴图（assets/item/）
 */
export const DRINKS = [
  { id: 'plain_water', name: '白水', sprite: 'wb.png', tier: 'product' },
  { id: 'brewed_tea', name: '茶', sprite: 'tb.png', tier: 'product' },
  { id: 'cafe', name: '咖啡', sprite: 'cb.png', tier: 'product' },
  { id: 'lemon_water', name: '柠檬水', sprite: 'lwb.png', tier: 'product' },
  { id: 'lemon_tea', name: '柠檬茶', sprite: 'lwb1.png', tier: 'product' },
  { id: 'milk_cup', name: '牛奶', sprite: 'mb.png', tier: 'product' },
  { id: 'sweet_milk', name: '甜牛奶', sprite: 'mb.png', tier: 'product' },
  // 阶段外观：牛奶+珍珠 → mb-1；白糖不改贴图（甜牛奶仍用 mb，珍珠甜奶仍用 mb-1）
  { id: 'pearl_milk', name: '珍珠奶', sprite: 'mb-1.png', tier: 'product', enabled: false },
  { id: 'pearl_sweet_milk', name: '珍珠甜奶', sprite: 'mb-1.png', tier: 'product' },
  { id: 'milk_tea', name: '奶茶', sprite: 'mt.png', tier: 'product' },
  { id: 'pearl_milk_tea', name: '珍珠奶茶', sprite: 'mtb.png', tier: 'product' },
  { id: 'latte', name: '拿铁', sprite: 'lb.png', tier: 'product' },
  { id: 'latte_star', name: '拿铁星', sprite: 'lb1.png', tier: 'product' },
];

/**
 * 合成配方：ingredients / result 全部是实体 id
 *
 * 外观是「阶段变化」：杯里每多一种料，立刻重新匹配；
 * 只要当前原料集合「包含」某配方的全部原料，就切到该成品贴图；
 * 若同时满足多个配方，取原料种类最多的那个（更完整的阶段）。
 * 若已加水/牛奶且原料不是任何配方子集 → 废品 fail（failb.png）；
 * 还没加液体时，干料混错也不显示废液（仍是空杯外观）。
 *
 * 原料 id tea = 茶叶（货架料）；成品「茶」是 brewed_tea（tb.png）
 * 例：水 → 白水；再加茶叶 → 茶；再加柠檬 → 柠檬茶
 * 例：水 → 白水；再加咖啡粉 → 咖啡；再加奶油 → 拿铁；再加星星糖 → 拿铁星
 * 例：牛奶 → mb；再加白糖 → 甜牛奶（外观仍 mb）；再加珍珠 → 珍珠甜奶（mb-1）
 * 例：牛奶 → mb；再加珍珠 → 珍珠奶阶段（mb-1，白糖不改外观）；再加白糖 → 珍珠甜奶
 * 例：牛奶 → mb；再加茶叶 → 奶茶；再加珍珠 → 珍珠奶茶
 */
export const RECIPES = [
  { name: '白水', ingredients: ['water'], result: 'plain_water' },
  { name: '茶', ingredients: ['water', 'tea'], result: 'brewed_tea' },
  { name: '咖啡', ingredients: ['water', 'coffee'], result: 'cafe' },
  { name: '柠檬水', ingredients: ['water', 'lemon'], result: 'lemon_water' },
  { name: '柠檬茶', ingredients: ['water', 'lemon', 'tea'], result: 'lemon_tea' },
  { name: '牛奶', ingredients: ['milk'], result: 'milk_cup' },
  { name: '甜牛奶', ingredients: ['milk', 'sugar'], result: 'sweet_milk' },
  { name: '珍珠奶', ingredients: ['milk', 'baboo'], result: 'pearl_milk' },
  { name: '珍珠甜奶', ingredients: ['milk', 'baboo', 'sugar'], result: 'pearl_sweet_milk' },
  { name: '奶茶', ingredients: ['milk', 'tea'], result: 'milk_tea' },
  { name: '珍珠奶茶', ingredients: ['milk', 'tea', 'baboo'], result: 'pearl_milk_tea' },
  { name: '拿铁', ingredients: ['water', 'coffee', 'scream'], result: 'latte' },
  { name: '拿铁星', ingredients: ['water', 'coffee', 'scream', 'starsugar'], result: 'latte_star' },
];

/** 空杯 / 透明杯身贴图 */
export const EMPTY_CUP_SPRITE = 'touming.png';
/** 杯身玻璃层（与空杯同一张） */
export const CUP_GLASS_SPRITE = 'touming.png';
/** 液体遮罩：只露出杯内液体区域 */
export const CUP_MASK_SPRITE = 'mask.png';
export const CUP_GLASS_URL = `./assets/item/${CUP_GLASS_SPRITE}`;
export const CUP_MASK_URL = `./assets/item/${CUP_MASK_SPRITE}`;
/** 配错废品杯贴图（作为液体覆盖层） */
export const FAIL_CUP_SPRITE = 'failb.png';
/** 托盘杯废品外观 id（不是可交付饮品） */
export const FAIL_CUP_VISUAL = 'fail';

/**
 * 杯内「小料层」原料：画在液体层之上（与液体分开）
 * 对应贴图见 CUP_TOPPING_SPRITES；无可用贴图时退回整杯成品图
 */
export const CUP_TOPPING_INGREDIENTS = [];

/**
 * 小料层贴图（相对 assets/item/，建议与杯子同尺寸，仅含小料+透明底）
 * 当前无独立小料层资源，留空；珍珠等走整杯成品图
 */
export const CUP_TOPPING_SPRITES = {};

/**
 * 当小料层可贴图可用时，成品改用「纯液体」贴图（去掉烘焙进图里的珍珠等）
 * key = 成品 id，value = 液体贴图文件名
 */
export const DRINK_LIQUID_SPRITE = {
  pearl_milk: 'mb.png',
  pearl_sweet_milk: 'mb.png',
  pearl_milk_tea: 'mt.png',
};

export function cupToppingSpriteUrl(kind) {
  const file = CUP_TOPPING_SPRITES[kind];
  return file ? `./assets/item/${file}` : null;
}

/** 杯态里应画在小料层的原料 id 列表 */
export function getCupToppingIds(st) {
  if (!st) return [];
  const out = [];
  for (const id of CUP_TOPPING_INGREDIENTS) {
    if (st[id]) out.push(id);
  }
  return out;
}
const ITEM_MAP = new Map([
  ...MATERIALS.map(m => [m.id, { ...m, kind: 'material' }]),
  ...DRINKS.map(d => [d.id, {
    ...d,
    kind: 'drink',
    tier: d.tier || 'product',
    sprite: d.sprite || null,
    enabled: d.enabled !== false,
  }]),
]);

export function getItem(id) {
  return ITEM_MAP.get(id) || null;
}

/** 饮品是否在当前版本开放（合成 / 图鉴 / 顾客刷单） */
export function isDrinkEnabled(id) {
  const item = getItem(id);
  if (!item || item.kind !== 'drink') return false;
  return item.enabled !== false && !!item.sprite;
}

/** 查找成品的合成配方 */
export function getRecipeForResult(resultId) {
  if (!resultId) return null;
  return RECIPES.find(r => r.result === resultId && isDrinkEnabled(r.result)) || null;
}

/** 配方原料名，如「水+茶叶」 */
export function formatRecipeIngredientNames(recipe) {
  if (!recipe?.ingredients?.length) return '';
  return recipe.ingredients.map(id => getItem(id)?.name || id).join('+');
}

/** 水 / 牛奶：饮品基底（可同杯添加；无对应配方时按废品处理） */
export const BASE_INGREDIENTS = new Set(['water', 'milk']);

/**
 * 订单气泡下方要显示的原料 id 列表（不含基底）
 * @param {string} drinkId
 * @returns {string[]}
 */
export function getBubbleAddonIngredients(drinkId) {
  const recipe = getRecipeForResult(drinkId);
  if (!recipe?.ingredients?.length) return [];
  return recipe.ingredients.filter(id => !BASE_INGREDIENTS.has(id));
}

/** 当前可合成 / 图鉴展示 / 顾客点单的配方 */
export function getCraftableRecipes() {
  return RECIPES.filter(r => isDrinkEnabled(r.result));
}

/**
 * 杯态路径 / 阶段外观用的配方（含 enabled:false 的中间阶段，如珍珠奶）
 * 只要成品有贴图即可参与匹配
 */
export function getPathRecipes() {
  return RECIPES.filter((r) => {
    const item = getItem(r.result);
    return !!(item && item.kind === 'drink' && item.sprite);
  });
}

/** 配方额外原料数（不含水/牛奶基底） */
export function getRecipeAddonCount(recipe) {
  const ings = recipe?.ingredients || [];
  return ings.filter((id) => !BASE_INGREDIENTS.has(id)).length;
}

/** 珍珠原料：第二次升档（tier≥2）才解锁（不跟第一次 +1 料一起出） */
export const BABOO_MIN_TIER = 2;

/**
 * 某配方在当前难度档是否可用
 * 规则：额外料种数 ≤ 档位；含珍珠的还要再等 BABOO_MIN_TIER
 * @param {{ ingredients?: string[] }} recipe
 * @param {number} [tier=3]
 */
export function isRecipeAllowedForTier(recipe, tier = 3) {
  const t = Math.max(0, Math.min(3, tier | 0));
  if (getRecipeAddonCount(recipe) > t) return false;
  const ings = recipe?.ingredients || [];
  if (ings.includes('baboo') && t < BABOO_MIN_TIER) return false;
  return true;
}

/**
 * 按难度档过滤路径配方：未解锁的高阶饮品路线不算合法
 * tier 0 仅基底；1 允许 +1 料（不含珍珠）；2 允许 +2 且开放珍珠；3 全开
 * @param {number} [tier=3]
 */
export function getPathRecipesForTier(tier = 3) {
  return getPathRecipes().filter((r) => isRecipeAllowedForTier(r, tier));
}

/** 配方使用的基底：water / milk / null */
export function getRecipeBase(recipe) {
  const ings = recipe?.ingredients || [];
  if (ings.includes('water')) return 'water';
  if (ings.includes('milk')) return 'milk';
  return null;
}

/** 杯内已点亮的原料 id 列表 */
export function getCupIngredientIds(st) {
  if (!st) return [];
  return Object.keys(st).filter(id => !!st[id]);
}

/**
 * 杯内原料是否仍在某条配方路线上（集合是该配方的子集）
 * @param {Record<string, boolean>} st
 * @param {number} [difficultyTier=3] 当前难度档，限制可用配方
 */
export function isCupStateOnRecipePath(st, difficultyTier = 3) {
  const keys = getCupIngredientIds(st);
  if (!keys.length) return true;
  return getPathRecipesForTier(difficultyTier).some((r) => {
    const ings = r.ingredients || [];
    return keys.every(id => ings.includes(id));
  });
}

/**
 * 根据杯内已加原料，匹配当前阶段成品 id；匹配不到返回 null（空杯/未成形）
 * 规则：有基底时按配方匹配（原料种数最多优先）；无基底时不算成品
 * 注意：配错废品请用 isCupStateOnRecipePath / resolveTrayCupVisualId，本函数只匹配合法成品
 * @param {Record<string, boolean>} st
 * @param {number} [difficultyTier=3]
 * @returns {string|null}
 */
export function resolveDrinkFromCupState(st, difficultyTier = 3) {
  if (!st) return null;
  if (!isCupStateOnRecipePath(st, difficultyTier)) return null;
  if (!st.water && !st.milk) return null;

  const list = getPathRecipesForTier(difficultyTier)
    .slice()
    .sort((a, b) => (b.ingredients?.length || 0) - (a.ingredients?.length || 0));
  for (const r of list) {
    const ings = r.ingredients || [];
    if (!ings.length) continue;
    if (ings.every(id => !!st[id])) return r.result;
  }
  return null;
}

/**
 * 托盘杯外观 id：empty / fail / 成品 id
 * 无液体（水/牛奶）时绝不显示 fail——固体混错不会变成废液
 * @param {Record<string, boolean>} st
 * @param {number} [difficultyTier=3]
 * @returns {string}
 */
export function resolveTrayCupVisualId(st, difficultyTier = 3) {
  const keys = getCupIngredientIds(st);
  if (!keys.length) return 'empty';
  const hasLiquid = !!(st.water || st.milk);
  if (!isCupStateOnRecipePath(st, difficultyTier)) {
    return hasLiquid ? FAIL_CUP_VISUAL : 'empty';
  }
  return resolveDrinkFromCupState(st, difficultyTier) || 'empty';
}

/** 托盘杯外观：empty / fail / 成品 id → assets/item 文件名 */
export function getTrayCupSpriteFilename(visualId) {
  if (!visualId || visualId === 'empty') return EMPTY_CUP_SPRITE;
  if (visualId === FAIL_CUP_VISUAL) return FAIL_CUP_SPRITE;
  const drink = getItem(visualId);
  if (drink?.kind === 'drink' && drink.sprite) return drink.sprite;
  return EMPTY_CUP_SPRITE;
}

export function trayCupSpriteUrl(visualId) {
  return `./assets/item/${getTrayCupSpriteFilename(visualId)}`;
}

/** 全部托盘杯成品贴图路径（预加载用） */
export function allTrayCupSpriteUrls() {
  const urls = [
    CUP_GLASS_URL,
    CUP_MASK_URL,
    `./assets/item/${FAIL_CUP_SPRITE}`,
  ];
  for (const d of DRINKS) {
    if (d.sprite) urls.push(`./assets/item/${d.sprite}`);
  }
  for (const file of Object.values(DRINK_LIQUID_SPRITE)) {
    if (file) urls.push(`./assets/item/${file}`);
  }
  for (const file of Object.values(CUP_TOPPING_SPRITES)) {
    if (file) urls.push(`./assets/item/${file}`);
  }
  return [...new Set(urls)];
}
