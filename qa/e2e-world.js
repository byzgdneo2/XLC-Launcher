/* 世界下载页 端到端测试运行器
 * 运行：node qa/e2e-world.js
 * 原理：以 LMC_SMOKE_UI_JS 启动真实主进程（无窗口），在真实窗口 + 真实 IPC + 真实网络里跑 qa/world-ui.js。
 *       会真的向 CurseForge 镜像（MCIM 免 key 代理）发搜索 / 详情请求，约 15~40 秒。 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'world-ui.js'),
  LMC_SMOKE_TIMEOUT: '300'
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

console.log('[setup] 启动真实窗口（无窗口模式）执行 world-ui.js …');
const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
const onData = (d) => { buf += d.toString(); };
child.stdout.on('data', onData);
child.stderr.on('data', onData);

const timer = setTimeout(() => {
  console.log('\n[FAIL] 测试超时（180 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 180000);

let finished = false;
function finish(code) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  /* 结果只认「本进程 pid 的那份落盘文件」：读固定名会读到并发实例的 PASS，形成假通过 */
  let res = buf;
  try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
  const pass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
  const rows = res.split('\n').filter(l => /^(PASS|FAIL) /.test(l));
  console.log('\n---- 断言明细 ----');
  rows.forEach(l => console.log('  ' + l));
  const summary = (res.match(/\[UI-JS\] \w+ · \d+\/\d+ PASS/) || [''])[0];
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
  if (summary) console.log('  ' + summary);
  process.exit(pass ? 0 : (code || 1));
}

child.on('exit', (code) => finish(code));
