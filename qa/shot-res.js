/* 游戏设置「资源包 / 光影包」页截图（供人工查验视觉效果）
 * 运行：node qa/shot-res.js   → qa/out/res-rp.png / res-sp.png
 * 说明：离线 —— res:list / res:check-updates 用桩数据摆出 PCL CE 那种「名称 + 标签 + 描述 + 可更新」的样子。
 * 截图必须离屏（show:false + offscreen:true），且用 node spawn 跑（直接 electron 跑会被 SIGTERM）。 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { crc32 } = require(path.join(__dirname, '..', 'zipio'));
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

/* 64×64 纯色 PNG（桩图标用，免去往仓库里塞图片） */
function makePng(r, g, b) {
  const w = 64, h = 64;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < w; x++) {
      const o = row + 1 + x * 3;
      const k = 0.65 + 0.35 * (1 - y / h);
      raw[o] = Math.round(r * k); raw[o + 1] = Math.round(g * k); raw[o + 2] = Math.round(b * k);
    }
  }
  const idat = zlib.deflateSync(raw);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0, 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; /* 8bit RGB */
  return 'data:image/png;base64,' + Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))
  ]).toString('base64');
}
const ICON = {
  faithful: makePng(96, 165, 250),
  fresh: makePng(244, 114, 182),
  bsl: makePng(251, 191, 36),
  complementary: makePng(129, 140, 248)
};

const RP_DIR = 'D:\\.minecraft\\versions\\26.3-Fabric 0.19.5\\resourcepacks';
const SP_DIR = 'D:\\.minecraft\\versions\\26.3-Fabric 0.19.5\\shaderpacks';
const rpItems = [
  { name: 'FreshAnimations_v1.11.1_26.1+.zip', isFolder: false, size: 12582912, mtime: Date.now(), desc: 'Make your game like the trailers! Dynamic animated entities', format: '34', icon: ICON.fresh, sha1: 'aa', error: '' },
  { name: 'Fresh-Animations-Player.zip', isFolder: false, size: 6291456, mtime: Date.now(), desc: 'An official FA extension: animates players in Fresh Animations style', format: '34', icon: ICON.fresh, sha1: 'bb', error: '' },
  { name: 'Faithful 64x.zip', isFolder: false, size: 31457280, mtime: Date.now(), desc: 'An even more detailed experience with quadruple-resolution textures', format: '34', icon: ICON.faithful, sha1: 'cc', error: '' },
  { name: 'Glowing Ores Plus.zip', isFolder: false, size: 1048576, mtime: Date.now(), desc: 'Makes your ores glow in Minecraft', format: '34', icon: '', sha1: 'dd', error: '' },
  { name: '旧材质备份', isFolder: true, size: 0, mtime: Date.now(), desc: '文件夹形式的资源包', format: '15', icon: '', sha1: '', error: '' },
  { name: 'Broken-Pack.zip', isFolder: false, size: 2048, mtime: Date.now(), desc: '', format: '', icon: '', sha1: 'ee', error: '不是有效的资源包（缺少 pack.mcmeta）' }
];
const rpInfo = {
  'FreshAnimations_v1.11.1_26.1+.zip': { title: 'Fresh Animations', desc: 'Make your game like the trailers! Dynamic animated entities', cats: ['64x', '原版风', '动效'], icon: ICON.fresh, version: 'v1.11.1' },
  'Fresh-Animations-Player.zip': { title: 'Fresh Animations: Player Extension', desc: 'Animates players in Fresh Animations style', cats: ['动效', '写实风'], icon: ICON.fresh, version: 'v1.1' },
  'Faithful 64x.zip': { title: 'Faithful 64x', desc: 'An even more detailed experience with quadruple-resolution textures', cats: ['64x', '原版风'], icon: ICON.faithful, version: 'Release 15' },
  'Glowing Ores Plus.zip': { title: 'Glowing Ores Plus', desc: 'Makes your ores glow in Minecraft', cats: ['16x', '动效', '现代风'], icon: '', version: 'v17.0.0' }
};
const rpUpd = {
  'Faithful 64x.zip': { src: 'modrinth', title: 'Faithful 64x', current: 'Release 15', latest: 'Release 16', fileName: 'Faithful 64x Release 16.zip', url: '', size: 0, sha1: '' }
};
const spItems = [
  { name: 'BSL_v8.4.zip', isFolder: false, size: 4194304, mtime: Date.now(), desc: 'BSL Shaders — 画面柔和、性能友好', format: '34', icon: ICON.bsl, sha1: 's1', error: '' },
  { name: 'ComplementaryReimagined_r5.5.zip', isFolder: false, size: 8388608, mtime: Date.now(), desc: 'Complementary Reimagined — 平衡画面与性能', format: '34', icon: ICON.complementary, sha1: 's2', error: '' },
  { name: 'not-a-shader.zip', isFolder: false, size: 512, mtime: Date.now(), desc: '', format: '', icon: '', sha1: 's3', error: '不是有效的光影包（缺少 shaders 目录）' }
];
const spInfo = {
  'BSL_v8.4.zip': { title: 'BSL Shaders', desc: 'BSL Shaders — 画面柔和、性能友好', cats: ['Iris', 'OptiFine'], icon: ICON.bsl, version: 'v8.4' },
  'ComplementaryReimagined_r5.5.zip': { title: 'Complementary Reimagined', desc: '平衡画面与性能的经典光影', cats: ['Iris', 'OptiFine'], icon: ICON.complementary, version: 'r5.5' }
};
const spUpd = {
  'BSL_v8.4.zip': { src: 'modrinth', title: 'BSL Shaders', current: 'v8.4', latest: 'v8.6', fileName: 'BSL_v8.6.zip', url: '', size: 0, sha1: '' }
};

const stubs = {
  'config:get': () => ({ username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\.minecraft', defaultVersion: '26.3-Fabric 0.19.5' }),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, versions: [{ id: '26.3-Fabric 0.19.5' }], broken: [] }),
  'version:info': () => ({ ok: true, id: '26.3-Fabric 0.19.5', mcVer: '26.3', loader: 'Fabric', loaderVer: '0.19.5' }),
  'manifest:get': () => ({ ok: true, versions: [{ id: '26.3', type: 'release' }] }),
  'java:detect': () => ({ ok: true, javas: [], major: 21 }),
  'friends:get': () => ({ ok: true, code: '', friends: [] }),
  'friends:presence': () => ({ ok: true, online: [] }),
  'friends:signal-poll': () => ({ ok: true, items: [] }),
  'mp:status': () => ({ ok: true, installed: false }),
  'plugin:list': () => ({ ok: true, plugins: { seedmap: true, server: true, gamepad: true, translator: true }, third: [] }),
  'mods:list': () => ({ ok: true, mods: [] }),
  'mods:enrich': () => ({ ok: true, meta: {} }),
  'mods:check-updates': () => ({ ok: true, updates: {}, checked: 0, unmatched: 0 }),
  'res:list': (e, p) => (p && p.kind === 'shader'
    ? { ok: true, dir: SP_DIR, items: spItems }
    : { ok: true, dir: RP_DIR, items: rpItems }),
  'res:check-updates': (e, p) => (p && p.kind === 'shader'
    ? { ok: true, info: spInfo, updates: spUpd, mcVer: '26.3' }
    : { ok: true, info: rpInfo, updates: rpUpd, mcVer: '26.3' })
};
for (const ch of Object.keys(stubs)) ipcMain.handle(ch, (e, p) => stubs[ch](e, p));

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: false, width: 1280, height: 860, webPreferences: {
      preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: true
    }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1500);
  const shoot = async (key, file) => {
    const rows = await win.webContents.executeJavaScript('(async () => {' +
      "gotoPage('gsettings');" +
      "await new Promise(r=>setTimeout(r,400));" +
      "const dv = $('#gsDefaultVer');" +
      "dv.value = '26.3-Fabric 0.19.5'; dv.dispatchEvent(new Event('change'));" +
      "document.querySelector('#gsTabs .tab[data-gs=" + key + "]').click();" +
      'await new Promise(r=>setTimeout(r,1600));' +
      "return document.querySelectorAll('#gs" + (key === 'sp' ? 'Sp' : 'Rp') + "List .mod-row').length;" +
    '})()', true).catch(e => 'JS-ERR: ' + String(e && e.message || e));
    console.log(key + ' rows =', rows);
    await sleep(500);
    const img = await win.webContents.capturePage();
    fs.writeFileSync(file, img.toPNG());
    console.log('SAVED', file, img.isEmpty() ? '(EMPTY!)' : '');
  };
  await shoot('rp', path.join(OUT, 'res-rp.png'));
  await shoot('sp', path.join(OUT, 'res-sp.png'));
  app.exit(0);
});
