/* 手柄面板「手柄操作时隐藏鼠标指针」开关的视觉验收（供人工查验）
 * 运行：env -u NODE_OPTIONS -u ELECTRON_RUN_AS_NODE ./node_modules/electron/dist/electron.exe qa/shot-gphide.js
 * 产出：qa/out/gphide-*.png */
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
    gamepad: { enabled: true, deadzone: 0.28, speed: 'normal', vibrate: true, osd: true, cursor: true, cursorSpeed: 1, hideMouse: true }
  }),
  'plugin:list': () => ({ ok: true, plugins: { seedmap: true, server: true, gamepad: true } }),
  'config:save': (p) => ({ ok: true, config: p }),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, broken: [], versions: [{ id: '1.21.4', loader: 'Fabric', loaderVer: '0.16.9', lastPlayed: Date.now() - 3600e3 }] }),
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
  'modrinth:search': () => ({ ok: true, total: 0, hits: [] })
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
  /* 远程桌面里真实鼠标会持续动、持续触发「鼠标接管 → 收起虚拟光标」，
     这正是被测行为，会把演示截图搅黄 —— 让窗口忽略真实鼠标 */
  try { win.setIgnoreMouseEvents(true); } catch (_) {}
  await sleep(1800);

  const OPEN = "gotoPage('plugins'); openPlugin('gamepad');";
  const FOCUS = "document.querySelector('#gpHideMouse').closest('.card').scrollIntoView({block:'center'});";
  /* 模拟「手柄正在操作」：塞一个 stub 手柄让圆形光标能显示（gpCursorApply 会惰性建元素），
     切隐藏态，演示这时界面长什么样 */
  const ACTIVE = "GP.pad = { id:'QA stub', buttons:[], axes:[0,0,0,0], mapping:'standard', connected:true, vibrationActuator:null }; " +
    "gpCursorApply(true, true); GP.curs.x = Math.round(window.innerWidth*0.93); GP.curs.y = Math.round(window.innerHeight*0.9); " +
    "gpMouseHide(true); gpCursorPaint();";

  const shots = [
    ['gphide-01-switch', OPEN + ' ' + FOCUS + ' return JSON.stringify({sw: !!document.querySelector("#gpHideMouse"), checked: (document.querySelector("#gpHideMouse")||{}).checked});', 1000],
    ['gphide-02-off', "document.querySelector('#gpHideMouse').checked=false; document.querySelector('#gpHideMouse').dispatchEvent(new Event('change',{bubbles:true})); return JSON.stringify({cfgHide: GP.cfg.hideMouse});", 900],
    ['gphide-03-active', "document.querySelector('#gpHideMouse').checked=true; document.querySelector('#gpHideMouse').dispatchEvent(new Event('change',{bubbles:true})); " + ACTIVE +
      " return (() => { const d = GP.curs.el, cs = getComputedStyle(d), r = d.getBoundingClientRect(); return JSON.stringify({on: GP.curs.on, clsOn: d.classList.contains('on'), op: cs.opacity, rect: [r.left, r.top].map(Math.round), dpr: window.devicePixelRatio, iw: window.innerWidth, ih: window.innerHeight}); })();", 1200]
  ];

  for (const [name, js, wait] of shots) {
    try {
      const ret = await win.webContents.executeJavaScript('(async () => { ' + js + ' })()', true);
      console.log('RET', name, ret === undefined ? 'undefined' : String(ret).slice(0, 300));
    } catch (e) {
      console.log('JS-FAIL', name, String((e && e.message) || e));
    }
    await sleep(wait);
    /* 桌面上真实鼠标一动就会触发「鼠标接管」把虚拟光标收掉（这正是被测的行为）：
       截图瞬间强制恢复。will-change:transform 在软件渲染下会建独立合成层，
       capturePage 可能截不到 —— 临时改回 auto 再截 */
    const opNow = await win.webContents.executeJavaScript(
      "(() => { try { const d = document.querySelector('#gpCursor'); GP.curs.hidden = false; gpCursorVisible(); gpCursorPaint(); " +
      "d.style.willChange = 'auto'; d.style.opacity = '1'; d.style.visibility = 'visible'; " +
      "return JSON.stringify({ on: gpCursorOn(), cls: d.className, op: getComputedStyle(d).opacity, vis: getComputedStyle(d).visibility }); } catch (e) { return 'err:' + e.message; } })()", true).catch(() => '?');
    console.log('OP@capture', name, opNow);
    await win.webContents.capturePage();
    await sleep(220);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f);
  }
  app.exit(0);
});
