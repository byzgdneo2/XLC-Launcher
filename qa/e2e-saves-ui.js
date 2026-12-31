/* 存档预览 端到端测试运行器
 * 运行：node qa/e2e-saves-ui.js
 * 原理：造一份隔离的游戏目录（qa/fixture-saves-game）+ 隔离数据目录（qa/fixture-saves-data），
 *       以 LMC_SMOKE_UI_JS 启动真实主进程与真实窗口，在真实 IPC 下跑 qa/saves-ui.js。
 * 夹具：两个存档 —— ①「有区块的世界」（region/r.0.0.mca 有 2×2 区块，用来验地图与缩略图）
 *                              ②「空世界」（region/ 空目录，用来验 noRegion 提示）
 * 每跑一次都重建夹具：会被测试改内存快照，也会写预览图，不能留上一次的状态。
 * 存档夹具的构造工具在 qa/lib-saves-fixture.js（与 qa/saves-smoke.js 共用）。 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
/* 当前版本号从 main.js 读，避免每次改版本都要回来改这里 */
const appVersion = (() => {
  try {
    const mm = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return mm ? mm[1] : '';
  } catch (_) { return ''; }
})();
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const DATA = path.join(__dirname, 'fixture-saves-data');
const GAME = path.join(__dirname, 'fixture-saves-game');
const { makeWorld, flatChunks } = require(path.join(__dirname, 'lib-saves-fixture.js'));

/* ---- 夹具（每次运行前重建） ---- */
fs.rmSync(GAME, { recursive: true, force: true });
const savesDir = path.join(GAME, 'saves');
fs.mkdirSync(savesDir, { recursive: true });
makeWorld(savesDir, '有区块的世界', { chunks: flatChunks(2), lastPlayed: 1790700000000, seed: '123456789' });
makeWorld(savesDir, '空世界', { emptyRegion: true, lastPlayed: 1790600000000, seed: '987654321' });
fs.mkdirSync(DATA, { recursive: true });
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: 'QASave',
  activeAccount: 'QASave',
  gameDir: GAME,
  seenVersion: appVersion        /* 写成当前版本：开机公告不挡界面（这测的是存档页） */
}, null, 2), 'utf8');
console.log('[setup] 夹具已重建：' + GAME + '（有区块的世界 / 空世界）');

const env = Object.assign({}, process.env, {
  /* LMC_QA_UI 可临时换成别的脚本（排查用），默认跑正式的 saves-ui.js */
  LMC_SMOKE_UI_JS: process.env.LMC_QA_UI || path.join(__dirname, 'saves-ui.js'),
  LMC_SMOKE_TIMEOUT: '240',
  LMC_SMOKE_DATA_DIR: DATA
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

console.log('[setup] 启动真实窗口（无窗口模式）执行 saves-ui.js …');
const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
const onData = (d) => { buf += d.toString(); };
child.stdout.on('data', onData);
child.stderr.on('data', onData);

const timer = setTimeout(() => {
  console.log('\n[FAIL] 测试超时（260 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 260000);

let finished = false;
function finish(code) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  let res = buf;
  try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
  const pass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
  const rows = res.split('\n').filter(l => /^(PASS|FAIL|DBG) /.test(l));
  console.log('\n---- 断言明细 ----');
  rows.forEach(l => console.log('  ' + l));
  const summary = (res.match(/\[UI-JS\] \w+ · \d+\/\d+ PASS/) || [''])[0];
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
  if (summary) console.log('  ' + summary);
  process.exit(pass ? 0 : (code || 1));
}

child.on('exit', (code) => finish(code));
