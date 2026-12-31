/* 版本更新功能端到端测试运行器
 * 运行：node qa/e2e-update.js
 * 原理：以 LMC_SMOKE_UI_JS 启动真实主进程（electron .），
 *       在真实窗口 + 真实 IPC 环境里执行 qa/update-ui.js 并回传结果；
 *       其中包含一次真实网络检测（访问开发者发布的官方下载页）。 */
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron')); // electron 可执行文件路径

/* 数据目录隔离：本测试会写 config（seenVersion）并建一个离线账户来验证「已有账户不提示」，
   必须落在临时目录，绝不能碰用户真实的 DATA_DIR（曾经踩过测试污染真实目录的坑）。 */
const DATA_DIR = path.join(os.tmpdir(), 'xlc-update-test-' + process.pid);
try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'update-ui.js'),
  LMC_SMOKE_DATA_DIR: DATA_DIR,
  /* 1.2 起更新检测是「GitHub 优先、官网兜底」双通道；本测要验的是官网兜底通道的
     直链解析（T14/T15），开发态设 XLC_UPDATE_URL 可封闭到页面源，保证结果确定性。
     GitHub 通道的解析逻辑由离线自测（updateParserSelfTest T16m~T16r）覆盖。 */
  /* 站点 2026-11-13 起改成分享码访问：不带 ?sharecode= 的页面是「链接不完整」、网盘直链是 403。
     这里跟 main.js 的官网地址保持一致（同一串），否则这条测试会去撞一个 403 页面。 */
  XLC_UPDATE_URL: 'https://neo2-pan.app.workbuddy.host/index5.html?sharecode=AN4WYT6D57'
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

const timer = setTimeout(() => {
  console.error('\n[FAIL] 测试超时（300 秒），强制结束');
  try { child.kill(); } catch (_) {}
  cleanup();
  process.exit(3);
}, 300000);

/* 测试会在下载目录留下一个小探针文件，结束时清掉；隔离的数据目录也一并清掉 */
function cleanup() {
  const dirs = [];
  try { dirs.push(path.join(os.homedir(), 'Downloads')); } catch (_) {}
  for (const d of dirs) {
    const f = path.join(d, 'xlc-update-probe.html');
    try { if (fs.existsSync(f)) { fs.unlinkSync(f); console.log('[cleanup] 已删除探针文件 ' + f); } } catch (e) { console.log('[cleanup] 删除失败: ' + e.message); }
  }
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); console.log('[cleanup] 已删除隔离数据目录 ' + DATA_DIR); } catch (_) {}
}

child.on('exit', (code) => {
  clearTimeout(timer);
  cleanup();
  const pass = /\[UI-JS\] PASS/.test(buf);
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
  process.exit(pass ? 0 : (code || 1));
});
