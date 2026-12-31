/* 手柄控制插件端到端测试运行器
 * 运行：node qa/e2e-gamepad.js
 * 原理：以 LMC_SMOKE_UI_JS 启动真实主进程（electron .），
 *       在真实窗口 + 真实 IPC 环境里执行 qa/gamepad-ui.js ——
 *       该脚本把 navigator.getGamepads 换成假手柄，用真按键/摇杆输入驱动插件逻辑。 */
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron')); // electron 可执行文件路径

/* 数据目录隔离：本测试会改插件开关与手柄设置（写 config），
   必须落在临时目录，绝不能碰用户真实的 DATA_DIR。 */
const DATA_DIR = path.join(os.tmpdir(), 'xlc-gamepad-test-' + process.pid);
try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'gamepad-ui.js'),
  LMC_SMOKE_DATA_DIR: DATA_DIR
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child); /* 运行器被中断时也要把 electron 收掉，否则桌面留窗口 */
let buf = '';
const onData = (d) => {
  const s = d.toString();
  buf += s;
  process.stdout.write(s);
};
child.stdout.on('data', onData);
child.stderr.on('data', onData);

const cleanup = () => { try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {} };

const timer = setTimeout(() => {
  console.error('\n[FAIL] 测试超时（240 秒），强制结束');
  try { child.kill(); } catch (_) {}
  cleanup();
  process.exit(3);
}, 240000);

child.on('exit', (code) => {
  clearTimeout(timer);
  const pass = /\[UI-JS\] PASS/.test(buf);
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
  cleanup();
  process.exit(pass ? 0 : (code || 1));
});
