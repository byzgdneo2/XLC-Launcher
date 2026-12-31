/* 下载页「置顶区」视觉验收（供人工查验）
 * 运行：env -u NODE_OPTIONS -u ELECTRON_RUN_AS_NODE npx electron qa/shot-verpin.js
 * 产出：qa/out/verpin-*.png
 * 背景：用户要求「最新正式版和预览版要置顶」—— 版本列表顶部固定一个置顶区，
 *       同时给出 latest.release 与 latest.snapshot。这里逐个 tab 截图确认排版与显隐。 */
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

/* 用接近真实的清单：正式版 26.3 / 预览版 26.4-snapshot-2 都在里面 */
const VERSIONS = [
  { id: '26.4-snapshot-2', type: 'snapshot', releaseTime: '2026-09-29T11:32:57+00:00' },
  { id: '26.4-snapshot-1', type: 'snapshot', releaseTime: '2026-09-22T13:38:53+00:00' },
  { id: '26.3', type: 'release', releaseTime: '2026-09-15T11:23:02+00:00' },
  { id: '26.3-rc-3', type: 'snapshot', releaseTime: '2026-09-14T12:58:38+00:00' },
  { id: '26.3-pre-3', type: 'snapshot', releaseTime: '2026-09-08T13:04:44+00:00' },
  { id: '26.2', type: 'release', releaseTime: '2026-08-12T10:00:00+00:00' },
  { id: '1.21.4', type: 'release', releaseTime: '2024-12-03T10:00:00+00:00' },
  { id: '1.20.1', type: 'release', releaseTime: '2023-06-12T12:00:00+00:00' },
  { id: 'b1.7.3', type: 'old_beta', releaseTime: '2011-07-08T12:00:00+00:00' }
];

const stub = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\PCL\\.minecraft',
    appVersion: '1.1-snapshot1', portableMode: false, updateUrl: '', autoCheckUpdate: false, seenVersion: '1.1-snapshot1',
    /* 下载页默认下架（features.downloadGame=false），不打开四个游戏分类就全是灰的 */
    features: { downloadGame: true, modpack: true }
  }),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, versions: [], broken: [] }),
  'java:detect': () => ({ ok: true, javas: [{ path: 'E:\\jdk21\\bin\\javaw.exe', major: 21 }], major: 21 }),
  'manifest:get': () => ({ ok: true, via: 'bmclapi', manifest: { latest: { release: '26.3', snapshot: '26.4-snapshot-2' }, versions: VERSIONS } }),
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
const OPENED = [];
stub['shell:open-external'] = (u) => { OPENED.push(String(u || '')); return { ok: true }; };
for (const ch of Object.keys(stub)) ipcMain.handle(ch, (_e, ...a) => stub[ch](...a));

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: true, width: 1280, height: 980,
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1600);

  /* 点真实 tab 元素（走事件处理器本身），而不是脚本手工切显隐 */
  const clickTab = (cat) => "var t = [...document.querySelectorAll('#dlTabs .tab')].find(x => x.dataset.cat === '" + cat + "'); t.click(); 'ok'";
  const shots = [
    /* 第一张什么都不点 = 进下载页的默认状态（默认分类应为「全部」） */
    ['verpin-default', "S.manifest = { latest: { release: '26.3', snapshot: '26.4-snapshot-2' }, versions: " + JSON.stringify(VERSIONS) + " }; gotoPage('download'); " +
      "return (() => { const a = document.querySelector('#dlTabs .tab.active'); " +
      "return JSON.stringify({ active: a ? a.dataset.cat : '(无)', js: typeof dlCat === 'string' ? dlCat : '?', " +
      "rows: document.querySelectorAll('#verList .ver-row').length, pins: document.querySelectorAll('#verList .ver-pin .ver-row').length }); })()", 900],
    ['verpin-release', clickTab('release') + "; " +
      "(async () => { await new Promise(r => setTimeout(r, 300)); " +
      "const row = [...document.querySelectorAll('#verList .ver-row')].find(x => x.querySelector('.v-name').textContent.trim().startsWith('26.3')); " +
      "const b = row && [...row.querySelectorAll('.v-act button')].find(x => x.textContent.trim() === '详情'); " +
      "if (b) b.click(); " +
      "return JSON.stringify({ row: !!row, btn: !!b }); })()", 900],
    ['verpin-snapshot', clickTab('snapshot'), 900],
    ['verpin-old', clickTab('old'), 900],
    ['verpin-all', clickTab('all'), 900],
    ['verpin-search', "var i = $('#verSearch'); i.value = 'snapshot'; i.dispatchEvent(new Event('input', { bubbles: true })); 'ok'", 700],
    ['verpin-search-clear', "var i = $('#verSearch'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); 'ok'", 700]
  ];

  for (const [name, js, wait] of shots) {
    try {
      const ret = await win.webContents.executeJavaScript('(async () => { ' + js + ' })()', true);
      if (ret !== undefined && ret !== null && ret !== 'ok') console.log('RET', name, String(ret).slice(0, 220));
    } catch (e) {
      console.log('JS-FAIL', name, String((e && e.message) || e));
    }
    await sleep(wait);
    await win.webContents.capturePage();
    await sleep(220);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f);
  }
  /* 点「详情」应只跳外链、不开站内弹窗：这里核对真正交给系统浏览器的地址 */
  console.log('OPENED', JSON.stringify(OPENED));
  app.exit(0);
});
