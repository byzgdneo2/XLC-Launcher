/* 诊断页截图（供人工查验 v2 视觉效果）
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS ./node_modules/.bin/electron qa/shot-diag.js
 *       → qa/out/diag-v2.png
 * 不启动真实主进程，用最小 IPC stub 提供两份样本崩溃报告与一份富诊断结果。 */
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

const now = Date.now();
const SAMPLE = {
  found: true,
  reportPath: 'D:\\PCL\\.minecraft\\crash-reports\\crash-2026-10-25_14.32.11-server.txt',
  logPath: 'D:\\PCL\\.minecraft\\logs\\latest.log',
  reportFresh: false, logFresh: true,
  headline: 'java.lang.OutOfMemoryError: Java heap space',
  causedBy: ['Caused by: java.lang.OutOfMemoryError: Java heap space'],
  evidence: [
    'Description: Initializing game',
    'java.lang.OutOfMemoryError: Java heap space',
    '\tat net.minecraft.client.main.Main.main(Main.java:123)',
    '\tat MC-BOOTSTRAP/fabric-loader@0.16.5/net.fabricmc.loader.impl.game.minecraft.Hooks.startClient(Hooks.java:63)',
    'Caused by: java.lang.OutOfMemoryError: Java heap space',
    '\tat java.base/java.util.Arrays.copyOf(Arrays.java:3537)'
  ],
  logOnly: false, clean: false,
  rules: [
    { title: '内存不足（OOM）', why: '游戏堆内存耗尽。MOD 越多、渲染距离越大，需要的内存越多。', fix: '「游戏设置 → 基础设置 → 内存」调大分配（建议 6-8G）；也可以开启智能内存分配。', match: 'java.lang.OutOfMemoryError: Java heap space', tier: 'sure', src: '崩溃报告' },
    { title: '显卡 / OpenGL 问题', why: '显卡驱动或 OpenGL 环境异常（常见于集显、远程桌面或老驱动）。', fix: '更新显卡驱动；笔记本双显卡时强制游戏使用独立显卡。', match: 'GLFW error 65543', tier: 'maybe', src: '游戏日志' }
  ],
  modsInvolved: ['sodium-extra-0.6.3.jar', 'reeses-sodium-options-1.8.3.jar'],
  javaNeed: null, excerpt: '', instance: ''
};
const REPORTS = [
  { path: 'D:\\PCL\\.minecraft\\crash-reports\\crash-2026-10-25_14.32.11-server.txt', time: now - 50 * 60 * 1000, fresh: false, headline: 'java.lang.OutOfMemoryError: Java heap space' },
  { path: 'D:\\PCL\\.minecraft\\crash-reports\\crash-2026-10-24_22.01.47-client.txt', time: now - 20 * 3600 * 1000, fresh: false, headline: 'ModResolutionException: Missing or unsupported mandatory dependencies' },
  { path: 'D:\\PCL\\.minecraft\\crash-reports\\crash-2026-10-20_09.12.03-client.txt', time: now - 5 * 24 * 3600 * 1000, fresh: false, headline: 'MixinApplyError: Critical injection failure' }
];

const stub = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi',
    gameDir: 'D:\\PCL\\.minecraft', defaultVersion: '1.21.8-Fabric 0.19.5',
    dataDir: 'D:\\LMC启动器\\XLC数据', activeAccount: 'Steve', versionSettings: {}
  }),
  'config:save': () => ({ ok: true }),
  'personalize:get-bg': () => ({ ok: false }),
  'personalize:get-accent': () => ({ ok: true, accent: '#10b981' }),
  'dir:scan': () => ({ ok: true, broken: [], versions: [{ id: '1.21.8-Fabric 0.19.5', type: 'release' }] }),
  'diag:reports': () => ({ ok: true, reports: REPORTS }),
  'diag:game': () => ({ ok: true, diag: SAMPLE }),
  'diag:launcher': () => ({ ok: true, crashes: [], diagDir: 'D:\\LMC启动器\\XLC数据\\diagnostics' }),
  'diag:ai': () => ({ ok: false, error: '请先在下方填写 AI 接口地址与 API Key（任意 OpenAI 兼容接口均可）' }),
  'update:check': () => ({ ok: true, hasUpdate: false, current: '1.2', latest: '1.2' }),
  'sys:meminfo': () => ({ ok: true, totalGB: 16, availGB: 9, mods: 0, optifine: false, recommendGB: 4, targets: { t1: 2, t2: 3, t3: 4 } }),
  'mp:status': () => ({ ok: true, installed: false }),
  'friends:get': () => ({ ok: true, code: 'ABCD-EFGH-JKLM', friends: [] }),
  'friends:presence': () => ({ ok: true, online: [] }),
  'friends:signal-poll': () => ({ ok: true, items: [] }),
  'plugin:list': () => ({ ok: true, plugins: { seedmap: true, server: true, gamepad: true }, third: [] }),
  'saves:list': () => ({ ok: true, saves: [] }),
  'ui:confirm': () => ({ ok: true }),
  'open:path': () => ({ ok: true }),
  'account:list': () => ({ ok: true, active: 'Steve', accounts: [{ name: 'Steve', type: 'offline', model: 'default', skin: false }] }),
  'licenses:get': () => ({ ok: true, name: 'XLC', version: '1.2', license: 'MIT', thirdParty: '' })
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
  const r = await win.webContents.executeJavaScript(
    "(async () => { gotoPage('diag'); await new Promise(r => setTimeout(r, 800));" +
    " await runGameDiag(false);" +
    " const c = document.querySelector('#content'); if (c) c.scrollTop = 0; return 'ok'; })()", true);
  console.log('[diag-page]', r);
  await sleep(700);
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(OUT, 'diag-v2.png'), img.toPNG());
  console.log('saved qa/out/diag-v2.png');
  app.exit(0);
}).catch(e => { console.error('FAIL', e); app.exit(1); });
