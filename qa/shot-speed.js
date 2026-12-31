/* 下载速度 / 剩余时间 的视觉留档（供人工查验）
 * 运行：env -u NODE_OPTIONS -u ELECTRON_RUN_AS_NODE npx electron qa/shot-speed.js → qa/out/speed-*.png
 * 说明：事件由主进程 webContents.send 真发（与运行时同一条链路），数值是构造的真实量级 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('disable-software-rasterizer');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

const MB = 1048576;
const VERSIONS = [
  { id: '1.21.4', type: 'release', releaseTime: '2024-12-03T10:00:00+00:00' },
  { id: '1.20.1', type: 'release', releaseTime: '2023-06-12T12:00:00+00:00' }
];
const stub = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\PCL\\.minecraft',
    appVersion: '1.0', portableMode: false, updateUrl: '', autoCheckUpdate: false, seenVersion: '1.0'
  }),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, versions: [{ id: '1.20.1', loader: 'Fabric', mcVersion: '1.20.1' }], broken: [] }),
  'java:detect': () => ({ ok: true, javas: [{ path: 'E:\\jdk21\\bin\\javaw.exe', major: 21 }], major: 21 }),
  'manifest:get': () => ({ ok: true, via: 'bmclapi', manifest: { latest: { release: '1.21.4' }, versions: VERSIONS } }),
  'sys:meminfo': () => ({ ok: true, total: 32, used: 12 }),
  'friends:get': () => ({ ok: true, code: 'ABCD-EFGH-JKLM', friends: [] }),
  'friends:presence': () => ({ ok: true, online: [] }),
  'friends:signal-poll': () => ({ ok: true, items: [] }),
  'mp:status': () => ({ ok: true, installed: false }),
  'update:check': () => ({ ok: true, current: '1.0', latest: '1.0', hasUpdate: false }),
  'update:cached': () => ({ ok: false }),
  'update:changelog': () => ({ ok: true, current: '1.0', entry: { version: '1.0', groups: [], items: [] }, list: [], unseen: false }),
  'account:list': () => ({ ok: true, accounts: [{ name: 'Steve' }], active: 'Steve' }),
  'account:ms-app-info': () => ({ ok: true, builtin: true, custom: false, ready: true })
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
  await sleep(1500);

  /* 构造一次真实的资源文件下载：总 320MB，已下 96MB，速率 4.2MB/s */
  const prog = { stage: 'assets', percent: 42, text: '资源文件 2140/5200' };
  const speed = { bps: Math.round(4.2 * MB), bytes: 96 * MB, bytesTotal: 320 * MB, phase: 'assets' };
  const send = (ch, d) => win.webContents.send(ch, d);

  const shots = [
    /* 安装弹窗里的进度行：带实时速度和剩余时间 */
    ['speed-modal',
      "gotoPage('download'); modalVer = S.manifest.versions[0]; modalLoader = 'Fabric'; modalReinstall = false; " +
      "renderModal(); openModal(true); installingNow = true; markInstallingFoot(); " +
      "document.querySelector('#mprog').style.display = 'block'; 'ok'", 800, () => {
        send('install:progress', prog); send('install:speed', speed);
      }],
    /* 转入后台后：右下角浮窗（收起态）持续显示速度 */
    ['speed-pill',
      "installingNow = false; closeModal(); markInstallingFoot(); 'ok'", 1200, () => {
        send('install:progress', { stage: 'assets', percent: 61, text: '资源文件 3170/5200' });
        send('install:speed', { bps: Math.round(3.4 * MB), bytes: 195 * MB, bytesTotal: 320 * MB, phase: 'assets' });
      }],
    /* 展开态的详情：阶段 · 速度 · 剩余时间 */
    ['speed-pill-exp',
      "dlTask.exp = true; dlTaskRender(); 'ok'", 900, () => {
        send('install:speed', { bps: Math.round(3.4 * MB), bytes: 195 * MB, bytesTotal: 320 * MB, phase: 'assets' });
      }],
    /* 速度很低时：剩余时间如实说「预计剩余 N 分」，不会变成假的 1 秒 */
    ['speed-slow',
      "dlTask.bps = 320 * 1024; dlTask.bytes = 8 * 1048576; dlTask.bytesTotal = 320 * 1048576; dlTaskRender(); 'ok'", 700, null]
  ];

  for (const [name, js, wait, evt] of shots) {
    try {
      await win.webContents.executeJavaScript('(async () => { ' + js + ' })()', true);
    } catch (e) {
      console.log('JS-FAIL', name, String((e && e.message) || e));
    }
    if (evt) { try { evt(); } catch (e) { console.log('EVT-FAIL', name, String((e && e.message) || e)); } }
    await sleep(wait);
    await win.webContents.capturePage();
    await sleep(220);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f);
  }
  app.exit(0);
});
