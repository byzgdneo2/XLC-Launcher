/* 拓展插件（社区插件）自测运行器（离线，不联网；会真开面板窗口，但窗口在自测环境下不显示）
 * 运行：node qa/e2e-plugin-selftest.js
 * 原理：以 LMC_SMOKE_PLUGIN=1 启动真实主进程（electron .），主进程跑 pluginSelfTest()
 *       （C 系列：包校验 / 权限归一化 / 安装落盘 / 面板窗口与桥 / 授权闸门 / 卸载 / 示例插件真跑），
 *       把结果落到 qa/out/plugin-selftest.log 并打印「[PLUGIN-TEST] PASS / N 项」，然后自己退出。
 *
 * 为什么必须自动守着：插件包来自网友，启动器是「照着包里的 plugin.json 解压 + 授权」的那一方。
 * 校验规则一旦被改松（zip-slip、可执行文件、id 冲突、权限越权），坏处不会当场报错，
 * 而是变成「某个用户的启动器被一个 zip 写花了」—— 这类问题必须在 CI 层面拦住。 */
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

/* 隔离数据目录：自测会在 <DATA_DIR>/plugins 里造一个临时插件，绝不碰用户真实的 XLC数据 */
const DATA_DIR = path.join(os.tmpdir(), 'xlc-pluginselftest-' + process.pid);
try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}
const LOG = path.join(__dirname, 'out', 'plugin-selftest.log');
try { fs.rmSync(LOG, { force: true }); } catch (_) {}

const env = Object.assign({}, process.env, {
  LMC_SMOKE_PLUGIN: '1',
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
  /* 判定只看落盘日志 / [PLUGIN-TEST] 标记，不看退出码（Windows 下主进程 stdout 常常拿不到） */
  let log = '';
  try { log = fs.readFileSync(LOG, 'utf8'); } catch (_) {}
  const src = log || buf;
  const m = src.match(/\[PLUGIN-TEST\] (PASS|FAIL)( \d+)?/);
  const pass = !!m && m[1] === 'PASS';
  if (log) console.log('\n---- qa/out/plugin-selftest.log ----\n' + log);
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
  process.exit(pass ? 0 : (code || 1));
});
