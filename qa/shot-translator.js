/* 模组翻译器面板截图（供人工查验视觉效果）
 * 运行：node qa/shot-translator.js   → qa/out/translator-*.png
 * 说明：不启动真实主进程、不联网 —— 用最小 IPC stub 走一遍「选好文件 → 翻译完成」的界面。 */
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

const INFO = {
  ok: true,
  file: { name: 'journeymap-1.20.1-5.9.7-forge.jar', size: 12435456, path: 'C:\\Users\\Administrator\\AppData\\Roaming\\.minecraft\\mods\\journeymap-1.20.1-5.9.7-forge.jar' },
  mod: { id: 'journeymap', name: 'JourneyMap', version: '5.9.7', loader: 'Forge', mcVer: '1.20.1' },
  faces: [{ ns: 'journeymap', kind: 'json', keys: 612, zhKeys: 0 }],
  total: 612, translatable: 486, cached: 41, todo: 445, capped: false, limit: 3000
};
const RESULT = {
  ok: true,
  pack: 'D:\\.minecraft\\resourcepacks\\XLC模组汉化-journeymap.zip',
  packName: 'XLC模组汉化-journeymap.zip',
  dir: 'D:\\.minecraft\\resourcepacks',
  mod: INFO.mod,
  translated: 412, written: 445, failed: 33, capped: false, total: 445, cached: 41, seconds: 78
};
const stub = {
  'config:get': () => ({ username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\.minecraft' }),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, versions: [], broken: [] }),
  'java:detect': () => ({ ok: true, javas: [], major: 17 }),
  'manifest:get': () => ({ ok: true, versions: [] }),
  'friends:get': () => ({ ok: true, code: '', friends: [] }),
  'friends:presence': () => ({ ok: true, online: [] }),
  'friends:signal-poll': () => ({ ok: true, items: [] }),
  'mp:status': () => ({ ok: true, installed: false }),
  'plugin:list': () => ({ ok: true, plugins: { seedmap: true, server: true, gamepad: true, translator: true }, third: [] }),
  'translator:inspect': () => INFO,
  'translator:run': (e) => {
    try {
      e.sender.send('translator:progress', { phase: 'read', done: 0, total: 1, note: '正在读取 journeymap-1.20.1-5.9.7-forge.jar' });
      e.sender.send('translator:progress', { phase: 'translate', done: 445, total: 445, note: '已翻译 445 / 445 条' });
    } catch (_) {}
    return Promise.resolve(RESULT);
  },
  'translator:cancel': () => ({ ok: true }),
  'translator:open-dir': () => ({ ok: true })
};
for (const ch of Object.keys(stub)) ipcMain.handle(ch, (e, p) => stub[ch](e, p));

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: true, width: 1280, height: 860,
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1500);

  const shots = [
    ['translator-empty', "gotoPage('plugins'); openPlugin('translator'); 'ok'", 1200],
    ['translator-ready', "gotoPage('plugins'); openPlugin('translator'); await trInspect('C:/fake/mod.jar'); 'ok'", 1200],
    ['translator-done', "gotoPage('plugins'); openPlugin('translator'); await trInspect('C:/fake/mod.jar');" +
      " document.querySelector('#btnTrRun').click(); await new Promise(r=>setTimeout(r,900)); 'ok'", 1200]
  ];
  for (const [name, js, wait] of shots) {
    await win.webContents.executeJavaScript('(async () => { ' + js + ' })()', true);
    await sleep(wait);
    let img = await win.webContents.capturePage();
    /* 刚切页时偶尔抓到空白帧（渲染还没上屏）：重试几次，别把空图当成结果 */
    for (let i = 0; i < 4 && img.isEmpty(); i++) {
      await sleep(700);
      img = await win.webContents.capturePage();
    }
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f, img.isEmpty() ? '(EMPTY!)' : '');
  }
  app.exit(0);
});
