// 顾客刷怪时间：离场后 / 尝试生成后的下一次延迟

export function randRange(min, max) {
  return min + Math.random() * (max - min);
}

/** @returns {number|null} 建议的下一刷时间戳；null 表示不改 */
export function nextSpawnAfterLeave(now, freeSlots, currentSpawnAt) {
  if (freeSlots <= 0) return null;

  const roll = Math.random();
  let delay;
  if (roll < 0.5) delay = randRange(180, 750);
  else if (roll < 0.82) delay = randRange(750, 1700);
  else delay = randRange(1700, 3200);

  const at = now + delay;
  if (!currentSpawnAt || at < currentSpawnAt) return at;
  return null;
}

/** @returns {number} 下一刷时间戳 */
export function nextSpawnAfterAttempt(now, { spawned, occupied, free }) {
  if (free <= 0) return now + 1e9;

  if (!spawned) return now + randRange(350, 900);

  const roll = Math.random();
  let delay;
  if (occupied <= 0) {
    delay = randRange(200, 700);
  } else if (occupied === 1) {
    delay = randRange(350, 1200);
  } else if (occupied === 2) {
    if (roll < 0.4) delay = randRange(500, 1500);
    else if (roll < 0.75) delay = randRange(1800, 3400);
    else delay = randRange(3400, 5200);
  } else {
    delay = randRange(2500, 4500);
  }
  return now + delay;
}
