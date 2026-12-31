/* 整合包导入浮窗进度 · 端到端测试
 * 运行：node qa/e2e-import-pill.js
 * 原理：本地假 Mojang + 现场拼一个 .lmcmod（600 个 mod + 200 个配置），
 *       以 LMC_SMOKE_IMPORT 跳过系统「选文件」对话框，UI 脚本点真实的
 *       「选择整合包文件」按钮，全程采样右下角浮窗，断言进度真的在动。
 * 为什么要单开一条：这个 bug 只有「走真入口 + 真窗口」才看得见 ——
 *   纯 node 断言不了浮窗，而只调 installModrinthIndex 又绕过了读包与还原两段。
 * 全程离线，十几秒跑完。 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const zipio = require(path.join(__dirname, '..', 'zipio.js'));
const ROOT = path.join(__dirname, '..');
const appVersion = (() => {
  try {
    const mm = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return mm ? mm[1] : '';
  } catch (_) { return ''; }
})();
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const DATA = path.join(__dirname, 'fixture-pill-data');
const GAME = path.join(__dirname, 'fixture-pill-game');
const OUT = path.join(__dirname, 'fixture-pill-out');
const PORT = 18943;
const BASE = 'http://127.0.0.1:' + PORT;

const CLIENT_JAR = Buffer.alloc(2048, 0x50);
const QA_LIB = Buffer.alloc(1024, 0x4C);
const ASSET_INDEX = Buffer.from(JSON.stringify({ objects: {} }), 'utf8');
const sha1 = (b) => crypto.createHash('sha1').update(b).digest('hex');
const VERSION_JSON = {
  id: '1.20.1', type: 'release', mainClass: 'net.minecraft.client.main.Main', assets: '5',
  downloads: { client: { url: BASE + '/client.jar', size: CLIENT_JAR.length, sha1: sha1(CLIENT_JAR) } },
  assetIndex: { id: '5', url: BASE + '/index.json', size: ASSET_INDEX.length, sha1: sha1(ASSET_INDEX) },
  libraries: [{ name: 'org.example:qalib:1.0', downloads: { artifact: { path: 'org/example/qalib/1.0/qalib-1.0.jar', url: BASE + '/qalib.jar', size: QA_LIB.length, sha1: sha1(QA_LIB) } } }]
};
const MANIFEST = { latest: { release: '1.20.1', snapshot: '1.20.1' }, versions: [
  { id: '1.20.1', type: 'release', url: BASE + '/1.20.1.json' },
  { id: '1.20.2', type: 'release', url: BASE + '/1.20.2.json' }
] };
/* P10 用：同一个清单里的第二个版本，客户端文件限速慢吐（6MB ≈ 12s）。
   导入完成后再装它，中途点「停止安装」—— 验证停止后浮窗说的是「下载」而不是「导入」
   （曾经的 bug：上一次导入的 kind 留在浮窗上，停止下载显示成「已取消导入」）。 */
const SLOW_JAR = Buffer.alloc(6 * 1024 * 1024, 0x51);
const VERSION_JSON_2 = Object.assign({}, VERSION_JSON, {
  id: '1.20.2',
  downloads: { client: { url: BASE + '/slow-client.jar', size: SLOW_JAR.length, sha1: sha1(SLOW_JAR) } }
});

for (const d of [DATA, GAME, OUT]) fs.rmSync(d, { recursive: true, force: true });
for (const d of [DATA, GAME, OUT]) fs.mkdirSync(d, { recursive: true });

/* 还原阶段够长才观察得到：600 个 mod（每个 60KB）+ 200 个配置文件 */
const PACK_NAME = 'QAImportPill';
const man = {
  format: 'lmc-modpack', formatVersion: 3, name: PACK_NAME, packName: PACK_NAME, packVersion: '1.0',
  mcVersion: '1.20.1', loader: 'Vanilla', loaderVersion: '', modsCount: 600, isolated: true,
  options: [], dyn: [], ruleCount: 0, exportedAt: new Date().toISOString()
};
const entries = [{ name: 'lmc-manifest.json', data: Buffer.from(JSON.stringify(man, null, 2)) }];
for (let i = 0; i < 600; i++) entries.push({ name: 'mods/mod-' + i + '.jar', data: Buffer.alloc(60000, 0x30 + (i % 60)) });
for (let i = 0; i < 200; i++) entries.push({ name: 'config/cfg-' + i + '.txt', data: Buffer.from('k=' + i + '\n') });
const PACK = path.join(OUT, PACK_NAME + '.lmcmod');
fs.writeFileSync(PACK, zipio.buildZip(entries));
console.log('[setup] 测试用 lmcmod 已生成 ' + PACK + ' (' + (fs.statSync(PACK).size / 1048576).toFixed(1) + ' MB)');

fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: 'QAPill', activeAccount: 'QAPill', gameDir: GAME, seenVersion: appVersion, source: 'official'
}, null, 2), 'utf8');

const server = http.createServer((req, res) => {
  const u = (req.url || '').split('?')[0];
  const send = (b) => { res.writeHead(200, { 'Content-Length': String(b.length), 'Content-Type': 'application/octet-stream' }); res.end(b); };
  /* 慢吐：每 60ms 32KB ≈ 0.5MB/s，6MB 要 12 秒，够在中途打断 */
  const sendSlow = (b) => {
    res.writeHead(200, { 'Content-Length': String(b.length), 'Content-Type': 'application/octet-stream' });
    let pos = 0;
    const tick = () => {
      if (res.writableEnded || res.destroyed) return;
      if (pos >= b.length) return res.end();
      const n = Math.min(32 * 1024, b.length - pos);
      const more = res.write(b.subarray(pos, pos + n));
      pos += n;
      if (more) setTimeout(tick, 60); else res.once('drain', () => setTimeout(tick, 60));
    };
    tick();
  };
  if (u === '/manifest.json') return send(Buffer.from(JSON.stringify(MANIFEST), 'utf8'));
  if (u === '/1.20.1.json') return send(Buffer.from(JSON.stringify(VERSION_JSON), 'utf8'));
  if (u === '/1.20.2.json') return send(Buffer.from(JSON.stringify(VERSION_JSON_2), 'utf8'));
  if (u === '/index.json') return send(ASSET_INDEX);
  if (u === '/client.jar') return send(CLIENT_JAR);
  if (u === '/slow-client.jar') return sendSlow(SLOW_JAR);
  if (u === '/qalib.jar') return send(QA_LIB);
  res.writeHead(404); res.end('no');
});
server.on('error', (e) => { console.log('[FAIL] 本地服务器起不来（端口 ' + PORT + ' 被占用？）：' + e.message); process.exit(2); });
server.listen(PORT, '127.0.0.1', () => { console.log('[setup] 假 Mojang 已就绪 ' + BASE); start(); });

let child = null;
function start() {
  const env = Object.assign({}, process.env, {
    LMC_SMOKE_MP: '1',
    LMC_SMOKE_IMPORT: PACK,
    LMC_SMOKE_UI_JS: path.join(__dirname, 'import-pill-ui.js'),
    LMC_SMOKE_TIMEOUT: '180',
    LMC_SMOKE_DATA_DIR: DATA,
    LMC_SMOKE_GAME_DIR: GAME,
    XLC_SMOKE_MANIFEST_URL: BASE + '/manifest.json'
  });
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;
  console.log('[setup] 启动真实窗口（无窗口模式）执行 import-pill-ui.js …');
  child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  require('./kill-tree')(child);
  let buf = '';
  child.stdout.on('data', d => { buf += d.toString(); });
  child.stderr.on('data', d => { buf += d.toString(); });

  const timer = setTimeout(() => { try { child.kill(); } catch (_) {} finish(3, buf); }, 200000);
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
