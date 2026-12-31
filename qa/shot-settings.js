/* 设置页截图（供人工查验视觉效果）
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS ./node_modules/.bin/electron qa/shot-settings.js
 *       → qa/out/set-top.png · qa/out/set-launch.png · qa/out/set-skin.png · qa/out/set-adv.png
 *         · qa/out/set-personal.png · qa/out/set-launcher.png · qa/out/acc-msnet-ok.png · qa/out/acc-msnet-bad.png
 * 说明：不启动真实主进程，用最小 IPC stub 提供页面所需数据（不碰用户游戏目录）。
 * 用途：1.1-rc1 把设置页照 PCL 分类归组（分组标题：下载 / 启动 / 个性化 / 启动器），
 *       并补齐了速度限制、窗口大小、进程优先级、启动器可见性、离线皮肤等新控件 ——
 *       一张张留图，改版式时直接对着看有没有挤坏 / 卡片丢失 / 分组标题错位。 */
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
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\PCL\\.minecraft',
    defaultVersion: '1.21.8-Fabric 0.19.5', dataDir: 'D:\\LMC启动器\\XLC数据',
    dlThreads: 8, speedLimit: 0,
    winTitle: '', winSize: { w: 0, h: 0, max: false }, forceIsolate: 'auto',
    procPriority: 'normal', launcherVisibility: 'keep', gpuPref: false,
    jvmArgs: '-XX:+UseG1GC', gameArgs: '', preLaunchCmd: '', chinese: true,
    activeAccount: 'Steve',
    versionSettings: {
      '1.21.8-Fabric 0.19.5': { isolated: 'on', jvmArgs: '-XX:+UseG1GC' },
      '26.3': { isolated: 'off' }
    }
  }),
  'config:set': () => ({ ok: true }),
  'config:save': () => ({ ok: true }),
  'personalize:get-bg': () => ({ ok: false }),
  'personalize:get-accent': () => ({ ok: true, accent: '#10b981' }),
  'dir:scan': () => ({
    ok: true, broken: [],
    versions: [
      /* 三种来路都有，好验证方块图标的类型兜底链：
         ① version.json 自带 type（快照 → 命令方块）
         ② 改过名的实例（清单里没有这个 id）→ 靠 mcVersion 对回清单 → 草方块
         ③ mcVersion 是远古版 → 圆石 */
      { id: '26.4-snapshot-2', loader: 'Vanilla', type: 'snapshot', mcVersion: '26.4-snapshot-2' },
      { id: 'Create+', loader: 'Forge', type: null, mcVersion: '1.21.11' },
      { id: 'b1.7.3-QA', loader: 'Vanilla', type: null, mcVersion: 'b1.7.3' }
    ]
  }),
  'java:detect': () => ({ ok: true, javas: [{ path: 'E:\\jdk21\\bin\\javaw.exe', major: 21 }], major: 21 }),
  'java:list': () => ({ ok: true, javas: [{ path: 'E:\\jdk21\\bin\\javaw.exe', major: 21 }, { path: 'C:\\jdk17\\bin\\javaw.exe', major: 17 }] }),
  'manifest:get': () => ({
    /* 注意形状要跟真实 handler 一致：版本清单在 manifest 字段里，不是顶层 */
    ok: true, via: 'stub',
    manifest: {
      latest: { release: '1.21.11', snapshot: '26.4-snapshot-2' },
      versions: [
        { id: '1.21.11', type: 'release', releaseTime: '2026-09-30T12:00:00+00:00' },
        { id: '26.4-snapshot-2', type: 'snapshot', releaseTime: '2026-09-25T12:00:00+00:00' },
        { id: '1.21.10', type: 'release', releaseTime: '2026-08-12T12:00:00+00:00' },
        { id: '1.21.9', type: 'release', releaseTime: '2026-07-15T12:00:00+00:00' },
        { id: 'b1.7.3', type: 'old_beta', releaseTime: '2011-07-08T12:00:00+00:00' },
        { id: 'b1.6.6', type: 'old_beta', releaseTime: '2011-05-31T12:00:00+00:00' },
        { id: 'a1.2.6', type: 'old_alpha', releaseTime: '2010-12-03T12:00:00+00:00' }
      ]
    }
  }),
  'mods:list': () => ({ ok: true, instance: '', mods: [] }),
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
  /* 更新卡：给一个「已是最新」态，避免截图里是「尚未检测」的灰字 */
  'update:check': () => ({ ok: true, hasUpdate: false, current: '1.2', latest: '1.2' }),
  /* 离线皮肤卡跟着当前账户走 */
  'account:list': () => ({
    ok: true, active: 'Steve',
    accounts: [
      { name: 'Steve', type: 'offline', model: 'default', skin: true },
      { name: '玩家001', type: 'offline', model: 'slim', skin: false },
      { name: 'MojangMan', type: 'ms', uuid: '069a79f444e94726a5befca90e38aaf5', model: 'default', skin: true }
    ]
  }),
  'account:skin-info': () => ({ ok: true, hasSkin: true, model: 'default', url: '' }),
  'account:skin': () => ({ ok: true }),
  'account:skin-remove': () => ({ ok: true }),
  /* 微软登录：默认走内置流程（形状照真实 handler） */
  'account:ms-app-info': () => ({
    ok: true, builtin: false, custom: false, ready: true,
    aadReady: false, defaultFlow: 'live', officialClientId: '00000000402b5328'
  }),
  'account:model': () => ({ ok: true }),
  'cache:clear': () => ({ ok: true, freed: 0 }),
  'config:export': () => ({ ok: true, path: 'D:\\桌面\\XLC设置.json' }),
  'config:import': () => ({ ok: true }),
  'ui:confirm': () => ({ ok: true }),
  'open:path': () => ({ ok: true }),
  /* 许可声明：照主进程的做法从仓库根目录读真实文件（asar 里也是这么读的） */
  'licenses:get': () => ({
    ok: true, name: 'Xero Lite Craft Launcher', version: '1.2',
    license: fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'),
    thirdParty: fs.readFileSync(path.join(ROOT, 'THIRD-PARTY.md'), 'utf8')
  })
};
for (const ch of Object.keys(stub)) ipcMain.handle(ch, (_e, p) => stub[ch](p));

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    /* 离屏渲染：这台机器上没有可见桌面，show:true + capturePage() 只能拿到 0 字节空图。 */
    show: false, width: 1280, height: 900,
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: true }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1600);
  /* 渲染层的报错不会进主进程 stdout，转一份出来好排查
     （兼容两种签名：老版 (event, level, message)，新版只给一个 details 对象） */
  win.webContents.on('console-message', (...args) => {
    const d = (typeof args[1] === 'number') ? { level: args[1], message: args[2] } : (args[0] || {});
    if (d.level >= 2) console.log('[PAGE]', String(d.message || '').slice(0, 300));
  });

  /* 助手：切到设置页并滚到指定锚点（按分组标题文字定位），等一帧再拍 */
  const gotoSet = "gotoPage('settings'); await new Promise(r => setTimeout(r, 700));";
  /* 账户页 · 微软正版表单：切过去、切到「微软正版登录」、滚回顶部 */
  const ACC_MS = "gotoPage('account'); await new Promise(r => setTimeout(r, 700));" +
    " const _t = document.querySelector('.acc-type[data-atype=\"ms\"]'); if (_t) _t.click();" +
    " await new Promise(r => setTimeout(r, 500));" +
    " const _c = document.querySelector('#content'); if (_c) _c.scrollTop = 0;";
  /* 把自检结果面板滚到视野中间（截出来才看得全） */
  const MS_NET_CENTER = "const _b = document.querySelector('.ms-net'); if (_b) _b.scrollIntoView({ block: 'center' });" +
    " await new Promise(r => setTimeout(r, 400)); ";
  const scrollToGroup = (txt) =>
    "const gs = [...document.querySelectorAll('#page-settings .set-group')];" +
    " const g = gs.find(x => x.textContent.includes('" + txt + "'));" +
    " if (g) g.scrollIntoView({ block: 'start' });" +
    " await new Promise(r => setTimeout(r, 400)); 'ok'";

  const shots = [
    /* 设置页顶部：页头 + 第一组「下载」标题 + 下载源卡 + 下载行为卡 */
    ['set-top', gotoSet + " const c = document.querySelector('#content'); if (c) c.scrollTop = 0; window.scrollTo(0,0); 'ok'", 1300],
    /* 「启动」分组：启动选项卡（窗口标题 / 窗口大小 / 进程优先级 / 启动器可见性 / 显卡 / 中文） */
    ['set-launch', gotoSet + scrollToGroup('启动'), 1200],
    /* 同组继续往下：内存分配 + 离线皮肤卡（新做法） */
    ['set-skin', gotoSet + scrollToGroup('离线皮肤'), 1200],
    /* 「启动」组末：高级选项（JVM 参数 / 游戏参数 / 启动前命令） */
    ['set-adv', gotoSet + scrollToGroup('高级选项'), 1200],
    /* 「个性化」分组：背景 / 背景颜色 / 主题色 */
    ['set-personal', gotoSet + scrollToGroup('个性化'), 1200],
    /* 「启动器」分组：版本更新 / Java 运行时 / 游戏目录 / 配置迁移与缓存 */
    ['set-launcher', gotoSet + scrollToGroup('启动器'), 1200],
    /* 启动器组滚到底：配置迁移与缓存卡 + 保存按钮 */
    ['set-bottom', gotoSet + " const c = document.querySelector('#content'); if (c) c.scrollTop = c.scrollHeight;" +
      " window.scrollTo(0, 999999); await new Promise(r => setTimeout(r, 400)); 'ok'", 900],
    /* 开源许可与致谢卡（第三方版权标识）—— 是卡片不是分组标题，按 h3 文字定位 */
    ['set-licenses', gotoSet +
      " const h = [...document.querySelectorAll('#page-settings .set-card h3')].find(x => x.textContent.includes('开源许可'));" +
      " if (h) h.scrollIntoView({ block: 'center' });" +
      " await new Promise(r => setTimeout(r, 400)); 'ok'", 1000],
    /* 许可声明弹窗（LICENSE + THIRD-PARTY.md 的正文） */
    ['lic-modal', gotoSet + " $('#btnViewLicenses').click(); await new Promise(r => setTimeout(r, 700)); 'ok'", 1100],
    ['lic-modal-scroll', "const s = document.querySelector('.lic-scroll'); if (s) s.scrollTop = Math.round(s.scrollHeight * 0.42);" +
      " await new Promise(r => setTimeout(r, 300)); 'ok'", 700],
    /* 联机页底部：Terracotta 版权标识（AGPL 例外要求的「界面明显处标识」） */
    ['mp-footer', "closeModal(); await new Promise(r => setTimeout(r, 400)); gotoPage('mp');" +
      " await new Promise(r => setTimeout(r, 800));" +
      " const c = document.querySelector('#content'); if (c) c.scrollTop = c.scrollHeight; window.scrollTo(0, 999999);" +
      " await new Promise(r => setTimeout(r, 300)); 'ok'", 1100],
    /* 下载页版本列表：方块图标（置顶区 = 草方块 + 命令方块，正式版行 = 草方块） */
    ['dl-list', "gotoPage('download'); await new Promise(r => setTimeout(r, 900));" +
      " const dbg = { manifest: !!(window.S && S.manifest), rows: document.querySelectorAll('#verList .ver-row').length," +
      "   verList: ((document.querySelector('#verList')||{}).innerText||'').slice(0,60) };" +
      " console.log('[DL-DBG]', JSON.stringify(dbg));" +
      " const c = document.querySelector('#content'); if (c) c.scrollTop = 0; window.scrollTo(0,0);" +
      " await new Promise(r => setTimeout(r, 400)); 'ok'", 1400],
    /* 远古版本 tab：整列表都应是圆石 */
    ['dl-old', "gotoPage('download'); await new Promise(r => setTimeout(r, 600));" +
      " const t = document.querySelector('#dlTabs .tab[data-cat=\"old\"]'); if (t) t.click();" +
      " await new Promise(r => setTimeout(r, 700)); 'ok'", 1200],
    /* 首页版本下拉展开：已安装实例行也带方块图标（快照/改名的正式版/远古版三种来路） */
    ['vsel-panel', "gotoPage('home'); await new Promise(r => setTimeout(r, 700));" +
      " const b = document.querySelector('#vselBtn'); if (b) b.click();" +
      " await new Promise(r => setTimeout(r, 500)); 'ok'", 1200],
    /* 账户页 · 微软登录：新增的「网络自检」按钮 + 自检结果面板。
       两份结果直接喂给渲染层的 renderMsNet()（形状照主进程 account:ms-net-check 的真实返回：
       {ok, via, tookMs, results:[{key,name,url,ok,status,ms,error}], advice}），离线可复现。 */
    ['acc-msnet-ok', ACC_MS + ' renderMsNet(' + JSON.stringify({
      ok: true, via: 'DIRECT', tookMs: 1380,
      results: [
        { key: 'live', name: '微软登录页', url: 'https://login.live.com/oauth20_authorize.srf', ok: true, status: 200, ms: 412 },
        { key: 'xbl', name: 'Xbox 账户服务', url: 'https://user.auth.xboxlive.com/', ok: true, status: 200, ms: 528 },
        { key: 'xsts', name: 'Xbox 授权服务', url: 'https://xsts.auth.xboxlive.com/', ok: true, status: 200, ms: 501 },
        { key: 'mc', name: 'Minecraft 服务', url: 'https://api.minecraftservices.com/', ok: true, status: 200, ms: 466 },
        { key: 'profile', name: 'Xbox 档案服务', url: 'https://profile.xboxlive.com/', ok: true, status: 200, ms: 493 }
      ],
      advice: '这条链路上的服务都连得上 —— 网络没问题，问题多半在账号本身（未购买 Java 版 / 儿童账户 / 地区限制等），下面那行错误信息就是微软的原话。'
    }) + '); ' + MS_NET_CENTER + "'ok'", 1100],
    ['acc-msnet-bad', ACC_MS + ' renderMsNet(' + JSON.stringify({
      ok: false, via: 'PROXY 127.0.0.1:7890', tookMs: 6012,
      results: [
        { key: 'live', name: '微软登录页', url: 'https://login.live.com/oauth20_authorize.srf', ok: true, status: 200, ms: 618 },
        { key: 'xbl', name: 'Xbox 账户服务', url: 'https://user.auth.xboxlive.com/', ok: true, status: 200, ms: 702 },
        { key: 'xsts', name: 'Xbox 授权服务', url: 'https://xsts.auth.xboxlive.com/', ok: false, ms: 6001, error: '网络请求超时（6 秒未响应）：xsts.auth.xboxlive.com' },
        { key: 'mc', name: 'Minecraft 服务', url: 'https://api.minecraftservices.com/', ok: false, ms: 6001, error: '网络请求超时（6 秒未响应）：api.minecraftservices.com' },
        { key: 'profile', name: 'Xbox 档案服务', url: 'https://profile.xboxlive.com/', ok: true, status: 200, ms: 655 }
      ],
      advice: '自检：Xbox 授权服务、Minecraft 服务 连不上，但其余服务正常（当前走代理（PROXY 127.0.0.1:7890））。多半是代理/VPN 只代理了部分流量，试试全局模式或换条线路'
    }) + '); $(\'#msStatus\').textContent = \'Minecraft 服务连不上（详见下方自检结果）\'; ' + MS_NET_CENTER + "'ok'", 1100]
  ];
  for (const [name, js, wait] of shots) {
    try {
      await win.webContents.executeJavaScript('(async () => { ' + js + ' })()', true);
    } catch (e) { console.log('JSERR', name, e.message); }
    await sleep(wait);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f, fs.statSync(f).size);
  }
  app.exit(0);
});
