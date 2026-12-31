/* 账户设置弹窗截图（供人工查验视觉效果）
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS ./node_modules/.bin/electron qa/shot-account-set.js
 *       → qa/out/acc-set-list.png · qa/out/acc-set-offline.png · qa/out/acc-set-ms.png
 * 说明：不启动真实主进程，用最小 IPC stub 提供页面所需数据（不碰用户游戏目录 / 真实账户）。
 * 用途：账户列表每行的「设置」按钮（在「删除」左边）+ 点开后的账户设置弹窗（皮肤 / 模型 / 玩家名），
 *       改版式时直接对着图看有没有挤坏、预览画布有没有画上。 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

/* ---- 造一张 64x64 皮肤（洋红），让预览画布与列表缩略图都有内容可看 ---- */
let CRC_T = null;
function crc32(buf) {
  if (!CRC_T) { CRC_T = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (const b of buf) c = CRC_T[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function makePng(w, h, rgba) {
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
  const row = Buffer.alloc(1 + w * 4);
  for (let x = 0; x < w; x++) { row[1 + x * 4] = rgba[0]; row[2 + x * 4] = rgba[1]; row[3 + x * 4] = rgba[2]; row[4 + x * 4] = rgba[3]; }
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const SKIN_URL = 'data:image/png;base64,' + makePng(64, 64, [255, 0, 255, 255]).toString('base64');
const ACCS = [
  { name: 'Steve', type: 'offline', uuid: '00000000000000000000000000000001', model: 'classic', skin: 'skin_steve.png', skinUrl: SKIN_URL },
  { name: '玩家001', type: 'offline', uuid: '00000000000000000000000000000002', model: 'slim', skin: null, skinUrl: null },
  { name: 'MojangMan', type: 'ms', uuid: '069a79f444e94726a5befca90e38aaf5', ownership: 'owned', gamertag: 'MojangMan', skin: null, skinUrl: null }
];

/* ---- 最小 IPC stub（够整个界面初始化用；形状照真实 handler） ---- */
const stub = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\PCL\\.minecraft',
    defaultVersion: '1.21.8-Fabric 0.19.5', dataDir: 'D:\\LMC启动器\\XLC数据',
    dlThreads: 8, speedLimit: 0,
    winTitle: '', winSize: { w: 0, h: 0, max: false }, forceIsolate: 'auto',
    procPriority: 'normal', launcherVisibility: 'keep', gpuPref: false,
    jvmArgs: '-XX:+UseG1GC', gameArgs: '', preLaunchCmd: '', chinese: true,
    activeAccount: 'Steve', versionSettings: {}
  }),
  'config:set': () => ({ ok: true }),
  'config:save': () => ({ ok: true }),
  'personalize:get-bg': () => ({ ok: false }),
  'personalize:get-accent': () => ({ ok: true, accent: '#10b981' }),
  'dir:scan': () => ({ ok: true, broken: [], versions: [{ id: '1.21.11', loader: 'Vanilla', type: 'release', mcVersion: '1.21.11' }] }),
  'java:detect': () => ({ ok: true, javas: [{ path: 'E:\\jdk21\\bin\\javaw.exe', major: 21 }], major: 21 }),
  'java:list': () => ({ ok: true, javas: [{ path: 'E:\\jdk21\\bin\\javaw.exe', major: 21 }] }),
  'manifest:get': () => ({
    ok: true, via: 'stub',
    manifest: { latest: { release: '1.21.11', snapshot: '26.4-snapshot-2' },
      versions: [{ id: '1.21.11', type: 'release', releaseTime: '2026-09-30T12:00:00+00:00' }] }
  }),
  'mods:list': () => ({ ok: true, instance: '', mods: [] }),
  'sys:meminfo': () => ({ ok: true, totalGB: 16, availGB: 9, mods: 0, optifine: false, recommendGB: 4 }),
  'friends:get': () => ({ ok: true, code: 'ABCD-EFGH-JKLM', friends: [] }),
  'friends:presence': () => ({ ok: true, online: [] }),
  'friends:signal-poll': () => ({ ok: true, items: [] }),
  'mp:status': () => ({ ok: true, installed: false }),
  'plugin:list': () => ({ ok: true, plugins: { seedmap: true, server: true, gamepad: true }, third: [] }),
  'saves:list': () => ({ ok: true, saves: [] }),
  'server:cores': () => ({ ok: true, cores: [] }),
  'server:versions': () => ({ ok: true, core: 'paper', versions: [] }),
  'server:list': () => ({ ok: true, lan: [], servers: [] }),
  'server:javas': () => ({ ok: true, javas: [] }),
  'update:check': () => ({ ok: true, hasUpdate: false, current: '1.2', latest: '1.2' }),
  /* 公告卡（更新页）与版本详情：给空态即可，账户页用不到 */
  'update:changelog': () => ({ ok: true, current: '1.2', entry: null, list: [], unseen: false }),
  'version:info': () => ({ ok: false, error: 'stub' }),
  'account:list': () => ({ ok: true, active: 'Steve', accounts: ACCS }),
  'account:skin': () => ({ ok: true }),
  'account:skin-remove': () => ({ ok: true }),
  'account:model': () => ({ ok: true }),
  'account:rename': () => ({ ok: true }),
  'account:ms-app-info': () => ({
    ok: true, builtin: false, custom: false, ready: true, aadReady: false,
    defaultFlow: 'live', officialClientId: '00000000402b5328'
  }),
  'cache:clear': () => ({ ok: true, freed: 0 }),
  'config:export': () => ({ ok: true, path: 'D:\\桌面\\XLC设置.json' }),
  'config:import': () => ({ ok: true }),
  'ui:confirm': () => ({ ok: true }),
  'open:path': () => ({ ok: true }),
  'licenses:get': () => ({
    ok: true, name: 'Xero Lite Craft Launcher', version: '1.2',
    license: fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'),
    thirdParty: fs.readFileSync(path.join(ROOT, 'THIRD-PARTY.md'), 'utf8')
  })
};
for (const ch of Object.keys(stub)) ipcMain.handle(ch, (_e, p) => stub[ch](p));

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: false, width: 1280, height: 900,
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: true }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1600);
  win.webContents.on('console-message', (...args) => {
    const d = (typeof args[1] === 'number') ? { level: args[1], message: args[2] } : (args[0] || {});
    if (d.level >= 2) console.log('[PAGE]', String(d.message || '').slice(0, 300));
  });

  /* 关掉开机弹窗（stub 的 seenVersion 不在，走不到公告分支的话这里也是空操作） */
  const KILL_MODAL = "if (document.querySelector('#modalMask').style.display !== 'none') { closeModal(); await new Promise(r => setTimeout(r, 300)); }";
  const ACC_PAGE = "gotoPage('account'); await new Promise(r => setTimeout(r, 900));" +
    " const c = document.querySelector('#content'); if (c) c.scrollTop = 0;";
  const accents = [
    /* 账户页：添加账户卡 + 账户列表（看「设置」按钮在「删除」左边、行内按钮已瘦身） */
    ['acc-set-list', ACC_PAGE + KILL_MODAL + " await new Promise(r => setTimeout(r, 300)); 'ok'", 1200],
    /* 离线账户（有皮肤）的设置弹窗 */
    ['acc-set-offline', ACC_PAGE + KILL_MODAL + " openAccountSettings('Steve'); await new Promise(r => setTimeout(r, 900)); 'ok'", 1400],
    /* 微软账户的只读弹窗（皮肤资源由服务器提供） */
    ['acc-set-ms', "closeModal(); await new Promise(r => setTimeout(r, 400)); openAccountSettings('MojangMan'); await new Promise(r => setTimeout(r, 900)); 'ok'", 1400]
  ];
  for (const [name, js, wait] of accents) {
    try {
      await win.webContents.executeJavaScript('(async () => { ' + js + ' })()', true);
    } catch (e) { console.log('JSERR', name, e.message); }
    await sleep(wait);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f, fs.statSync(f).size);
  }
  app.exit(0);
});
