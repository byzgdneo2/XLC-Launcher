/* 探针：竖屏 1080x1920 到底能不能从这个环境里渲染出来。
 * 屏幕是横向 1920x1080，普通窗口的物理高度受屏幕限制（实测被裁到 1528）。
 * 这里依次试三条路，看哪条能真正拿到 960 逻辑 / 1920 物理的内容高度。 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('in-process-gpu');
app.commandLine.appendSwitch('force-device-scale-factor', '2');

const OUT = path.join(__dirname, 'frames');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const PAGE = 'data:text/html,' + encodeURIComponent(
  '<body style="margin:0;background:#123"><div style="height:960px;width:540px;' +
  'background:linear-gradient(#38bdf8,#0a0e13)"></div></body>');

async function wayA() {
  const w = new BrowserWindow({
    width: 540, height: 960, useContentSize: true, show: false, frame: false,
    webPreferences: { sandbox: false, contextIsolation: true }
  });
  await w.loadURL(PAGE);
  await sleep(400);
  w.setContentSize(540, 960);
  await sleep(400);
  const cs = w.getContentSize();
  const img = await w.webContents.capturePage();
  console.log('[PROBE-A] 普通窗口: 请求 540x960 → getContentSize=' + cs.join('x') +
    ' · 截图=' + img.getSize().width + 'x' + img.getSize().height);
  w.destroy();
}

async function wayB() {
  const w = new BrowserWindow({
    width: 540, height: 960, useContentSize: true, show: false, frame: false,
    webPreferences: { sandbox: false, contextIsolation: true, offscreen: true }
  });
  let got = null;
  w.webContents.on('paint', (e, dirty, image) => {
    const s = image.getSize();
    if (!got) { got = s.width + 'x' + s.height; }
  });
  try { w.webContents.setFrameRate(15); } catch (_) {}
  await w.loadURL(PAGE);
  await sleep(1200);
  await w.webContents.executeJavaScript('document.body.style.background="#123"', true);
  await sleep(600);
  let cap = { w: 0, h: 0 };
  try { const im = await w.webContents.capturePage(); cap = im.getSize(); } catch (e) { cap = { w: -1, h: -1 }; }
  console.log('[PROBE-B] 离屏窗口: getContentSize=' + w.getContentSize().join('x') +
    ' · paint 位图=' + (got || '没收到') + ' · capturePage=' + cap.w + 'x' + cap.h);
  w.destroy();
}

async function wayC() {
  const w = new BrowserWindow({
    width: 540, height: 960, useContentSize: true, show: false, frame: false,
    webPreferences: { sandbox: false, contextIsolation: true }
  });
  await w.loadURL(PAGE);
  await sleep(400);
  w.setBounds({ x: -3000, y: -3000, width: 540, height: 960 });
  await sleep(500);
  const b = w.getBounds();
  const img = await w.webContents.capturePage();
  console.log('[PROBE-C] 移到屏幕外: bounds=' + b.width + 'x' + b.height +
    ' · 截图=' + img.getSize().width + 'x' + img.getSize().height);
  // 再试用 zoomFactor 在有限高度里塞下完整内容
  w.setBounds({ x: 0, y: 0, width: 540, height: 960 });
  w.webContents.setZoomFactor(0.5);
  await sleep(600);
  const img2 = await w.webContents.capturePage();
  console.log('[PROBE-C2] zoomFactor=0.5 后截图=' + img2.getSize().width + 'x' + img2.getSize().height);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'probe-c2.png'), img2.toPNG());
  w.destroy();
}

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  try { await wayA(); } catch (e) { console.log('[PROBE-A] 失败: ' + e.message); }
  try { await wayB(); } catch (e) { console.log('[PROBE-B] 失败: ' + e.message); }
  try { await wayC(); } catch (e) { console.log('[PROBE-C] 失败: ' + e.message); }
  app.exit(0);
});
