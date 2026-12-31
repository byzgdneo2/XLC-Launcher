/* 离线皮肤（本地 Yggdrasil 签名服务）回归：
 *   直接在主进程里跑起本地 Yggdrasil 皮肤服务，然后用真实 HTTP 请求打它，
 *   逐条核对「签名 / 路径 / 缓存头 / 注册表」这些协议关键行为。
 *
 * 为什么必须走真实 HTTP 而不是直接调函数：这套实现的价值全在「游戏会来问什么、
 * 我们答得对不对」—— 只有真发请求才能验证响应码、Content-Type、Cache-Control、
 * 以及 textures 里那段 base64 + RSA 签名是不是自洽。
 *
 * 用法：LMC_SMOKE_SKIN=1 node qa/skin-blockhelm-smoke.js
 *      （LMC_SMOKE_SKIN 让 main.js 挂上 skin:smoke-* 这几个口子） */
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(os.tmpdir(), 'xlc-skin-smoke-' + process.pid);
fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(path.join(DATA, 'skins'), { recursive: true });
process.env.LMC_DATA_DIR = DATA;
process.env.LMC_SMOKE_SKIN = '1';
process.env.HEADLESS = 'SMOKE_EARLY';

/* 用桩顶掉 electron：主进程一 require('electron') 会去拿 app/ipcMain，
   纯 Node 环境下必须替掉（照 feat-smoke 的做法，否则 main.js 顶部直接退出）。 */
const Module = require('module');
const handlers = {};
const electronStub = {
  app: {
    isPackaged: false, getPath: () => os.tmpdir(), whenReady: () => new Promise(() => {}),
    requestSingleInstanceLock: () => true, quit() {}, disableHardwareAcceleration() {},
    commandLine: { appendSwitch() {} }, on() {}, setAppUserModelId() {}, getVersion: () => '0.0.0-test'
  },
  BrowserWindow: class { static getAllWindows() { return []; } },
  ipcMain: { handle: (n, f) => { handlers[n] = f; }, on() {} },
  dialog: {}, shell: {}, clipboard: {}, session: {}, Menu: { setApplicationMenu() {} },
  nativeTheme: { on() {} }, screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1280, height: 800 } }) }
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  const p = String(request);
  if (p.startsWith('./')) return origLoad.call(this, path.join(__dirname, '..', p), this);
  return origLoad.apply(this, arguments);
};

/* 造一张合法的最小 PNG（64x32，跟真实皮肤同尺寸）：直接拼 PNG 头 + IHDR + 空 IDAT + IEND。
   校验点只要求「PNG 签名 + 尺寸合法」，不需要像素内容。 */
function makePng(w, h) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const idatData = Buffer.alloc((w * 4 + 1) * h); // 全透明像素
  const idat = require('zlib').deflateSync(idatData);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}
let CRC_T = null;
function crc32(buf) {
  if (!CRC_T) { CRC_T = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (const b of buf) c = CRC_T[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/* 准备一个离线账户 + 皮肤文件，写进配置 */
const ACC = 'SkinTester';
const skinBytes = makePng(64, 32);
fs.writeFileSync(path.join(DATA, 'skins', 'skin_test.png'), skinBytes);
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: ACC, activeAccount: ACC,
  accounts: [{ name: ACC, skin: 'skin_test.png', model: 'slim' }]
}));

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  PASS ' + label + (extra ? ' · ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + label + (extra ? ' · ' + extra : '')); }
};

(async () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8') +
    '\n;globalThis.__X = { startSkinServer, stopSkinServer, skinRegisterAccount, skinMetadataResponse, skinSrvState, offlineUUID, accountList };';
  /* main.js 首行 'use strict' → eval 顶层声明不外泄，必须在源码尾部追加 globalThis.__X */
  /* main.js 首行 'use strict' → eval 顶层声明不外泄，必须在源码尾部追加 globalThis.__X。
     eval 出来的函数体里看不到外面的 require/__dirname，得作为形参显式喂进去。 */
  const src = mainSrc.replace(/^['"]use strict['"];?\s*\n/, '');
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  await new AsyncFunction('require', '__dirname', '__filename', src)(
    require, path.join(ROOT, 'qa'), path.join(ROOT, 'qa', 'main-eval.js'));
  const X = globalThis.__X;
  console.log('---- 离线皮肤（本地签名服务）----');

  const port = await X.startSkinServer();
  ok(port > 0 && port < 65536, 'S1 本地皮肤服务起在 127.0.0.1 随机端口', 'port=' + port);

  const reg = X.skinRegisterAccount(X.accountList().find(a => a.name === ACC));
  const uuid = reg;
  ok(!!uuid && /^[0-9a-f]{32}$/.test(uuid), 'S2 皮肤注册进内存表（uuid 为无横线的 32 位）', uuid);
  ok(X.skinSrvState.textures.size === 1 && X.skinSrvState.profilesByUuid.size === 1, 'S3 注册表里各有一条纹理与资料');
  ok(!!X.skinSrvState.key && /BEGIN PUBLIC KEY/.test(X.skinSrvState.publicKeyPem), 'S4 已生成 RSA 密钥对（公钥为 SPKI PEM）');

  const base = 'http://127.0.0.1:' + port;
  const J = async (p, opt) => {
    const r = await fetch(base + p, opt);
    const buf = Buffer.from(await r.arrayBuffer());
    return { status: r.status, type: r.headers.get('content-type'), cache: r.headers.get('cache-control'), buf, text: buf.toString('utf8') };
  };

  /* --- 元数据：必须带 signaturePublickey（这是新做法与老做法的最大差别） --- */
  const meta = await J('/');
  ok(meta.status === 200, 'S5 根路径返回元数据 200');
  let metaJson = null;
  try { metaJson = JSON.parse(meta.text); } catch (_) {}
  ok(!!metaJson && typeof metaJson.signaturePublickey === 'string' && metaJson.signaturePublickey.length > 100,
    'S6 元数据下发 signaturePublickey（客户端据此校验皮肤签名）');
  ok(!!metaJson && Array.isArray(metaJson.skinDomains) && metaJson.skinDomains.includes('127.0.0.1'),
    'S7 skinDomains 限定 127.0.0.1 / localhost');

  /* --- 单个资料：标准 Yggdrasil 路径 --- */
  const prof = await J('/sessionserver/session/minecraft/profile/' + uuid);
  ok(prof.status === 200, 'S8 GET /sessionserver/session/minecraft/profile/<uuid> 命中', 'status=' + prof.status);
  const profJson = JSON.parse(prof.text);
  ok(profJson.id === uuid && profJson.name === ACC, 'S9 资料里 id/name 正确');
  const prop = (profJson.properties || [])[0] || {};
  ok(prop.name === 'textures' && typeof prop.value === 'string', 'S10 携带 textures 属性（base64）');
  let texJson = null;
  try { texJson = JSON.parse(Buffer.from(prop.value, 'base64').toString('utf8')); } catch (_) {}
  ok(!!texJson && texJson.textures && texJson.textures.SKIN, 'S11 textures 明文可解析且含 SKIN');
  ok(!!texJson && texJson.textures.SKIN.metadata && texJson.textures.SKIN.metadata.model === 'slim',
    'S12 苗条模型写进 metadata.model=slim');

  /* --- 签名：RSA-SHA1，能用元数据里的公钥验过（这是老做法缺的一环） --- */
  let sigOk = false, sigErr = '';
  try {
    const pub = crypto.createPublicKey(X.skinSrvState.publicKeyPem);
    sigOk = crypto.verify('sha1', Buffer.from(prop.value, 'utf8'),
      { key: pub, padding: crypto.constants.RSA_PKCS1_PADDING },
      Buffer.from(prop.signature || '', 'base64'));
  } catch (e) { sigErr = e.message; }
  ok(!!prop.signature && sigOk, 'S13 textures 带 RSA-SHA1 签名且能被公钥验签', sigErr || 'verified');

  /* --- 默认带签名；unsigned=true 才是不带签名的那份（官方 Yggdrasil 的语义） --- */
  const profU = await J('/sessionserver/session/minecraft/profile/' + uuid + '?unsigned=false');
  ok(JSON.parse(profU.text).properties[0].signature === prop.signature, 'S14 unsigned=false 与默认一致（都带签名）');
  ok(!('signature' in JSON.parse((await J('/sessionserver/session/minecraft/profile/' + uuid + '?unsigned=true')).text).properties[0]),
    'S14b unsigned=true 时响应里没有 signature');

  /* --- 未注册的 uuid 一律 204（Yggdrasil 规范） --- */
  const miss = await J('/sessionserver/session/minecraft/profile/' + 'a'.repeat(32));
  ok(miss.status === 204, 'S16 未注册 uuid 返回 204（而不是 404）', 'status=' + miss.status);

  /* --- 批量按名字查资料 --- */
  const batch = await J('/api/profiles/minecraft', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([ACC, 'Nobody'])
  });
  ok(batch.status === 200, 'S17 POST /api/profiles/minecraft 可用');
  const batchJson = JSON.parse(batch.text);
  ok(Array.isArray(batchJson) && batchJson.length === 1 && batchJson[0].name === ACC,
    'S18 批量查询只返回已注册的那个名字', JSON.stringify(batchJson));
  const tooMany = await J('/api/profiles/minecraft', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(Array.from({ length: 32 }, (_, i) => 'n' + i))
  });
  ok(tooMany.status === 400, 'S19 一次超过 16 个名字被拒（防批量探测）', 'status=' + tooMany.status);

  /* --- 纹理：内容寻址 + 强缓存 --- */
  const hash = crypto.createHash('sha256').update(skinBytes).digest('hex');
  const tex = await J('/textures/' + hash);
  ok(tex.status === 200 && tex.type === 'image/png', 'S20 GET /textures/<sha256> 返回 PNG', tex.type);
  ok(/immutable/.test(tex.cache || ''), 'S21 纹理带 immutable 强缓存（内容寻址，永不变）', tex.cache);
  ok(tex.buf.length === skinBytes.length && tex.buf.equals(skinBytes), 'S22 拿到的就是原皮肤字节');
  ok((await J('/textures/' + 'f'.repeat(64))).status === 404, 'S23 不存在的纹理 hash 返回 404');

  /* --- 非白名单路径一律 404（老实现会把任何带 uuid 的路径都答上） --- */
  ok((await J('/api/users/profiles/minecraft/' + ACC)).status === 404, 'S24 非协议约定的路径一律 404');

  /* --- 非法皮肤挡在门外 --- */
  fs.writeFileSync(path.join(DATA, 'skins', 'bad.png'), Buffer.from('not a png at all'));
  const badAcc = { name: 'BadSkin', skin: 'bad.png', model: 'classic' };
  ok(X.skinRegisterAccount(badAcc) === null, 'S25 非 PNG 的皮肤文件拒绝注册');

  /* --- 关停后端口释放、注册表清空 --- */
  X.stopSkinServer();
  ok(X.skinSrvState.srv === null && X.skinSrvState.textures.size === 0, 'S26 关停后服务与注册表都清干净');
  let refused = false;
  try { await fetch(base + '/'); } catch (_) { refused = true; }
  ok(refused, 'S27 关停后端口不再应答');

  console.log('---- 结果: ' + pass + ' 通过 / ' + fail + ' 失败 ----');
  console.log('[SKIN-SMOKE] ' + (fail === 0 ? 'PASS' : 'FAIL') + ' / ' + pass + ' 项');
  fs.rmSync(DATA, { recursive: true, force: true });
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.log('CRASH', e && e.stack || e); process.exit(2); });
