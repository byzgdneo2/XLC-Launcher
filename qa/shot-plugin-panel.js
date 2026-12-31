/* 示例插件面板截图（供人工查验视觉效果）
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS ./node_modules/.bin/electron qa/shot-plugin-panel.js
 *       → qa/out/plugin-panel-dark.png / plugin-panel-light.png
 * 说明：不启动真实主进程，用 qa/panel-stub-preload.js 给面板喂一份假桥（数据形状与文档一致）。
 * 用途：改了 docs/examples/hello-xlc 的 panel.html / css 之后，对着图看有没有挤坏 ——
 *       这个面板是发给网友当模板的，版面坏了比启动器自己坏还丢人。 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: false, width: 960, height: 760,
    webPreferences: {
      preload: path.join(__dirname, 'panel-stub-preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: true
    }
  });
  win.webContents.on('console-message', (...args) => {
    const d = (typeof args[1] === 'number') ? { level: args[1], message: args[2] } : (args[0] || {});
    if (d.level >= 2) console.log('[PAGE]', String(d.message || '').slice(0, 300));
  });
  await win.loadFile(path.join(ROOT, 'docs', 'examples', 'hello-xlc', 'panel.html'));
  await sleep(1400);   /* boot() 里三次 await，等它填完表单 */

  const shot = async (name) => {
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f, fs.statSync(f).size);
  };

  await shot('plugin-panel-dark');
  /* 浅色主题：面板靠 info().theme 判断，这里直接切 body 的类模拟 */
  await win.webContents.executeJavaScript("document.body.classList.add('light'); 1", true);
  await sleep(400);
  await shot('plugin-panel-light');
  app.exit(0);
});
