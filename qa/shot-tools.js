/* 截图工具箱页面（供人工查验视觉效果） */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('disable-software-rasterizer');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: true, width: 1220, height: 780,
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await win.webContents.executeJavaScript(`gotoPage('tools'); 'ok'`);
  /* 等 favicon 尽量加载完 */
  await new Promise(r => setTimeout(r, 9000));
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(__dirname, 'out', 'tools-page.png'), img.toPNG());
  console.log('SAVED', path.join(__dirname, 'out', 'tools-page.png'));
  app.exit(0);
});
