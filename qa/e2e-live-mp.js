/* 真网络跑一遍「下载页装整合包」（运行器）
   跑：node qa/e2e-live-mp.js
   不连本地假服务器，直接打真实 Modrinth / CDN；只验证到「包本体下完、进入装包内文件」。
   数据/gameDir 全部隔离到 qa/fixture-live-*，不会碰用户的真实配置。 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const DATA = path.join(__dirname, 'fixture-live-data');
const GAME = path.join(__dirname, 'fixture-live-game');
const OUT = path.join(__dirname, 'fixture-live-out');

for (const d of [DATA, GAME, OUT]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); }

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'live-mp-ui.js'),
  LMC_SMOKE_TIMEOUT: '120',
  LMC_SMOKE_DATA_DIR: DATA,
  LMC_SMOKE_GAME_DIR: GAME
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

console.log('[setup] 真网络启动（不连假服务器）…');
const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
child.stdout.on('data', d => { buf += d.toString(); });
child.stderr.on('data', d => { buf += d.toString(); });

const timer = setTimeout(() => { try { child.kill(); } catch (_) {} finish(); }, 130000);

let done = false;
function finish() {
  if (done) return;
  done = true;
  clearTimeout(timer);
  let res = buf;
  try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
  const pass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
  console.log('\n---- 明细 ----');
  res.split('\n').filter(l => /^(PASS|FAIL|DBG) /.test(l)).forEach(l => console.log('  ' + l));
  /* 把主进程日志里的下载/网络关键行也打出来（这就是用户那边看到的东西） */
  const net = res.split('\n').filter(l => /\[net\]|fetch failed|代理|限流|回退单流|Modrinth\]/.test(l));
  if (net.length) { console.log('\n---- 网络相关日志 ----'); net.slice(-20).forEach(l => console.log('  ' + l.trim())); }
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' ====');
  try { child.kill(); } catch (_) {}
  process.exit(pass ? 0 : 1);
}
child.on('exit', () => setTimeout(finish, 600));
