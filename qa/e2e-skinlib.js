/* 皮肤库 / 皮肤查询 端到端运行器
 * 运行：node qa/e2e-skinlib.js
 *
 * 隔离数据目录（LMC_SMOKE_DATA_DIR），配置里预置一个离线账户 QASkin，
 * 断言写在 qa/skinlib-ui.js，跑在真实主进程 + 真实 preload 下（真写盘、真去重、真删文件）。
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const DATA = path.join(__dirname, 'fixture-skinlib-data');
const GAME = path.join(__dirname, 'fixture-skinlib-game');

const appVersion = (() => {
  try {
    const mm = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return mm ? mm[1] : '';
  } catch (_) { return ''; }
})();

fs.rmSync(DATA, { recursive: true, force: true });
fs.rmSync(GAME, { recursive: true, force: true });
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(path.join(GAME, 'versions'), { recursive: true });

fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: 'QASkin',
  activeAccount: 'QASkin',
  gameDir: GAME,
  seenVersion: appVersion,
  accounts: [
    { name: 'QASkin', type: 'offline', uuid: '0000000000000000000000000000abcd', model: 'classic', skin: null }
  ]
}, null, 2), 'utf8');
console.log('[setup] 夹具已重建：' + DATA + '（离线账户 QASkin，皮肤库空）');

/* 复现「同内容只存在于账户副本里」：套用皮肤会复制成 skin_<账户>_<ts>.png。
   这里预置一张这样的副本（内容 = assets/skin-steve.png，不进库列表），再让 UI 脚本导入同一张图：
   去重若命中副本，就会「导入成功但列表里没有」—— 账户设置里「导入皮肤不显示」的 bug。
   注入的 base64 由主控读文件后替换，保证两边字节完全一致。 */
const SAMPLE = fs.readFileSync(path.join(ROOT, 'assets', 'skin-steve.png'));
fs.mkdirSync(path.join(DATA, 'skins'), { recursive: true });
fs.writeFileSync(path.join(DATA, 'skins', 'skin_QAOLD_1700000000000.png'), SAMPLE);
fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
const uiRun = path.join(__dirname, 'out', 'skinlib-ui-run.js');
fs.writeFileSync(uiRun,
  fs.readFileSync(process.env.LMC_QA_UI || path.join(__dirname, 'skinlib-ui.js'), 'utf8')
    .replace('__QA_SKIN_B64__', SAMPLE.toString('base64')), 'utf8');

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: uiRun,
  LMC_SMOKE_TIMEOUT: '120',
  LMC_SMOKE_DATA_DIR: DATA
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

console.log('[setup] 启动真实窗口（无窗口模式）执行 skinlib-ui.js …');
const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
child.stdout.on('data', d => { buf += d.toString(); });
child.stderr.on('data', d => { buf += d.toString(); });

const timer = setTimeout(() => {
  console.log('\n[FAIL] 测试超时（120 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 120000);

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
  if (!pass && !rows.length) console.log(buf.slice(-3000));
  process.exit(pass ? 0 : (code || 1));
}
child.on('exit', code => finish(code));
