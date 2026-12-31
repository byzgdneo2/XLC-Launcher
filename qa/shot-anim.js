/* 动画优化后的视觉留档（供人工查验）
 * 运行：env -u NODE_OPTIONS npx electron qa/shot-anim.js  → qa/out/anim-*.png
 * 说明：只 stub 必需 IPC；安装弹窗的加载器结论直接注入缓存，不发真实网络请求，保证稳定出图 */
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

const VERSIONS = [
  { id: '1.21.4', type: 'release', releaseTime: '2024-12-03T10:00:00+00:00' },
  { id: '1.21.1', type: 'release', releaseTime: '2024-08-08T10:00:00+00:00' },
  { id: '1.20.1', type: 'release', releaseTime: '2023-06-12T12:00:00+00:00' },
  { id: '1.19.4', type: 'release', releaseTime: '2023-03-14T10:00:00+00:00' }
];
/* 注入用的加载器结论：一好一坏一超时，覆盖三种显示形态 */
const COMPAT = {
  Vanilla: { ok: true },
  Fabric: { ok: true },
  Quilt: { ok: false, unknown: true, why: '查询超时（源站 20s+ 无响应）' },
  NeoForge: { ok: false, why: '该版本没有 NeoForge 构建' },
  OptiFine: { ok: true }
};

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
  'account:list': () => ({ ok: true, accounts: [{ name: 'Steve' }], active: 'Steve' }),   /* 有账户 → 不弹无账户引导窗 */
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

  const shots = [
    /* 下载页：版本列表 + 分类标签指示条 */
    ['anim-download',
      "S.installed = [{ id: '1.20.1', loader: 'Fabric', mcVersion: '1.20.1' }]; gotoPage('download'); renderVersionList(); 'ok'", 900],
    /* 安装弹窗：加载器三种结论（兼容 / 不兼容 / 查询超时） */
    ['anim-install-modal',
      "modalVer = S.manifest.versions[0]; modalLoader = 'Fabric'; modalReinstall = false; " +
      "loaderCompatOverride.set('1.21.4', " + JSON.stringify(COMPAT) + "); renderModal(); openModal(true); 'ok'", 900],
    /* 下载中：主按钮「转入后台」+ 取消键「停止安装」+ 进度条（点空白不再能直接关掉） */
    ['anim-install-busy',
      "installingNow = true; markInstallingFoot(); " +
      "document.querySelector('#mprog').style.display = 'block'; " +
      "document.querySelector('#mpBar').style.width = '38%'; " +
      "document.querySelector('#mpText').textContent = '[下载] 正在下载 libraries… · 38%'; 'ok'", 700],
    /* 下载任务浮窗（收起态） */
    ['anim-task-pill',
      "installingNow = false; closeModal(); markInstallingFoot(); " +
      "dlTaskShow({ percent: 42, stage: '下载', text: '正在下载 assets 索引…' }); 'ok'", 1000],
    /* 下载任务浮窗（展开态，行高过渡后的样子） */
    ['anim-task-pill-exp',
      "dlTask.exp = true; dlTaskRender(); 'ok'", 700],
    /* 主页版本下拉（改成常驻 + 过渡之后仍要能正常展开） */
    ['anim-vsel',
      "gotoPage('home'); setTimeout(() => { var v = document.querySelector('#vsel'); if (v) v.classList.add('open'); }, 150); 'ok'", 900]
  ];

  for (const [name, js, wait] of shots) {
    try {
      await win.webContents.executeJavaScript('(async () => { ' + js + ' })()', true);
    } catch (e) {
      console.log('JS-FAIL', name, String((e && e.message) || e));
    }
    await sleep(wait);
    /* 软件渲染（禁 GPU）下 capturePage 可能拿到上一帧：先拍一张丢掉，再等一拍拍真的 */
    await win.webContents.capturePage();
    await sleep(220);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f);
  }
  app.exit(0);
});
