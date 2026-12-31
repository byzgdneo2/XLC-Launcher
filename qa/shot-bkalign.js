/* 存档备份 / 模组清单对齐 截图（供人工查验视觉，不进回归清单）
 * 运行：node qa/shot-bkalign.js  → qa/out/bk-savedetail.png / bk-panel.png / ma-mp.png
 * 说明：离线。存档、备份列表、模组清单全部用桩数据摆出「真有内容」的样子；
 *       清单差异用 src/modalign-core.js 真算（纯函数，不需要文件系统）。
 * 截图必须离屏（show:false + offscreen:true），且用 node spawn 跑（直接 electron 跑会被 SIGTERM）。 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
/* 当前版本号从 main.js 读：截图里不弹公告，改版本不用回来改这里 */
const APP_VERSION = (() => {
  try {
    const m = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return m ? m[1] : '';
  } catch (_) { return ''; }
})();
const OUT = path.join(__dirname, 'out');
const MA = require(path.join(ROOT, 'src', 'modalign-core.js'));

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

const DAY = 86400000;
const now = Date.now();
const world = {
  name: '新世界', levelName: '新世界', path: 'D:\\.minecraft\\saves\\新世界', instance: '',
  seed: '20260101', lastPlayed: now - 3600000, mcVersion: '1.21.8', gameType: 0, day: 128,
  difficulty: 2, difficultyName: 'normal', spawn: { x: 12, y: 68, z: -34 }, size: 48234496,
  hasRegion: true, dims: []
};
const backupItems = [
  { save: '新世界', instance: '', at: now - 3600e3, file: 'C:\\XLC数据\\存档备份\\新世界\\新世界__20261027-183000.zip', bytes: 20971520, files: 89, tag: 'manual' },
  { save: '新世界', instance: '', at: now - 2 * 3600e3, file: 'C:\\XLC数据\\存档备份\\新世界\\新世界__20261027-171500.zip', bytes: 20951040, files: 89, tag: 'auto-exit' },
  { save: '新世界', instance: '', at: now - DAY, file: 'C:\\XLC数据\\存档备份\\新世界\\新世界__20261026-210000.zip', bytes: 18743296, files: 84, tag: 'before-restore' },
  { save: '创造服', instance: '1.21.8-Forge', at: now - 3 * DAY, file: 'C:\\XLC数据\\存档备份\\创造服\\创造服__20261024-090000.zip', bytes: 3145728, files: 22, tag: 'auto-launch' }
];
const mineMods = [
  { name: 'sodium-fabric-0.6.9.jar', size: 1048576, sha1: 'a1b2c3d4e5f6' },
  { name: 'iris-fabric-1.8.0.jar', size: 3145728, sha1: 'b2c3d4e5f6a1' },
  { name: 'cloth-config-15.0.1.jar', size: 524288, sha1: 'c3d4e5f6a1b2' },
  { name: 'modmenu-11.0.3.jar', size: 262144, sha1: 'd4e5f6a1b2c3' },
  { name: 'fabric-api-0.116.0.jar', size: 6291456, sha1: 'e5f6a1b2c3d4' }
];
const mineText = MA.buildManifest(mineMods);
const theirText = MA.buildManifest([
  /* 同名但哈希/体积不同 → 归到「版本 / 来源不一样」 */
  { name: 'sodium-fabric-0.6.9.jar', size: 1015808, sha1: 'aa11bb22cc33' },
  { name: 'iris-fabric-1.8.0.jar', size: 3145728, sha1: 'b2c3d4e5f6a1' },
  { name: 'cloth-config-15.0.1.jar', size: 524288, sha1: 'c3d4e5f6a1b2' },
  { name: 'fabric-api-0.116.0.jar', size: 6291456, sha1: 'e5f6a1b2c3d4' },
  { name: 'lithium-fabric-0.15.0.jar', size: 524288, sha1: 'ff00ee11dd22' }     /* 我没有 → missing */
]);

const stubs = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\.minecraft',
    defaultVersion: '1.21.8-Fabric', seenVersion: APP_VERSION,
    backup: { auto: true, onLaunch: true, onExit: true, dir: '', keep: 10 },
    plugins: { seedmap: true, server: true, gamepad: true, translator: true, savebackup: true, modalign: true }
  }),
  'config:save': (e, p) => Object.assign({ ok: true }, p),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, versions: [{ id: '1.21.8-Fabric', loader: 'Fabric' }], broken: [] }),
  'version:info': () => ({ ok: true, id: '1.21.8-Fabric', mcVer: '1.21.8', loader: 'Fabric', loaderVer: '0.17.2' }),
  'manifest:get': () => ({ ok: true, versions: [{ id: '1.21.8', type: 'release' }] }),
  'java:detect': () => ({ ok: true, javas: [], major: 21 }),
  'friends:get': () => ({ ok: true, code: 'ABCD-EFGH-JKLM', friends: [{ code: 'WXYZ-2345-6789', name: '小明' }, { code: 'PQRS-3456-7890', name: '老王' }] }),
  'friends:presence': () => ({ ok: true, connected: true, status: { 'WXYZ-2345-6789': { online: true }, 'PQRS-3456-7890': { online: false, lastSeen: now - 7200e3 } } }),
  'friends:signal-poll': () => ({ ok: true, signals: [] }),
  'mp:status': () => ({ ok: true, installed: true }),
  'mp:running': () => ({ ok: true, running: true }),
  'plugin:list': () => ({
    ok: true, third: [],
    plugins: { seedmap: true, server: true, gamepad: true, translator: true, savebackup: true, modalign: true }
  }),
  'mods:list': () => ({ ok: true, mods: [] }),
  'mods:enrich': () => ({ ok: true, meta: {} }),
  'mods:check-updates': () => ({ ok: true, updates: {}, checked: 0, unmatched: 0 }),
  'saves:list': () => ({ ok: true, gameDir: 'D:\\.minecraft', saves: [world] }),
  'saves:preview': () => ({ ok: false, noRegion: true }),
  'saves:backups': () => ({ ok: true, root: 'C:\\XLC数据\\存档备份', items: backupItems, cfg: { auto: true, onLaunch: true, onExit: true, dir: '', keep: 10 } }),
  'saves:backup-dir': () => ({ ok: true }),
  'saves:backup': () => ({ ok: true, files: 89, bytes: 20971520 }),
  'saves:backup-all': () => ({ ok: true, items: [{ name: '新世界' }] }),
  'mods:manifest': () => ({ ok: true, instance: '1.21.8-Fabric', dir: '', count: mineMods.length, text: mineText }),
  'mods:diff': (e, p) => Object.assign({ ok: true }, MA.diffManifests(p && p.mine, p && p.theirs)),
  'modlist:inbox': () => ({ ok: true, items: [] })
};
for (const ch of Object.keys(stubs)) ipcMain.handle(ch, (e, p) => stubs[ch](e, p));

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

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

  /* ① 存档详情：打开目录旁边多了「备份存档」 */
  await shot('bk-savedetail',
    "for (let i=0;i<60;i++){const m=document.getElementById('bootMask');if(!m||m.classList.contains('hide'))break;await new Promise(r=>setTimeout(r,150));}" +
    "gotoPage('saves');" +
    "await new Promise(r=>setTimeout(r,900));" +
    "await showSaveDetail((SAVE_HUB.list||[])[0]);" +
    "await new Promise(r=>setTimeout(r,900));" +
    "return !!document.querySelector('#savesDetail #sdBackup');");

  /* ② 插件面板：自动备份设置 + 备份列表 */
  await shot('bk-panel',
    "gotoPage('plugins');" +
    "openPlugin('savebackup');" +
    "await new Promise(r=>setTimeout(r,1200));" +
    "document.querySelector('#plgBackup').scrollIntoView({block:'start'});" +
    "await new Promise(r=>setTimeout(r,300));" +
    "return document.querySelectorAll('#bkList .bk-row').length;");

  /* ③ 联机页：模组清单对齐卡片 + 已算出的差异 */
  await shot('ma-mp',
    "gotoPage('mp');" +
    "await new Promise(r=>setTimeout(r,900));" +
    "document.querySelector('#maMineBtn').click();" +
    "await new Promise(r=>setTimeout(r,800));" +
    "document.querySelector('#maPaste').value = " + JSON.stringify(theirText) + ';' +
    "document.querySelector('#maDiffBtn').click();" +
    "await new Promise(r=>setTimeout(r,900));" +
    "document.querySelector('#mpPluginHost .mp-plg-card').scrollIntoView({block:'start'});" +
    "await new Promise(r=>setTimeout(r,300));" +
    "return document.querySelectorAll('#maResult .ma-item').length;");

  app.exit(0);
});
