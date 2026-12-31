'use strict';
/* 下载恢复器面板自检 运行器（给 run-regression.sh 用；它只会 `node qa/xxx.js`）
 * 真正干活的是 qa/plugin-rescue-check.js（在 electron 渲染进程里打桩跑面板）。 */
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const env = Object.assign({}, process.env);
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

const child = spawn(ELECTRON, [path.join(__dirname, 'plugin-rescue-check.js')], {
  cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe']
});
require('./kill-tree')(child);
let buf = '';
const onData = (d) => { const s = d.toString(); buf += s; process.stdout.write(s); };
child.stdout.on('data', onData);
child.stderr.on('data', onData);

const timer = setTimeout(() => {
  console.log('\n[FAIL] 下载恢复器面板自检超时（120 秒）');
  try { child.kill(); } catch (_) {}
  process.exit(3);
}, 120000);

child.on('exit', (code) => {
  clearTimeout(timer);
  const pass = /==== 下载恢复器面板: PASS/.test(buf) && !/^FAIL /m.test(buf);
  process.exit(pass ? 0 : (code || 1));
});
