/* 模组详情页（PCL 式：项目卡 / 游戏版本条 / 前置资源 / 版本列表）截图 —— 供人工查验视觉，不进回归清单
 * 运行：node qa/shot-modver.js → qa/out/modpage-*.png
 * 说明：离线。桩数据照 Modrinth v2 真实字段形状造（deps 用 project_id + dependency_type），
 *       演示的链路是用户举的那个例子：Iris（前置 Sodium）、JEI（前置 MezzConfig）。
 * 截图必须离屏（show:false + offscreen:true），且用 node spawn 跑（直接 electron 跑会被 SIGTERM）。 */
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

const DAY = 86400000;
const now = Date.now();
const iso = (daysAgo) => new Date(now - daysAgo * DAY).toISOString();
const ICON = 'file://' + path.join(ROOT, 'assets', 'icon.png').replace(/\\/g, '/');

const proj = (o) => Object.assign({
  icon: ICON, tags: [], downloads: 0, updated: iso(3), type: 'mod',
  url: '', source: 'modrinth'
}, o);

const SODIUM = proj({
  id: 'AANobbMI', slug: 'sodium', title: 'Sodium', icon: ICON,
  desc: '现代的 Minecraft 渲染优化模组，重写渲染管线，帧数常有数倍提升，同时修掉了原版的一堆画面卡顿。',
  tags: ['optimization'], downloads: 62310000, updated: iso(0.6), url: 'https://modrinth.com/mod/sodium'
});
const IRIS = proj({
  id: 'YL57xq9U', slug: 'iris', title: 'Iris Shaders', type: 'shader',
  desc: '面向 Sodium 生态的光影加载器，支持大多数 OptiFine 光影包，性能比 OptiFine 好得多。',
  tags: ['shaders', 'optimization'], downloads: 24800000, updated: iso(0.2),
  url: 'https://modrinth.com/shaders/iris'
});
const MEZZ = proj({
  id: '7tEfOcA7', slug: 'mezzconfig', title: 'MezzConfig',
  desc: 'Mezz 系列模组共用的配置界面库。', tags: ['library'], downloads: 412000, updated: iso(51)
});
const JEI = proj({
  id: 'jei', slug: 'jei', title: 'Just Enough Items (JEI)',
  desc: '物品配方查询：左键点物品看怎么合成，右键看能做什么，是整合包里最常被装的一个。',
  tags: ['utility', 'technology'], downloads: 331200000, updated: iso(0.05)
});

const mkVer = (ref, name, mc, ld, days, mb, deps) => ({
  ref, name, date: iso(days), filename: name.toLowerCase().replace(/[^a-z0-9.]+/g, '-') + '+mc' + mc + '.jar',
  size: Math.round(mb * 1048576), loaders: [ld], gv: [mc], downloads: ref === 'a1' ? 1074 : 0,
  deps: deps || []
});
const sodiumVers = [
  mkVer('s1', '0.6.13+26.3', '26.3', 'Fabric', 0.4, 1.85),
  mkVer('s2', '0.6.13+26.2', '26.2', 'Fabric', 3, 1.85),
  mkVer('s3', '0.6.12+1.21.11', '1.21.11', 'Fabric', 6, 1.8),
  mkVer('s4', '0.6.11+1.21.1', '1.21.1', 'Fabric', 20, 1.7)
];
const irisVers = [
  mkVer('a1', '1.11.7+26.3-fabric', '26.3', 'Fabric', 0.58, 9.2, [{ pid: 'AANobbMI', type: 'required' }]),
  mkVer('a2', '1.11.6+26.2-fabric', '26.2', 'Fabric', 4, 9.1, [{ pid: 'AANobbMI', type: 'required' }]),
  mkVer('a3', '1.11.5+1.21.11-fabric', '1.21.11', 'Fabric', 9, 9.0, [{ pid: 'AANobbMI', type: 'required' }]),
  mkVer('a4', '1.11.4+1.21.1-fabric', '1.21.1', 'Fabric', 25, 8.9, [{ pid: 'AANobbMI', type: 'required' }])
];
const jeiVers = [
  mkVer('j1', '31.17.0.109+26.3', '26.3', 'NeoForge', 1, 1.2, [{ pid: '7tEfOcA7', type: 'required' }]),
  mkVer('j2', '31.16.0.102+26.2', '26.2', 'NeoForge', 5, 1.2, [{ pid: '7tEfOcA7', type: 'required' }]),
  mkVer('j3', '19.70.0.469+1.21.1', '1.21.1', 'Forge', 12, 1.1, [])
];
const PAGES = {
  YL57xq9U: { project: IRIS, versions: irisVers, depProjects: { AANobbMI: SODIUM }, depsKnown: true },
  AANobbMI: { project: SODIUM, versions: sodiumVers, depProjects: {}, depsKnown: true },
  jei: { project: JEI, versions: jeiVers, depProjects: { '7tEfOcA7': MEZZ }, depsKnown: true },
  /* CurseForge 形状：id 带 cf 前缀、分类是 CF 的英文名、前置卡也来自 CF（验证依赖区不再显示「不提供依赖信息」） */
  cf455508: {
    source: 'curseforge',
    project: proj({
      id: 'cf455508', slug: 'iris', title: 'Iris Shaders', source: 'curseforge',
      desc: '面向 Sodium 生态的光影加载器，支持大多数 OptiFine 光影包，性能比 OptiFine 好得多。',
      tags: ['Adventure and RPG', 'API and Library'], downloads: 24800000, updated: iso(0.2),
      url: 'https://www.curseforge.com/minecraft/mc-mods/iris'
    }),
    versions: [
      mkVer('cf1', '1.11.7 for NeoForge 26.3', '26.3', 'NeoForge', 0.58, 9.2, [{ pid: 'cf394468', type: 'required' }]),
      mkVer('cf2', '1.11.7 for Fabric 26.3', '26.3', 'Fabric', 0.58, 9.2, [{ pid: 'cf394468', type: 'required' }]),
      mkVer('cf3', '1.10.8 for NeoForge 1.21.11', '1.21.11', 'NeoForge', 9, 9.0, [{ pid: 'cf394468', type: 'required' }])
    ],
    depProjects: {
      cf394468: proj({
        id: 'cf394468', slug: 'sodium', title: 'Sodium', source: 'curseforge',
        desc: '现代的 Minecraft 渲染优化模组，重写渲染管线，帧数常有数倍提升。',
        tags: ['Optimization'], downloads: 62310000, updated: iso(0.6),
        url: 'https://www.curseforge.com/minecraft/mc-mods/sodium'
      })
    },
    depsKnown: true
  }
};

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const stubs = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\.minecraft',
    defaultVersion: '1.21.8-Fabric', seenVersion: APP_VERSION,
    plugins: { seedmap: true, server: true, gamepad: true, translator: true, savebackup: true, modalign: true }
  }),
  'config:save': (e, p) => Object.assign({ ok: true }, p),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, versions: [{ id: '1.21.8-Fabric', loader: 'Fabric' }], broken: [] }),
  'version:info': () => ({ ok: true, id: '1.21.8-Fabric', mcVer: '1.21.8', loader: 'Fabric', loaderVer: '0.17.2' }),
  'manifest:get': () => ({ ok: true, versions: [{ id: '1.21.8', type: 'release' }] }),
  'java:detect': () => ({ ok: true, javas: [], major: 21 }),
  'friends:get': () => ({ ok: true, code: 'ABCD-EFGH-JKLM', friends: [] }),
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
  'saves:list': () => ({ ok: true, gameDir: 'D:\\.minecraft', saves: [] }),
  'modrinth:mod-page': (e, p) => {
    const hit = PAGES[p.projectId];
    return hit
      ? Object.assign({ ok: true, source: hit.source || 'modrinth' }, hit)
      : { ok: false, error: '桩数据里没有这个项目: ' + p.projectId };
  },
  'clipboard:write': () => ({ ok: true }),
  'shell:open-external': () => ({ ok: true })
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
    await sleep(600);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f, img.isEmpty() ? '(EMPTY!)' : '', '| probe =', r);
  };

  const boot = "for (let i=0;i<60;i++){const m=document.getElementById('bootMask');if(!m||m.classList.contains('hide'))break;await new Promise(r=>setTimeout(r,150));}";

  /* ① 根页面：Iris —— 项目卡 + 游戏版本条 + 前置资源（Sodium）+ 版本列表 */
  await shot('modpage-iris',
    boot +
    "openModVerPicker({ id: 'YL57xq9U', title: 'Iris Shaders' }, 'modrinth', () => {}, 'Fabric');" +
    "await new Promise(r=>setTimeout(r,700));" +
    "return 'tabs=' + document.querySelectorAll('.mvp-tab').length" +
    " + ' deps=' + document.querySelectorAll('.mvp-dep').length" +
    " + ' rows=' + document.querySelectorAll('.mvp-row').length" +
    " + ' need=' + ((document.querySelector('.mvp-need')||{}).textContent||'');");

  /* ② 切到游戏版本 1.21.1：版本条只剩该版本的文件 */
  await shot('modpage-gv',
    "const t=Array.from(document.querySelectorAll('.mvp-tab')).find(x=>x.dataset.gv==='1.21.1'); if(t) t.click();" +
    "await new Promise(r=>setTimeout(r,300));" +
    "return 'on=' + ((document.querySelector('.mvp-tab.on')||{}).textContent||'') + ' rows=' + document.querySelectorAll('.mvp-row').length;");

  /* ③ 点前置资源 Sodium：钻进它自己的页面 */
  await shot('modpage-dep',
    "const d=document.querySelector('.mvp-dep'); if(d) d.click();" +
    "await new Promise(r=>setTimeout(r,700));" +
    "return 'title=' + ((document.getElementById('mvTitle')||{}).textContent||'')" +
    " + ' sub=' + ((document.getElementById('mvSub')||{}).textContent||'')" +
    " + ' rows=' + document.querySelectorAll('.mvp-row').length;");

  /* ④ 返回上一层 → 回到 Iris */
  await shot('modpage-back',
    "document.getElementById('mvBack').click();" +
    "await new Promise(r=>setTimeout(r,600));" +
    "return 'title=' + ((document.getElementById('mvTitle')||{}).textContent||'');");

  /* ⑤ JEI（NeoForge + Forge 双分组，前置 MezzConfig） */
  await shot('modpage-jei',
    "openModVerPicker({ id: 'jei', title: 'Just Enough Items' }, 'modrinth', () => {}, 'NeoForge');" +
    "await new Promise(r=>setTimeout(r,700));" +
    "return 'groups=' + Array.from(document.querySelectorAll('.mvp-gh-l')).map(x=>x.textContent).join(',')" +
    " + ' deps=' + document.querySelectorAll('.mvp-dep').length;");

  /* ⑥ CurseForge 源：前置资源区要画出 Sodium 卡片（以前这里只有一句「不提供依赖信息」） */
  await shot('modpage-cf',
    boot +
    "openModVerPicker({ id: 'cf455508', title: 'Iris Shaders', source: 'curseforge' }, 'curseforge', () => {}, 'NeoForge');" +
    "await new Promise(r=>setTimeout(r,700));" +
    "return 'deps=' + document.querySelectorAll('.mvp-dep').length" +
    " + ' note=' + ((document.querySelector('.mvp-nodep')||{}).textContent||'无')" +
    " + ' src=' + ((document.querySelector('.mvp-src')||{}).textContent||'');");

  win.destroy();
  app.quit();
});
