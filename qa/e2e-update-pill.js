/* 更新下载区 · 重绘竞态端到端测试
 * 运行：node qa/e2e-update-pill.js
 * 原理：本地起一个慢速更新包服务（16MB，64KB/50ms），真实 Electron 窗口 + 真实 IPC，
 *       构造「发现新版本」后点真实的「启动器内下载」，中途切页、再让后台检测晚到，
 *       断言进度与取消入口不丢、完成态不抛异常。
 * 为什么要单开一条：审计 P1 只在「真窗口 + 真下载 + 真重绘」下复现，
 * 纯 node 断言不了 DOM，update-ui.js 里的构造数据又跑不出「下载中」这段。
 * 全程离线，二十秒左右跑完。 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const DATA = path.join(__dirname, 'fixture-updpill-data');
const PORT = 18957;
const BASE = 'http://127.0.0.1:' + PORT;
const SIZE = 16 * 1024 * 1024;

const appVersion = (() => {
  try {
    const mm = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return mm ? mm[1] : '';
  } catch (_) { return ''; }
})();
try { fs.rmSync(DATA, { recursive: true, force: true }); } catch (_) {}
fs.mkdirSync(DATA, { recursive: true });
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: 'QAUpd', activeAccount: 'QAUpd', seenVersion: appVersion, source: 'official'
}, null, 2), 'utf8');

const server = http.createServer((req, res) => {
  const u = (req.url || '').split('?')[0];
  /* Range 探测：不回 206（也就不给 content-range），下载层会立刻回退单流；
     探测请求本身必须马上收尾，否则那 16MB 会先被慢慢吐一遍。 */
  if (req.headers && req.headers.range) { res.writeHead(200, { 'Content-Length': '0' }); res.end(); return; }
  if (u === '/page.html') {
    const page = '<html><head><title>XLC 启动器下载 · QA</title></head><body>' +
      '<div class="ver">暂无版本</div></body></html>';
    res.writeHead(200, { 'Content-Length': String(Buffer.byteLength(page)), 'Content-Type': 'text/html; charset=utf-8' });
    res.end(page);
    return;
  }
  if (u === '/slow-upd.exe') {
    res.writeHead(200, { 'Content-Length': String(SIZE), 'Content-Type': 'application/octet-stream' });
    let pos = 0;
    const buf = Buffer.alloc(64 * 1024, 0x4D);
    const tick = () => {
      if (res.writableEnded || res.destroyed) return;
      if (pos >= SIZE) return res.end();
      const n = Math.min(buf.length, SIZE - pos);
      pos += n;
      const more = res.write(buf.subarray(0, n));
      if (more) setTimeout(tick, 50); else res.once('drain', () => setTimeout(tick, 50));
    };
    tick();
    return;
  }
  res.writeHead(404); res.end('no');
});
server.on('error', (e) => { console.log('[FAIL] 本地服务器起不来（端口 ' + PORT + ' 被占用？）：' + e.message); process.exit(2); });
server.listen(PORT, '127.0.0.1', () => { console.log('[setup] 慢速更新包服务已就绪 ' + BASE); start(); });

let child = null;
function cleanup() {
  for (const d of [path.join(os.homedir(), 'Downloads'), process.cwd(), ROOT]) {
    for (const f of ['xlc-upd-pill.exe', 'xlc-upd-pill.exe.xlc-tmp']) {
      const p = path.join(d, f);
      try { if (fs.existsSync(p)) { fs.unlinkSync(p); console.log('[cleanup] 已删除 ' + p); } } catch (_) {}
    }
  }
  try { fs.rmSync(DATA, { recursive: true, force: true }); } catch (_) {}
}
function start() {
  const env = Object.assign({}, process.env, {
    LMC_SMOKE_UI_JS: path.join(__dirname, 'update-pill-ui.js'),
    LMC_SMOKE_TIMEOUT: '150',
    LMC_SMOKE_DATA_DIR: DATA,
    /* 更新源封闭到本地假页面：不碰 GitHub，检测必定失败（顺带验失败文案） */
    XLC_UPDATE_URL: BASE + '/page.html'
  });
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;
  console.log('[setup] 启动真实窗口（无窗口模式）执行 update-pill-ui.js …');
  child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  require('./kill-tree')(child);
  let buf = '';
  child.stdout.on('data', d => { buf += d.toString(); });
  child.stderr.on('data', d => { buf += d.toString(); });

  const timer = setTimeout(() => { try { child.kill(); } catch (_) {} finish(3, buf); }, 180000);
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
    cleanup();
    try { server.close(); } catch (_) {}
    process.exit(pass ? 0 : (code || 1));
  }
  child.on('exit', () => setTimeout(() => finish(0, buf), 400));
}
