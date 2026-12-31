/* 世界 3D 预览：真实渲染运行器（不造夹具，用本机真实配置与真实存档）
 * 运行：node qa/e2e-world3d.js
 * 前置：本机有 Java 25（没有的话主进程会自动下载运行时）；首次会下载 BlueMap CLI。
 * 会把渲染产物写到 XLC数据/bluemap/maps/<hash>，跑完不清理（下次预览直接复用）。
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: process.env.LMC_QA_UI || path.join(__dirname, 'world3d-ui.js'),
  LMC_SMOKE_TIMEOUT: '700',
  /* 真实的配置 / 数据目录（冒烟模式默认会隔离到 %TEMP%，那样只剩一个空示例实例） */
  LMC_DATA_DIR: process.env.LMC_DATA_DIR || ROOT
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;
delete env.XLC_BM_FAKE;

console.log('[setup] 用本机真实配置启动（真渲染，可能耗时数分钟）…');
const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
child.stdout.on('data', d => { buf += d.toString(); });
child.stderr.on('data', d => { buf += d.toString(); });

const timer = setTimeout(() => {
  console.log('\n[FAIL] 超时（700 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 700000);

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
  if (!pass && !rows.length) console.log(buf.slice(-4000));
  process.exit(pass ? 0 : (code || 1));
}
child.on('exit', code => finish(code));
