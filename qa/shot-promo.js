/* 宣传片素材截图：1920×1080 真实界面（供人工查验/剪辑用，不进回归清单）
 * 运行：node qa/shot-promo.js → qa/out/promo-*.png
 * 说明：搜索类页面走真实网络（Modrinth / CurseForge），其余用桩数据摆满画面。
 *       必须离屏（show:false + offscreen:true），且用 node spawn 跑（直接 electron 跑会被 SIGTERM）。 */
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

/* 账户页 3D 预览要一张真实的 64×64 皮肤：直接用内置的标准史蒂夫贴图当「玩家自传皮肤」，
   比测试夹具里那几张半透明色块干净得多，而且一眼就能认出是 Minecraft。 */
const SKIN_DEMO = 'data:image/png;base64,' +
  fs.readFileSync(path.join(ROOT, 'assets', 'skin-steve.png')).toString('base64');
const ACCOUNTS = [
  { name: 'Steve', type: 'offline', skin: true, model: 'classic', skinUrl: SKIN_DEMO },
  { name: 'Alex', type: 'offline', skin: false, model: 'slim' },
  { name: 'NoorCraft', type: 'ms', skin: false, model: 'classic', ownership: 'owned', gamertag: 'NoorCraft' }
];

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');
app.commandLine.appendSwitch('force-device-scale-factor', '2');

const DAY = 86400000;
const now = Date.now();

/* 存档缩略图：内联 SVG（不依赖外部文件） */
const thumb = (c1, c2) => 'data:image/svg+xml;base64,' + Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160">' +
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
  `<stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>` +
  '<rect width="160" height="160" fill="url(#g)"/>' +
  '<path d="M0 118 L34 88 L58 106 L92 70 L128 100 L160 78 L160 160 L0 160 Z" fill="rgba(0,0,0,.28)"/>' +
  '<circle cx="124" cy="40" r="14" fill="rgba(255,255,255,.55)"/></svg>').toString('base64');

const saves = [
  { name: '主世界', levelName: '主世界', instance: '1.21.8-Fabric', mcVersion: '1.21.8', size: 486539264, lastPlayed: now - 3600000, icon: thumb('#3ba55d', '#1f6f43') },
  { name: '生存·第三季', levelName: '生存·第三季', instance: '1.21.8-Fabric', mcVersion: '1.21.8', size: 734003200, lastPlayed: now - 2 * DAY, icon: thumb('#c2703d', '#7a3f1d') },
  { name: '创造测试场', levelName: '创造测试场', instance: '', mcVersion: '1.20.1', size: 96468992, lastPlayed: now - 9 * DAY, icon: thumb('#5a8dee', '#2b4f9c') },
  { name: '空岛生存', levelName: '空岛生存', instance: '1.21.4-NeoForge', mcVersion: '1.21.4', size: 188743680, lastPlayed: now - 16 * DAY, hardcore: true, icon: thumb('#8f6ad6', '#4b2f86') }
];


const versions = (() => {
  const mk = (i, ld, ver, mc, mb) => ({
    ref: 'v' + i, name: ver, date: new Date(now - i * 12 * DAY).toISOString(),
    filename: 'sodium-' + ld.toLowerCase() + '-' + ver + '+mc' + mc + '.jar',
    size: mb * 1048576, loaders: [ld], gv: [mc]
  });
  return [
    mk(0, 'Fabric', '0.9.2', '1.21.8', 1.8), mk(1, 'NeoForge', '0.9.2', '1.21.8', 1.9),
    mk(2, 'Fabric', '0.9.1', '1.21.7', 1.8), mk(3, 'NeoForge', '0.9.1', '1.21.7', 1.9),
    mk(4, 'Fabric', '0.8.6', '1.21.4', 1.7), mk(5, 'NeoForge', '0.8.6', '1.21.4', 1.8),
    mk(6, 'Fabric', '0.8.3', '1.21.1', 1.7), mk(7, 'Quilt', '0.8.3', '1.21.1', 1.7),
    mk(8, 'Fabric', '0.7.1', '1.20.6', 1.6), mk(9, 'NeoForge', '0.7.1', '1.20.6', 1.7)
  ];
})();
const chips = (() => {
  const c = new Map();
  versions.forEach(v => v.loaders.forEach(n => c.set(n, (c.get(n) || 0) + 1)));
  return ['Fabric', 'NeoForge', 'Forge', 'Quilt'].filter(n => c.has(n)).map(name => ({ name, count: c.get(name) }));
})();

const instances = [
  { id: '1.21.8-Fabric', loader: 'Fabric', mcVer: '1.21.8' },
  { id: '1.21.4-NeoForge', loader: 'NeoForge', mcVer: '1.21.4' },
  { id: '1.20.1-Forge', loader: 'Forge', mcVer: '1.20.1' },
  { id: '1.21.8-Vanilla', loader: '', mcVer: '1.21.8' }
];

const stubs = {
  'config:get': () => ({
    username: 'Steve', mem: 8192, memAuto: true, source: 'bmclapi', gameDir: 'D:\\.minecraft',
    defaultVersion: '1.21.8-Fabric', seenVersion: APP_VERSION,
    plugins: { seedmap: true, server: true, gamepad: true, translator: true, savebackup: true, modalign: true }
  }),
  'config:save': (e, p) => Object.assign({ ok: true }, p),
  /* 账户页（1.4 起皮肤预览搬到这一页，是宣传片里最能打的一块画面） */
  'account:list': () => ({ ok: true, accounts: ACCOUNTS, active: 'Steve' }),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, versions: instances, broken: [] }),
  'version:info': (e, p) => {
    const v = instances.find(x => x.id === (p && p.id)) || instances[0];
    return { ok: true, id: v.id, mcVer: v.mcVer, loader: v.loader || 'Vanilla', loaderVer: v.loader ? '0.17.2' : '' };
  },
  'manifest:get': () => ({ ok: true, versions: [{ id: '1.21.8', type: 'release' }, { id: '1.21.4', type: 'release' }] }),
  'java:detect': () => ({ ok: true, javas: [{ path: 'C:\\Program Files\\Java\\jdk-21\\bin\\javaw.exe', major: 21, vendor: 'Temurin' }], major: 21 }),
  'friends:get': () => ({ ok: true, code: 'XLC7-9K2M-4QHD', friends: [] }),
  'friends:presence': () => ({ ok: true, connected: true, status: {} }),
  'friends:signal-poll': () => ({ ok: true, signals: [] }),
  'mp:status': () => ({ ok: true, installed: false }),
  'mp:running': () => ({ ok: true, running: false }),
  'plugin:list': () => ({
    ok: true, third: [],
    plugins: { seedmap: true, server: true, gamepad: true, translator: true, savebackup: true, modalign: true }
  }),
  'mods:list': () => ({ ok: true, mods: [] }),
  'mods:enrich': () => ({ ok: true, meta: {} }),
  'mods:check-updates': () => ({ ok: true, updates: {}, checked: 0, unmatched: 0 }),
  'saves:list': () => ({ ok: true, gameDir: 'D:\\.minecraft', saves }),
  'saves:preview': () => ({ ok: false }),
  'modrinth:mod-versions': () => ({ ok: true, versions, loaders: chips }),
  /* 1.5 起「装 MOD」入口换成了整页的模组详情页，它读的是这个通道 */
  'modrinth:mod-page': () => ({
    ok: true, source: 'modrinth',
    project: {
      id: 'AANobbMI', slug: 'sodium', title: 'Sodium 钠',
      icon: 'file://' + path.join(ROOT, 'assets', 'icon.png').replace(/\\/g, '/'),
      desc: '现代渲染优化模组：重写渲染管线，帧数常有数倍提升，顺手修掉了原版的一堆画面卡顿。',
      tags: ['optimization'], downloads: 62310000, updated: new Date(now - 3 * DAY).toISOString(),
      type: 'mod', url: 'https://modrinth.com/mod/sodium', source: 'modrinth'
    },
    versions, depProjects: {}, depsKnown: true
  })
};
for (const ch of Object.keys(stubs)) ipcMain.handle(ch, (e, p) => stubs[ch](e, p));

/* 搜索页要真实数据才好看：直接打 Modrinth / CurseForge 镜像（照主进程的字段名映射） */
const CF_BASE = 'https://mod.mcimirror.top/curseforge/v1';
const UA = { 'User-Agent': 'xlc-shot/1.0' };
ipcMain.handle('modrinth:search', async (_e, p) => {
  p = p || {};
  const page = Math.max(1, p.page || 1);
  try {
    if (p.type === 'world' || p.source === 'curseforge') {
      const qs = new URLSearchParams({
        gameId: '432', classId: '17', sortField: '6', sortOrder: 'desc',
        index: String((page - 1) * 20), pageSize: '20'
      });
      const j = await (await fetch(CF_BASE + '/mods/search?' + qs, { headers: UA })).json();
      const hits = (j.data || []).map(m => ({
        id: 'cf' + m.id, slug: m.slug, title: m.name,
        desc: (m.summary || '').replace(/\s+/g, ' ').slice(0, 200),
        downloads: m.downloadCount || 0,
        icon: (m.logo && (m.logo.thumbnailUrl || m.logo.url)) || '',
        author: ((m.authors || [])[0] || {}).name || '',
        src: 'curseforge', titleMain: m.name
      }));
      return { ok: true, hits, total: (j.pagination || {}).totalCount || hits.length };
    }
    const facets = JSON.stringify([['project_type:' + (p.type === 'modpack' ? 'modpack' : 'mod')]]);
    const qs = new URLSearchParams({ query: p.query || '', limit: '20', offset: String((page - 1) * 20), facets });
    const j = await (await fetch('https://api.modrinth.com/v2/search?' + qs, { headers: UA })).json();
    console.log('[search] mr', p.query, 'hits', (j.hits || []).length);
    const hits = (j.hits || []).map(h => ({
      id: h.project_id, slug: h.slug, title: h.title,
      desc: (h.description || '').slice(0, 200), downloads: h.downloads || 0,
      icon: h.icon_url || '', author: h.author || '', src: 'modrinth', titleMain: h.title
    }));
    return { ok: true, hits, total: j.total_hits || hits.length };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: false, width: 1920, height: 1080, webPreferences: {
      preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: true,
      backgroundThrottling: false   /* 离屏窗口默认会被降频：3D 皮肤预览靠 rAF 逐帧画，降频就截到半张 */
    }
  });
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
  /* 只截页面里的某一块（CSS 像素坐标）：用来单独拍弹窗 / 卡片，成片里做「清晰卡片」 */
  const shotRect = async (name, code, waitMs) => {
    const r = await run(code);
    await sleep(waitMs || 400);
    if (!r || !r.w || !r.h) { console.log('SKIP', name, 'rect=', JSON.stringify(r)); return; }
    const img = await win.webContents.capturePage({
      x: Math.max(0, Math.round(r.x)), y: Math.max(0, Math.round(r.y)),
      width: Math.round(r.w), height: Math.round(r.h)
    });
    fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG());
    console.log('SAVED', name, img.getSize().width + 'x' + img.getSize().height);
  };

  const boot = "for (let i=0;i<60;i++){const m=document.getElementById('bootMask');if(!m||m.classList.contains('hide'))break;await new Promise(r=>setTimeout(r,150));}";

  /* ① 主界面：实例列表 */
  await shot('promo-home', boot + "return 'ok';", 1200);

  /* ② 下载 · MOD：真实搜索 */
  await shot('promo-mods',
    boot +
    "gotoPage('download');" +
    "const t=document.querySelector('#dlTabs .tab[data-cat=\"mod\"]'); if(t) t.click();" +
    "await new Promise(r=>setTimeout(r,600));" +
    "const inp=document.querySelector('#resSearch'); inp.value='sodium'; inp.dispatchEvent(new Event('input'));" +
    "await new Promise(r=>setTimeout(r,4200));" +
    "return 'rows=' + document.querySelectorAll('#resList .res-card, #resList .ver-row, #resList > div').length;", 900);

  /* ③ 模组版本弹窗：按加载器分类 */
  await shot('promo-modver',
    boot +
    "gotoPage('download');" +
    "openModVerPicker({ id: 'sodium', title: 'Sodium 钠' }, 'modrinth', () => {}, 'Fabric');" +
    "await new Promise(r=>setTimeout(r,900));" +
    "return 'rows=' + document.querySelectorAll('.mvp-row').length;", 900);

  /* ④ 下载 · 世界（CurseForge） */
  await shot('promo-world',
    "closeModPage();" +
    "gotoPage('download');" +
    "const t=document.querySelector('#dlTabs .tab[data-cat=\"world\"]'); if(t) t.click();" +
    "await new Promise(r=>setTimeout(r,800));" +
    "const sel=document.querySelector('#wdTarget');" +
    "if(sel && sel.options.length){ sel.value=sel.options[0].value; sel.dispatchEvent(new Event('change')); }" +
    "await new Promise(r=>setTimeout(r,5200));" +
    "const hint=document.querySelector('#wdHint'); if(hint) hint.style.display='none';" +
    "return 'rows=' + document.querySelectorAll('#wdList .res-card, #wdList > div').length;", 900);

  /* ⑤ 存档管理 */
  await shot('promo-saves',
    "gotoPage('saves'); await new Promise(r=>setTimeout(r,1400));" +
    "const c=document.querySelector('#savesList .save-card'); if(c) c.click();" +
    "await new Promise(r=>setTimeout(r,600));" +
    "return 'cards=' + document.querySelectorAll('#savesList .save-card').length;", 900);

  /* ⑥ 新功能投票 */

  /* ⑦ 插件中心 */
  await shot('promo-plugins',
    "gotoPage('plugins'); await new Promise(r=>setTimeout(r,1200));" +
    "return 'cards=' + document.querySelectorAll('#page-plugins .pl-card, #page-plugins .card').length;", 900);

  /* ⑨ 账户页 · 3D 皮肤预览（1.4-snapshot6 起）：点第一行换成自定义皮肤，再切「走路」动作，
     把预览卡片滚到视口中间 —— 卡片本身在页面下方，不滚就只能截到它的一条边 */
  await shot('promo-account',
    boot +
    "gotoPage('account'); await new Promise(r=>setTimeout(r,1300));" +
    "const rows=document.querySelectorAll('#accList .mod-row'); if(rows[0]) rows[0].click();" +
    "await new Promise(r=>setTimeout(r,700));" +
    "const pb=document.querySelector('#skinPoseRow .pose-btn[data-pose=\"walk\"]'); if(pb) pb.click();" +
    "const card=document.querySelector('#skinPreview').closest('.card');" +
    "if(card) card.scrollIntoView({block:'center'});" +
    "await new Promise(r=>setTimeout(r,1500));" +
    "return 'rows='+rows.length+' preview='+(document.querySelector('#skinPreview')?'y':'n');", 800);

  /* ⑨b 预览卡片单独裁一张（卡片级截图 → 成片里做成「模糊背景 + 清晰卡片」） */
  await shotRect('promo-skin-card',
    "const card=document.querySelector('#skinPreview').closest('.card');" +
    "const b=card.getBoundingClientRect();" +
    "return {x:b.left,y:b.top,w:b.width,h:b.height};", 400);

  /* ⑩ 整合包 · 导入进度浮窗（1.4-snapshot5 起）：真实整合包列表 + 真实浮窗组件（展开态） */
  await shot('promo-modpack',
    boot +
    "gotoPage('download');" +
    "const t=document.querySelector('#dlTabs .tab[data-cat=\"modpack\"]'); if(t) t.click();" +
    "await new Promise(r=>setTimeout(r,800));" +
    "const inp=document.querySelector('#mpSearch'); if(inp){inp.value=''; inp.dispatchEvent(new Event('input'));}" +
    "await new Promise(r=>setTimeout(r,4500));" +
    "dlTaskBegin();" +
    "dlTaskShow({ stage:'modpack-files', percent:64, title:'导入整合包', kind:'import'," +
    "  text:'还原包内文件 512/800（mod 486 · 资源包 26）' });" +
    "await new Promise(r=>setTimeout(r,300));" +
    "const pill=document.querySelector('#dlTaskPill'); if(pill) pill.click();" +
    /* 浮窗默认贴在窗口最底下；成片里画面区只保留上方 840px，贴底会被文案栏切掉。
       这里把它往上挪一截（UI 组件本身、百分比、文案都是真的，只是摆位配合构图）。 */
    "if(pill) pill.style.bottom='320px';" +
    "await new Promise(r=>setTimeout(r,500));" +
    "return 'rows='+document.querySelectorAll('#mpList .res-row').length+' pill='+(pill?'y':'n');", 600);

  /* ⑧ 模组版本弹窗单独用小窗口拍：窗口小 → 弹窗占画面比例大，裁出来更清晰 */
  const win2 = new BrowserWindow({
    show: false, width: 1120, height: 820, webPreferences: {
      preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: true
    }
  });
  await win2.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1800);
  await win2.webContents.executeJavaScript(
    '(async () => {' + boot + "gotoPage('download'); await new Promise(r=>setTimeout(r,700));" +
    "openModVerPicker({ id: 'sodium', title: 'Sodium 钠' }, 'modrinth', () => {}, 'Fabric');" +
    "await new Promise(r=>setTimeout(r,1000)); return 1; })()", true).catch(() => {});
  await sleep(900);
  const img2 = await win2.webContents.capturePage();
  fs.writeFileSync(path.join(OUT, 'promo-modver-big.png'), img2.toPNG());
  console.log('SAVED promo-modver-big', img2.getSize().width + 'x' + img2.getSize().height);

  console.log('DONE');
  app.quit();
});
