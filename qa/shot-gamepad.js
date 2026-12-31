/* 手柄控制插件的视觉留档（供人工查验）
 * 运行：node_modules/electron/dist/electron.exe qa/shot-gamepad.js  → qa/out/gp-*.png
 * 说明：只 stub 必需 IPC；用假手柄驱动「实时输入」与光标，稳定出图。
 *
 * ⚠️ 假手柄注入时必须「所有按键都是松开的」。插件主循环会把「手柄刚出现时已按下的键」
 *    当成新按下（现实里这是对的：用户按一下唤醒手柄），于是注入一个带 LB 的手柄会直接
 *    切页、带 A 会直接点击 —— 之前就是这么把截图页面搞歪的。要展示按键亮起，
 *    请在需要的那一瞬间再按（见下方 PRESS），不要一开始就按着。 */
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
  { id: '1.20.1', type: 'release', releaseTime: '2024-06-12T12:00:00+00:00' }
];

const stub = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\PCL\\.minecraft',
    appVersion: '1.1-snapshot1', portableMode: false, updateUrl: '', autoCheckUpdate: false, seenVersion: '1.1-snapshot1',
    plugins: { seedmap: true, server: true, gamepad: true },
    gamepad: { enabled: true, deadzone: 0.28, speed: 'normal', vibrate: true, osd: true, cursor: true, cursorSpeed: 1 }
  }),
  'config:save': () => ({ ok: true }),
  'plugin:list': () => ({ ok: true, plugins: { seedmap: true, server: true, gamepad: true } }),
  'plugin:toggle': () => ({ ok: true, plugins: { seedmap: true, server: true, gamepad: true } }),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, versions: [{ id: '1.20.1', loader: 'Fabric', mcVersion: '1.20.1' }], broken: [] }),
  'java:detect': () => ({ ok: true, javas: [{ path: 'E:\\jdk21\\bin\\javaw.exe', major: 21 }], major: 21 }),
  'manifest:get': () => ({ ok: true, via: 'bmclapi', manifest: { latest: { release: '1.21.4' }, versions: VERSIONS } }),
  'sys:meminfo': () => ({ ok: true, total: 32, used: 12 }),
  'friends:get': () => ({ ok: true, code: 'ABCD-EFGH-JKLM', friends: [] }),
  'friends:presence': () => ({ ok: true, online: [] }),
  'friends:signal-poll': () => ({ ok: true, items: [] }),
  'mp:status': () => ({ ok: true, installed: false }),
  'update:check': () => ({ ok: true, current: '1.1-snapshot1', latest: '1.0', hasUpdate: false }),
  'update:cached': () => ({ ok: false }),
  'update:changelog': () => ({ ok: true, current: '1.1-snapshot1', entry: { version: '1.1-snapshot1', groups: [], items: [] }, list: [], unseen: false }),
  'account:list': () => ({ ok: true, accounts: [{ name: 'Steve' }], active: 'Steve' }),
  'account:ms-app-info': () => ({ ok: true, builtin: true, custom: false, ready: true })
};
for (const ch of Object.keys(stub)) ipcMain.handle(ch, () => stub[ch]());

/* 假手柄：以「全部松开」的状态接入，避免「唤醒键」被当成新按下而误触发动作 */
const PAD_INSTALL = `(() => {
  window.__qaPad = {
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    index: 0, connected: true, mapping: 'standard', timestamp: 0,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    axes: [0, 0, 0, 0],
    vibrationActuator: { playEffect: () => {} }
  };
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [window.__qaPad] });
  return 'ok';
})()`;
/* 按下某个键：只用于「实时输入」这种纯展示，键位选没有动作绑定的 LT，不会操作界面
   （末尾必须带分号 —— 它会被拼进一整行脚本，少了分号会和后面的语句连成一个语法错误） */
const PRESS = (i) => `(() => { const p = window.__qaPad; p.buttons[${i}] = { pressed: true, touched: true, value: 1 }; })(); `;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: true, width: 1280, height: 980,
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1500);
  try { await win.webContents.executeJavaScript(PAD_INSTALL, true); } catch (e) { console.log('PAD-FAIL', e.message); }
  try { await win.webContents.executeJavaScript('(async () => { await gpSync(); })()', true); } catch (_) {}

  const shots = [
    ['gp-list', "gotoPage('plugins'); closePlugin(); 'ok'", 900],
    ['gp-panel-top', "openPlugin('gamepad'); await gpSync(); await new Promise(r => setTimeout(r, 700)); document.querySelector('#content').scrollTop = 0; 'ok'", 1000],
    ['gp-panel-map', "document.querySelector('#content').scrollTop = 660; 'ok'", 800],
    /* 光标模式 + 指针压在「启动游戏」上：虚线环一眼看出 A 会点到哪 */
    ['gp-cursor-home',
      "closePlugin(); gotoPage('home'); await new Promise(r => setTimeout(r, 800));" +
      "gpCursorApply(true, true); await new Promise(r => setTimeout(r, 300));" +
      "const b = document.querySelector('#btnLaunch').getBoundingClientRect();" +
      "GP.curs.x = b.left + b.width / 2; GP.curs.y = b.top + b.height / 2; gpCursorPaint(); gpOsdShow(); 'ok'", 1100],
    /* 面板里演示「长按 A 拖滑块」：指针压在死区滑块上，实时输入亮起 LT */
    ['gp-cursor-panel',
      "gotoPage('plugins'); openPlugin('gamepad'); await gpSync(); await new Promise(r => setTimeout(r, 700));" +
      "document.querySelector('#content').scrollTop = 320; " + PRESS(6) +
      "GP.curs.x = Math.round(window.innerWidth * 0.36); GP.curs.y = Math.round(window.innerHeight * 0.60);" +
      "gpCursorPaint(); 'ok'", 1100],
    /* 长按 A 的蓄力环：钉在 0.6 进度上，看清「再按一会儿就能拖」的提示 */
    ['gp-cursor-charge',
      "gotoPage('plugins'); openPlugin('gamepad'); await gpSync(); await new Promise(r => setTimeout(r, 700));" +
      "document.querySelector('#content').scrollTop = 320; await new Promise(r => setTimeout(r, 400));" +
      "const r2 = document.querySelector('#gpDead').getBoundingClientRect();" +
      "GP.curs.x = r2.left + r2.width * 0.62; GP.curs.y = r2.top + r2.height / 2; gpCursorPaint();" +
      /* 把「按住起点」钉在这一帧，蓄力环稳定停在 0.6，截图不会拍成拖拽态 */
      "window.__keepCharge = setInterval(() => { GP.curs.downAt = Date.now() - 216; }, 25);" +
      "setTimeout(() => clearInterval(window.__keepCharge), 900);" +
      PRESS(0) + " 'ok'", 320]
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
