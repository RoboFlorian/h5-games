// 玩法配置：原料 / 成品实体与合成配方表

export const MATERIALS = [
  { id: 'water',        name: '水',     sprite: 'pl_water.png' },
  { id: 'tea_leaves',   name: '茶叶',   sprite: 'pl_tea.png' },
  { id: 'coffee_bean',  name: '咖啡豆', sprite: 'pl_coffee.png' },
  { id: 'cocoa_powder', name: '可可粉', sprite: 'pl_cocoa.png' },
  { id: 'milk',         name: '牛奶',   sprite: 'pl_milk.png' },
  { id: 'strawberry',   name: '草莓',   sprite: 'pl_strawberry.png' },
  { id: 'mango',        name: '芒果',   sprite: 'pl_mango.png' },
  { id: 'lemon',        name: '柠檬',   sprite: 'pl_lemon.png' },
  { id: 'peach',        name: '蜜桃',   sprite: 'pl_peach.png' },
];

// 原料区 布局点 id 参考（实际以 layout 的 12 格为准，开局随机填满）
export const MATERIAL_SLOT_IDS = [
  'mp0', 'mp1', 'mp2', 'mp3',
  'mp4', 'mp5', 'mp6', 'mp7',
  'mp8', 'mp9', 'mp10', 'mp11',
];

/**
 * 饮品实体
 * tier: 'product' = 成品（进交付区出餐）
 * enabled: false = 暂时不进游戏（不合成、不图鉴、不刷顾客订单）
 */
export const DRINKS = [
  { id: 'tea',              name: '茶',       sprite: 'sp_tea.png',      tier: 'product' },
  { id: 'coffee',           name: '咖啡',     sprite: 'sp_coffee.png',   tier: 'product' },
  { id: 'cocoa',            name: '可可',     sprite: 'sp_cocoa.png',    tier: 'product' },
  { id: 'strawberry_milk',  name: '草莓奶',   sprite: 'sp_smilk.png',    tier: 'product' },
  { id: 'mango_milk',       name: '芒果奶',   sprite: 'sp_mmilk.png',    tier: 'product' },
  { id: 'lemon_water',      name: '柠檬水',   sprite: 'sp_lemonwater.png', tier: 'product' },
  { id: 'peach_water',      name: '蜜桃水',   sprite: 'sp_peachwater.png', tier: 'product' },
  // 暂时不刷：不合成、不图鉴、不点单；恢复时去掉 enabled:false 即可
  { id: 'milk_tea',         name: '奶茶',     sprite: 'sp_milktea.png',  tier: 'product', enabled: false },
  { id: 'latte',            name: '拿铁',     sprite: 'sp_latté.png',    tier: 'product', enabled: false },
  // 以下成品图暂缺：补上 sprite 后即可开放合成与图鉴展示
  { id: 'mocha',            name: '摩卡',     sprite: null, tier: 'product' },
  { id: 'strawberry_tea',   name: '草莓茶',   sprite: null, tier: 'product' },
  { id: 'mango_milk_tea',   name: '芒果奶茶', sprite: null, tier: 'product' },
  { id: 'lemon_tea',        name: '柠檬茶',   sprite: null, tier: 'product' },
  { id: 'peach_milk_tea',   name: '蜜桃奶茶', sprite: null, tier: 'product' },
];

/**
 * 合成配方：ingredients / result 全部是实体 id，不是资源文件名
 * 成品进入交付区出餐
 *
 * 说明：若 result 的 sprite 为 null，或 enabled === false，
 * 则游戏内不合成、不图鉴、不刷单。
 */
export const RECIPES = [
  { name: '茶',       ingredients: ['water', 'tea_leaves'],        result: 'tea' },
  { name: '咖啡',     ingredients: ['water', 'coffee_bean'],       result: 'coffee' },
  { name: '可可',     ingredients: ['milk', 'cocoa_powder'],       result: 'cocoa' },
  { name: '草莓奶',   ingredients: ['strawberry', 'milk'],         result: 'strawberry_milk' },
  { name: '芒果奶',   ingredients: ['mango', 'milk'],              result: 'mango_milk' },
  { name: '柠檬水',   ingredients: ['lemon', 'water'],             result: 'lemon_water' },
  { name: '蜜桃水',   ingredients: ['peach', 'water'],             result: 'peach_water' },
  { name: '奶茶',     ingredients: ['milk', 'tea'],                result: 'milk_tea' },
  { name: '拿铁',     ingredients: ['milk', 'coffee'],             result: 'latte' },
  // 暂无成品资源，开放前保持 result.sprite = null
  { name: '摩卡',     ingredients: ['coffee', 'cocoa_powder'],     result: 'mocha' },
  { name: '草莓茶',   ingredients: ['tea_leaves', 'strawberry'],   result: 'strawberry_tea' },
  { name: '芒果奶茶', ingredients: ['milk_tea', 'mango'],          result: 'mango_milk_tea' },
  { name: '柠檬茶',   ingredients: ['lemon', 'tea'],               result: 'lemon_tea' },
  { name: '蜜桃奶茶', ingredients: ['peach', 'milk_tea'],          result: 'peach_milk_tea' },
];

function recipeKey(a, b) {
  return [a, b].slice().sort().join('|');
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

/** 仅收录「当前开放」的配方，关闭的饮品不会参与合成查找 */
const RECIPE_MAP = new Map(
  RECIPES
    .filter(r => isDrinkEnabled(r.result))
    .map(r => [recipeKey(r.ingredients[0], r.ingredients[1]), r])
);

/** 查找两种实体对应的配方；无则返回 null（含暂时关闭的饮品） */
export function findRecipe(idA, idB) {
  if (!idA || !idB) return null;
  return RECIPE_MAP.get(recipeKey(idA, idB)) || null;
}

/** 当前可合成 / 图鉴展示 / 顾客点单的配方 */
export function getCraftableRecipes() {
  return RECIPES.filter(r => isDrinkEnabled(r.result));
}
