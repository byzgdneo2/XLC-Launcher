/* 下载游戏默认开启（2.0-snapshot3）· 端到端验证
 * 全新配置（无任何 features 字段 / 无迁移标记）启动，验证四个游戏分类开箱可点、版本列表显示。
 * 运行：node qa/e2e-dl-default.js */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const DATA = path.join(__dirname, 'fixture-dl-default');
fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(DATA, { recursive: true });
const appVersion = (() => {
  try {
    const m = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return m ? m[1] : '';
  } catch (_) { return ''; }
})();
/* 全新用户：故意不写 features / 不写 downloadOnMigrated —— 全靠默认配置 + 一次性迁移 */
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  source: 'bmclapi', username: 'QA',
  accounts: [{ name: 'QA', type: 'offline', uuid: '00000000000000000000000000000001' }],
  activeAccount: 'QA', seenVersion: appVersion, plugins: {}, friends: [], recent: []
}, null, 2));
console.log('[setup] appVersion=' + appVersion + ' · dataDir=' + DATA);

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'dl-default-ui.js'),
  LMC_SMOKE_TIMEOUT: '180',
  LMC_SMOKE_DATA_DIR: DATA
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let code = 1;
const onData = (d) => {
  const s = d.toString();
  process.stdout.write(s);
  if (/\[UI-JS\] PASS/.test(s)) code = 0;
};
child.stdout.on('data', onData);
child.stderr.on('data', onData);
child.on('exit', (c) => { process.exit(c === 0 || code === 0 ? 0 : (c || 1)); });
