/* 版本更新卡片截图（供人工查验视觉效果）
 * 运行：npx electron qa/shot-update.js   → qa/out/update-*.png
 * 说明：不启动真实主进程，用最小 IPC stub 提供设置页所需数据 */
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

/* ---- 最小 IPC stub（更新相关返回构造数据，便于展示「发现新版本」形态） ---- */
const UPDATE_INFO = {
  ok: true, current: '1.0', latest: '1.1', hasUpdate: true, newerThanRemote: false,
  pageUrl: 'https://neo2-pan.app.workbuddy.host/index5.html',
  notes: 'XLC 启动器 1.1：修复服务端停止时世界保存偶发失败的问题；优化存档地图缩放流畅度。',
  checkedAt: Date.now(),
  downloads: [
    { name: 'XLC-Launcher-1.1-Setup.exe', url: 'https://neo2-pan.app.workbuddy.host/pan/xlc-launcher/XLC-Launcher-1.1-Setup.exe', kind: '安装版', size: '79.1 MB' },
    { name: 'XLC-Launcher-1.1-portable.exe', url: 'https://neo2-pan.app.workbuddy.host/pan/xlc-launcher/XLC-Launcher-1.1-portable.exe', kind: '便携版', size: '79.0 MB' }
  ]
};
const CHANGELOG_ENTRY = {
  version: '1.0', date: '2026-10-05', tag: '正式版',
  groups: [
    { icon: 'i-refresh', title: '新增 · 版本更新功能', items: [
      '设置 → 版本更新：一键检测最新版本，自动与当前版本比对，直接给出结论 —— 「已是最新版本」或「发现新版本 x.x」',
      '发现新版本时列出安装版 / 便携版两个文件的名称与大小，可任选「浏览器下载」或「启动器内下载」；启动器内下载走多线程分块，带实时进度与失败重试',
      '便携版支持「一键更新并重启」：自动写入替换脚本，退出后覆盖旧程序并重新打开；安装版可「运行安装包」或「打开所在文件夹」',
      '启动后自动静默检测一次，只有发现新版本才提示；也可以在设置里关闭自动检测，改为手动点「检测更新」'
    ] },
    { icon: 'i-puzzle', title: '新增 · 插件功能', items: [
      '侧栏新增「插件」页（拼图图标）：内置「种子地图」与「一键开服」两个插件，各自可单独启用 / 停用，状态保存在本机配置里',
      '「种子地图」插件：输入种子（支持中文、负数）或一键随机，也可以直接从已有存档里读出种子；选好平台版本与维度后，在启动器内新窗口打开地图',
      '「一键开服」插件：Paper（推荐）/ Purpur / 原版 / Fabric 四种服务端核心，自动拉取版本列表；一键下载服务端并生成 eula.txt、server.properties 与 start.bat',
      '开服后内置控制台：实时日志、可直接执行服务器命令、一键停止（先保存世界再退出）、打开目录、删除（移入回收站）'
    ] },
    { icon: 'i-tools', title: '新增 · 工具箱功能', items: [
      '侧栏新增「工具箱」页：汇集 38 个 MC 实用网站，按 9 大类整理，点击卡片用系统浏览器直接打开',
      '百科攻略 / 模组与整合包（CurseForge、Modrinth）/ 玩家社区 / 材质与光影 / 地图与建筑',
      '在线工具（Chunkbase 种子地图、MCStacker 命令生成、mclo.gs 日志分析等）/ 皮肤资源 / 服务器与插件 / 资源导航'
    ] }
  ],
  notice: '本次 1.0 带来三项新内容：版本更新（设置 → 版本更新）、插件系统（种子地图 / 一键开服）与工具箱（38 个 MC 实用网站）。本版为正式版，后续小版本以修复问题为主。'
};
const stub = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\PCL\\.minecraft',
    appVersion: '1.1-snapshot1', updateDefaultUrl: 'https://neo2-pan.app.workbuddy.host/index5.html',
    portableMode: false, updateUrl: '', autoCheckUpdate: true, skipPreviewUpdate: false,
    seenVersion: '1.1-snapshot1', appVersionPre: true
  }),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, versions: [], broken: [] }),
  'java:detect': () => ({ ok: true, javas: [{ path: 'E:\\jdk21\\bin\\javaw.exe', major: 21 }], major: 21 }),
  'manifest:get': () => ({ ok: true, versions: [] }),
  'friends:get': () => ({ ok: true, code: 'ABCD-EFGH-JKLM', friends: [] }),
  'friends:presence': () => ({ ok: true, online: [] }),
  'friends:signal-poll': () => ({ ok: true, items: [] }),
  'mp:status': () => ({ ok: true, installed: false }),
  'update:check': () => UPDATE_INFO,
  'update:cached': () => UPDATE_INFO,
  /* seenVersion 与当前版本一致 → 不自动弹公告，截图脚本自己控制弹出时机 */
  'update:changelog': () => ({ ok: true, current: '1.0', entry: CHANGELOG_ENTRY, list: [CHANGELOG_ENTRY], unseen: false }),
  'update:seen': () => ({ ok: true, version: '1.0' }),
  /* 无账户场景：引导窗 + 跳转后的创建界面 */
  'account:list': () => ({ ok: true, accounts: [], active: '' }),
  'account:add': () => ({ ok: true, accounts: [], active: '' }),
  /* 模拟「已内置应用 ID」的正式形态：普通用户看不到任何需要填 ID 的提示 */
  'account:ms-app-info': () => ({ ok: true, builtin: true, custom: false, ready: true })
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
  await sleep(1500);

  /* 版本回退用的历史版本档案（构造数据：模拟官方下载页上还挂着 1.0 / RC 1 / Pre 1 / Beta 1.0） */
  const HIST = [
    { version: '1.1-snapshot1', pre: true, relation: 'same', downloads: [
      { name: 'XLC-Launcher-1.1-snapshot1-Setup.exe', url: '#', kind: '安装版' }] },
    { version: '1.0', pre: false, relation: 'older', downloads: [
      { name: 'XLC-Launcher-1.0-Setup.exe', url: '#', kind: '安装版' },
      { name: 'XLC-Launcher-1.0-portable.exe', url: '#', kind: '便携版' }] },
    { version: 'RC1', pre: true, relation: 'older', downloads: [
      { name: 'XLC-Launcher-RC1-Setup.exe', url: '#', kind: '安装版' }] },
    { version: 'Pre1', pre: true, relation: 'older', downloads: [
      { name: 'XLC-Launcher-Pre1-Setup.exe', url: '#', kind: '安装版' }] },
    { version: 'Beta1.0', pre: true, relation: 'older', downloads: [
      { name: 'XLC-Launcher-Beta1.0-Setup.exe', url: '#', kind: '安装版' }] }
  ];
  const SKIP_INFO = { ok: true, current: '1.1-snapshot1', latest: '1.1-snapshot2', hasUpdate: false,
    newerThanRemote: false, preRelease: true, skippedPre: true, skipPreEnabled: true, downloads: [], notes: '',
    checkedAt: Date.now() };

  const shots = [
    /* 发现新版本：完整卡片 */
    ['update-new', "gotoPage('settings'); document.querySelector('#page-settings').scrollIntoView(); " +
      "renderUpdateResult(" + JSON.stringify(UPDATE_INFO) + "); 'ok'", 1400],
    /* 已是最新版本 */
    ['update-latest', "gotoPage('settings'); renderUpdateResult(Object.assign({}, " + JSON.stringify(UPDATE_INFO) +
      ", { hasUpdate: false, latest: '1.0' })); 'ok'", 1200],
    /* 检测失败 */
    ['update-error', "gotoPage('settings'); renderUpdateResult({ ok: false, error: '获取更新源失败：HTTP 502 · ' + " +
      "'https://neo2-pan.app.workbuddy.host/index5.html' }); 'ok'", 1200],
    /* 下载中 / 下载完成 */
    ['update-downloaded', "gotoPage('settings'); renderUpdateResult(" + JSON.stringify(UPDATE_INFO) + "); " +
      "renderUpdateDownloaded({ ok: true, path: 'C:\\\\Users\\\\Administrator\\\\Downloads\\\\XLC-Launcher-1.1-Setup.exe', size: 82942361 }); 'ok'", 1200],
    /* 跳过快照版更新：新开关 + 「已跳过快照版」的检测结果 */
    ['update-skippre', "closeModal(); gotoPage('settings'); " +
      "document.querySelector('#setSkipPreUpd').checked = true; " +
      "renderUpdateResult({ ok: true, current: '1.1-snapshot1', latest: '1.1-snapshot2', hasUpdate: false, " +
      "newerThanRemote: false, preRelease: true, skippedPre: true, skipPreEnabled: true, downloads: [], notes: '', " +
      "checkedAt: Date.now() }); " +
      "document.querySelector('#setSkipPreUpd').closest('.set-card').scrollIntoView({ block: 'start' }); 'ok'", 1400],
    /* 版本回退：历史版本档案 + 快照版用户的「回到稳定版」入口 */
    ['update-histback', "closeModal(); gotoPage('settings'); " +
      "document.querySelector('#setSkipPreUpd').checked = true; " +
      "renderUpdateResult(" + JSON.stringify(SKIP_INFO) + "); " +
      "renderUpdateHistory({ ok: true, current: '1.1-snapshot1', history: " + JSON.stringify(HIST) + " }); " +
      "setTimeout(() => { const el = document.querySelector('#updHistory'); if (el) el.scrollIntoView({ block: 'center' }); }, 80); 'ok'", 1600],
    /* 主页顶部的快照版提示（正式版不会出现这一行） */
    ['home-snaptip', "closeModal(); gotoPage('home'); 'ok'", 1300],
    /* 更新公告窗口（装上新版本首次启动时自动弹出） */
    ['update-changelog', "closeModal(); gotoPage('settings'); renderChangelog({ ok: true, current: '1.0', entry: " +
      JSON.stringify(CHANGELOG_ENTRY) + ", list: [" + JSON.stringify(CHANGELOG_ENTRY) + "] }); 'ok'", 1400],
    /* 「还没有账户」引导窗（无账户时启动自动弹出，点「知道了」跳到账户页） */
    ['account-guide', "gotoPage('home'); showNoAccountGuide(); 'ok'", 1200],
    /* 点「知道了」之后落到的创建账户界面 */
    ['account-create', "closeModal(); gotoPage('account'); document.querySelector('#accName').focus(); 'ok'", 1400],
    /* 微软正版登录：普通用户看到的一键登录形态 */
    ['account-ms', "gotoPage('account'); setTimeout(() => { " +
      "document.querySelector('.acc-type[data-atype=ms]').click(); " +
      "document.querySelector('#accFormMs').scrollIntoView({ block: 'center' }); }, 300); 'ok'", 1600],
    /* 高级选项展开：自建应用 ID + 设备码备用 */
    ['account-ms-advanced', "gotoPage('account'); setTimeout(() => { " +
      "document.querySelector('.acc-type[data-atype=ms]').click(); " +
      "document.querySelector('#msClientId').closest('details').open = true; " +
      "document.querySelector('#accFormMs').scrollIntoView({ block: 'center' }); }, 300); 'ok'", 1600],
    /* 未配置应用 ID 时的提示（只有内置 ID 为空才会出现） */
    ['account-ms-needid', "gotoPage('account'); setTimeout(() => { " +
      "document.querySelector('.acc-type[data-atype=ms]').click(); " +
      "document.querySelector('#msNeedId').style.display = ''; " +
      "document.querySelector('#accFormMs').scrollIntoView({ block: 'center' }); }, 300); 'ok'", 1600],
    /* 登录中：按钮变「取消登录」+ 状态文案（放最后，因为它会改动按钮文本） */
    ['account-ms-progress', "gotoPage('account'); setTimeout(() => { " +
      "document.querySelector('.acc-type[data-atype=ms]').click(); " +
      "document.querySelector('#btnMsLogin').textContent = '取消登录'; " +
      "document.querySelector('#msStatus').textContent = '已在浏览器打开微软登录页，请登录并同意授权…'; " +
      "document.querySelector('#accFormMs').scrollIntoView({ block: 'center' }); }, 300); 'ok'", 1600]
  ];
  for (const [name, js, wait] of shots) {
    await win.webContents.executeJavaScript('(async () => { ' + js + ' })()', true);
    await sleep(wait);
    /* 软件渲染（禁 GPU）下 capturePage 可能拿到上一帧：先拍一张丢掉，再等一拍拍真的 */
    await win.webContents.capturePage();
    await sleep(220);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f);
  }
  app.exit(0);
});
