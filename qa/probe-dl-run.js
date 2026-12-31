/* 探针运行器：以隔离数据目录启动真实主进程，跑 qa/probe-dl-scroll.js 并打印结果。
 * 运行：node qa/probe-dl-run.js */
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const DATA_DIR = path.join(os.tmpdir(), 'xlc-probe-dl-' + process.pid);
try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'probe-dl-scroll.js'),
  LMC_SMOKE_DATA_DIR: DATA_DIR
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
const onData = (d) => { const s = d.toString(); buf += s; process.stdout.write(s); };
child.stdout.on('data', onData);
child.stderr.on('data', onData);

const timer = setTimeout(() => {
  console.error('\n[FAIL] 探针超时（120 秒）');
  try { child.kill(); } catch (_) {}
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}
  process.exit(3);
}, 120000);

child.on('exit', () => {
  clearTimeout(timer);
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}
  console.log('\n==== 探针结束 ====');
  process.exit(0);
});
