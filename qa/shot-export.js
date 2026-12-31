/* 游戏设置两页截图（供人工查验视觉效果）
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS ./node_modules/.bin/electron qa/shot-export.js
 *       → qa/out/import-page.png · qa/out/gs-basic.png · qa/out/ver-export.png
 * 说明：不启动真实主进程，用最小 IPC stub 提供页面所需数据（不碰用户游戏目录）。
 * 用途：导出整合包独立成「导出整合包」tab（不挑实例、直接导默认启动实例）、
 *       模组加载器卡搬进「基础设置」之后，把这几页各留一张图，
 *       改版式时能直接对着看有没有挤坏 / 卡片丢失。 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
/* 注：曾加过 --disable-software-rasterizer，结果关掉 GPU 后没有栅格化后端 → capturePage() 拍到 0 字节空图。别再打开。 */
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

/* ---- 最小 IPC stub ---- */
const stub = {
  'config:get': () => ({ username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\PCL\\.minecraft', defaultVersion: '1.21.8-Fabric 0.19.5' }),
  'personalize:get-bg': () => ({ ok: false }),
  /* 两个实例：让「默认启动实例」下拉有内容可看（加载器卡与导出目标行都跟着它） */
  'dir:scan': () => ({
    ok: true, broken: [],
    versions: [
      { id: '1.21.8-Fabric 0.19.5', loader: 'Fabric', mcVersion: '1.21.8' },
      { id: '26.3', loader: 'Vanilla', mcVersion: '26.3' }
    ]
  }),
  'java:detect': () => ({ ok: true, javas: [{ path: 'E:\\jdk21\\bin\\javaw.exe', major: 21 }], major: 21 }),
  'java:list': () => ({ ok: true, javas: [{ path: 'E:\\jdk21\\bin\\javaw.exe', major: 21 }, { path: 'C:\\jdk17\\bin\\javaw.exe', major: 17 }] }),
  'manifest:get': () => ({ ok: true, versions: [] }),
  /* 基础设置 tab 的「模组加载器」卡片要靠它出内容（否则截图里是「读取实例信息…」占位态）；
     这一轮又多了「版本 / 窗口标题 / Java」几项，folder 与 settings 一起给上，截图才不是空壳。
     内容跟着请求的实例走 —— 「点齿轮切实例」那张图里，下拉与信息卡必须是同一个实例，否则看着自相矛盾 */
  'version:info': (p) => {
    const id = (p && p.id) || '1.21.8-Fabric 0.19.5';
    const vanilla = /^26\./.test(id);
    return {
      ok: true, id,
      loader: vanilla ? 'Vanilla' : 'Fabric', loaderVer: vanilla ? '' : '0.19.5',
      mcVer: vanilla ? id : '1.21.8',
      isolated: !vanilla, hasChildren: false,
      folder: 'D:\\PCL\\.minecraft\\versions\\' + id,
      settings: {
        title: vanilla ? '' : '我的世界 · Fabric', isolated: vanilla ? 'off' : 'on', javaMode: 'custom',
        javaRange: '', javaPath: 'E:\\jdk21\\bin\\javaw.exe', javaMajor: 21,
        ramType: 0, ramCustom: 0, jvmArgs: vanilla ? '' : '-XX:+UseG1GC', gameArgs: ''
      }
    };
  },
  /* 齿轮切实例那张图会进 MOD 管理 tab，没这个桩会在渲染层抛「No handler registered」 */
  'mods:list': () => ({ ok: true, instance: '', mods: [] }),
  /* 内存推荐提示（refreshMemHint）：没桩会在主进程侧报 No handler registered */
  'sys:meminfo': () => ({ ok: true, totalGB: 16, availGB: 9, mods: 0, optifine: false, recommendGB: 4, targets: { t1: 2, t2: 3, t3: 4 } }),
  'friends:get': () => ({ ok: true, code: 'ABCD-EFGH-JKLM', friends: [] }),
  'friends:presence': () => ({ ok: true, online: [] }),
  'friends:signal-poll': () => ({ ok: true, items: [] }),
  'mp:status': () => ({ ok: true, installed: false }),
  'plugin:list': () => ({ ok: true, plugins: { seedmap: true, server: true, gamepad: true }, third: [] }),
  'saves:list': () => ({ ok: true, saves: [] }),
  'server:cores': () => ({ ok: true, cores: [] }),
  'server:versions': () => ({ ok: true, core: 'paper', versions: [] }),
  'server:list': () => ({ ok: true, lan: [], servers: [] }),
  'server:javas': () => ({ ok: true, javas: [] }),
  /* 「导出整合包」弹窗的选项清单（真实实现由主进程按规则表算出来，这里给一份有代表性的假数据，
     只为截图看版式：顶层项 + Mod 的静态子项 + 资源包/存档的动态子项）。 */
  'modpack:export-options': () => {
    const F = (id, title, desc, def, count, kb) => ({ id, title, desc: desc || '', def, count, bytes: kb * 1024 });
    return {
      ok: true, versionId: '1.21.8-Fabric 0.19.5', isolated: true, loader: 'Fabric',
      options: [
        { id: 'basic', title: '游戏本体', desc: '版本信息与库文件（导入时联网下载，不进包）', def: true, locked: true, count: 0, bytes: 0 },
        F('options', '游戏本体设置', '键位、音量、视频设置等', true, 2, 6),
        F('personal', '游戏本体个人信息', '命令历史、已保存的快捷栏', false, 2, 3),
        F('optifine', 'OptiFine 设置', '', true, 2, 5),
        F('mods', 'Mod', '模组', true, 87, 262144),
        Object.assign(F('mods-disabled', '已禁用的 Mod', '', false, 3, 4096), { group: 'mods' }),
        Object.assign(F('mods-data', '整合包重要数据', '脚本文件、内置资源包、数据包等', true, 46, 32768), { group: 'mods' }),
        Object.assign(F('mods-config', 'Mod 设置', '', true, 213, 2048), { group: 'mods' }),
        Object.assign(F('mods-tacz', 'TaCZ 枪包', '', true, 4, 65536), { group: 'mods' }),
        Object.assign(F('mods-map', '已绘制的地图', '地图类 Mod 记下的地图、路标点等', false, 12, 8192), { group: 'mods' }),
        Object.assign(F('mods-jei', 'JEI 个人信息', '物品收藏夹等', false, 3, 512), { group: 'mods' }),
        { id: 'resourcepacks', title: '资源包', desc: '纹理包 / 材质包', def: true, dyn: true, count: 5, bytes: 131072, kids: [
          { id: 'dyn:resourcepacks/Faithful 32x.zip', title: 'Faithful 32x.zip', desc: '', def: true, count: 1, bytes: 65536, dyn: true, parent: 'resourcepacks' },
          { id: 'dyn:resourcepacks/方块概念.zip', title: '方块概念.zip', desc: '', def: true, count: 1, bytes: 32768, dyn: true, parent: 'resourcepacks' },
          { id: 'dyn:resourcepacks/自制材质/', title: '自制材质', desc: '文件夹', def: true, count: 3, bytes: 32768, dyn: true, parent: 'resourcepacks' }
        ] },
        { id: 'shaderpacks', title: '光影包', desc: '', def: true, dyn: true, count: 2, bytes: 8192, kids: [
          { id: 'dyn:shaderpacks/ComplementaryReimagined_r5.5.1.zip', title: 'ComplementaryReimagined_r5.5.1.zip', desc: '', def: true, count: 1, bytes: 4096, dyn: true, parent: 'shaderpacks' },
          { id: 'dyn:shaderpacks/BSL_v8.2.06.zip', title: 'BSL_v8.2.06.zip', desc: '', def: true, count: 1, bytes: 4096, dyn: true, parent: 'shaderpacks' }
        ] },
        Object.assign(F('shaderpacks-settings', '光影包设置', '已选光影包的自定义设置', true, 2, 4), { group: 'shaderpacks' }),
        F('screenshots', '截图', '', false, 14, 30720),
        { id: 'saves', title: '单人游戏存档', desc: '世界 / 地图', def: false, dyn: true, count: 1, bytes: 131072, kids: [
          { id: 'dyn:saves/新世界/', title: '新世界', desc: '文件夹', def: true, count: 214, bytes: 98304, dyn: true, parent: 'saves' },
          { id: 'dyn:saves/空岛生存/', title: '空岛生存', desc: '文件夹', def: true, count: 96, bytes: 32768, dyn: true, parent: 'saves' }
        ] },
        F('licence', '协议', 'Licence 文件', true, 1, 4),
        F('servers', '多人游戏服务器列表', '', false, 1, 1)
      ]
    };
  }
};
for (const ch of Object.keys(stub)) ipcMain.handle(ch, (_e, p) => stub[ch](p));

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    /* 离屏渲染：这台机器上没有可见桌面，show:true + capturePage() 只能拿到 0 字节空图。
       离屏（offscreen）走软件光栅化，截图稳定可用。 */
    show: false, width: 1280, height: 860,
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: true }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1500);

  const shots = [
    /* 导入页：现在只剩「导入游戏目录 / 导入整合包 / 导入插件」三张卡，顶部有一行指路 */
    ['import-page', "gotoPage('import'); 'ok'", 1200],
    /* 游戏设置 → 基础设置：「模组加载器」卡（从导出页挪来）紧跟在「启动」卡下面，操作的就是默认启动实例 */
    ['gs-basic', "gotoPage('gsettings');" +
      " const t = document.querySelector('#gsTabs .tab[data-gs=basic]'); if (t) t.click();" +
      " await new Promise(r => setTimeout(r, 900)); 'ok'", 1500],
    /* 同页滚到底：模组加载器 / 内存 / Java / 高级四张卡 */
    ['gs-basic-2', "const c = document.querySelector('#content'); if (c) c.scrollTop = c.scrollHeight; window.scrollTo(0, 999999); 'ok'", 600],
    /* 游戏设置 → 导出整合包（原「版本管理」tab）：只剩一张卡，目标实例是只读显示，没有下拉 */
    ['ver-export', "gotoPage('gsettings');" +
      " const t = document.querySelector('#gsTabs .tab[data-gs=ver]'); if (t) t.click();" +
      " await new Promise(r => setTimeout(r, 900)); 'ok'", 1500],
    /* 点实例卡上的齿轮 = 整页切到那个实例（这里切到原版 26.3）：
       下拉「默认启动实例」、MOD 管理目标、加载器卡、导出目标行应当全部是 26.3 */
    ['gs-gear-switch', "gotoPage('gsettings');" +
      " const t = document.querySelector('#gsTabs .tab[data-gs=ver]'); if (t) t.click();" +
      " await new Promise(r => setTimeout(r, 700));" +
      " openInstSettings('26.3');" +
      " await new Promise(r => setTimeout(r, 1300)); 'ok'", 1500],
    /* 导出整合包弹窗：选项按 PCL 导出页补齐（顶层项 / Mod 子项 / 资源包与存档的动态子项） */
    ['export-modal', "await openExportModal('1.21.8-Fabric 0.19.5');" +
      " await new Promise(r => setTimeout(r, 600)); 'ok'", 900],
    /* 同一弹窗往下滚：看资源包 / 光影包 / 存档 / 协议 / 服务器列表那一段 */
    ['export-modal-2', "const l = document.querySelector('#expList'); if (l) l.scrollTop = l.scrollHeight;" +
      " await new Promise(r => setTimeout(r, 300)); 'ok'", 600]
  ];
  for (const [name, js, wait] of shots) {
    await win.webContents.executeJavaScript('(async () => { ' + js + ' })()', true);
    await sleep(wait);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f);
  }
  app.exit(0);
});
