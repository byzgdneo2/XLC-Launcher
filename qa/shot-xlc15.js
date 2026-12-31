/* XLC 1.5 正式版宣传片素材：1920×1080 真实界面截图（全新拍摄，不复用社区公测素材）
 * 运行：node qa/run-shot.js qa/shot-xlc15.js → qa/out/x15-*.png
 * 桩数据只负责把界面摆满，UI 本身是当前源码的真实渲染：
 *   · 装 MOD / 整合包搜索走真实网络
 *   · 装游戏整页 / 模组详情整页用桩，展示 1.5 新版的整页交互
 * 离屏 + spawn 跑（直接 electron 调会被 SIGTERM）。
 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');
const APP_VERSION = (() => {
  try { return (fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/) || [])[1] || ''; }
  catch (_) { return ''; }
})();

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');
app.commandLine.appendSwitch('force-device-scale-factor', '1');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const now = Date.now(), DAY = 86400000;
const SKIN_DEMO = 'data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'assets', 'skin-steve.png')).toString('base64');

const thumb = (c1, c2) => 'data:image/svg+xml;base64,' + Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
  `<stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>` +
  '<rect width="160" height="160" fill="url(#g)"/><path d="M0 118 L34 88 L58 106 L92 70 L128 100 L160 78 L160 160 L0 160 Z" fill="rgba(0,0,0,.28)"/>' +
  '<circle cx="124" cy="40" r="14" fill="rgba(255,255,255,.55)"/></svg>').toString('base64');

const instances = [
  { id: '26.1-Fabric', loader: 'Fabric', mcVer: '26.1' },
  { id: '1.21.4-NeoForge', loader: 'NeoForge', mcVer: '1.21.4' },
  { id: '1.20.1-Forge', loader: 'Forge', mcVer: '1.20.1' },
  { id: '1.21.8-Vanilla', loader: '', mcVer: '1.21.8' }
];
const versions = (() => {
  const mk = (i, ld, ver, mc, mb) => ({
    ref: 'v' + i, name: ver, date: new Date(now - i * 12 * DAY).toISOString(),
    filename: 'sodium-' + ld.toLowerCase() + '-' + ver + '+mc' + mc + '.jar',
    size: mb * 1048576, loaders: [ld], gv: [mc]
  });
  return [mk(0, 'Fabric', '0.9.2', '26.1', 1.8), mk(1, 'NeoForge', '0.9.2', '26.1', 1.9),
    mk(2, 'Fabric', '0.9.1', '1.21.4', 1.8), mk(3, 'Forge', '0.9.1', '1.21.4', 1.9),
    mk(4, 'Fabric', '0.8.6', '1.21.1', 1.7), mk(5, 'Quilt', '0.8.3', '1.21.1', 1.7),
    mk(6, 'Fabric', '0.7.1', '1.20.1', 1.6), mk(7, 'NeoForge', '0.7.1', '1.20.1', 1.7)];
})();
const chips = ['Fabric', 'NeoForge', 'Forge', 'Quilt'].map(name => ({ name, count: versions.filter(v => v.loaders.includes(name)).length }));

const PROBE = {
  Fabric: { ok: true, loaderVer: '0.17.3', builds: 253 },
  Forge: { ok: true, loaderVer: '60.0.1', builds: 8 },
  Quilt: { ok: false, unknown: true, slow: true, why: 'Quilt 版本列表获取超时（官方源与镜像均未响应）' },
  OptiFine: { ok: false, why: '26.3 暂无 OptiFine 构建' }
};
const BUILDS = {
  Fabric: { latest: '0.17.3', list: ['0.17.3', '0.17.2', '0.17.1', '0.16.10', '0.16.9', '0.16.5', '0.16.0', '0.15.11'].map((v, i) => ({ v, tag: i === 0 ? '最新' : (i < 3 ? '推荐' : ''), stable: true })) },
  Forge: { latest: '60.0.1', list: [{ v: '60.0.1', t: '2026-11-12T13:29:00Z' }, { v: '60.0.0', t: '2026-11-08T02:14:00Z' }, { v: '59.0.3', t: '2026-10-26T09:02:00Z' }].map((x, i) => ({ v: x.v, tag: i === 0 ? '最新' : '', time: x.t, stable: true })) }
};
const MC = '26.3';

const stubs = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D://.minecraft',
    defaultVersion: '26.1-Fabric', seenVersion: APP_VERSION,
    features: { downloadGame: true, modpack: true },
    plugins: { seedmap: true, server: true, gamepad: true, translator: true, savebackup: true, modalign: true }
  }),
  'config:save': (e, p) => Object.assign({ ok: true }, p),
  'account:list': () => ({ ok: true, accounts: [
    { name: 'Steve', type: 'offline', skin: true, model: 'classic', skinUrl: SKIN_DEMO },
    { name: 'Alex', type: 'offline', skin: false, model: 'slim' },
    { name: 'NoorCraft', type: 'ms', skin: false, model: 'classic', ownership: 'owned', gamertag: 'NoorCraft' }
  ], active: 'Steve' }),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, versions: instances, broken: [] }),
  'version:info': (e, p) => {
    const v = instances.find(x => x.id === (p && p.id)) || instances[0];
    return { ok: true, id: v.id, mcVer: v.mcVer, loader: v.loader || 'Vanilla', loaderVer: v.loader ? '0.17.3' : '' };
  },
  'manifest:get': () => ({ ok: true, via: 'bmclapi',
    versions: [{ id: MC, type: 'release', releaseTime: new Date('2026-09-15T00:00:00Z').toISOString() }, { id: '1.21.4', type: 'release' }],
    latest: { release: MC, snapshot: MC } }),
  'java:detect': () => ({ ok: true, javas: [{ path: 'C://Program Files\\Java\\jdk-21\\bin\\javaw.exe', major: 21, vendor: 'Temurin' }], major: 21 }),
  'loader:probe': (e, kind) => {
    if (!(kind in PROBE)) return new Promise(res => setTimeout(() => res({ ok: true, loaderVer: '26.1.2.114', builds: 47 }), 60000));
    return Object.assign({ ok: true }, PROBE[kind]);
  },
  'loader:builds': (e, kind) => {
    const b = BUILDS[kind];
    return b ? { ok: true, latest: b.latest, recommended: b.latest, list: b.list } : { ok: false, why: '桩里没有这个加载器' };
  },
  'plugin:list': () => ({ ok: true, third: [], plugins: { seedmap: true, server: true, gamepad: true, translator: true, savebackup: true, modalign: true } }),
  'mods:list': () => ({ ok: true, mods: [] }),
  'mods:enrich': () => ({ ok: true, meta: {} }),
  'mods:check-updates': () => ({ ok: true, updates: {}, checked: 0, unmatched: 0 }),
  'modrinth:mod-versions': () => ({ ok: true, versions, loaders: chips }),
  'modrinth:mod-page': () => ({
    ok: true, source: 'modrinth',
    project: { id: 'AANobbMI', slug: 'sodium', title: 'Sodium 钠',
      icon: 'file://' + path.join(ROOT, 'assets', 'icon.png').replace(/\\/g, '/'),
      desc: '现代渲染优化模组：重写渲染管线，帧数常有数倍提升，顺手修掉了原版的一堆画面卡顿。',
      tags: ['optimization'], downloads: 62310000, updated: new Date(now - 3 * DAY).toISOString(),
      type: 'mod', url: 'https://modrinth.com/mod/sodium', source: 'modrinth' },
    versions, depProjects: {}, depsKnown: true
  }),
  'saves:list': () => ({ ok: true, gameDir: 'D://.minecraft', saves: [
    { name: '主世界', levelName: '主世界', instance: '26.1-Fabric', mcVersion: '26.1', size: 486539264, lastPlayed: now - 3600000, icon: thumb('#3ba55d', '#1f6f43') },
    { name: '生存·第三季', levelName: '生存·第三季', instance: '1.21.4-NeoForge', mcVersion: '1.21.4', size: 734003200, lastPlayed: now - 2 * DAY, icon: thumb('#c2703d', '#7a3f1d') }
  ] }),
  'saves:preview': () => ({ ok: false }),
  'friends:get': () => ({ ok: true, code: 'XLC7-9K2M-4QHD', friends: [] }),
  'friends:presence': () => ({ ok: true, connected: true, status: {} }),
  'friends:signal-poll': () => ({ ok: true, signals: [] }),
  'mp:status': () => ({ ok: true, installed: false }),
  'mp:running': () => ({ ok: true, running: false }),
  'clipboard:write': () => ({ ok: true }),
  'shell:open-external': () => ({ ok: true })
};
for (const ch of Object.keys(stubs)) ipcMain.handle(ch, (e, p) => stubs[ch](e, p));

/* 搜索走真实网络 */
const CF_BASE = 'https://mod.mcimirror.top/curseforge/v1';
const UA = { 'User-Agent': 'xlc-shot/1.5' };
ipcMain.handle('modrinth:search', async (_e, p) => {
  p = p || {};
  const page = Math.max(1, p.page || 1);
  try {
    if (p.type === 'world' || p.source === 'curseforge') {
      const qs = new URLSearchParams({ gameId: '432', classId: '17', sortField: '6', sortOrder: 'desc', index: String((page - 1) * 20), pageSize: '20' });
      const j = await (await fetch(CF_BASE + '/mods/search?' + qs, { headers: UA })).json();
      const hits = (j.data || []).map(m => ({ id: 'cf' + m.id, slug: m.slug, title: m.name,
        desc: (m.summary || '').replace(/\s+/g, ' ').slice(0, 200), downloads: m.downloadCount || 0,
        icon: (m.logo && (m.logo.thumbnailUrl || m.logo.url)) || '', author: ((m.authors || [])[0] || {}).name || '',
        src: 'curseforge', titleMain: m.name }));
      return { ok: true, hits, total: (j.pagination || {}).totalCount || hits.length };
    }
    const facets = JSON.stringify([['project_type:' + (p.type === 'modpack' ? 'modpack' : 'mod')]]);
    const qs = new URLSearchParams({ query: p.query || '', limit: '20', offset: String((page - 1) * 20), facets });
    const j = await (await fetch('https://api.modrinth.com/v2/search?' + qs, { headers: UA })).json();
    const hits = (j.hits || []).map(h => ({ id: h.project_id, slug: h.slug, title: h.title,
      desc: (h.description || '').slice(0, 200), downloads: h.downloads || 0,
      icon: h.icon_url || '', author: h.author || '', src: 'modrinth', titleMain: h.title }));
    return { ok: true, hits, total: j.total_hits || hits.length };
  } catch (e) { return { ok: false, hits: [], total: 0, error: String(e.message || e) }; }
});

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: false, width: 1920, height: 1080, webPreferences: {
      preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false,
      offscreen: true, backgroundThrottling: false
    }
  });
  win.webContents.setZoomFactor(1);
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(2200);
  const run = (code) => win.webContents.executeJavaScript('(async () => {' + code + '})()', true)
    .catch(e => 'JS-ERR: ' + String((e && e.message) || e));
  const shot = async (name, code, waitMs) => {
    const r = await run(code);
    await sleep(waitMs || 900);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', name, img.isEmpty() ? '(EMPTY!)' : (img.getSize().width + 'x' + img.getSize().height), '| probe =', r);
  };
  const boot = "for (let i=0;i<60;i++){const m=document.getElementById('bootMask');if(!m||m.classList.contains('hide'))break;await new Promise(r=>setTimeout(r,150));}"
    + "try{closeInstallPage()}catch(e){}; try{closeModPage()}catch(e){}; try{closeModal&&closeModal()}catch(e){};";

  /* ① 主页：实例列表 */
  await shot('x15-home', boot + "return 'ok';", 1200);

  /* ② 装 MOD：整页详情（1.5 新版）——从真实搜索点进去 */
  await shot('x15-modpage',
    boot + "gotoPage('download');" +
    "const t=document.querySelector('#dlTabs .tab[data-cat=\"mod\"]'); if(t) t.click();" +
    "await new Promise(r=>setTimeout(r,600));" +
    "const inp=document.querySelector('#resSearch'); inp.value='sodium'; inp.dispatchEvent(new Event('input'));" +
    "await new Promise(r=>setTimeout(r,4000));" +
    "openModVerPicker({ id: 'sodium', title: 'Sodium 钠' }, 'modrinth', () => {}, 'Fabric');" +
    "await new Promise(r=>setTimeout(r,1600));" +
    "return 'rows=' + document.querySelectorAll('#mvPage .mv-row, .mvp-row, #mvPage .ver-row').length;", 1000);

  /* ③ 装游戏：整页版本选择（1.5 新版） */
  await shot('x15-install',
    boot + "gotoPage('download');" +
    "openInstallPage({ id: '" + MC + "', type: 'release', releaseTime: new Date('2026-09-15T00:00:00Z').toISOString() }, false);" +
    "await new Promise(r=>setTimeout(r,1400));" +
    "const r=document.querySelector('#ipCards .ip-ct[data-l=\"Fabric\"]'); if(r) r.click();" +
    "await new Promise(r=>setTimeout(r,1800));" +
    "return 'cards=' + document.querySelectorAll('#ipCards .ip-card').length + ' open=' + !!document.querySelector('#ipCards .ip-card.open .ip-vlist');", 1000);

  /* ④ 整合包：整页版本列表（真实网络） */
  await shot('x15-modpack',
    boot + "gotoPage('download');" +
    "const t=document.querySelector('#dlTabs .tab[data-cat=\"modpack\"]'); if(t) t.click();" +
    "await new Promise(r=>setTimeout(r,700));" +
    "const inp=document.querySelector('#mpSearch'); if(inp){inp.value='';inp.dispatchEvent(new Event('input'));}" +
    "await new Promise(r=>setTimeout(r,4200));" +
    "return 'rows=' + document.querySelectorAll('#mpList .res-row, #mpList .res-card').length;", 900);

  /* ⑤ 存档管理 */
  await shot('x15-saves',
    boot + "gotoPage('saves'); await new Promise(r=>setTimeout(r,1400));" +
    "return 'cards=' + document.querySelectorAll('#savesList .save-card').length;", 900);

  /* ⑥ 账户页 · 3D 皮肤预览 */
  await shot('x15-account',
    boot + "gotoPage('account'); await new Promise(r=>setTimeout(r,1400));" +
    "const rows=document.querySelectorAll('#accList .mod-row'); if(rows[0]) rows[0].click();" +
    "await new Promise(r=>setTimeout(r,700));" +
    "const pb=document.querySelector('#skinPoseRow .pose-btn[data-pose=\"walk\"]'); if(pb) pb.click();" +
    "const card=document.querySelector('#skinPreview') && document.querySelector('#skinPreview').closest('.card');" +
    "if(card) card.scrollIntoView({block:'center'});" +
    "await new Promise(r=>setTimeout(r,1500));" +
    "return 'rows='+rows.length;", 800);

  /* ⑦ 诊断页 */
  await shot('x15-diag',
    boot + "gotoPage('diag'); await new Promise(r=>setTimeout(r,1300));" +
    "return 'text=' + (document.querySelector('#page-diag')||{}).textContent?.slice(0,40);", 900);

  /* ⑧ 设置页（版本更新区块） */
  await shot('x15-settings',
    boot + "gotoPage('settings'); await new Promise(r=>setTimeout(r,1300));" +
    "const upd=document.querySelector('#updResult, #updDlBox'); if(upd) upd.scrollIntoView({block:'center'});" +
    "return 'ok';", 900);

  /* ⑨ 社区线上真实页面（全新拍一张，不复用公测片截图） */
  const cmWin = new BrowserWindow({
    show: false, width: 1920, height: 1080, webPreferences: {
      contextIsolation: false, nodeIntegration: true, webviewTag: false, offscreen: true
    }
  });
  try {
    await cmWin.loadURL('https://xlc-community.app.workbuddy.host/?sharecode=K5EOSJ4H3Y');
    await sleep(5000);
    const img = await cmWin.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, 'x15-community.png'), img.toPNG());
    console.log('SAVED x15-community', img.getSize().width + 'x' + img.getSize().height);
  } catch (e) { console.log('SKIP x15-community', String(e.message || e)); }

  console.log('DONE');
  app.quit();
});
