/* 导航护栏端到端的运行器：node qa/e2e-webguard.js
 * 真正的测试在 qa/webguard-e2e-main.js（要用 Electron 跑 BrowserView）。
 * 这里只负责拉起 Electron 子进程、转发输出、判 PASS。 */
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const env = Object.assign({}, process.env);
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

const child = spawn(ELECTRON, [path.join(__dirname, 'webguard-e2e-main.js')], {
  cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe']
});
require('./kill-tree')(child);

let buf = '';
const onData = (d) => { const s = d.toString(); buf += s; process.stdout.write(s); };
child.stdout.on('data', onData);
child.stderr.on('data', onData);

const timer = setTimeout(() => {
  console.log('\n[FAIL] 测试超时（90 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 90000);

let finished = false;
function finish(code) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  const pass = /==== 全部 PASS ====/.test(buf) && !/^FAIL /m.test(buf);
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' ====');
  process.exit(pass ? 0 : 1);
}
child.on('close', finish);
