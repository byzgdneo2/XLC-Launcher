/* 版本选择页（数据包 / 资源包 / 光影 / 整合包）截图 —— 供人工查验视觉，不进回归清单
 * 运行：node qa/run-shot.js qa/shot-mvver.js → qa/out/mvver-*.png
 * 离屏 + 桩：搜索与项目页都走本地假数据，不联网；版本按 MC 版本铺开（26.3 / 26.2 / 26.1.2 / 1.21.1）。 */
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

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* ---- 每个类型一个项目，形状按主进程 modrinth:search / modrinth:mod-page 的归一化结果造 ---- */
const HITS = {
  datapack: [{
    id: 'veinminer-dp', title: 'VeinMiner', titleZh: '矿脉挖掘', icon: '', src: 'modrinth',
    desc: 'Mine the whole vein on mining a single ore/block.', descZh: '挖一块矿石就带走整条矿脉。',
    downloads: 103000000, author: 'ByTheReds'
  }],
  resourcepack: [{
    id: 'fresh-animations', title: 'Fresh Animations', titleZh: '灵动动画', icon: '', src: 'modrinth',
    desc: 'Dynamic animated entities to freshen your Minecraft experience.', descZh: '让生物动起来，像宣传片一样。',
    downloads: 105000000, author: 'FreshLX'
  }],
  shader: [{
    id: 'complementary', title: 'Complementary Shaders - Reimagined', titleZh: 'Complementary 光影 重制版', icon: '', src: 'modrinth',
    desc: 'Preserving the elements of Minecraft with exceptional quality, detail, and performance.',
    descZh: '在保留原版风格的前提下，把画面质量与性能都拉满。',
    downloads: 185000000, author: 'EminGTR'
  }],
  modpack: [{
    id: 'fabulously-optimized', title: 'Fabulously Optimized', titleZh: '极致优化整合包', icon: '', src: 'modrinth',
    desc: 'Beautiful graphics, speedy performance and familiar features in a simple package.',
    descZh: '画面更好、帧数更高，功能还是熟悉的那套。',
    downloads: 19270000, author: 'robotkoer'
  }]
};

const PROJECTS = {
  'veinminer-dp': {
    id: 'veinminer-dp', title: 'VeinMiner', slug: 'veinminer', icon: '',
    tags: ['datapack', 'game-mechanics', 'utility'],
    desc: '挖一块矿石就带走整条矿脉 —— 数据包版，装进存档即生效。',
    downloads: 103000000, updated: '2026-11-13T09:20:00Z', url: 'https://modrinth.com/datapack/veinminer'
  },
  'fresh-animations': {
    id: 'fresh-animations', title: 'Fresh Animations', slug: 'fresh-animations', icon: '',
    tags: ['16x', 'decoration', 'themed'], desc: '让生物动起来，像宣传片一样。',
    downloads: 105000000, updated: '2026-11-12T03:00:00Z', url: 'https://modrinth.com/resourcepack/fresh-animations'
  },
  'complementary': {
    id: 'complementary', title: 'Complementary Shaders - Reimagined', slug: 'complementary-reimagined', icon: '',
    tags: ['shader', 'realistic', 'atmosphere'], desc: '在保留原版风格的前提下，把画面质量与性能都拉满。',
    downloads: 185000000, updated: '2026-09-02T11:00:00Z', url: 'https://modrinth.com/shader/complementary-reimagined'
  },
  'fabulously-optimized': {
    id: 'fabulously-optimized', title: 'Fabulously Optimized', slug: 'fabulously-optimized', icon: '',
    tags: ['optimization', 'multiplayer', 'lightweight'], desc: '画面更好、帧数更高，功能还是熟悉的那套。',
    downloads: 19270000, updated: '2026-11-01T08:00:00Z', url: 'https://modrinth.com/modpack/fabulously-optimized'
  }
};

/* 版本铺开：26.3 / 26.2 / 26.1.2 / 26.1.1 / 1.21.1 / 1.20.1，每档 1~3 个文件 */
const GVS = ['26.3', '26.2', '26.1.2', '26.1.1', '1.21.1', '1.20.1'];
function versionsFor(pid) {
  const out = [];
  let n = 0;
  for (const gv of GVS) {
    const cnt = gv === '26.3' ? 3 : gv === '26.2' ? 2 : 1;
    for (let i = 0; i < cnt; i++) {
      n++;
      out.push({
        ref: pid + '-' + gv + '-' + i,
        name: 'v' + (10 - Math.floor(n / 3)) + '.' + (9 - (n % 10)),
        date: '2026-11-' + String(13 - Math.min(12, n)).padStart(2, '0') + 'T06:30:00Z',
        filename: pid + '-' + gv + (i ? '-b' + i : '') + '.zip',
        size: 220000 + i * 90000,
        loaders: [],
        gv: [gv],
        downloads: 4000 - n * 37,
        deps: []
      });
    }
  }
  return out;
}

const stubs = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\.minecraft',
    defaultVersion: '1.21.8-Fabric', seenVersion: APP_VERSION,
    features: { downloadGame: true, modpack: true },
    plugins: { seedmap: true, server: true, gamepad: true, translator: true, savebackup: true, modalign: true }
  }),
  'config:save': (e, p) => Object.assign({ ok: true }, p),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({
    ok: true, exists: true, gameDir: 'D:\\.minecraft',
    versions: [{ id: '1.21.8-Fabric', loader: 'Fabric', mcVersion: '1.21.8' }], broken: [],
    /* 存档要挂在 dir:scan 上（renderer 的 S.saves 就是这么来的），
       数据包页的「目标存档」下拉读的是它 —— 少了这一步点安装会被拦下 */
    saves: [{ name: '新的世界', path: 'D:\\.minecraft\\saves\\新的世界', instance: '', mcVersion: '26.3' }]
  }),
  'manifest:get': () => ({
    ok: true, via: 'bmclapi',
    versions: [{ id: '26.3', type: 'release', releaseTime: new Date('2026-09-15T00:00:00Z').toISOString() }],
    latest: { release: '26.3', snapshot: '26.3' }
  }),
  'plugin:list': () => ({ ok: true, third: [], plugins: {} }),
  'mods:list': () => ({ ok: true, mods: [] }),
  'saves:list': () => ({
    ok: true, gameDir: 'D:\\.minecraft',
    saves: [{ name: '新的世界', instance: '', path: 'D:\\.minecraft\\saves\\新的世界', mcVersion: '26.3' }]
  }),
  'saves:preview': () => ({ ok: false }),
  'clipboard:write': () => ({ ok: true }),
  'shell:open-external': () => ({ ok: true }),
  'install:progress': () => ({ ok: true }),
  'download:cancel': () => ({ ok: true }),
  'modrinth:search': (e, p) => {
    const hits = HITS[p && p.type] || HITS.datapack;
    return { ok: true, hits, total: hits.length };
  },
  'modrinth:mod-page': (e, p) => {
    const proj = PROJECTS[p && p.projectId] || PROJECTS['veinminer-dp'];
    return {
      ok: true, source: 'modrinth', project: proj,
      versions: versionsFor(proj.id), depProjects: {}, depsKnown: true
    };
  },
  'modrinth:install-pack': (e, p) => ({ ok: true, file: 'stub-' + (p && p.fileRef) + '.zip' }),
  'modrinth:install-modpack': (e, p) => ({ ok: true, versionId: 'stub-mp' })
};
for (const ch of Object.keys(stubs)) ipcMain.handle(ch, (e, p) => stubs[ch](e, p));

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
    await sleep(900);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f, img.isEmpty() ? '(EMPTY!)' : '', '| probe =', r);
  };

  const boot = "for (let i=0;i<60;i++){const m=document.getElementById('bootMask');if(!m||m.classList.contains('hide'))break;await new Promise(r=>setTimeout(r,150));}";
  /* 切到某个下载分类 → 搜一次 → 点第一行的安装按钮（版本页由 openModVerPicker 打开） */
  const openCat = (cat, searchSel, listSel) =>
    boot +
    "gotoPage('download'); await new Promise(r=>setTimeout(r,400));" +
    "const t=Array.from(document.querySelectorAll('#dlTabs .tab')).find(x=>x.dataset.cat='" + cat + "'); if(t) t.click();" +
    "await new Promise(r=>setTimeout(r,500));" +
    "const inp=document.querySelector('" + searchSel + "'); if(inp){inp.value='qa'; inp.dispatchEvent(new Event('input',{bubbles:true}));}" +
    "for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,200)); if(document.querySelectorAll('" + listSel + " .res-row').length) break;}" +
    "const row=document.querySelectorAll('" + listSel + " .res-row')[0];" +
    "const btns=row?Array.from(row.querySelectorAll('button')):[]; " +
    "const ins=btns.find(b=>/安装|装入/.test(b.textContent)); if(ins) ins.click();" +
    "for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,200)); if(document.querySelector('#mvPage').style.display!=='none') break;}" +
    "await new Promise(r=>setTimeout(r,700));" +
    "return 'title=' + document.querySelector('#mvTitle').textContent" +
    " + ' sub=' + document.querySelector('#mvSub').textContent" +
    " + ' tabs=' + document.querySelectorAll('.mvp-tab').length" +
    " + ' groups=' + document.querySelectorAll('.mvp-group').length" +
    " + ' note=' + (document.querySelector('.mvp-note')?'有':'无')" +
    " + ' cta=' + ((document.querySelector('.mvp-inst')||{}).textContent||'-');";

  /* ① 数据包：项目卡 + 「以下是数据包版本」提示条 + 26.3/26.2/… 折叠组，默认全收起 */
  await shot('mvver-datapack', openCat('datapack', '#dpSearch', '#dpList'));

  /* ② 展开 26.3：铺出 3 行文件，按钮写「装入存档」 */
  await shot('mvver-datapack-open',
    "document.querySelector('.mvp-gh').click(); await new Promise(r=>setTimeout(r,600));" +
    "return 'rows=' + document.querySelectorAll('.mvp-gbody .mvp-row').length" +
    " + ' open=' + !!document.querySelector('.mvp-group:not(.collapsed)')" +
    " + ' cta=' + ((document.querySelector('.mvp-inst')||{}).textContent||'-');");

  /* ③ 光影：同样一整页，折叠组按 MC 版本 */
  await shot('mvver-shader', openCat('shader', '#spSearch', '#spList'));

  /* ④ 资源包 */
  await shot('mvver-resourcepack', openCat('resourcepack', '#rpSearch', '#rpList'));

  /* ⑤ 整合包 */
  await shot('mvver-modpack', openCat('modpack', '#mpSearch', '#mpList'));

  win.destroy();
  app.exit(0);
});
