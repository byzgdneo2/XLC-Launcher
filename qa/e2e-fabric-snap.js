/* Fabric @ 26.4 快照版 真实安装 端到端测试运行器
 * 运行：node qa/e2e-fabric-snap.js
 *
 * 用户报的 bug 的最终验收：26.4-snapshot-2 支持 Fabric，但启动器显示「不支持」。
 * 本测试在隔离的临时 gameDir 里真的把 Fabric 装到 26.4-snapshot-2 上，装完清理。
 * 隔离方式（2026-10-04 修复）：改用 LMC_SMOKE_DATA_DIR + LMC_SMOKE_GAME_DIR 两个环境变量。
 * 旧写法「改写 qa/lmc.config.json」是无效的 —— 主进程读的是 DATA_DIR 下的配置，
 * 导致真装测试会写进用户的真实 .minecraft（已造成过污染）。
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const fixture = path.join(__dirname, 'fixture-fabric-snap');
const dataDir = path.join(__dirname, 'fixture-fabric-snap-data');
fs.rmSync(fixture, { recursive: true, force: true });
fs.rmSync(dataDir, { recursive: true, force: true });
fs.mkdirSync(fixture, { recursive: true });
fs.mkdirSync(dataDir, { recursive: true });

/* 隔离目录里复用用户已有的 assets 内容寻址缓存（junction 方式，只补齐缺失对象，不覆盖不删除）。
   原因：assets 是一万多个小文件（本机真实目录已累积 11560 个 / 2.3G），
   在空目录里从零下载要几十分钟，240s 的安装超时必然失败 —— 这是 S4 假失败的根因，
   跟安装代码无关（Minecraft 本身就是跨实例共享 assets 缓存）。
   想测「从零下 assets」的话设 LMC_SMOKE_ASSETS_SRC=off 关掉复用。 */
const ASSETS_SRC = process.env.LMC_SMOKE_ASSETS_SRC || 'D:\\PCL 正式版 2.13.0.1\\.minecraft\\assets';
const assetsLink = path.join(fixture, 'assets');
let assetsLinked = false;
if (ASSETS_SRC !== 'off' && fs.existsSync(ASSETS_SRC)) {
  try {
    fs.symlinkSync(ASSETS_SRC, assetsLink, 'junction');
    assetsLinked = true;
    console.log('[setup] 复用 assets 缓存（junction）→ ' + ASSETS_SRC);
  } catch (e) {
    console.log('[setup] assets 复用失败，将从零下载：' + e.message);
  }
}
function removeAssetsLink() {
  /* 必须先摘掉 junction 再递归删目录，否则可能顺着链接删到用户的真实 assets */
  if (!assetsLinked) return;
  try { fs.unlinkSync(assetsLink); } catch (_) { try { fs.rmdirSync(assetsLink); } catch (__) {} }
  assetsLinked = false;
}

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'fabric-snap-ui.js'),
  LMC_SMOKE_TIMEOUT: '400',
  LMC_SMOKE_DATA_DIR: dataDir,
  LMC_SMOKE_GAME_DIR: fixture
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

console.log('[setup] 隔离 gameDir=' + fixture);
console.log('[setup] 隔离 dataDir=' + dataDir);
console.log('[setup] 启动真实窗口（无窗口模式）执行 fabric-snap-ui.js …');
const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
const onData = (d) => { buf += d.toString(); };
child.stdout.on('data', onData);
child.stderr.on('data', onData);

const timer = setTimeout(() => {
  console.log('\n[FAIL] 测试超时（420 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 420000);

let finished = false;
function finish(code) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  /* 清掉隔离目录（可能装了几百 MB）——先摘 assets junction，避免误删真实缓存 */
  removeAssetsLink();
  try { fs.rmSync(fixture, { recursive: true, force: true }); } catch (_) {}
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (_) {}
  let res = buf;
  try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
  const pass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
  const rows = res.split('\n').filter(l => /^(PASS|FAIL) /.test(l));
  console.log('\n---- 断言明细 ----');
  rows.forEach(l => console.log('  ' + l));
  const summary = (res.match(/\[UI-JS\] \w+ · \d+\/\d+ PASS/) || [''])[0];
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
  if (summary) console.log('  ' + summary);
  console.log('[cleanup] 已删除隔离的 gameDir / dataDir');
  process.exit(pass ? 0 : (code || 1));
}

child.on('exit', (code) => finish(code));
