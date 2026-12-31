/* 皮肤服务器冒烟测试：验证 authlib-injector 契约（无横线 UUID、元数据、纹理下发）
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS LMC_SMOKE_SKIN=1 node qa/skin-smoke.js
 */
const Module = require('module');
const handlers = {};
const electronStub = {
  app: { isPackaged: false, getPath: () => require('os').tmpdir(), whenReady: () => new Promise(() => {}), requestSingleInstanceLock: () => true, quit() {}, disableHardwareAcceleration() {}, commandLine: { appendSwitch() {} }, on() {} },
  BrowserWindow: class {},
  ipcMain: { handle: (n, f) => { handlers[n] = f; }, on() {} },
  dialog: {}, shell: {}
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  const p = String(request);
  if (p.startsWith('./')) return origLoad.call(this, require('path').join(__dirname, '..', p), this); // 相对 require 重定向到项目根
  return origLoad.apply(this, arguments);
};
const fs = require('fs'), path = require('path');

process.env.LMC_SMOKE_SKIN = '1';
/* 准备测试数据：qa 目录即 DATA_DIR（eval 内 __dirname = qa） */
fs.mkdirSync(path.join(__dirname, 'skins'), { recursive: true });
/* 生成 64x64 纯色 PNG（python 生成更省事，但这里用预生成文件拷贝） */
const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAEklEQVR4nGP8z8DAwMDAxIAEAAAAAP//AwBwIQF/6aTKpgAAAABJRU5ErkJggg==';
fs.writeFileSync(path.join(__dirname, 'skins', 'skin_test.png'), Buffer.from(PNG_B64, 'base64'));
fs.writeFileSync(path.join(__dirname, 'lmc.config.json'), JSON.stringify({
  gameDir: 'D:\\PCL 正式版 2.13.0.1\\.minecraft',
  username: 'SkinTest', activeAccount: 'SkinTest',
  accounts: [{ name: 'SkinTest', type: 'offline', skin: 'skin_test.png', model: 'slim' }]
}));
/* 皮肤组件 jar：复用项目根已下载的（避免测试联网） */
const jarSrc = path.join(__dirname, '..', 'authlib-injector.jar');
if (fs.existsSync(jarSrc)) fs.copyFileSync(jarSrc, path.join(__dirname, 'authlib-injector.jar'));

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  cond ? pass++ : fail++;
}

eval(fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8'));

(async () => {
  /* T1 注入参数：javaagent + 预取元数据 */
  const args = await handlers['skin:smoke-args']({}, {});
  ok(Array.isArray(args) && args.some(a => a.startsWith('-javaagent:') && a.includes('127.0.0.1:')), 'T1 javaagent 注入参数', args.join(' | ').slice(0, 90));
  const pf = args.find(a => a.startsWith('-Dauthlibinjector.yggdrasil.prefetched='));
  ok(!!pf, 'T1b 预取元数据参数存在');
  let meta = {};
  try { meta = JSON.parse(Buffer.from(pf.split('=')[1], 'base64').toString('utf8')); } catch (_) {}
  ok(meta.skinDomains && meta.skinDomains.includes('127.0.0.1') && meta.meta && meta.meta.serverName, 'T1c 预取元数据内容', JSON.stringify(meta).slice(0, 80));

  /* T2 启动真实皮肤服务器 */
  const { port } = await handlers['skin:smoke-start']({}, {});
  ok(port > 0, 'T2 皮肤服务器启动 port=' + port);
  const base = 'http://127.0.0.1:' + port;
  const crypto = require('crypto');
  const hh = crypto.createHash('md5').update('OfflinePlayer:SkinTest').digest();
  hh[6] = (hh[6] & 0x0f) | 0x30; hh[8] = (hh[8] & 0x3f) | 0x80; // 与 offlineUUID 相同的 version/variant 位
  const raw = hh.toString('hex');
  const dashed = raw.slice(0, 8) + '-' + raw.slice(8, 12) + '-' + raw.slice(12, 16) + '-' + raw.slice(16, 20) + '-' + raw.slice(20);

  /* T3 元数据端点 */
  const m = await (await fetch(base + '/')).json();
  ok(m.skinDomains && m.skinDomains.includes('127.0.0.1') && m.meta && m.meta.serverName, 'T3 元数据端点', JSON.stringify(m).slice(0, 80));

  /* T4 按 UUID 查资料：id 必须无横线（authlib fromUnsignedUUID 契约），textures 里 profileId 同样无横线 */
  const prRes = await fetch(base + '/sessionserver/session/minecraft/profile/' + dashed);
  const prTxt = await prRes.text();
  console.log('  [debug T4] status=' + prRes.status + ' body=' + prTxt.slice(0, 120));
  const pr = JSON.parse(prTxt);
  ok(/^[0-9a-f]{32}$/.test(pr.id), 'T4 profile.id 无横线 32 位', pr.id);
  ok(pr.name === 'SkinTest', 'T4b profile.name', pr.name);
  const tex = JSON.parse(Buffer.from(pr.properties[0].value, 'base64').toString('utf8'));
  ok(/^[0-9a-f]{32}$/.test(tex.profileId), 'T4c textures.profileId 无横线', tex.profileId);
  ok(tex.textures && tex.textures.SKIN && tex.textures.SKIN.url.startsWith(base + '/textures/'), 'T4d SKIN 纹理 URL', tex.textures.SKIN.url);
  ok(tex.textures.SKIN.metadata && tex.textures.SKIN.metadata.model === 'slim', 'T4e 模型 slim', JSON.stringify(tex.textures.SKIN.metadata));

  /* T5 纹理文件可下载且是 PNG */
  const img = await fetch(tex.textures.SKIN.url);
  const buf = Buffer.from(await img.arrayBuffer());
  ok(img.status === 200 && buf.length > 50 && buf.readUInt32BE(0) === 0x89504e47, 'T5 纹理 PNG 下载 ' + buf.length + 'B');

  /* T6 按名查资料 id 同样无横线 */
  const bn = await (await fetch(base + '/api/users/profiles/minecraft/SkinTest')).json();
  ok(/^[0-9a-f]{32}$/.test(bn.id) && bn.name === 'SkinTest', 'T6 按名查询 id 无横线', JSON.stringify(bn));

  /* T7 未绑皮肤的 UUID → 204 */
  const nr = await fetch(base + '/sessionserver/session/minecraft/profile/00000000-0000-3000-8000-000000000000');
  ok(nr.status === 204, 'T7 陌生 UUID 返回 204', 'status=' + nr.status);

  console.log('----\nRESULT: ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
