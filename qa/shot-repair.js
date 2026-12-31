/* 「补全文件」卡片的视觉验收（供人工查验）
 * 运行：env -u NODE_OPTIONS -u ELECTRON_RUN_AS_NODE ./node_modules/electron/dist/electron.exe qa/shot-launchbtn.js
 * 产出：qa/out/launchbtn-*.png */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

const stub = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\PCL\\.minecraft',
    appVersion: '1.1-snapshot1', portableMode: false, updateUrl: '', autoCheckUpdate: false,
    seenVersion: '1.1-snapshot1', bgMode: 'default', bgColor: '', accentColor: '', bgImage: '',
    recent: [{ id: '1.21.4', time: Date.now() - 7200e3 }],
    gamepad: { enabled: true, deadzone: 0.28, speed: 'normal', vibrate: true, osd: true, cursor: true, cursorSpeed: 1, hideMouse: true }
  }),
  'plugin:list': () => ({ ok: true, plugins: { seedmap: true, server: true, gamepad: true } }),
  'config:save': (p) => ({ ok: true, config: p }),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({
    ok: true, broken: [], saves: [],
    versions: [
      { id: '1.21.4', loader: 'Fabric', loaderVer: '0.16.9', mcVersion: '1.21.4', lastPlayed: Date.now() - 3600e3 },
      { id: '1.20.1', loader: 'Forge', mcVersion: '1.20.1', lastPlayed: Date.now() - 86400e3 }
    ]
  }),
  'java:detect': () => ({ ok: true, javas: [{ path: 'E:\\jdk21\\bin\\javaw.exe', major: 21 }], major: 21 }),
  'manifest:get': () => ({ ok: true, via: 'bmclapi', manifest: { latest: { release: '26.3', snapshot: '26.4-snapshot-2' }, versions: [{ id: '26.3', type: 'release', releaseTime: '2026-09-15T11:23:02+00:00' }] } }),
  'sys:meminfo': () => ({ ok: true, total: 32, used: 12 }),
  'friends:get': () => ({ ok: true, code: 'ABCD-EFGH-JKLM', friends: [] }),
  'friends:presence': () => ({ ok: true, online: [] }),
  'friends:signal-poll': () => ({ ok: true, items: [] }),
  'mp:status': () => ({ ok: true, installed: false }),
  'update:check': () => ({ ok: true, current: '1.1-snapshot1', latest: '1.1-snapshot1', hasUpdate: false }),
  'update:cached': () => ({ ok: false }),
  'update:changelog': () => ({ ok: true, current: '1.1-snapshot1', entry: { version: '1.1-snapshot1', groups: [], items: [] }, list: [], unseen: false }),
  'account:list': () => ({ ok: true, accounts: [{ name: 'Steve' }], active: 'Steve' }),
  'account:ms-app-info': () => ({ ok: true, builtin: true, custom: false, ready: true }),
  'saves:list': () => ({ ok: true, saves: [], broken: [] }),
  'modrinth:search': () => ({ ok: true, total: 0, hits: [] }),
  'launch:stop': () => ({ ok: false, error: '当前没有正在运行的游戏' }),
  'ui:confirm': () => ({ ok: true }),
  'version:info': (p) => ({ ok: true, id: (p && p.id) || '1.21.4', loader: 'Fabric', loaderVer: '0.20.1', mcVer: '1.21.4', isolated: false, hasChildren: false }),
  'version:settings-get': () => ({ ok: true, settings: {} }),
  'instance:repair': () => ({ ok: true, checked: 4231, missing: 3, downloaded: 3, failed: 0, nativesFixed: false, patchedLoader: false })
};
for (const ch of Object.keys(stub)) ipcMain.handle(ch, () => stub[ch]());

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: true, width: 1280, height: 980,
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1800);

  /* 按钮位置的诊断值：截图后按这个坐标裁剪特写 */
  const RECT = "(() => { const b = document.querySelector('#btnLaunch'); const r = b.getBoundingClientRect(); " +
    "return JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), dpr: window.devicePixelRatio, iw: window.innerWidth, ih: window.innerHeight }); })()";

  const shots = [
    /* 基础设置页拉到「文件完整性」卡片 */
    ["repair-01-card", "openInstSettings('1.21.4'); await new Promise(r=>setTimeout(r,500));" +
      "document.querySelector('#gsTabs .tab[data-gs=basic]').click(); await new Promise(r=>setTimeout(r,700));" +
      "const c=document.querySelector('#btnRepairFiles').closest('.set-card'); c.scrollIntoView({block:'center'});" +
      "await new Promise(r=>setTimeout(r,400)); return document.querySelector('.page.active').id;", 900],
    /* 点完一次后的结果文案 */
    ["repair-02-done", "document.querySelector('#btnRepairFiles').click(); await new Promise(r=>setTimeout(r,1200)); return document.querySelector('#repairStatus').textContent;", 900]
  ];

  for (const [name, js, wait] of shots) {
    try {
      const ret = await win.webContents.executeJavaScript('(async () => { ' + js + ' })()', true);
      console.log('RET', name, ret === undefined ? 'undefined' : String(ret).slice(0, 300));
    } catch (e) {
      console.log('JS-FAIL', name, String((e && e.message) || e));
    }
    await sleep(wait);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f);
  }
  app.exit(0);
});
