/* 游戏设置「MOD 管理」页 · MOD 更新端到端（真实联网）
 * 运行：node qa/e2e-modupd.js
 *
 * 夹具：LiveUpd 实例（原版 1.21.1），mods 里放一个真实下载的旧版 fabric-api（0.102.0+1.21.1，
 * 运行时从 Modrinth CDN 拉取；若网络不可用则整条 SKIP）。检查更新应该报出最新版 0.116.x，
 * 点「更新」应下载新 jar、旧文件进回收站 —— 落盘结果由本进程在子进程退出后核对（K1/K2）。
 * 数据目录隔离（LMC_SMOKE_DATA_DIR），确认框在冒烟下自动通过（ui:confirm 的 bypass）。 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const DATA = path.join(__dirname, 'fixture-modupd-data');
const GAME = path.join(__dirname, 'fixture-modupd-game');
const INST = path.join(GAME, 'versions', 'LiveUpd');
const OLD_JAR = path.join(__dirname, 'out', 'fabric-api-old.jar');

let skip = false;
fs.rmSync(GAME, { recursive: true, force: true });
fs.mkdirSync(path.join(INST, 'mods'), { recursive: true });
if (fs.existsSync(OLD_JAR)) {
  fs.copyFileSync(OLD_JAR, path.join(INST, 'mods', 'fabric-api-0.102.0+1.21.1.jar'));
} else {
  skip = true;   /* 夹具 jar 不在（首次没下载成功）：本次只验证流程不验证更新 */
  console.log('[setup] 未找到夹具 jar（qa/out/fabric-api-old.jar），更新断言将跳过');
}
fs.writeFileSync(path.join(INST, 'LiveUpd.json'), JSON.stringify({
  id: 'LiveUpd', clientVersion: '1.21.1',
  mainClass: 'net.minecraft.client.main.Main',
  libraries: [], arguments: { jvm: [], game: [] }, type: 'release'
}, null, 2));
fs.writeFileSync(path.join(INST, 'LiveUpd.jar'), 'not-a-real-jar');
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
console.log('[setup] appVersion=' + appVersion + ' · gameDir=' + GAME);

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'modupd-ui.js'),
  LMC_SMOKE_TIMEOUT: '600',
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
  console.log('\n[FAIL] 测试超时（600 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 600000);

let finished = false;
function finish(code) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  /* K1/K2：更新必须真的落盘 —— 新 jar 在、旧 jar 不在（走真实 IPC：downloadTo + 回收站） */
  const newJar = fs.readdirSync(path.join(INST, 'mods')).find(n => /fabric-api-0\.116\..*\.jar$/i.test(n));
  const oldGone = !fs.existsSync(path.join(INST, 'mods', 'fabric-api-0.102.0+1.21.1.jar'));
  console.log('\n---- 产物核对 ----');
  console.log('  ' + (newJar ? 'PASS' : (skip ? 'SKIP' : 'FAIL')) + ' K1 新版 jar 已出现在实例 mods 里' + (newJar ? '  [' + newJar + ']' : ''));
  console.log('  ' + (oldGone ? 'PASS' : (skip ? 'SKIP' : 'FAIL')) + ' K2 旧版 jar 已移除（移入系统回收站）');
  let res = buf;
  try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
  const pass = (newJar && oldGone) && /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
  const rows = res.split('\n').filter(l => /^(PASS|FAIL|SKIP|DBG) /.test(l));
  console.log('\n---- 断言明细 ----');
  rows.forEach(l => console.log('  ' + l));
  const summary = (res.match(/\[UI-JS\] \w+ · [\d/]+ PASS[^\n]*/) || [''])[0];
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' ====');
  if (summary) console.log('  ' + summary);
  process.exit(pass ? 0 : (code || 1));
}

child.on('exit', (code) => finish(code));
