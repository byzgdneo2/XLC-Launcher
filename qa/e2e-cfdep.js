/* CurseForge 前置依赖 端到端（真联网）
 * 运行：node qa/e2e-cfdep.js
 * 一轮，真窗口 + 真 IPC：数据层（Iris→Sodium、JEI→MezzConfig）+ 界面层（前置卡 / 钻取 / 不再出现「不提供依赖信息」）。
 * 为什么要有这一项：CF 的依赖藏在 /mods/{id}/files 的 dependencies 里，一旦有人把它当「CF 没依赖」删掉，
 * 界面就会退回旧文案，而单测（modver-unit）只测纯函数、抓不到主进程这一段。 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const DATA = path.join(__dirname, 'fixture-cfdep-data');
const GAME = path.join(__dirname, 'fixture-cfdep-game');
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
  username: 'QACfDep',
  activeAccount: 'QACfDep',
  gameDir: GAME,
  seenVersion: appVersion
}, null, 2), 'utf8');
console.log('[setup] 夹具已重建：' + GAME);

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'cf-dep-ui.js'),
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
const finish = (code) => {
  if (done) return;
  done = true;
  clearTimeout(timer);
  let res = buf;
  try { res = fs.readFileSync(path.join(OUT, 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
  res.split('\n').filter(l => /^(PASS|FAIL|DBG) /.test(l)).forEach(l => console.log('  ' + l));
  const pass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
  console.log(pass ? '\n[cf-dep] PASS' : '\n[cf-dep] FAIL');
  if (!pass) { console.log('---- 原始输出 ----\n' + res.slice(-3000)); }
  process.exit(pass ? 0 : 1);
};
timer = setTimeout(() => { console.log('[cf-dep] 超时'); try { require('./kill-tree').kill(child); } catch (_) {} finish(2); }, 300000);
child.on('exit', code => finish(code));
