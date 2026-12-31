/* 社区（论坛 + 问题反馈）真实主进程端到端：node qa/e2e-community-real.js
 *
 * 和 qa/e2e-community.js 的区别：那一项用桩测界面，这一项**真窗口 + 真 IPC + 真落盘**
 * （数据目录是 qa/fixture-community-data，跑前重建），守的是哈希校验、限频、清洗这些
 * 只在主进程里发生的事。不联网。 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const DATA = path.join(__dirname, 'fixture-community-data');
const GAME = path.join(__dirname, 'fixture-community-game');
const OUT = path.join(__dirname, 'out');
const appVersion = (() => {
  try {
    const m = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return m ? m[1] : '';
  } catch (_) { return ''; }
})();

fs.rmSync(DATA, { recursive: true, force: true });
fs.rmSync(GAME, { recursive: true, force: true });
fs.mkdirSync(path.join(GAME, 'mods'), { recursive: true });
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: 'QACommunity',
  activeAccount: 'QACommunity',
  gameDir: GAME,
  seenVersion: appVersion
}, null, 2), 'utf8');
console.log('[setup] 夹具已重建：' + DATA);

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'community-real-ui.js'),
  LMC_SMOKE_TIMEOUT: '240',
  LMC_SMOKE_DATA_DIR: DATA,
  LMC_SMOKE_GAME_DIR: GAME
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
child.stdout.on('data', d => { buf += d.toString(); });
child.stderr.on('data', d => { buf += d.toString(); });
let done = false;
let timer = null;
const finish = () => {
  if (done) return;
  done = true;
  clearTimeout(timer);
  let res = buf;
  try { res = fs.readFileSync(path.join(OUT, 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
  res.split('\n').filter(l => /^(PASS|FAIL|DBG) /.test(l)).forEach(l => console.log('  ' + l));
  const pass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
  console.log(pass ? '\n[community-real] PASS' : '\n[community-real] FAIL');
  if (!pass) console.log('---- 原始输出 ----\n' + res.slice(-3000));
  process.exit(pass ? 0 : 1);
};
timer = setTimeout(() => {
  console.log('[community-real] 超时');
  try { require('./kill-tree').kill(child); } catch (_) {}
  finish();
}, 300000);
child.on('exit', finish);
