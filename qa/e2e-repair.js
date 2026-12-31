/* 「补全文件」端到端测试（对齐 PCL 版本设置里的同名按钮）
 * 运行：node qa/e2e-repair.js
 * 原理：本机起一个只发几个固定文件的 HTTP 服务器（客户端 jar / 依赖库 / 资源索引），
 *       造两个「文件被人删了」的实例：
 *         QA-Repair          普通实例，客户端 jar + 依赖库 + 资源索引全缺（资源对象已在盘上）
 *         1.20.1-fabric-0.16.9  Fabric 实例，json 里没有加载器记录（旧安装器产物），jar 已预置
 *       然后以 LMC_SMOKE_UI_JS 打开真实窗口，点「补全文件」按钮，断言：
 *         · 缺的文件真的补下来了（再点一次应为「缺 0、补 0」，幂等）
 *         · Fabric 的加载器记录被写回版本 json（下次启动不必再自愈）
 *       全程离线，跑一轮二十来秒。 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const DATA = path.join(__dirname, 'fixture-repair-data');
const GAME = path.join(__dirname, 'fixture-repair-game');
const PORT = 18943;

const appVersion = (() => {
  try {
    const m = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return m ? m[1] : '';
  } catch (_) { return ''; }
})();

const sha1 = (buf) => crypto.createHash('sha1').update(buf).digest('hex');

/* ---- 要「补」的文件 ---- */
const CLIENT = Buffer.from('QA-CLIENT-JAR-' + 'x'.repeat(4096));
const LIBJAR = Buffer.from('QA-LIB-JAR-' + 'y'.repeat(2048));
const OBJ = Buffer.from('QA-ASSET-OBJECT-' + 'z'.repeat(512));
const OBJ_HASH = sha1(OBJ);
const INDEX = Buffer.from(JSON.stringify({
  objects: { 'qa/thing.txt': { hash: OBJ_HASH, size: OBJ.length } }
}), 'utf8');
const CLIENT_SUM = sha1(CLIENT), LIB_SUM = sha1(LIBJAR), INDEX_SUM = sha1(INDEX);

/* ---- 夹具 ---- */
fs.rmSync(DATA, { recursive: true, force: true });
fs.rmSync(GAME, { recursive: true, force: true });
fs.mkdirSync(DATA, { recursive: true });

function writeJson(p, o) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(o, null, 2), 'utf8'); }

/* A：普通实例，启动文件全缺 */
const A = 'QA-Repair';
writeJson(path.join(GAME, 'versions', A, A + '.json'), {
  id: A,
  clientVersion: '1.20.1',
  type: 'release',
  mainClass: 'net.minecraft.client.main.Main',
  downloads: { client: { url: 'http://127.0.0.1:' + PORT + '/client.jar', size: CLIENT.length, sha1: CLIENT_SUM } },
  libraries: [{
    name: 'com.example:qalib:1.0',
    downloads: { artifact: { url: 'http://127.0.0.1:' + PORT + '/qalib.jar', path: 'com/example/qalib/1.0/qalib-1.0.jar', size: LIBJAR.length, sha1: LIB_SUM } }
  }],
  assetIndex: { id: 'qa', url: 'http://127.0.0.1:' + PORT + '/qa.json', size: INDEX.length, sha1: INDEX_SUM },
  minecraftArguments: '--username ${auth_player_name}'
});
/* 资源对象先放好：只验证「有的不重下」，缺的才补 */
const objPath = path.join(GAME, 'assets', 'objects', OBJ_HASH.slice(0, 2), OBJ_HASH);
fs.mkdirSync(path.dirname(objPath), { recursive: true });
fs.writeFileSync(objPath, OBJ);
/* 但对应的索引文件不放 —— 索引要由「补全文件」下载回来 */

/* B：Fabric 实例，json 里缺加载器本体记录（旧安装器产物形状） */
const B = '1.20.1-fabric-0.16.9';
const B_INTER = 'net/fabricmc/intermediary/1.20.1/intermediary-1.20.1.jar';
const B_LOADER = 'net/fabricmc/fabric-loader/0.16.9/fabric-loader-0.16.9.jar';
writeJson(path.join(GAME, 'versions', B, B + '.json'), {
  id: B,
  clientVersion: '1.20.1',
  type: 'release',
  mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
  libraries: [{ name: 'net.fabricmc:intermediary:1.20.1', downloads: { artifact: { url: 'http://127.0.0.1:' + PORT + '/inter.jar', path: B_INTER } } }],
  minecraftArguments: '--username ${auth_player_name}'
});
for (const rel of [B_INTER, B_LOADER]) {
  const p = path.join(GAME, 'libraries', rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, Buffer.from('dummy-' + path.basename(rel)));
}
/* 加载器实例的客户端 jar 本来就是从原版继承拷过来的，真实安装一定有它。
   不预置的话「补全」会正确地报「版本 json 里没有客户端 jar 下载地址」—— 那是夹具缺口，不是产品 bug。 */
fs.writeFileSync(path.join(GAME, 'versions', B, B + '.jar'), CLIENT);

writeJson(path.join(DATA, 'lmc.config.json'), {
  username: 'QARepair',
  activeAccount: 'QARepair',
  gameDir: GAME,
  seenVersion: appVersion
});
console.log('[setup] 夹具已重建：' + A + '（缺 client/lib/index）· ' + B + '（缺加载器记录）');

/* ---- 静态文件服务器 ---- */
const server = http.createServer((req, res) => {
  const u = (req.url || '').split('?')[0];
  if (u === '/client.jar') return send(res, CLIENT);
  if (u === '/qalib.jar') return send(res, LIBJAR);
  if (u === '/qa.json') return send(res, INDEX);
  if (u === '/inter.jar') return send(res, Buffer.from('dummy-inter'));
  res.writeHead(404); res.end('no');
});
function send(res, buf) {
  res.writeHead(200, { 'Content-Length': String(buf.length), 'Content-Type': 'application/octet-stream' });
  res.end(buf);
}
server.on('error', (e) => { console.log('[FAIL] 本地服务器起不来（端口 ' + PORT + ' 被占用？）：' + e.message); process.exit(2); });

server.listen(PORT, '127.0.0.1', () => {
  console.log('[setup] 文件服务器已就绪 http://127.0.0.1:' + PORT);
  start();
});

let child = null;
function start() {
  const env = Object.assign({}, process.env, {
    LMC_SMOKE_UI_JS: path.join(__dirname, 'repair-ui.js'),
    LMC_SMOKE_TIMEOUT: '180',
    LMC_SMOKE_DATA_DIR: DATA,
    LMC_SMOKE_GAME_DIR: GAME
  });
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;

  child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  require('./kill-tree')(child);
  let out = '';
  const onData = (d) => { out += d.toString(); };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);

  const timer = setTimeout(() => {
    console.log('\n[FAIL] 测试超时（200 秒），强制结束');
    try { child.kill(); } catch (_) {}
    console.log(out.slice(-4000));
    process.exit(1);
  }, 200000);

  child.on('exit', () => {
    clearTimeout(timer);
    try { server.close(); } catch (_) {}
    const rows = out.split(/\r?\n/).filter(l => /^(PASS|FAIL) R\d|\[UI-JS\]/.test(l));
    rows.forEach(l => console.log(l));
    const ok = /\[UI-JS\] PASS/.test(out);
    if (!ok) console.log(out.slice(-4000));
    process.exit(ok ? 0 : 1);
  });
}
