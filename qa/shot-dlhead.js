/* 下载页分类切换的视觉验收（供人工查验）
 * 运行：env -u NODE_OPTIONS -u ELECTRON_RUN_AS_NODE npx electron qa/shot-dlhead.js
 * 产出：qa/out/dlhead-*.png
 * 背景：用户报「点了数据包，页面还是游戏下载」—— 根因是切到资源分类时没隐藏 #verList，
 *       已在 renderer.js 修回。本脚本逐个 tab 点过去截图，确认「版本列表消失、对应资源区出现」。 */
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
  { id: '1.20.1', type: 'release', releaseTime: '2023-06-12T12:00:00+00:00' }
];
const HITS = [
  { id: 'aaa', title: 'Cobblemon', titleMain: 'Cobblemon', downloads: 1234567, author: 'Cobblemon', desc: '宝可梦玩法整合', src: 'modrinth' },
  { id: 'cf999', title: 'Terralith', titleMain: 'Terralith', downloads: 987654, author: 'Stardust Labs', desc: '重写世界生成', src: 'curseforge' },
  { id: 'ccc', title: 'Incendium', titleMain: 'Incendium', downloads: 456789, author: 'Stardust Labs', desc: '新的下界结构', src: 'modrinth' }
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
  'account:ms-app-info': () => ({ ok: true, builtin: true, custom: false, ready: true }),
  'saves:list': () => ({ ok: true, saves: [{ name: '新的世界', instance: '1.20.1' }, { name: '生存存档' }] }),
  'modrinth:search': () => ({ ok: true, total: 3, hits: HITS })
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
  await sleep(1600);

  const shots = [
    ['dlhead-game', "S.installed = [{ id: '1.20.1', loader: 'Fabric', mcVersion: '1.20.1' }]; " +
      "S.saves = [{ name: '新的世界', instance: '1.20.1' }]; gotoPage('download'); " +
      "document.querySelectorAll('#dlTabs .tab').forEach(t => t.classList.toggle('active', t.dataset.cat === 'release')); " +
      "dlCat = 'release'; updateDlHead(dlCat); $('#verList').style.display = ''; renderVersionList(); 'ok'", 700],
    ['dlhead-mod', "document.querySelectorAll('#dlTabs .tab').forEach(t => t.classList.toggle('active', t.dataset.cat === 'mod')); " +
      "dlCat = 'mod'; updateDlHead(dlCat); $('#verList').style.display = 'none'; " +
      "$('#verSearch').closest('.searchbox').style.display = 'none'; " +
      "['resArea','mpArea','rpArea','dpArea'].forEach(id => $('#' + id).style.display = 'none'); " +
      "$('#resArea').style.display = ''; modPage.search(); 'ok'", 1400],
    /* 默认源应为「综合」（不点任何源按钮，直接看初始高亮与逐条来源徽标） */
    ['dlhead-src-default', "JSON.stringify({ active: ([...document.querySelectorAll('#resSource button.active')][0] || {}).dataset })", 800],
    /* 点 Modrinth 按钮：能正常切回单源 */
    ['dlhead-src-mr', "var b = [...document.querySelectorAll('#resSource button')].find(x => x.dataset.src === 'modrinth'); b.click(); 'ok'", 1500],
    /* 再点回「综合」：两源结果混排 */
    ['dlhead-src-all', "var b = [...document.querySelectorAll('#resSource button')].find(x => x.dataset.src === 'all'); b.click(); 'ok'", 1500],
    ['dlhead-datapack', "document.querySelectorAll('#dlTabs .tab').forEach(t => t.classList.toggle('active', t.dataset.cat === 'datapack')); " +
      "dlCat = 'datapack'; updateDlHead(dlCat); $('#verList').style.display = 'none'; " +
      "$('#verSearch').closest('.searchbox').style.display = 'none'; " +
      "['resArea','mpArea','rpArea','dpArea'].forEach(id => $('#' + id).style.display = 'none'); " +
      "$('#dpArea').style.display = ''; dpPage.search(); 'ok'", 1400],
    /* 直接点真实 tab 元素，验证事件处理器本身（而不是脚本手工切显隐） */
    ['dlhead-click-dp', "var t = [...document.querySelectorAll('#dlTabs .tab')].find(x => x.dataset.cat === 'resourcepack'); t.click(); 'ok'", 1400]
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
  app.exit(0);
});
