/* CSS 变量契约 · 真浏览器验证 · 端到端运行器
 * 运行：node qa/e2e-cssvar.js
 * 原理：以 LMC_SMOKE_UI_JS 启动真实主进程（无窗口），在真实 Chromium 里跑 qa/cssvar-ui.js，
 *       让浏览器真的把颜色算一遍 —— 静态扫描看不出「声明被浏览器丢弃」。
 * 本测试不需要任何夹具（纯 DOM 探针，不碰游戏目录），跑完自动清理进程树。 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'cssvar-ui.js'),
  LMC_SMOKE_TIMEOUT: '180'
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

console.log('[setup] 启动真实窗口（无窗口模式）执行 cssvar-ui.js …');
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
  /* 结果以「本进程 pid 的那份落盘文件」为准（Windows 下主进程 stdout 会丢） */
  let res = buf;
  try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
  /* 只认主进程写的 [UI-JS] PASS 总标记：逐条 PASS 行不代表全部通过 */
  const pass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
  const rows = res.split('\n').filter(l => /^(PASS|FAIL) /.test(l));
  console.log('\n---- 断言明细 ----');
  rows.forEach(l => console.log('  ' + l));
  const summary = (res.match(/CSS 变量契约 · 真浏览器验证 \d+\/\d+/) || [''])[0];
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
  if (summary) console.log('  ' + summary);
  process.exit(pass ? 0 : (code || 1));
}

child.on('exit', (code) => finish(code));
