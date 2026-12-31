/* 宣传片逐帧渲染：Electron 打开 promo.html，__seek(t) 定帧 → capturePage → 直接喂 ffmpeg
 * 用法（在 D:/LMC启动器 下）：
 *   node qa/promo2/render.js --out qa/out/promo2-video.mp4
 *   node qa/promo2/render.js --stills 1.2,2.6,5.5 --dir qa/out/stills
 *
 * 踩坑记录：
 *  1) 窗口放到屏幕外（x:-4000）会被 Windows 判定为遮挡，合成器直接跳帧，抓到的永远是旧帧；
 *  2) 纯离屏（webPreferences.offscreen）+ paint 事件同样滞后，抓几次都是上一状态；
 *  3) 现方案：真实可见窗口 + 两帧 rAF + 60ms 等待 + 首帧预热丢弃，实测每帧都拿到当前状态。
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const W = 1920, H = 1080, FPS = 30, DUR = 40.32;
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.resolve(ROOT, opt('out', 'qa/out/promo2-video.mp4'));
const STILLS = opt('stills', '');
const DIR = path.resolve(ROOT, opt('dir', 'qa/out/stills'));

app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.disableHardwareAcceleration();

let win;

function frameTimes() {
  if (STILLS) return STILLS.split(',').map(Number);
  const n = Math.round(DUR * FPS);
  return Array.from({ length: n }, (_, i) => i / FPS);
}

async function seek(t) {
  await win.webContents.executeJavaScript(
    `window.__seek(${t});new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))`
  );
  await new Promise(r => setTimeout(r, 60));
}

async function grab() {
  const img = await win.webContents.capturePage();
  if (img.isEmpty() || img.getSize().width !== W) {
    throw new Error('capture 尺寸异常 ' + JSON.stringify(img.getSize()));
  }
  return img;
}

app.whenReady().then(async () => {
  win = new BrowserWindow({
    width: W, height: H, useContentSize: true, frame: false, show: true,
    x: 0, y: 0, backgroundColor: '#000000', skipTaskbar: true, focusable: false,
    webPreferences: { backgroundThrottling: false, nodeIntegration: false, contextIsolation: true }
  });
  win.setMenuBarVisibility(false);

  await win.loadFile(path.join(__dirname, 'promo.html'));
  const info = await win.webContents.executeJavaScript('window.__ready');
  console.log('[promo] ready', JSON.stringify(info));

  /* 预热：首帧永远是加载时的旧画面，丢掉 */
  await seek(0.02);
  await grab();

  const times = frameTimes();

  if (STILLS) {
    fs.mkdirSync(DIR, { recursive: true });
    for (const t of times) {
      await seek(t);
      const img = await grab();
      const p = path.join(DIR, `still-${t.toFixed(2)}.png`);
      fs.writeFileSync(p, img.toPNG());
      console.log('[still]', p);
    }
    app.quit();
    return;
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const ff = spawn('ffmpeg', [
    '-y', '-v', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-',
    '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17',
    '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level', '4.1',
    '-movflags', '+faststart', OUT
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  ff.on('close', c => console.log('[ffmpeg] exit', c));

  for (let i = 0; i < times.length; i++) {
    await seek(times[i]);
    const img = await grab();
    const buf = img.toBitmap();
    if (buf.length !== W * H * 4) {
      console.error('bitmap 尺寸异常', buf.length, '期望', W * H * 4);
      process.exit(3);
    }
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if (i % 120 === 0) console.log(`[frame] ${i}/${times.length}  t=${times[i].toFixed(2)}s`);
  }
  ff.stdin.end();
  ff.on('close', () => { console.log('[done]', OUT); app.quit(); });
});

app.on('window-all-closed', () => {});
