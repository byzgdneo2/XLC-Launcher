/* 外网联机（服务器面板）端到端测试运行器
 * 运行：node qa/e2e-wan.js
 * 原理：造一台夹具服务器 servers/QA-WanTest（离线模式），再以 LMC_SMOKE_UI_JS 启动真实主进程，
 *       在真实窗口 + 真实 IPC 里跑 qa/mp-wan-ui.js。
 * 注意：本测试不真的创建 P2P 房间（依赖外网与陶瓦服务），只验证界面链路、
 *       组件状态接口与各状态渲染；真实跨网联机需要另一台异地机器实测。 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const SERVERS = path.join(ROOT, 'servers');
const NAME = 'QA-WanTest';

function rm(p) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) {} }

console.log('[setup] 建立夹具服务器…');
const dir = path.join(SERVERS, NAME);
rm(dir);
fs.mkdirSync(path.join(dir, 'mods'), { recursive: true });
fs.writeFileSync(path.join(dir, 'xlc-server.json'), JSON.stringify({
  core: 'paper', ver: '1.21', jarFile: 'server.jar', memMB: 2048, port: 25565,
  motd: NAME, onlineMode: false, createdAt: Date.now()
}, null, 2));
fs.writeFileSync(path.join(dir, 'eula.txt'), 'eula=true\n');
fs.writeFileSync(path.join(dir, 'server.properties'), 'server-port=25565\nmotd=' + NAME + '\nonline-mode=false\n');

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'mp-wan-ui.js'),
  LMC_SMOKE_TIMEOUT: '180'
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
  console.log('\n[FAIL] 测试超时（200 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 200000);

let finished = false;
function finish(code) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  let res = buf;
  try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
  /* 只认主进程写的 [UI-JS] PASS 总标记：逐条 PASS 行不代表全部通过（曾有假通过） */
  const pass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
  console.log('[cleanup] 删除夹具服务器…');
  rm(dir);
  process.exit(pass ? 0 : (code || 1));
}

child.on('exit', (code) => finish(code));
