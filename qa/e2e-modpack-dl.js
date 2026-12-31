/* 下载页装整合包 · 端到端测试运行器
 * 运行：node qa/e2e-modpack-dl.js
 * 原理：本地起一个「假 Mojang + 假 Modrinth」HTTP 服务器，现场拼一个真 .mrpack，
 *       以 XLC_SMOKE_MR_API 把 Modrinth 接口指到本地，UI 脚本走用户真实路径：
 *       下载页 → 整合包 → 安装整合包 → 版本页选版本 → 安装。
 * 为什么要单开一条：整合包导入（.lmcmod / PCL 包装包）测过很多次，但「下载页直接装
 *   Modrinth 整合包」这条路的前半段是 mrJson + mrDownload，末尾还要 scanDir 回列表 ——
 *   用户报的「下完列表里没有、文件夹里也没有」正好落在这条链路上，只测 installModrinthIndex
 *   是照不到的。全程离线，十几秒跑完。 */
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
const DATA = path.join(__dirname, 'fixture-mpdl-data');
const GAME = path.join(__dirname, 'fixture-mpdl-game');
const OUT = path.join(__dirname, 'fixture-mpdl-out');
const PORT = 18957;
const BASE = 'http://127.0.0.1:' + PORT;

const sha1 = (b) => crypto.createHash('sha1').update(b).digest('hex');
/* 客户端 jar 做到 9MB：超过 MT_MIN_BYTES(8MB) 才会走多线程分段，
   否则「分段被限流」那条路根本没机会跑到。 */
const CLIENT_JAR = Buffer.alloc(9 * 1024 * 1024, 0x50);
/* 场景：throttle = 分段被 429（要能自动降级单流并装成功）；
        leftover = 目标旁留着上次的 .xlc-tmp 占位（要能自己清掉，不能 EPERM） */
const MODE = String(process.env.QA_MODE || '');
let SEG_429 = 0, HITS_429 = 0;
const QA_LIB = Buffer.alloc(1024, 0x4C);
const QA_MOD = Buffer.alloc(1536, 0x4D);
const ASSET_INDEX = Buffer.from(JSON.stringify({ objects: {} }), 'utf8');

const VERSION_JSON = {
  id: '1.20.1', type: 'release', mainClass: 'net.minecraft.client.main.Main', assets: '5',
  downloads: { client: { url: BASE + '/client.jar', size: CLIENT_JAR.length, sha1: sha1(CLIENT_JAR) } },
  assetIndex: { id: '5', url: BASE + '/index.json', size: ASSET_INDEX.length, sha1: sha1(ASSET_INDEX) },
  libraries: [{ name: 'org.example:qalib:1.0', downloads: { artifact: {
    path: 'org/example/qalib/1.0/qalib-1.0.jar', url: BASE + '/qalib.jar',
    size: QA_LIB.length, sha1: sha1(QA_LIB) } } }]
};
const MANIFEST = {
  latest: { release: '1.20.1', snapshot: '1.20.1' },
  versions: [{ id: '1.20.1', type: 'release', url: BASE + '/1.20.1.json' }]
};

for (const d of [DATA, GAME, OUT]) fs.rmSync(d, { recursive: true, force: true });
for (const d of [DATA, GAME, OUT]) fs.mkdirSync(d, { recursive: true });
if (MODE === 'leftover') {
  /* 上次安装中断留下的占位：目标旁同名 .xlc-tmp 是个目录（清不掉时 open('w') 直接 EPERM） */
  const leftover = path.join(GAME, 'versions', '1.20.1', '1.20.1.jar.xlc-tmp');
  fs.mkdirSync(leftover, { recursive: true });
  fs.writeFileSync(path.join(leftover, 'junk.bin'), Buffer.from('stale'));
  console.log('[setup] 预置残留占位 ' + leftover);
}

/* ---- 现场拼一个真 .mrpack（Fabric 包：真整合包绝大多数都带加载器，
       原版包测不到「先装加载器再落实例」这一段） ---- */
const PACK_ID = 'qapack';
const PACK_TITLE = 'QA Pack';
const PACK_VER_ID = 'qapack-v1';
const LOADER_VER = '0.15.0';
const LOADER_JAR = Buffer.alloc(1200, 0x46);
const INTER_JAR = Buffer.alloc(900, 0x49);
const index = {
  formatVersion: 1,
  game: 'minecraft',
  versionId: '1.0',
  name: PACK_TITLE,
  summary: 'download-page modpack fixture',
  files: [{
    path: 'mods/qa-mod.jar',
    hashes: { sha1: sha1(QA_MOD) },
    env: { client: 'required', server: 'required' },
    downloads: [BASE + '/mods/qa-mod.jar'],
    fileSize: QA_MOD.length
  }],
  dependencies: { minecraft: '1.20.1', 'fabric-loader': LOADER_VER }
};
const packBuf = zipio.buildZip([
  { name: 'modrinth.index.json', data: Buffer.from(JSON.stringify(index, null, 2)) },
  { name: 'overrides/config/qa.txt', data: Buffer.from('hello=qa\n') }
]);
const PACK_FILE = path.join(OUT, 'qa-pack.mrpack');
fs.writeFileSync(PACK_FILE, packBuf);
console.log('[setup] 测试用 mrpack 已生成 ' + PACK_FILE + ' (' + packBuf.length + ' B)');

/* Modrinth 接口里那一个版本 */
const MR_VERSION = {
  id: PACK_VER_ID,
  project_id: PACK_ID,
  name: 'QA Pack 1.0',
  version_number: '1.0',
  version_type: 'release',
  game_versions: ['1.20.1'],
  loaders: ['fabric'],
  date_published: '2026-11-14T00:00:00Z',
  downloads: 100,
  files: [{
    hashes: { sha1: sha1(packBuf) },
    url: BASE + '/pack.mrpack',
    filename: 'qa-pack-1.0.mrpack',
    primary: true,
    size: packBuf.length
  }],
  dependencies: []
};
const MR_PROJECT = {
  id: PACK_ID, slug: PACK_ID, title: PACK_TITLE,
  description: 'QA 下载页整合包夹具',
  body: '', icon_url: '', downloads: 1234, followers: 1,
  game_versions: ['1.20.1'], loaders: ['fabric'], versions: [PACK_VER_ID]
};

/* 假 Fabric 元数据：一条 0.15.0 的构建（loader.maven 必须给 —— 漏了就是 KnotClient 找不到类） */
const FABRIC_META = [{
  loader: { separator: '.', build: 1, maven: 'net.fabricmc:fabric-loader:' + LOADER_VER, version: LOADER_VER, stable: true },
  intermediary: { maven: 'net.fabricmc:intermediary:1.20.1', version: '1.20.1', stable: true },
  launcherMeta: {
    version: 2,
    min_java_version: 8,
    libraries: { client: [], common: [], server: [] },
    mainClass: {
      client: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
      server: 'net.fabricmc.loader.impl.launch.knot.KnotServer'
    }
  }
}];

fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: 'QAMpDl', activeAccount: 'QAMpDl', gameDir: GAME,
  seenVersion: appVersion, source: 'official'
}, null, 2), 'utf8');

const server = http.createServer((req, res) => {
  let u = (req.url || '').split('?')[0];
  /* 镜像路径（MR_MIRROR + '/modrinth/v2' + p）也认：本地两个前缀都剥掉 */
  u = u.replace(/^\/modrinth\/v2/, '/v2');
  const send = (b, type) => {
    res.writeHead(200, { 'Content-Length': String(b.length), 'Content-Type': type || 'application/octet-stream' });
    res.end(b);
  };
  const json = (o) => send(Buffer.from(JSON.stringify(o), 'utf8'), 'application/json');
  if (u === '/manifest.json') return json(MANIFEST);
  if (u === '/1.20.1.json') return json(VERSION_JSON);
  if (u === '/index.json') return send(ASSET_INDEX);
  /* 客户端 jar 支持 Range（>8MB → 走多线程分段，这才测得到分段链路） */
  if (u === '/client.jar') {
    const range = String(req.headers.range || '');
    const m = /^bytes=(\d+)-(\d*)$/.exec(range);
    if (MODE === 'throttle' && range && range !== 'bytes=0-0' && ++SEG_429 <= 2) {
      /* 前两条「普通分段」请求回 429：模拟 BMCLAPI 限流。
         正确的处理是「别在 16 段上各重试 3 次，直接降级单流」，安装仍然成功。 */
      HITS_429++;
      res.writeHead(429, { 'Content-Type': 'text/plain', 'Retry-After': '1' });
      return res.end('rate limited');
    }
    if (m) {
      const start = parseInt(m[1], 10);
      const end = m[2] === '' ? CLIENT_JAR.length - 1 : Math.min(parseInt(m[2], 10), CLIENT_JAR.length - 1);
      const body = CLIENT_JAR.subarray(start, end + 1);
      res.writeHead(206, {
        'Content-Length': String(body.length),
        'Content-Type': 'application/octet-stream',
        'Content-Range': 'bytes ' + start + '-' + end + '/' + CLIENT_JAR.length
      });
      return res.end(body);
    }
    return send(CLIENT_JAR);
  }
  if (u === '/qalib.jar') return send(QA_LIB);
  if (u === '/mods/qa-mod.jar') return send(QA_MOD);
  if (u === '/pack.mrpack') return send(packBuf);
  if (u === '/v2/search') return json({ hits: [{
    project_id: PACK_ID, slug: PACK_ID, title: PACK_TITLE,
    description: 'QA 下载页整合包夹具', categories: ['fabric'],
    client_side: 'required', server_side: 'required',
    downloads: 1234, icon_url: '', author: 'qa', versions: ['1.20.1']
  }], offset: 0, limit: 20, total_hits: 1 });
  if (u === '/v2/project/' + PACK_ID) return json(MR_PROJECT);
  if (u === '/v2/project/' + PACK_ID + '/version') return json([MR_VERSION]);
  if (u === '/v2/version/' + PACK_VER_ID) return json(MR_VERSION);
  /* 假 Fabric 元数据 + maven（XLC_SMOKE_LOADER_META / XLC_SMOKE_MAVEN 指过来） */
  if (u === '/fabricmeta/versions/loader/1.20.1') return json(FABRIC_META);
  if (u === '/maven/net/fabricmc/fabric-loader/' + LOADER_VER + '/fabric-loader-' + LOADER_VER + '.jar') return send(LOADER_JAR);
  if (u === '/maven/net/fabricmc/intermediary/1.20.1/intermediary-1.20.1.jar') return send(INTER_JAR);
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('no ' + u);
});
server.on('error', (e) => { console.log('[FAIL] 本地服务器起不来（端口 ' + PORT + ' 被占用？）：' + e.message); process.exit(2); });
server.listen(PORT, '127.0.0.1', () => { console.log('[setup] 假 Mojang + 假 Modrinth 已就绪 ' + BASE); start(); });

let child = null;
function start() {
  const env = Object.assign({}, process.env, {
    LMC_SMOKE_MP: '1',
    LMC_SMOKE_UI_JS: path.join(__dirname, 'modpack-dl-ui.js'),
    LMC_SMOKE_TIMEOUT: '180',
    LMC_SMOKE_DATA_DIR: DATA,
    LMC_SMOKE_GAME_DIR: GAME,
    XLC_SMOKE_MANIFEST_URL: BASE + '/manifest.json',
    XLC_SMOKE_MR_API: BASE + '/v2',
    XLC_SMOKE_LOADER_META: BASE + '/fabricmeta',
    XLC_SMOKE_MAVEN: BASE + '/maven'
  });
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;
  console.log('[setup] 启动真实窗口（无窗口模式）执行 modpack-dl-ui.js …');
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
    /* 落盘事实：不管断言怎么写，磁盘上到底有没有东西都打出来 */
    try {
      const vs = path.join(GAME, 'versions');
      const dirs = fs.readdirSync(vs);
      console.log('\n---- 磁盘现场 ----');
      console.log('  versions/ = ' + JSON.stringify(dirs));
      for (const d of dirs) {
        const sub = path.join(vs, d);
        const items = fs.readdirSync(sub);
        console.log('    ' + d + '/ = ' + JSON.stringify(items.slice(0, 8)));
      }
    } catch (e) { console.log('  (读不到 versions: ' + e.message + ')'); }
    if (MODE === 'throttle') {
      /* 场景本身要成立：确实发生过 429，且最终装作成功（=自动降级生效） */
      console.log('\n---- 限流场景 ----');
      console.log('  429 次数 = ' + HITS_429 + '（需要 ≥2 才算真的踩到）');
    }
    console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' ====');
    try { server.close(); } catch (_) {}
    process.exit(pass ? 0 : (code || 1));
  }
  child.on('exit', () => setTimeout(() => finish(0, buf), 400));
}
