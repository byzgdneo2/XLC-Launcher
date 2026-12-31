/* 一次性探针：把 docs/plugin-guide.html 渲染出来截两张图，用于人工检查排版与插图。
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS ./node_modules/electron/dist/electron.exe qa/probe-guide-shot.js
 * 产出：qa/out/guide-top.png（顶部）、qa/out/guide-mid.png（中部）、qa/out/guide-bot.png（底部）
 *
 * 注意：这个环境里 sandbox:true 的渲染进程加载任何页面都会 ERR_FAILED(-2)，所以这里 sandbox:false
 * （与启动器其它窗口一致，见 main.js 顶部那段实测记录）。 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

/* 这三件套必须一起上：只禁 GPU 时 GPU 进程会反复崩到 FATAL（与 main.js 里的软件渲染组合一致） */
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('in-process-gpu');

const OUT = path.join(__dirname, 'out');
const PAGE = path.join(__dirname, '..', 'docs', 'plugin-guide.html');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const w = new BrowserWindow({
    width: 1000, height: 1500, show: false,
    webPreferences: { sandbox: false, nodeIntegration: false, contextIsolation: true }
  });
  try {
    await w.loadFile(PAGE);
  } catch (e) {
    console.log('[SHOT] loadFile 失败: ' + ((e && e.message) || e));
    app.exit(1);
    return;
  }
  await sleep(700);
  const h = await w.webContents.executeJavaScript('document.documentElement.scrollHeight', true);
  console.log('[SHOT] 页面总高 = ' + h);

  const shot = async (name, top) => {
    await w.webContents.executeJavaScript('window.scrollTo(0, ' + top + ')', true);
    await sleep(450);
    const img = await w.webContents.capturePage();
    const f = path.join(OUT, name);
    fs.writeFileSync(f, img.toPNG());
    console.log('[SHOT] ' + f + ' (' + img.getSize().width + 'x' + img.getSize().height + ')');
  };
  await shot('guide-top.png', 0);
  await shot('guide-mid.png', Math.round(h / 2) - 700);
  await shot('guide-bot.png', h);
  console.log('[SHOT] done');
  app.exit(0);
});
