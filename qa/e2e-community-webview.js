/* 社区网页内嵌端到端：node qa/e2e-community-webview.js
 * 真启动器主进程（webviewTag 已开）+ 隔离数据目录，点侧栏「社区」后检查：
 *   ① webview 建在主窗口里、指向部署的网页；② guest 文档真的加载出来；
 *   ③ 主进程日志确认「禁止弹新窗口」已挂上（不开浏览器、不弹独立窗口）。
 * 会联网加载社区页，顺手截一张图到 qa/out/community-webview.png。 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const DATA = path.join(__dirname, 'fixture-community-web-data');
const SHOT = path.join(__dirname, 'out', 'community-webview.png');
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
  LMC_SMOKE_UI_JS: process.env.LMC_QA_UI || path.join(__dirname, 'community-webview-ui.js'),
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
  console.log('\n[FAIL] 测试超时（150 秒），强制结束');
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
