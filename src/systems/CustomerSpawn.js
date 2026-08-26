// 顾客刷怪选位：左右进场与空位规则
import { SPRITES, WAIT_MS, WALK_SPEED } from './CustomerConstants.js';
import {
  pickCustomerOrder,
  countActiveOrdersByDrink,
  SINGLE_ORDER_SPAWN_LIMIT,
} from './MaterialSpawnPolicy.js';

/** 按 x 从左到右：[左, 中, 右] */
export function slotIndexesByX(slots) {
  return slots
    .map((s, i) => ({ i, x: s.x ?? 0 }))
    .sort((a, b) => a.x - b.x)
    .map(o => o.i);
}

/**
 * 左侧进场 → 只能左/中；右侧进场 → 只能中/右
 * @returns {{ fromLeft: boolean, slotIndex: number } | null}
 */
export function pickSideAndSlot(mgr, freeIndexes) {
  if (!freeIndexes.length) return null;
  const byX = slotIndexesByX(mgr.slots);
  const leftIdx = byX[0];
  const midIdx = byX[1];
  const rightIdx = byX[2];

  const fromLeftSlots = [leftIdx, midIdx].filter(i => i != null && freeIndexes.includes(i));
  const fromRightSlots = [midIdx, rightIdx].filter(i => i != null && freeIndexes.includes(i));

  const sides = [];
  if (fromLeftSlots.length) sides.push({ fromLeft: true, slots: fromLeftSlots });
  if (fromRightSlots.length) sides.push({ fromLeft: false, slots: fromRightSlots });
  if (!sides.length) return null;

  let side;
  if (sides.length === 1) {
    side = sides[0];
  } else if (mgr._lastFromLeft == null) {
    side = sides[Math.floor(Math.random() * sides.length)];
  } else {
    const same = sides.find(s => s.fromLeft === mgr._lastFromLeft);
    const other = sides.find(s => s.fromLeft !== mgr._lastFromLeft);
    const roll = Math.random();
    if (roll < 0.35 && same) side = same;
    else if (roll < 0.8 && other) side = other;
    else side = sides[Math.floor(Math.random() * sides.length)];
  }

  const slotIndex = side.slots[Math.floor(Math.random() * side.slots.length)];
  mgr._lastFromLeft = side.fromLeft;
  return { fromLeft: side.fromLeft, slotIndex };
}

/** 创建并登记一位顾客；无可用订单时跳过 */
export function spawnCustomer(mgr, { slotIndex, fromLeft, forceAngry, forceCalm }) {
  const slot = mgr.slots[slotIndex];
  if (!slot) return false;

  const stock =
    typeof mgr.getMaterialStock === 'function' ? (mgr.getMaterialStock() || {}) : {};
  const orderCounts = countActiveOrdersByDrink(mgr.customers);
  const spawnIndex = (mgr.spawnedCount || 0) + 1;
  const allowDual = spawnIndex > SINGLE_ORDER_SPAWN_LIMIT;
  const order = pickCustomerOrder(stock, orderCounts, { allowDual });
  if (!order) return false;

  for (const item of order.items) {
    mgr._ensureDrinkImage(item.id);
  }

  const W = mgr.getDesignWidth?.() ?? 390;
  const margin = mgr.getOffscreenMarginX?.() ?? 90;
  const startX = fromLeft ? -margin : W + margin;
  const endX = fromLeft ? -margin : W + margin;

  mgr.spawnedCount = spawnIndex;
  mgr.customers.push({
    id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    slotIndex,
    fromLeft,
    forceAngry: !!forceAngry,
    forceCalm: !!forceCalm,
    order,
    phase: 'enter',
    phaseT0: performance.now(),
    _lastTick: performance.now(),
    x: startX,
    y: slot.y,
    baseY: slot.y,
    targetX: slot.x,
    leaveX: endX,
    _enterFrom: startX,
    scale: mgr.getSlotScale(slot),
    walkSpeed: WALK_SPEED * (0.92 + Math.random() * 0.16),
    sprite: SPRITES.walk,
    flip: fromLeft,
    alpha: 1,
    bobY: 0,
    walkT0: performance.now(),
    showBubble: false,
    speakOn: false,
    remainMs: WAIT_MS,
  });

  mgr._ensureLoop();
  if (mgr.onFrame) mgr.onFrame();
  return true;
}
