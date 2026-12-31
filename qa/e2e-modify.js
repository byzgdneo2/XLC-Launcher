/* 游戏设置「修改」页（PCL 式组件行）· 端到端运行器
 * 运行：node qa/e2e-modify.js
 *
 * 不需要真实 .minecraft：两个夹具实例（QA-Fab = Fabric 0.16.9 / MC 1.21.11 带 fabric-api jar；
 * QA-Van = 原版 / MC 1.20.4），联网通道在 UI 脚本里桩掉，只有「删除 Fabric API」走真实 IPC。
 * 删除是否真的落盘由本进程在子进程退出后核对（渲染层看不见文件）。
 * 数据目录隔离（LMC_SMOKE_DATA_DIR）并预置离线账户（免引导窗）与 seenVersion（免公告弹窗）。 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const DATA = path.join(__dirname, 'fixture-modata');
const GAME = path.join(__dirname, 'fixture-mogame');
const FAB_DIR = path.join(GAME, 'versions', 'QA-Fab');
const VAN_DIR = path.join(GAME, 'versions', 'QA-Van');
fs.rmSync(GAME, { recursive: true, force: true });
fs.mkdirSync(path.join(FAB_DIR, 'mods'), { recursive: true });
fs.mkdirSync(VAN_DIR, { recursive: true });
/* Fabric 实例：mainClass 认 Fabric，fabric-loader 库认版本；clientVersion 是真实 MC 版本 */
fs.writeFileSync(path.join(FAB_DIR, 'QA-Fab.json'), JSON.stringify({
  id: 'QA-Fab', clientVersion: '1.21.11',
  mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
  libraries: [{ name: 'net.fabricmc:fabric-loader:0.16.9' }],
  arguments: { jvm: [], game: [] }, type: 'release'
}, null, 2));
fs.writeFileSync(path.join(FAB_DIR, 'QA-Fab.jar'), 'not-a-real-jar');
/* 实例 mods 里放一个 fabric-api jar（mods 目录存在 → 版本隔离，modsDirFor 指向实例内） */
fs.writeFileSync(path.join(FAB_DIR, 'mods', 'fabric-api-0.116.0+1.21.11.jar'), 'fixture fabric api');
/* 原版实例 */
fs.writeFileSync(path.join(VAN_DIR, 'QA-Van.json'), JSON.stringify({
  id: 'QA-Van', clientVersion: '1.20.4',
  mainClass: 'net.minecraft.client.main.Main',
  libraries: [], arguments: { jvm: [], game: [] }, type: 'release'
}, null, 2));
fs.writeFileSync(path.join(VAN_DIR, 'QA-Van.jar'), 'not-a-real-jar');
fs.writeFileSync(path.join(GAME, 'options.txt'), 'lang:zh_cn');

const appVersion = (() => {
  try {
    const m = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return m ? m[1] : '';
  } catch (_) { return ''; }
})();
fs.mkdirSync(DATA, { recursive: true });
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  source: 'bmclapi', gameDir: GAME, username: 'QA',
  accounts: [{ name: 'QA', type: 'offline', uuid: '00000000000000000000000000000001' }],
  activeAccount: 'QA', seenVersion: appVersion, plugins: {}, friends: [], recent: []
}, null, 2));
console.log('[setup] appVersion=' + appVersion + ' · gameDir=' + GAME + '（夹具实例 QA-Fab / QA-Van）');

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: process.env.LMC_QA_UI || path.join(__dirname, 'modify-ui.js'),
  LMC_SMOKE_TIMEOUT: '300',
  LMC_SMOKE_DATA_DIR: DATA,
  LMC_SMOKE_GAME_DIR: GAME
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
  console.log('\n[FAIL] 测试超时（320 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 320000);

let finished = false;
function finish(code) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  /* K1/K2：M13 那条「开始修改 → 删除 Fabric API」必须真的落盘（modsDelete 走的真实 IPC） */
  const jar = path.join(FAB_DIR, 'mods', 'fabric-api-0.116.0+1.21.11.jar');
  const gone = !fs.existsSync(jar);
  console.log('\n---- 产物核对 ----');
  console.log('  ' + (gone ? 'PASS' : 'FAIL') + ' K1 Fabric API jar 已从实例 mods 里删除' + (gone ? '' : '  [' + jar + ']'));
  /* 结果只认「本进程 pid 的那份落盘文件」：读固定名会读到并发实例的 PASS，形成假通过 */
  let res = buf;
  try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
  const pass = gone && /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
  const rows = res.split('\n').filter(l => /^(PASS|FAIL|DBG) /.test(l));
  console.log('\n---- 断言明细 ----');
  rows.forEach(l => console.log('  ' + l));
  const summary = (res.match(/\[UI-JS\] \w+ · [\d/]+ PASS[^\n]*/) || [''])[0];
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' ====');
  if (summary) console.log('  ' + summary);
  process.exit(pass ? 0 : (code || 1));
}

child.on('exit', (code) => finish(code));
