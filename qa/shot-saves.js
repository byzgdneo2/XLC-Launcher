/* 存档管理页截图（供人工查验视觉效果）
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS ./node_modules/.bin/electron qa/shot-saves.js
 *       → qa/out/saves-hub.png（列表 + 已加载区块地图 + 说明栏里的「重新检测」）
 *         qa/out/saves-none.png（没有区块的存档：提示语）
 * 说明：不启动真实主进程，用最小 IPC stub 提供页面所需数据（不碰用户游戏目录 / 真实存档）。
 * 用途：改存档页版式、地图说明栏、检测按钮时对着图看有没有挤坏。 */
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

/* ---- 造一张假地图 PNG（左上半水、右下山地），只为看版式 ---- */
let CRC_T = null;
function crc32(buf) {
  if (!CRC_T) { CRC_T = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (const b of buf) c = CRC_T[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function makePng(w, h, pixel) {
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
  const rows = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 4);
    for (let x = 0; x < w; x++) {
      const c = pixel(x, y);
      row[1 + x * 4] = c[0]; row[2 + x * 4] = c[1]; row[3 + x * 4] = c[2]; row[4 + x * 4] = 255;
    }
    rows.push(row);
  }
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}
const MAP_URL = 'data:image/png;base64,' + makePng(512, 512, (x, y) => {
  if ((x + y) < 340) return [40, 92, 168];                 // 水
  const n = ((x * 7 + y * 13) % 37) / 37;                  // 一点噪点，像地形
  const g = Math.round(96 + n * 70);
  return [Math.round(g * 0.55), g, Math.round(g * 0.42)];
}).toString('base64');

const DIMS = [{ key: 'overworld', label: '主世界', count: 3 }, { key: 'the_nether', label: '下界', count: 1 }];
const SAVES = [
  {
    name: '新世界', levelName: '新世界', path: 'D:\\PCL\\.minecraft\\saves\\新世界', instance: '',
    seed: '123456789', lastPlayed: Date.now() - 3 * 3600e3, mcVersion: '1.21.8', gameType: 0, hardcore: false,
    day: 42, difficulty: 2, difficultyName: 'normal', spawn: { x: 8, y: 64, z: 8 }, spawnDim: 'minecraft:overworld',
    size: 8 * 1024 * 1024 + 654321, hasRegion: true, regions: 4, dims: DIMS, icon: null, legacy: false
  },
  {
    name: '空世界', levelName: '空世界', path: 'D:\\PCL\\.minecraft\\versions\\1.21.8-Fabric\\saves\\空世界', instance: '1.21.8-Fabric',
    seed: '-5109463857771308024', lastPlayed: Date.now() - 26 * 3600e3, mcVersion: '1.21.8', gameType: 1, hardcore: false,
    day: 1, difficulty: 0, difficultyName: 'peaceful', spawn: { x: 0, y: 64, z: 0 }, spawnDim: 'minecraft:overworld',
    size: 512 * 1024, hasRegion: false, regions: 0, dims: [], icon: null, legacy: true
  }
];

const stub = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\PCL\\.minecraft',
    defaultVersion: '1.21.8-Fabric', dataDir: 'D:\\LMC启动器\\XLC数据',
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
  'dir:scan': () => ({
    ok: true, broken: [], gameDir: 'D:\\PCL\\.minecraft',
    versions: [{ id: '1.21.8-Fabric', loader: 'Fabric', type: 'release', mcVersion: '1.21.8' }],
    saves: SAVES.map(s => ({ name: s.name, path: s.path, instance: s.instance }))
  }),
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
  'plugin:seedmap-platforms': () => ({ ok: true, platforms: [{ group: 'Java 版', code: 'java_26_3', label: 'Java 26.3' }], default: 'java_26_3' }),
  'server:cores': () => ({ ok: true, cores: [] }),
  'server:versions': () => ({ ok: true, core: 'paper', versions: [] }),
  'server:list': () => ({ ok: true, lan: [], servers: [] }),
  'server:javas': () => ({ ok: true, javas: [] }),
  'update:check': () => ({ ok: true, hasUpdate: false, current: '1.2', latest: '1.2' }),
  'update:changelog': () => ({ ok: true, current: '1.2', entry: null, list: [], unseen: false }),
  'version:info': () => ({ ok: false, error: 'stub' }),
  'account:list': () => ({ ok: true, active: 'Steve', accounts: [{ name: 'Steve', type: 'offline', uuid: '00000000000000000000000000000001', model: 'classic', skin: null, skinUrl: null }] }),
  'account:ms-app-info': () => ({ ok: true, builtin: true, custom: false, ready: true, aadReady: false, defaultFlow: 'live', officialClientId: '00000000402b5328' }),
  'cache:clear': () => ({ ok: true, freed: 0 }),
  'config:export': () => ({ ok: true, path: 'D:\\桌面\\XLC设置.json' }),
  'config:import': () => ({ ok: true }),
  'ui:confirm': () => ({ ok: true }),
  'open:path': () => ({ ok: true }),
  'saves:list': () => ({ ok: true, gameDir: 'D:\\PCL\\.minecraft', saves: SAVES }),
  /* 预览：形状照真实 handler（含 scannedAt）；空世界走 noRegion 分支 */
  'saves:preview': (p) => {
    const s = SAVES.find(x => x.path === (p && p.path));
    if (!s || !s.hasRegion) return { ok: false, error: '该存档还没有已加载的区块（尚未进入过世界）', noRegion: true };
    return {
      ok: true, w: 512, h: 512, png: MAP_URL, chunksLoaded: 118, chunksTotal: 128, regions: 3,
      bounds: { x0: -256, z0: -256, x1: 256, z1: 256 }, spawnPx: { x: 264, z: 264 },
      minH: 58, maxH: 132, usedHeightmap: true, dim: 'overworld', dimLabel: '主世界', dims: DIMS,
      scannedAt: Date.now(), meta: { seed: s.seed, mcVersion: s.mcVersion }
    };
  },
  'saves:delete': () => ({ ok: true }),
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

  const KILL_MODAL = "if (document.querySelector('#modalMask').style.display !== 'none') { closeModal(); await new Promise(r => setTimeout(r, 300)); }";
  const SAVES_PAGE = "gotoPage('saves'); await new Promise(r => setTimeout(r, 1200));" +
    " const c = document.querySelector('#content'); if (c) c.scrollTop = 0;";
  const shots = [
    /* 有区块的存档：地图 + 说明栏（含维度下拉与「重新检测」） */
    ['saves-hub', SAVES_PAGE + KILL_MODAL +
      " const card = document.querySelectorAll('#savesList .save-card')[0]; if (card) card.click();" +
      " for (let i = 0; i < 40; i++) { if (document.querySelector('#saveMapBox img')) break; await new Promise(r => setTimeout(r, 200)); }" +
      " await new Promise(r => setTimeout(r, 600)); 'ok'", 1400],
    /* 没有区块的存档：提示语（详情面板的兜底分支） */
    ['saves-none', " const card = document.querySelectorAll('#savesList .save-card')[1]; if (card) card.click();" +
      " await new Promise(r => setTimeout(r, 1400)); 'ok'", 1400]
  ];
  for (const [name, js, wait] of shots) {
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
