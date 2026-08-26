// 顾客常量：贴图文件名与各阶段时长

export const SPRITES = {
  idle: 'human1.png',
  walk: 'human2.png',
  speak: 'human_speak.png',
  angerIdle: 'anger1.png',
  angerWalk: 'anger2.png',
};

export const SPEAK_MS = 2000;
export const SPEAK_TOGGLE_MS = 220;
export const WAIT_MS = 25000;
export const ANGER_THRESHOLD_MS = 5000;
/** 交付成功：气泡内订单淡出 + 绿√，再离场 */
export const SUCCESS_FLASH_MS = 720;
/** 走路匀速（设计像素/秒），距离越远只是走得更久，速度不变 */
export const WALK_SPEED = 96;
/** 颠簸幅度（像素）；略小更不「一顿一顿」 */
export const WALK_BOB_AMP = 2.5;
/** 颠簸频率（Hz） */
export const WALK_BOB_HZ = 1.6;

/** 订单气泡尺寸（设计像素）
 * 双杯改为上下叠放，宽度与单杯相同，避免相邻顾客气泡横向遮挡
 */
export const ORDER_BUBBLE_W = 112;
export const ORDER_BUBBLE_H = 92;
export const ORDER_BUBBLE_H_DUAL = 148;
export const ORDER_BUBBLE_GAP = 8;
export const ORDER_BUBBLE_TAIL = 10;
export const ORDER_DRINK_MAX_W = 84;
export const ORDER_DRINK_MAX_H = 72;
/** 双杯上下叠：略缩小单杯贴图 */
export const ORDER_DRINK_MAX_W_DUAL = 70;
export const ORDER_DRINK_MAX_H_DUAL = 56;

/** @param {number} itemCount */
export function getOrderBubbleSize(itemCount = 1) {
  if (itemCount > 1) {
    return { w: ORDER_BUBBLE_W, h: ORDER_BUBBLE_H_DUAL };
  }
  return { w: ORDER_BUBBLE_W, h: ORDER_BUBBLE_H };
}
