/* 整合包安装链路 端到端测试运行器
 * 运行：node qa/e2e-modpack.js
 * 原理：本地起一个「假 Mojang」HTTP 服务器（版本清单 / 版本 json / client.jar / 依赖库 / 空资源索引），
 *       再现场拼一个真 .mrpack（modrinth.index.json + overrides），以 LMC_SMOKE_MP=1 启动真实主进程，
 *       跑 qa/modpack-ui.js 里的 smokeMpLocal —— 走的是生产同一条 installModrinthIndex。
 * 目的：验证 1.4-snapshot2 改的「整合包一律装进 versions/<实例>，不再往游戏根目录扔 mods」，
 *       以及装完能被判定为隔离实例（存档/配置不再互相覆盖）。全程离线，几秒钟跑完。 */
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
const DATA = path.join(__dirname, 'fixture-modpack-data');
const GAME = path.join(__dirname, 'fixture-modpack-game');
const OUT = path.join(__dirname, 'fixture-modpack-out');
const PORT = 18931;
const BASE = 'http://127.0.0.1:' + PORT;

/* 假文件内容：只要内容与 json 里声明的 sha1 对得上，下载器就认 */
const CLIENT_JAR = Buffer.alloc(2048, 0x50);          /* 「客户端 jar」 */
const QA_LIB = Buffer.alloc(1024, 0x4C);              /* 「依赖库」 */
const QA_MOD = Buffer.alloc(1536, 0x4D);              /* 「整合包里的 mod」 */
const ASSET_INDEX = Buffer.from(JSON.stringify({ objects: {} }), 'utf8'); /* 空资源表：不下载任何资源文件 */
const sha1 = (b) => crypto.createHash('sha1').update(b).digest('hex');

const VERSION_JSON = {
  id: '1.20.1',
  type: 'release',
  mainClass: 'net.minecraft.client.main.Main',
  assets: '5',
  downloads: { client: { url: BASE + '/client.jar', size: CLIENT_JAR.length, sha1: sha1(CLIENT_JAR) } },
  assetIndex: { id: '5', url: BASE + '/index.json', size: ASSET_INDEX.length, sha1: sha1(ASSET_INDEX) },
  libraries: [{
    name: 'org.example:qalib:1.0',
    downloads: {
      artifact: {
        path: 'org/example/qalib/1.0/qalib-1.0.jar',
        url: BASE + '/qalib.jar',
        size: QA_LIB.length,
        sha1: sha1(QA_LIB)
      }
    }
  }]
};
const MANIFEST = {
  latest: { release: '1.20.1', snapshot: '1.20.1' },
  versions: [{ id: '1.20.1', type: 'release', url: BASE + '/1.20.1.json' }]
};

/* 现场拼 .mrpack：一个 mod + 一份 overrides */
const PACK_INDEX = {
  formatVersion: 1,
  game: 'minecraft',
  versionId: '1.0.0',
  name: 'QA 整合包',
  dependencies: { minecraft: '1.20.1' },
  files: [{
    path: 'mods/qa-mod.jar',
    hashes: { sha1: sha1(QA_MOD) },
    env: { client: 'required', server: 'required' },
    downloads: [BASE + '/qa-mod.jar'],
    fileSize: QA_MOD.length
  }]
};

for (const d of [DATA, GAME, OUT]) fs.rmSync(d, { recursive: true, force: true });
for (const d of [DATA, GAME, OUT]) fs.mkdirSync(d, { recursive: true });
const PACK = path.join(OUT, 'qa-pack.mrpack');
fs.writeFileSync(PACK, zipio.buildZip([
  { name: 'modrinth.index.json', data: Buffer.from(JSON.stringify(PACK_INDEX, null, 2), 'utf8') },
  { name: 'overrides/config/qa.txt', data: Buffer.from('qa=1\n', 'utf8') },
  { name: 'overrides/options.txt', data: Buffer.from('fov:0.5\n', 'utf8') }
]));
console.log('[setup] 假整合包已生成 ' + PACK + ' (' + fs.statSync(PACK).size + ' B)');

fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: 'QAModpack', activeAccount: 'QAModpack', gameDir: GAME, seenVersion: appVersion,
  source: 'official'
}, null, 2), 'utf8');

const server = http.createServer((req, res) => {
  const u = (req.url || '').split('?')[0];
  const send = (b) => {
    res.writeHead(200, { 'Content-Length': String(b.length), 'Content-Type': 'application/octet-stream' });
    res.end(b);
  };
  if (u === '/manifest.json') return send(Buffer.from(JSON.stringify(MANIFEST), 'utf8'));
  if (u === '/1.20.1.json') return send(Buffer.from(JSON.stringify(VERSION_JSON), 'utf8'));
  if (u === '/index.json') return send(ASSET_INDEX);
  if (u === '/client.jar') return send(CLIENT_JAR);
  if (u === '/qalib.jar') return send(QA_LIB);
  if (u === '/qa-mod.jar') return send(QA_MOD);
  res.writeHead(404); res.end('no');
});
server.on('error', (e) => {
  console.log('[FAIL] 本地服务器起不来（端口 ' + PORT + ' 被占用？）：' + e.message);
  process.exit(2);
});
server.listen(PORT, '127.0.0.1', () => {
  console.log('[setup] 假 Mojang 已就绪 ' + BASE);
  start();
});

let child = null;
function start() {
  const env = Object.assign({}, process.env, {
    LMC_SMOKE_MP: '1',
    LMC_SMOKE_UI_JS: path.join(__dirname, 'modpack-ui.js'),
    LMC_SMOKE_TIMEOUT: '180',
    LMC_SMOKE_DATA_DIR: DATA,
    LMC_SMOKE_GAME_DIR: GAME,
    XLC_SMOKE_MANIFEST_URL: BASE + '/manifest.json',
    QAMP_PACK: PACK
  });
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;
  console.log('[setup] 启动真实窗口（无窗口模式）执行 modpack-ui.js …');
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
