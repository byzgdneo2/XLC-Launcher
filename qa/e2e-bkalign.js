/* 存档备份 / 模组清单对齐 端到端测试运行器
 * 运行：node qa/e2e-bkalign.js
 * 原理：造一份隔离的游戏目录（qa/fixture-bk-game，含 1 个存档 + 3 个假 mods）
 *       与隔离数据目录（qa/fixture-bk-data），以 LMC_SMOKE_UI_JS 启动真实主进程与真实窗口，
 *       在真实 IPC 下跑 qa/bkalign-ui.js。
 *
 * 为什么是「插件 + 页面注入」而不是纯插件：这两个内置插件要往**宿主页面**里插东西
 * （存档详情的「备份存档」按钮 / 联机页的卡片），钩子只能在渲染进程里跑，
 * 所以必须真开一个窗口、真的点进去看，光跑主进程 IPC 测不出来。
 */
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
const DATA = path.join(__dirname, 'fixture-bk-data');
const GAME = path.join(__dirname, 'fixture-bk-game');
const { makeWorld, flatChunks } = require(path.join(__dirname, 'lib-saves-fixture.js'));

/* ---- 夹具（每次运行前重建：备份会往数据目录里写东西，不能留上一次的状态） ---- */
fs.rmSync(GAME, { recursive: true, force: true });
fs.rmSync(DATA, { recursive: true, force: true });
const savesDir = path.join(GAME, 'saves');
fs.mkdirSync(savesDir, { recursive: true });
makeWorld(savesDir, '备份测试世界', { chunks: flatChunks(2), lastPlayed: 1790700000000, seed: '20260101' });
/* 全局 mods：3 个假 jar（内容不同，保证 sha1 不同），用来验清单生成与差异 */
const modsDir = path.join(GAME, 'mods');
fs.mkdirSync(modsDir, { recursive: true });
fs.writeFileSync(path.join(modsDir, 'sodium-fabric-0.6.9.jar'), Buffer.alloc(2048, 1));
fs.writeFileSync(path.join(modsDir, 'iris-fabric-1.8.0.jar'), Buffer.alloc(3072, 2));
fs.writeFileSync(path.join(modsDir, 'cloth-config-15.0.1.jar'), Buffer.alloc(1024, 3));
/* 非模组文件：不该进清单 */
fs.writeFileSync(path.join(modsDir, 'readme.txt'), 'not a mod');

fs.mkdirSync(DATA, { recursive: true });
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: 'QABackup',
  activeAccount: 'QABackup',
  gameDir: GAME,
  seenVersion: appVersion,        /* 写成当前版本：开机公告不挡界面 */
  defaultVersion: ''
}, null, 2), 'utf8');
console.log('[setup] 夹具已重建：' + GAME + '（备份测试世界 + 3 个假模组）');

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: process.env.LMC_QA_UI || path.join(__dirname, 'bkalign-ui.js'),
  LMC_SMOKE_TIMEOUT: '240',
  LMC_SMOKE_DATA_DIR: DATA
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

console.log('[setup] 启动真实窗口（无窗口模式）执行 bkalign-ui.js …');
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
