/* 种子手册 + 会话页端到端驱动：复用存档夹具，node qa/e2e-seed-session.js */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const DATA = path.join(__dirname, 'fixture-saves-data');
const GAME = path.join(__dirname, 'fixture-saves-game');
const { makeWorld, flatChunks } = require(path.join(__dirname, 'lib-saves-fixture.js'));
const appVersion = (() => {
  try { return (fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/) || [])[1] || ''; }
  catch (_) { return ''; }
})();
if (!fs.existsSync(GAME)) {
  fs.mkdirSync(path.join(GAME, 'saves'), { recursive: true });
  makeWorld(path.join(GAME, 'saves'), '有区块的世界', { chunks: flatChunks(2), lastPlayed: 1790700000000, seed: '123456789' });
  makeWorld(path.join(GAME, 'saves'), '空世界', { emptyRegion: true, lastPlayed: 1790600000000, seed: '987654321' });
}
fs.mkdirSync(DATA, { recursive: true });
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: 'QASeed', activeAccount: 'QASeed', gameDir: GAME, seenVersion: appVersion
}, null, 2), 'utf8');
try { fs.unlinkSync(path.join(DATA, 'seedbook.json')); } catch (_) {}
const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'seed-session-ui.js'),
  LMC_SMOKE_TIMEOUT: '240', LMC_SMOKE_DATA_DIR: DATA
});
delete env.ELECTRON_RUN_AS_NODE; delete env.NODE_OPTIONS;
const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
child.stdout.on('data', d => { buf += d.toString(); });
child.stderr.on('data', d => { buf += d.toString(); });
const timer = setTimeout(() => { try { child.kill(); } catch (_) {} finish(3); }, 260000);
let done = false;
function finish(code) {
  if (done) return; done = true; clearTimeout(timer);
  let res = buf;
  try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
  const pass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
  console.log('\n---- 断言明细 ----');
  res.split('\n').filter(l => /^(PASS|FAIL|DBG) /.test(l)).forEach(l => console.log('  ' + l));
  const summary = (res.match(/\[UI-JS\] \w+ · \d+\/\d+ PASS/) || [''])[0];
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' ====  ' + summary);
  process.exit(pass ? 0 : (code || 1));
}
child.on('exit', finish);
