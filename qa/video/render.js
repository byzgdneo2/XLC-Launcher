/* 把 qa/video/promo.html 逐帧渲染成 JPEG 序列（再用 ffmpeg 拼成 MP4）。
 *
 * 关键坑：屏幕是横向 1920x1080。窗口物理高度一旦超过 1080，超出部分的合成不可靠
 * （实测：setContentSize 强撑到 1920 物理高后，s1~s5 能截到、s6 永远是空帧，
 *  虽然 DOM 里它明明可见 —— 屏幕外区域的表面内容没有保障）。
 * 方案：窗口只开 540x500 逻辑（force-device-scale-factor=2 → 物理 1080x1000，完全落在屏幕内），
 * 舞台保持 540x960 逻辑，每帧位移两次各截一段：
 *   A = shift(0)   → 舞台 0..500 逻辑 = 成品 0..1000 物理
 *   B = shift(460) → 舞台 460..960 逻辑 = 成品 920..1920 物理
 * ffmpeg 把 A(1000 高) 与 B 裁掉顶部 80（裁出成品 1000..1920 那段，920 高）垂直拼接 = 1080x1920。
 *
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS ./node_modules/electron/dist/electron.exe qa/video/render.js
 *      加 LMC_VID_PROBE=1 只出每个场景的定格图（检查排版用） */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('in-process-gpu');
app.commandLine.appendSwitch('force-device-scale-factor', '2');

const FPS = 15;
const TOTAL = 27.0;
const SHIFT = 460;
const PROBE = process.env.LMC_VID_PROBE === '1';
const DIR = path.join(__dirname, 'frames');
const PAGE = path.join(__dirname, 'promo.html');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  if (!PROBE) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (_) {} }
  fs.mkdirSync(path.join(DIR, 'a'), { recursive: true });
  fs.mkdirSync(path.join(DIR, 'b'), { recursive: true });

  const w = new BrowserWindow({
    width: 540, height: 500, useContentSize: true, show: false, frame: false,
    webPreferences: { sandbox: false, nodeIntegration: false, contextIsolation: true, devTools: false }
  });
  try {
    await w.loadFile(PAGE);
  } catch (e) {
    console.log('[VID] 加载页面失败: ' + ((e && e.message) || e));
    app.exit(1);
    return;
  }
  await sleep(600);
  const wc = w.webContents;
  const js = (code) => wc.executeJavaScript(code, true);
  const raf = () => js('new Promise(function(r){requestAnimationFrame(function(){requestAnimationFrame(r);});})');
  const seek = async (t) => { await js('window.__seek(' + t.toFixed(4) + ')'); await raf(); };
  const shift = async (y) => { await js('window.__shift(' + y + ')'); await raf(); await sleep(40); };
  const grab = async () => (await wc.capturePage()).toJPEG(94);

  await seek(0);
  await shift(0);
  await grab();          /* 热身：首帧合成经常没提交完，丢掉 */

  const shoot = async (t, idx) => {   /* 一帧 = A 段 + B 段 */
    await seek(t);
    await shift(0);
    const a = await grab();
    fs.writeFileSync(path.join(DIR, 'a', 'f' + String(idx).padStart(4, '0') + '.jpg'), a);
    await shift(SHIFT);
    const b = await grab();
    fs.writeFileSync(path.join(DIR, 'b', 'f' + String(idx).padStart(4, '0') + '.jpg'), b);
  };

  console.log('[VID] 逻辑视口: ' + await js('window.innerWidth + "x" + window.innerHeight') +
    '（×2 缩放 = 1080x1000 物理）');

  if (PROBE) {
    const shots = [['s1', 2.6], ['s2', 7.0], ['s3', 12.2], ['s4', 17.2], ['s5', 22.2], ['s6', 26.2]];
    for (const [name, t] of shots) {
      await shoot(t, 0);
      fs.renameSync(path.join(DIR, 'a', 'f0000.jpg'), path.join(DIR, 'check-' + name + '-a.jpg'));
      fs.renameSync(path.join(DIR, 'b', 'f0000.jpg'), path.join(DIR, 'check-' + name + '-b.jpg'));
      console.log('[VID] 检查图 ' + name + ' (a/b)');
    }
    console.log('[VID] PROBE 完成');
    app.exit(0);
    return;
  }

  const total = Math.round(FPS * TOTAL);
  const t0 = Date.now();
  for (let i = 0; i < total; i++) {
    await shoot(i / FPS, i + 1);
    if (i % 45 === 0 || i === total - 1) {
      console.log('[VID] 第 ' + (i + 1) + '/' + total + ' 帧 · 已用 ' + ((Date.now() - t0) / 1000).toFixed(1) + 's');
    }
  }
  console.log('[VID] 全部 ' + total + ' 帧完成，用时 ' + ((Date.now() - t0) / 1000).toFixed(1) + 's');
  app.exit(0);
});
