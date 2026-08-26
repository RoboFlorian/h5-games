// 一次性静态检查：加载全部模块，并核对主流程关键引用
import { pathToFileURL } from 'url';
import { readdirSync, statSync } from 'fs';
import { join, dirname, sep } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith('.js')) out.push(p);
  }
  return out;
}

const files = walk(join(root, 'src')).filter((f) => !f.endsWith(`${sep}main.js`) && !f.endsWith('/main.js'));
let ok = 0;
let fail = 0;
for (const f of files) {
  try {
    await import(pathToFileURL(f).href);
    ok += 1;
  } catch (e) {
    fail += 1;
    console.error('IMPORT_FAIL', f, e.message);
  }
}

// 主流程符号抽检
const { Game } = await import(pathToFileURL(join(root, 'src/core/Game.js')).href);
const { randRange, nextSpawnAfterAttempt, nextSpawnAfterLeave } = await import(
  pathToFileURL(join(root, 'src/core/CustomerSpawnSchedule.js')).href
);
const { drawGameFrame } = await import(pathToFileURL(join(root, 'src/core/GameDraw.js')).href);
const { bindPlayPointer } = await import(pathToFileURL(join(root, 'src/core/PlayInput.js')).href);

const mustBeFn = [
  ['Game', Game],
  ['randRange', randRange],
  ['nextSpawnAfterAttempt', nextSpawnAfterAttempt],
  ['nextSpawnAfterLeave', nextSpawnAfterLeave],
  ['drawGameFrame', drawGameFrame],
  ['bindPlayPointer', bindPlayPointer],
];
for (const [name, v] of mustBeFn) {
  if (typeof v !== 'function' && typeof v !== 'undefined') {
    // Game is class = function
  }
  if (typeof v !== 'function') {
    console.error('SYMBOL_FAIL', name, typeof v);
    fail += 1;
  }
}

// 核对 Game.prototype 关键方法还在
for (const m of ['startRound', 'enterTestMode', 'endRound', '_tickRound', '_ensureGameLoop', 'draw', 'requestDraw']) {
  if (typeof Game.prototype[m] !== 'function') {
    console.error('METHOD_FAIL', m);
    fail += 1;
  }
}

console.log(JSON.stringify({ ok, fail, files: files.length }));
if (fail > 0) process.exit(1);
