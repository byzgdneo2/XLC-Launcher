/* 启动器内嵌社区（真主进程 + BrowserView）——公测宣传片素材
 * 运行：node qa/run-shot.js qa/shot-cm-embed.js → qa/out/cmp-embed.png
 * 走真实启动器：点侧栏「社区」→ 社区在启动器窗口内打开（不跳浏览器、不弹独立窗口）。
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const DATA = path.join(__dirname, 'fixture-cm-embed-data');
const SHOT = path.join(__dirname, 'out', 'cmp-embed.png');
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(path.dirname(SHOT), { recursive: true });
const appVersion = (() => {
  try {
    const m = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return m ? m[1] : '';
  } catch (_) { return ''; }
})();
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: 'QACommunity', activeAccount: 'QACommunity',
  gameDir: path.join(ROOT, '.minecraft'), seenVersion: appVersion
}, null, 2), 'utf8');

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'cm-embed-ui.js'),
  LMC_SMOKE_TIMEOUT: '150',
  LMC_SMOKE_DATA_DIR: DATA,
  LMC_SMOKE_SHOT: SHOT,
  LMC_SMOKE_SHOW: '1'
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
  console.log('\n[FAIL] 超时');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 150000);

let finished = false;
function finish(code) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  const pass = /\[UI-JS\] PASS/.test(buf) && !/\[UI-JS\] FAIL/.test(buf);
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' · 截图 ' + SHOT + ' ====');
  process.exit(pass ? 0 : 1);
}
child.on('close', finish);
