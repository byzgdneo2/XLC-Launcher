/* 下载页「皮肤」三来源 端到端运行器（会真的访问 LittleSkin 公开接口，属网络型用例）
 * 运行：node qa/e2e-skinstation.js
 *
 * 隔离数据目录 + 一个离线账户 QASkin，断言在 qa/skinstation-ui.js。
 * 网络不通时 S1 会报 FAIL —— 那是外部依赖，不是本仓库回归（见 README 的用例分类）。
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const DATA = path.join(__dirname, 'fixture-skinstation-data');
const GAME = path.join(__dirname, 'fixture-skinstation-game');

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
    { name: 'QASkin', type: 'offline', uuid: '0000000000000000000000000000abce', model: 'classic', skin: null }
  ]
}, null, 2), 'utf8');
console.log('[setup] 夹具已重建：' + DATA);

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: process.env.LMC_QA_UI || path.join(__dirname, 'skinstation-ui.js'),
  LMC_SMOKE_TIMEOUT: '200',
  LMC_SMOKE_DATA_DIR: DATA
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

console.log('[setup] 启动真实窗口执行 skinstation-ui.js …');
const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
child.stdout.on('data', d => { buf += d.toString(); });
child.stderr.on('data', d => { buf += d.toString(); });

const timer = setTimeout(() => {
  console.log('\n[FAIL] 测试超时（200 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 200000);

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
