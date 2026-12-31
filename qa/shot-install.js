/* 安装版本页（PCL 式：版本名 + 加载器行 + 开始下载）截图 —— 供人工查验视觉，不进回归清单
 * 运行：node qa/run-shot.js qa/shot-install.js → qa/out/install-*.png
 * 离屏 + 桩：加载器探测按「Fabric / Forge 可用、NeoForge 一直在查、Quilt 超时、OptiFine 无构建」造，
 * 正好覆盖四种状态（可以添加 / 获取中 / 查询超时 / 无）。 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const APP_VERSION = (() => {
  try {
    const m = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return m ? m[1] : '';
  } catch (_) { return ''; }
})();
const OUT = path.join(__dirname, 'out');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const MC = '26.3';

/* ---- 加载器探测 / 版本列表的桩 ---- */
const PROBE = {
  Fabric: { ok: true, loaderVer: '0.17.3', builds: 253 },
  Forge: { ok: true, loaderVer: '60.0.1', builds: 8 },
  Quilt: { ok: false, unknown: true, slow: true, why: 'Quilt 版本列表获取超时（官方源与镜像均未响应）' },
  OptiFine: { ok: false, why: '26.3 暂无 OptiFine 构建' }
  /* NeoForge 故意不返回：页面就一直显示「获取中…」 */
};
const BUILDS = {
  Fabric: {
    latest: '0.17.3',
    list: ['0.17.3', '0.17.2', '0.17.1', '0.16.10', '0.16.9', '0.16.8', '0.16.7', '0.16.5',
      '0.16.0', '0.15.11', '0.15.10', '0.15.9', '0.15.7', '0.15.6', '0.15.4', '0.15.3',
      '0.15.2', '0.15.1', '0.15.0', '0.14.25', '0.14.24', '0.14.23', '0.14.22', '0.14.21',
      '0.14.20', '0.14.19'].map((v, i) => ({ v, tag: i === 0 ? '最新' : (i < 3 ? '推荐' : ''), stable: !/-/.test(v) }))
  },
  Forge: {
    latest: '60.0.1',
    list: [
      { v: '60.0.1', t: '2026-11-12T13:29:00Z' },
      { v: '60.0.0', t: '2026-11-08T02:14:00Z' },
      { v: '59.0.3', t: '2026-10-26T09:02:00Z' },
      { v: '59.0.1', t: '2026-10-11T18:41:00Z' }
    ].map((x, i) => ({ v: x.v, tag: i === 0 ? '最新' : '', time: x.t, stable: true }))
  }
};

const stubs = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\.minecraft',
    defaultVersion: '1.21.8-Fabric', seenVersion: APP_VERSION,
    features: { downloadGame: true, modpack: true },
    plugins: { seedmap: true, server: true, gamepad: true, translator: true, savebackup: true, modalign: true }
  }),
  'config:save': (e, p) => Object.assign({ ok: true }, p),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, versions: [{ id: '1.21.8-Fabric', loader: 'Fabric' }], broken: [] }),
  'manifest:get': () => ({
    ok: true, via: 'bmclapi',
    versions: [{ id: MC, type: 'release', releaseTime: new Date('2026-09-15T00:00:00Z').toISOString() }],
    latest: { release: MC, snapshot: MC }
  }),
  'loader:probe': (e, kind) => {
    /* NeoForge：60 秒后才回 —— 截图时它一直停在「获取中…」（真返回会让 IPC 报 reply never sent） */
    if (!(kind in PROBE)) return new Promise(res => setTimeout(() => res({ ok: true, loaderVer: '26.1.2.114', builds: 47 }), 60000));
    return Object.assign({ ok: true }, PROBE[kind]);
  },
  'loader:builds': (e, kind) => {
    const b = BUILDS[kind];
    return b ? { ok: true, latest: b.latest, recommended: b.latest, list: b.list } : { ok: false, why: '桩里没有这个加载器' };
  },
  'plugin:list': () => ({ ok: true, third: [], plugins: {} }),
  'mods:list': () => ({ ok: true, mods: [] }),
  'saves:list': () => ({ ok: true, gameDir: 'D:\\.minecraft', saves: [] }),
  'clipboard:write': () => ({ ok: true }),
  'shell:open-external': () => ({ ok: true })
};
for (const ch of Object.keys(stubs)) ipcMain.handle(ch, (e, p) => stubs[ch](e, p));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: false, width: 1280, height: 900, webPreferences: {
      preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: true
    }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1600);
  const run = (code) => win.webContents.executeJavaScript('(async () => {' + code + '})()', true)
    .catch(e => 'JS-ERR: ' + String((e && e.message) || e));
  const shot = async (name, code) => {
    const r = await run(code);
    await sleep(700);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f, img.isEmpty() ? '(EMPTY!)' : '', '| probe =', r);
  };

  const boot = "for (let i=0;i<60;i++){const m=document.getElementById('bootMask');if(!m||m.classList.contains('hide'))break;await new Promise(r=>setTimeout(r,150));}";
  const open = "gotoPage('download');" +
    "openInstallPage({ id: '" + MC + "', type: 'release', releaseTime: new Date('2026-09-15T00:00:00Z').toISOString() }, false);";

  /* ① 刚进来：Fabric / Forge 可以添加，NeoForge 获取中，Quilt 超时，OptiFine 无 */
  await shot('install-open',
    boot + open +
    "await new Promise(r=>setTimeout(r,1200));" +
    "return 'rows=' + document.querySelectorAll('#ipCards .ip-card').length" +
    " + ' states=' + Array.from(document.querySelectorAll('#ipCards .ip-ct-s')).map(x=>x.textContent).join('/')" +
    " + ' sum=' + ((document.getElementById('ipSum')||{}).textContent||'');");

  /* ② 选 Fabric：该行高亮 + 下面展开加载器版本下拉 */
  await shot('install-fabric',
    "const r=document.querySelector('#ipCards .ip-ct[data-l=\"Fabric\"]'); if(r) r.click();" +
    "await new Promise(r=>setTimeout(r,1600));" +
    "return 'sel=' + !!document.querySelector('#ipCards .ip-card.sel')" +
    " + ' open=' + !!document.querySelector('#ipCards .ip-card.open .ip-vlist')" +
    " + ' opts=' + document.querySelectorAll('#ipCards .ip-vr').length" +
    " + ' sum=' + ((document.getElementById('ipSum')||{}).textContent||'');");

  /* ②b 换 Forge：卡片里多一块「最新版 + 发布于 …」，全部版本逐条带时间 */
  await shot('install-forge',
    "const r=document.querySelector('#ipCards .ip-ct[data-l=\"Forge\"]'); if(r) r.click();" +
    "await new Promise(r=>setTimeout(r,1200));" +
    "return 'open=' + !!document.querySelector('#ipCards .ip-card.open .ip-vlist')" +
    " + ' latest=' + ((document.querySelector('#ipCards .ip-latest-v')||{}).textContent||'-')" +
    " + ' all=' + ((document.querySelector('#ipCards .ip-all')||{}).textContent||'-')" +
    " + ' note=' + ((document.querySelector('#ipCards .ip-vr-d')||{}).textContent||'-');");

  /* ③ 下载中：进度条 + 停止安装 / 转入后台 */
  await shot('install-busy',
    "ipOpen='Fabric'; ipLoader='Fabric'; ipBuild='0.17.3'; renderInstallPage();" +
    "installingNow=true; markInstallFoot();" +
    "document.getElementById('ipBar').style.width='38%';" +
    "document.getElementById('ipText').textContent='[下载] 正在下载 libraries… · 38% · ↓ 4.2 MB/s · 预计剩余 12 秒';" +
    "return 'go=' + document.getElementById('ipGo').textContent" +
    " + ' stop=' + (document.getElementById('ipStop').style.display !== 'none');");

  win.destroy();
  app.exit(0);
});
