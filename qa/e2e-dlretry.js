/* 下载重试 / 停滞超时 端到端测试运行器
 * 运行：node qa/e2e-dlretry.js
 * 原理：本机起一个「会装死」的 HTTP 服务器（/stall 发完头就不给数据、/flaky 首次 500），
 *       以 LMC_SMOKE_DL=1 + XLC_DL_IDLE_MS=1200 启动真实主进程，跑 qa/dlretry-ui.js。
 * 覆盖的是 1.4-snapshot2 修的那条：资源文件阶段某个连接卡死 → 整个下载永远停在 94%。 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const appVersion = (() => {
  try {
    const mm = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return mm ? mm[1] : '';
  } catch (_) { return ''; }
})();
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const DATA = path.join(__dirname, 'fixture-dlretry-data');
const GAME = path.join(__dirname, 'fixture-dlretry-game');
const OUT = 'D:/tmp/xlc-dlretry';
const PORT = 18924;
const BODY = Buffer.alloc(64 * 1024, 0x41);

fs.rmSync(DATA, { recursive: true, force: true });
fs.rmSync(GAME, { recursive: true, force: true });
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(GAME, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: 'QADlRetry', activeAccount: 'QADlRetry', gameDir: GAME, seenVersion: appVersion
}, null, 2), 'utf8');

let flakyHits = 0;
const server = http.createServer((req, res) => {
  const u = (req.url || '').split('?')[0];
  if (u === '/ok') {
    res.writeHead(200, { 'Content-Length': String(BODY.length), 'Content-Type': 'application/octet-stream' });
    return res.end(BODY);
  }
  if (u === '/flaky') {
    flakyHits++;
    if (flakyHits === 1) { res.writeHead(500); return res.end('boom'); }
    res.writeHead(200, { 'Content-Length': String(BODY.length), 'Content-Type': 'application/octet-stream' });
    return res.end(BODY);
  }
  if (u === '/stall') {
    /* 只把响应头发出去，然后一个字节都不给 —— 正是「连接活着但不动」的那种卡死 */
    res.writeHead(200, { 'Content-Length': '65536', 'Content-Type': 'application/octet-stream' });
    res.write(BODY.subarray(0, 1024));
    return;                       /* 故意不 end */
  }
  res.writeHead(404); res.end('no');
});
server.on('error', (e) => {
  console.log('[FAIL] 本地服务器起不来（端口 ' + PORT + ' 被占用？）：' + e.message);
  process.exit(2);
});
server.listen(PORT, '127.0.0.1', () => {
  console.log('[setup] 装死服务器已就绪 http://127.0.0.1:' + PORT);
  start();
});

let child = null;
function start() {
  const env = Object.assign({}, process.env, {
    LMC_SMOKE_DL: '1',
    LMC_SMOKE_UI_JS: path.join(__dirname, 'dlretry-ui.js'),
    LMC_SMOKE_TIMEOUT: '120',
    LMC_SMOKE_DATA_DIR: DATA,
    LMC_SMOKE_GAME_DIR: GAME,
    XLC_DL_IDLE_MS: '1200'
  });
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;
  console.log('[setup] 启动真实窗口（无窗口模式）执行 dlretry-ui.js …');
  child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  require('./kill-tree')(child);
  let buf = '';
  child.stdout.on('data', d => { buf += d.toString(); });
  child.stderr.on('data', d => { buf += d.toString(); });

  const timer = setTimeout(() => { try { child.kill(); } catch (_) {} finish(3, buf); }, 150000);
  let finished = false;
  function finish(code, raw) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    let res = raw || buf;
    try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
    const pass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
    console.log('\n---- 断言明细 ----');
    res.split('\n').filter(l => /^(PASS|FAIL|DBG) /.test(l)).forEach(l => console.log('  ' + l));
    console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' ====');
    try { server.close(); } catch (_) {}
    process.exit(pass ? 0 : (code || 1));
  }
  child.on('exit', () => setTimeout(() => finish(0, buf), 400));
}
