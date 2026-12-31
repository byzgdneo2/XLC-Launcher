/* 更新公告弹窗截图（供人工查验公告内容）
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS ./node_modules/.bin/electron qa/shot-changelog.js
 *       → qa/out/changelog-1.1-top.png（顶部：版本号 / 一句话概要 / 前几组）
 *         qa/out/changelog-1.1-seedmap.png（滚到「种子地图」那组）
 * 说明：公告正文直接**从 main.js 的 CHANGELOG 里抠出来**（不是手写桩），
 *       所以截图 = 用户实际会看到的内容；只有 IPC 层是桩，不启动真实主进程。
 * 用途：每次改完公告对着图看一眼 —— 组数、版本号、日期、概要那句有没有漏。 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
/* 注：别加 --disable-software-rasterizer（关 GPU 后没有栅格化后端 → capturePage 拍到 0 字节空图） */
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

/* ---- 公告正文：从 main.js 里抠出真实 CHANGELOG ---- */
const mainSrc = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
const i0 = mainSrc.indexOf('const CHANGELOG = [');
const i1 = mainSrc.indexOf('\n];', i0);
const CHANGELOG = new Function(mainSrc.slice(i0, i1 + 3) + '; return CHANGELOG;')();
const APP_VERSION = (mainSrc.match(/const APP_VERSION = '([^']+)'/) || [])[1] || '';
const ENTRY = CHANGELOG.find(x => x.version === APP_VERSION) || CHANGELOG[0];
console.log('公告版本=' + ENTRY.version + ' · 组数=' + (ENTRY.groups || []).length + ' · 本机版本=' + APP_VERSION);

/* ---- 最小 IPC stub ---- */
const stub = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\PCL\\.minecraft',
    defaultVersion: '26.3', dataDir: 'D:\\LMC启动器\\XLC数据', dlThreads: 64, speedLimit: 0,
    winTitle: '', winSize: { w: 0, h: 0, max: false }, forceIsolate: 'auto',
    procPriority: 'normal', launcherVisibility: 'hide', gpuPref: false,
    jvmArgs: '', gameArgs: '', preLaunchCmd: '', chinese: true,
    activeAccount: 'Steve', seenVersion: APP_VERSION
  }),
  'config:set': () => ({ ok: true }),
  'config:save': () => ({ ok: true }),
  'personalize:get-bg': () => ({ ok: false }),
  'personalize:get-accent': () => ({ ok: true, accent: '#10b981' }),
  'dir:scan': () => ({ ok: true, broken: [], versions: [] }),
  'java:detect': () => ({ ok: true, javas: [], major: 21 }),
  'sys:meminfo': () => ({ ok: true, totalGB: 16, availGB: 9, mods: 0, optifine: false, recommendGB: 4, targets: { t1: 2, t2: 3, t3: 4 } }),
  'friends:get': () => ({ ok: true, code: 'ABCD-EFGH-JKLM', friends: [] }),
  'friends:presence': () => ({ ok: true, online: [] }),
  'friends:signal-poll': () => ({ ok: true, items: [] }),
  'mp:status': () => ({ ok: true, installed: false }),
  'plugin:list': () => ({ ok: true, plugins: { seedmap: true, server: true, gamepad: true }, third: [] }),
  'account:list': () => ({ ok: true, active: 'Steve', accounts: [{ name: 'Steve', type: 'offline', model: 'default', skin: false }] }),
  'update:check': () => ({ ok: true, hasUpdate: false, current: APP_VERSION, latest: APP_VERSION }),
  'update:cached': () => ({ ok: true, hasUpdate: false, current: APP_VERSION, latest: APP_VERSION }),
  /* seenVersion 已等于当前版本 → 不自动弹，截图脚本自己控制弹出时机 */
  'update:changelog': () => ({ ok: true, current: APP_VERSION, entry: ENTRY, list: CHANGELOG, unseen: false }),
  'update:seen': () => ({ ok: true, version: APP_VERSION })
};
for (const ch of Object.keys(stub)) ipcMain.handle(ch, () => stub[ch]());

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    /* 离屏渲染：这台机器没有可见桌面，show:true 时 capturePage 只能拿到空图 */
    show: false, width: 1280, height: 1240,
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: true }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1600);

  const openJs = 'renderChangelog(' + JSON.stringify({ ok: true, current: APP_VERSION, entry: ENTRY, list: CHANGELOG }) + '); ' +
    'document.querySelector("#modalBox").scrollTop = 0; "ok"';
  const seedJs = '(function () { const m = document.querySelector("#modalBox"); ' +
    'const gs = [...m.querySelectorAll(".cl-group")]; ' +
    'const g = gs.find(x => /反馈/.test(x.textContent)) || gs[gs.length - 1]; ' +
    'if (g) m.scrollTop = g.offsetTop - 70; return "ok"; })()';

  const shots = [
    ['changelog-cur-top', openJs, 1200],
    ['changelog-cur-feedback', seedJs, 900]
  ];
  for (const [name, js, wait] of shots) {
    await win.webContents.executeJavaScript('(async () => { ' + js + ' })()', true);
    await sleep(wait);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f);
  }
  app.exit(0);
});
