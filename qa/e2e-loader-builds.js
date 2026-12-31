/* 加载器「选择版本」验证运行器（真实联网）。
 * 运行：bash qa/run-regression.sh loader-builds（或 env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS node qa/e2e-loader-builds.js）
 * 原理：以 LMC_SMOKE_UI_JS 启动真实主进程，在真实窗口里执行 qa/loader-builds-ui.js，
 *       结果落盘 qa/out/ui-js-result-<pid>.log，stdout 里带 [UI-JS] PASS / FAIL。
 * 需要联网：会真实访问 Fabric / Forge / NeoForge / Quilt 的上游元数据（Quilt 较慢，给足超时）。 */
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

/* 隔离数据目录：绝不能让测试碰到真实游戏目录 / 配置 */
const DATA_DIR = path.join(os.tmpdir(), 'xlc-lb-' + process.pid);
try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}
fs.mkdirSync(DATA_DIR, { recursive: true });

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'loader-builds-ui.js'),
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
  console.error('\n[FAIL] 测试超时（240 秒），强制结束');
  try { child.kill(); } catch (_) {}
  process.exit(3);
}, 240000);

child.on('exit', (code) => {
  clearTimeout(timer);
  const pass = /\[UI-JS\] PASS/.test(buf);
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
  process.exit(pass ? 0 : (code || 1));
});
