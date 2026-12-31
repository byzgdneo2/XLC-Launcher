/* 「启动游戏 / 关闭游戏」按钮端到端测试运行器
 * 运行：node qa/e2e-launchbtn.js
 * 走隔离数据目录（不碰真实配置）；预置离线账户避免「还没有玩家账户」引导窗盖住界面。 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const DATA = path.join(__dirname, 'fixture-launchbtn-data');
fs.mkdirSync(DATA, { recursive: true });
/* 没有账户时启动会弹引导窗盖住主页 —— 测的就不是启动按钮了 */
const CFG = path.join(DATA, 'lmc.config.json');
try {
  const c = fs.existsSync(CFG) ? JSON.parse(fs.readFileSync(CFG, 'utf8')) : {};
  if (!Array.isArray(c.accounts) || !c.accounts.length) {
    c.accounts = [{ name: 'QA', type: 'offline', uuid: '00000000000000000000000000000001' }];
    c.activeAccount = 'QA';
    fs.writeFileSync(CFG, JSON.stringify(c, null, 2));
    console.log('[setup] 夹具配置已补账户，避免弹出无账户引导窗');
  }
} catch (e) { console.log('[setup] 配置预置失败（不影响主流程）', e.message); }

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'launchbtn-ui.js'),
  LMC_SMOKE_TIMEOUT: '180',
  LMC_SMOKE_DATA_DIR: DATA
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

console.log('[setup] 启动真实窗口（无窗口模式）执行 launchbtn-ui.js …');
const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
const onData = (d) => { buf += d.toString(); };
child.stdout.on('data', onData);
child.stderr.on('data', onData);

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
  process.exit(pass ? 0 : (code || 1));
}

child.on('exit', (code) => finish(code));
