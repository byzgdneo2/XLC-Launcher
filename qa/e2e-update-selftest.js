/* 版本号解析 / 比较的纯函数自测运行器（离线，不联网）
 * 运行：node qa/e2e-update-selftest.js
 * 原理：以 LMC_SMOKE_UPDATE=1 启动真实主进程（electron .），主进程会跑
 *       updateParserSelfTest()（T1..T22，含 T16b~T16f 的版本阶段与「跳过快照版更新」判定），
 *       把结果落到 qa/out/update-selftest.log 并打印「[UPDATE-TEST] PASS / N 项」，然后自己退出。
 *
 * 为什么单独一个 runner：这些断言以前只能手敲 electron 命令才跑得到，没进回归。
 * 版本号比较是发版链路的核心 —— 改坏了不会崩，只会让「更新检测」静默说错话
 * （踩过：本机 1.1-snapshot1 被判成比线上 1.0 老，设置里于是提示「发现新版本 1.0」），
 * 所以必须自动守着。 */
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

/* 隔离数据目录：自测进程也可能读写 config，绝不碰用户真实的 XLC数据 */
const DATA_DIR = path.join(os.tmpdir(), 'xlc-updateselftest-' + process.pid);
try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}
const LOG = path.join(__dirname, 'out', 'update-selftest.log');
try { fs.rmSync(LOG, { force: true }); } catch (_) {}

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UPDATE: '1',
  LMC_SMOKE_DATA_DIR: DATA_DIR
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child); /* 运行器被中断时也要把 electron 收掉 */
let buf = '';
const onData = (d) => { const s = d.toString(); buf += s; process.stdout.write(s); };
child.stdout.on('data', onData);
child.stderr.on('data', onData);

function cleanup() { try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {} }

const timer = setTimeout(() => {
  console.error('\n[FAIL] 自测超时（120 秒），强制结束');
  try { child.kill(); } catch (_) {}
  cleanup();
  process.exit(3);
}, 120000);

child.on('exit', (code) => {
  clearTimeout(timer);
  cleanup();
  /* 判定只看落盘日志 / [UPDATE-TEST] 标记，不看退出码（Windows 下主进程 stdout 常常拿不到） */
  let log = '';
  try { log = fs.readFileSync(LOG, 'utf8'); } catch (_) {}
  const src = log || buf;
  const m = src.match(/\[UPDATE-TEST\] (PASS|FAIL)( \d+)?/);
  const pass = !!m && m[1] === 'PASS';
  if (log) console.log('\n---- qa/out/update-selftest.log ----\n' + log);
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
  process.exit(pass ? 0 : (code || 1));
});
