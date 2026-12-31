/* 插件页面（page.html）视觉截图（供人工查验视觉效果）
 * 运行：node qa/shot-plugin-page.js   → qa/out/plugin-page-*.png
 * 说明：不启动真实主进程；stub 掉 plugin:list，把示例插件（docs/examples/hello-xlc）
 *       伪装成一个「带侧栏页面的已启用社区插件」。webview 由渲染层建，加载的是
 *       磁盘上的真实 page.html（stub 场景没有主进程闸门，仅供看版面，不验安全）。 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');
const EX = path.join(ROOT, 'docs', 'examples', 'hello-xlc');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

const { pathToFileURL } = require('url');
const THIRD = [{
  id: 'hello-xlc', name: '示例插件', version: '1.3.0', author: 'XLC 示例',
  description: '设置页 + 侧栏页面示例', entry: 'panel.html', pageTitle: '示例页面',
  permissions: ['notify', 'storage', 'launcher'], granted: ['notify', 'storage', 'launcher'],
  hasPanel: true, hasPage: true,
  pageUrl: pathToFileURL(path.join(EX, 'page.html')).href,
  pageIconUrl: pathToFileURL(path.join(EX, 'Images', 'Logo.png')).href,
  iconUrl: '', builtin: false
}];

const stub = {
  'plugin:list': () => ({ ok: true, plugins: { 'hello-xlc': true }, third: THIRD,
    preloadUrl: pathToFileURL(path.join(ROOT, 'plugin-preload.js')).href }),
  'config:get': () => ({
    username: 'QA', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\PCL\\.minecraft',
    appVersion: '1.2', updateUrl: '', autoCheckUpdate: true, seenVersion: '1.2',
  }),
  'account:list': () => ({ ok: true, active: 'QA', accounts: [{ name: 'QA', type: 'offline', model: 'classic' }] }),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, versions: [], broken: [] }),
  'java:detect': () => ({ ok: true, javas: [], major: 0 }),
  'manifest:get': () => ({ ok: true, versions: [] }),
  'friends:get': () => ({ ok: true, code: 'ABCD-EFGH-JKLM', friends: [] }),
  'friends:presence': () => ({ ok: true, online: [] }),
  'friends:signal-poll': () => ({ ok: true, items: [] }),
  'mp:status': () => ({ ok: true, installed: false }),
  'update:check': () => ({ ok: true, current: '1.2', latest: '1.2', hasUpdate: false }),
  'update:cached': () => ({ ok: true, current: '1.2', latest: '1.2', hasUpdate: false }),
  'update:changelog': () => ({ ok: true, current: '1.2', entry: { version: '1.2', groups: [], items: [] }, list: [], unseen: false })
};

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const ch of Object.keys(stub)) {
    try { ipcMain.removeHandler(ch); } catch (_) {}
    const fn = stub[ch];
    ipcMain.handle(ch, () => fn());
  }
  const win = new BrowserWindow({
    show: false, width: 1280, height: 860, backgroundColor: '#0b0d11',
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false, webviewTag: true,
      offscreen: true, backgroundThrottling: false
    }
  });
  win.setMenuBarVisibility(false);
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 60; i++) {
    const ready = await win.webContents.executeJavaScript(
      "({boot: !!document.getElementById('bootMask'), hero: !!document.querySelector('#page-home .hero')})", true);
    if (ready && !ready.boot && ready.hero) break;
    await sleep(250);
  }
  /* 等启动时的 renderPlugins(true) 装好侧栏入口 */
  let hasBtn = false;
  for (let i = 0; i < 40; i++) {
    hasBtn = await win.webContents.executeJavaScript(
      '!!document.querySelector(\'#railNav .rail-btn[data-page="plugin-hello-xlc"]\')', true);
    if (hasBtn) break;
    await sleep(250);
  }
  console.log('侧栏入口：' + (hasBtn ? '出现' : '没出现（截图会缺）'));
  const shoot = async (name) => {
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f, fs.statSync(f).size);
  };
  /* 主页（侧栏带插件入口） */
  await sleep(800);
  await shoot('plugin-page-rail');
  /* 点入口 → 插件页面（webview 加载真实 page.html；离线 stub 下桥不可用，页面会显示兜底文案） */
  await win.webContents.executeJavaScript(
    'document.querySelector(\'#railNav .rail-btn[data-page="plugin-hello-xlc"]\').click(); 1', true);
  await sleep(2600);
  await shoot('plugin-page-view');
  app.exit(0);
});
