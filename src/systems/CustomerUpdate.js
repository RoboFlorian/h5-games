// 顾客进出场状态机：走路、说话、等待、离场
import {
  SPRITES,
  SPEAK_MS,
  SPEAK_TOGGLE_MS,
  WAIT_MS,
  ANGER_THRESHOLD_MS,
  SUCCESS_FLASH_MS,
  WALK_SPEED,
  WALK_BOB_AMP,
  WALK_BOB_HZ,
} from './CustomerConstants.js';

export function walkBob(c, now) {
  const t = (now - (c.walkT0 || now)) / 1000;
  // 平滑正弦上下颠，不用 abs（abs 会在谷底折一下，看起来像卡帧）
  c.bobY = Math.sin(t * Math.PI * 2 * WALK_BOB_HZ) * WALK_BOB_AMP;
}

export function clearBob(c) {
  c.bobY = 0;
}

/** 匀速靠近目标，返回是否已到达 */
export function moveToward(c, targetX, dt) {
  const dx = targetX - c.x;
  const speed = c.walkSpeed || WALK_SPEED;
  const step = speed * dt;
  if (Math.abs(dx) <= step) {
    c.x = targetX;
    return true;
  }
  c.x += Math.sign(dx) * step;
  return false;
}

/**
 * @param {import('./CustomerManager.js').CustomerManager} mgr
 */
export function updateCustomers(mgr, now) {
  for (const c of mgr.customers) {
    // 单帧最大 33ms，避免卡顿后一次跳太远；也不要把步长锁在 50ms 造成肉眼可见的「一格一格」
    const rawDt = (now - (c._lastTick || now)) / 1000;
    const dt = Math.min(1 / 30, Math.max(0, rawDt));
    c._lastTick = now;
    const elapsed = now - c.phaseT0;

    if (c.phase === 'enter') {
      c.alpha = 1;
      c.sprite = SPRITES.walk;
      c.flip = c.fromLeft;
      walkBob(c, now);
      if (moveToward(c, c.targetX, dt)) {
        clearBob(c);
        c.phase = 'turn';
        c.phaseT0 = now;
        c.sprite = SPRITES.idle;
        c.flip = false;
      }
    } else if (c.phase === 'turn') {
      clearBob(c);
      c.sprite = SPRITES.idle;
      c.flip = false;
      c.showBubble = true;
      c.bubbleReveal = 0;
      c.phase = 'speak';
      c.phaseT0 = now;
    } else if (c.phase === 'speak') {
      clearBob(c);
      c.showBubble = true;
      const t = Math.min(1, elapsed / SPEAK_MS);
      c.bubbleReveal = 1 - Math.pow(1 - t, 3);
      const toggle = Math.floor(elapsed / SPEAK_TOGGLE_MS) % 2 === 0;
      c.speakOn = toggle;
      c.sprite = toggle ? SPRITES.speak : SPRITES.idle;
      c.flip = false;
      if (elapsed >= SPEAK_MS) {
        c.speakOn = false;
        c.sprite = SPRITES.idle;
        c.bubbleReveal = 1;
        c.phase = 'wait';
        c.phaseT0 = now;
        c.remainMs = WAIT_MS;
      }
    } else if (c.phase === 'wait') {
      clearBob(c);
      c.showBubble = true;
      c.bubbleReveal = 1;
      c.remainMs = Math.max(0, WAIT_MS - elapsed);
      const angry = c.forceAngry || (!c.forceCalm && c.remainMs <= ANGER_THRESHOLD_MS);
      c.sprite = angry ? SPRITES.angerIdle : SPRITES.idle;
      c.flip = false;
      if (elapsed >= WAIT_MS) {
        c.showBubble = false;
        c.outcome = c.outcome || 'fail';
        c.phase = 'leave';
        c.phaseT0 = now;
        c.walkT0 = now;
        c._leaveFrom = c.x;
        c.sprite = (c.forceAngry || !c.forceCalm) ? SPRITES.angerWalk : SPRITES.walk;
        c.flip = !c.fromLeft;
        if (c.outcome === 'fail' && !c._scored) {
          c._scored = true;
          if (mgr.onOrderComplete) mgr.onOrderComplete({ customer: c, success: false });
        }
        mgr._notifyLeft();
      }
    } else if (c.phase === 'success') {
      // 交付成功：气泡短暂展示淡出订单 + 绿√，再离场
      clearBob(c);
      c.showBubble = true;
      c.fulfilling = true;
      c.forceCalm = true;
      c.forceAngry = false;
      c.sprite = SPRITES.idle;
      c.flip = false;
      const t = Math.min(1, elapsed / SUCCESS_FLASH_MS);
      c.bubbleReveal = 1;
      c.orderFade = 1 - t * 0.82;
      c.checkProgress = 1 - Math.pow(1 - t, 3);
      if (elapsed >= SUCCESS_FLASH_MS) {
        c.showBubble = false;
        c.orderFade = 0;
        c.checkProgress = 1;
        c.phase = 'leave';
        c.phaseT0 = now;
        c.walkT0 = now;
        c._leaveFrom = c.x;
        c.sprite = SPRITES.walk;
        c.flip = !c.fromLeft;
        mgr._notifyLeft();
      }
    } else if (c.phase === 'leave') {
      c.alpha = 1;
      const useAngerWalk = c.outcome === 'success'
        ? false
        : (c.forceAngry || !c.forceCalm);
      c.sprite = useAngerWalk ? SPRITES.angerWalk : SPRITES.walk;
      c.flip = !c.fromLeft;
      walkBob(c, now);
      if (moveToward(c, c.leaveX, dt)) {
        c.phase = 'done';
      }
    }
  }
  mgr.customers = mgr.customers.filter(c => c.phase !== 'done');
}
