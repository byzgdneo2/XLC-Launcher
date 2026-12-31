/* 功能临时下架（FEATURE_OFF）· 端到端运行器
 * 运行：node qa/e2e-off.js
 * 不需要真实 .minecraft（只验证下载页 tab 置灰 / 默认迁移 / 导入按钮 disabled）。
 * 数据目录隔离并预置离线账户（免引导窗）与 seenVersion（免公告弹窗）。 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const DATA = path.join(__dirname, 'fixture-off');
fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(DATA, { recursive: true });
const appVersion = (() => {
  try {
    const m = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return m ? m[1] : '';
  } catch (_) { return ''; }
})();
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  source: 'bmclapi', username: 'QA',
  /* 本用例专测「下架行为」：显式关掉下载游戏，避免受默认配置变更影响（默认已恢复为 true）。
     downloadOnMigrated 跳过「默认开启」的一次性迁移，否则本用例的 false 会被主进程翻回 true。 */
  features: { downloadGame: false, modpack: true },
  downloadOnMigrated: true,
  accounts: [{ name: 'QA', type: 'offline', uuid: '00000000000000000000000000000001' }],
  activeAccount: 'QA', seenVersion: appVersion, plugins: {}, friends: [], recent: []
}, null, 2));
console.log('[setup] appVersion=' + appVersion + ' · dataDir=' + DATA);

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'off-ui.js'),
  LMC_SMOKE_TIMEOUT: '180',
  LMC_SMOKE_DATA_DIR: DATA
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
  console.log('\n[FAIL] 超时（200 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 200000);

let finished = false;
function finish(code) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  const pass = /\[UI-JS\] PASS/.test(buf) && !/\[UI-JS\] FAIL/.test(buf);
  console.log('\n==== 功能下架实测: ' + (pass ? 'PASS' : 'FAIL') + ' ====');
  process.exit(pass ? 0 : (code || 1));
}
child.on('exit', (c) => finish(c));
