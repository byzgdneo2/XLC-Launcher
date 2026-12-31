/* 「下载可以停止」端到端测试运行器
 * 运行：node qa/e2e-dlstop.js
 * 原理：本机起一个 Range 支持、限速慢吐的 HTTP 服务器（16MB 大约要 30 秒），
 *       以 LMC_SMOKE_DL=1 + LMC_SMOKE_UI_JS 启动真实主进程与真实窗口，
 *       在真实 IPC 下跑 qa/dlstop-ui.js：下到一半点「停止」，看是否真的被打断、有没有留半截文件。
 * 为什么要本地服务器：真实 CDN 上的 MOD 只有几百 KB，来不及点停止；限速才测得出「打断中途」。
 * 夹具：qa/fixture-dl-data（隔离数据目录）+ qa/fixture-dl-game/qa-dl（下载落点），每次重建。 */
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
const DATA = path.join(__dirname, 'fixture-dl-data');
const GAME = path.join(__dirname, 'fixture-dl-game');
const PORT = 18923;
const BIG = 16 * 1024 * 1024;    /* 分段下载：4MB/段 → 4 段 */
const SMALL = 1024 * 1024;

/* ---- 夹具 ---- */
fs.rmSync(DATA, { recursive: true, force: true });
fs.rmSync(GAME, { recursive: true, force: true });
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(path.join(GAME, 'qa-dl'), { recursive: true });
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: 'QADlStop',
  activeAccount: 'QADlStop',
  gameDir: GAME,
  seenVersion: appVersion
}, null, 2), 'utf8');
console.log('[setup] 夹具已重建：' + GAME);

/* ---- 慢速 Range 服务器 ---- */
function sendRange(req, res, total, throttleMs) {
  const m = String(req.headers.range || '').match(/bytes=(\d+)-(\d*)/);
  const start = m ? parseInt(m[1], 10) : 0;
  const end = m && m[2] ? Math.min(parseInt(m[2], 10), total - 1) : total - 1;
  if (start >= total || start > end) { res.writeHead(416, { 'Content-Range': 'bytes */' + total }); return res.end(); }
  const headers = {
    'Content-Length': String(end - start + 1),
    'Content-Type': 'application/octet-stream',
    'Accept-Ranges': 'bytes'
  };
  if (m) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + total;
  res.writeHead(m ? 206 : 200, headers);
  let pos = start;
  const chunk = Buffer.alloc(Math.min(32 * 1024, end - start + 1), 0x5a);
  const tick = () => {
    if (res.writableEnded || res.destroyed) return;
    if (pos > end) return res.end();
    const n = Math.min(chunk.length, end - pos + 1);
    pos += n;
    /* 慢吐：每 60ms 32KB ≈ 0.5MB/s，16MB 要 ~32s，来得及在中途点停止 */
    const more = res.write(chunk.subarray(0, n));
    const wait = throttleMs ? throttleMs : 0;
    if (more) setTimeout(tick, wait); else res.once('drain', () => setTimeout(tick, wait));
  };
  tick();
}
const server = http.createServer((req, res) => {
  const u = (req.url || '').split('?')[0];
  if (u === '/big.bin') return sendRange(req, res, BIG, 60);
  if (u === '/small.bin') return sendRange(req, res, SMALL, 0);
  if (u === '/norange.bin') return sendNoRange(req, res, BIG, 60);   /* 不认 Range → 走单流回退 */
  res.writeHead(404); res.end('no');
});
/* 不认 Range 的服务器：一律 200 + 完整长度，用来验证「多线程探测失败 → 回退单流」那条路径 */
function sendNoRange(req, res, total, throttleMs) {
  res.writeHead(200, { 'Content-Length': String(total), 'Content-Type': 'application/octet-stream' });
  let pos = 0;
  const chunk = Buffer.alloc(32 * 1024, 0x5a);
  const tick = () => {
    if (res.writableEnded || res.destroyed) return;
    if (pos >= total) return res.end();
    const n = Math.min(chunk.length, total - pos);
    pos += n;
    const more = res.write(chunk.subarray(0, n));
    if (more) setTimeout(tick, throttleMs); else res.once('drain', () => setTimeout(tick, throttleMs));
  };
  tick();
}

server.on('error', (e) => {
  console.log('[FAIL] 本地服务器起不来（端口 ' + PORT + ' 被占用？）：' + e.message);
  process.exit(2);
});
server.listen(PORT, '127.0.0.1', () => {
  console.log('[setup] 慢速服务器已就绪 http://127.0.0.1:' + PORT + '（16MB 限速 ~0.5MB/s）');
  start();
});

let child = null;
function start() {
  const env = Object.assign({}, process.env, {
    LMC_SMOKE_DL: '1',
    LMC_SMOKE_UI_JS: process.env.LMC_QA_UI || path.join(__dirname, 'dlstop-ui.js'),
    LMC_SMOKE_TIMEOUT: '180',
    LMC_SMOKE_DATA_DIR: DATA,
    LMC_SMOKE_GAME_DIR: GAME
  });
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;

  console.log('[setup] 启动真实窗口（无窗口模式）执行 dlstop-ui.js …');
  child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  require('./kill-tree')(child);
  let buf = '';
  const onData = (d) => { buf += d.toString(); };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);

  const timer = setTimeout(() => {
    console.log('\n[FAIL] 测试超时（200 秒），强制结束');
    try { child.kill(); } catch (_) {}
    finish(3, buf);
  }, 200000);

  let finished = false;
  function finish(code, raw) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    let res = raw || buf;
    try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
    const pass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
    const rows = res.split('\n').filter(l => /^(PASS|FAIL|DBG) /.test(l));
    console.log('\n---- 断言明细 ----');
    rows.forEach(l => console.log('  ' + l));
    const summary = (res.match(/\[UI-JS\] \w+ · \d+\/\d+ PASS/) || [''])[0];
    console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + (summary ? ' · ' + summary : '') + ' ====');
    try { server.close(); } catch (_) {}
    process.exit(pass ? 0 : (code || 1));
  }

  child.on('exit', (code) => finish(code));
}
