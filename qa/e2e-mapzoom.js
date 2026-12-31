/* 用 electron 加载真实页面，注入假地图，模拟滚轮/按钮，验证 setupMapZoom */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const ROOT = path.join(__dirname, '..');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('disable-software-rasterizer');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false, width: 1200, height: 820,
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false
    }
  });
  try {
    await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  } catch (e) { console.error('load fail', e.message); app.exit(1); }

  let res;
  try {
    res = await win.webContents.executeJavaScript(`(async () => {
      const out = { steps: [] };
      if (typeof setupMapZoom !== 'function') return { error: 'setupMapZoom 未在全局作用域（可能被 IIFE 包裹）' };
      const box = document.createElement('div');
      box.className = 'map-box';
      box.style.cssText = 'width:600px;height:400px';
      document.body.appendChild(box);
      const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
      const cx = cv.getContext('2d'); cx.fillStyle = '#3b82f6'; cx.fillRect(0, 0, 64, 64);
      const img = document.createElement('img'); img.src = cv.toDataURL(); box.appendChild(img);
      await new Promise(r => (img.complete ? r() : img.onload = r));
      const w0 = img.offsetWidth, h0 = img.offsetHeight;
      setupMapZoom(box, img);
      const view = box.querySelector('.map-view');
      out.hasView = !!view;
      out.tools = box.querySelectorAll('.map-tools button').length;
      out.baseSize = w0 + 'x' + h0;
      out.tag0 = box.querySelector('.map-zoom-tag').textContent;

      const read = () => {
        const m = /scale\\(([\\d.]+)\\)/.exec(img.style.transform || '');
        return m ? parseFloat(m[1]) : 1;
      };
      const fire = (dy, extra) => {
        const r = img.getBoundingClientRect();
        const ev = new WheelEvent('wheel', Object.assign({
          clientX: r.left + 10, clientY: r.top + 10, deltaY: dy, bubbles: true, cancelable: true
        }, extra || {}));
        view.dispatchEvent(ev);
        return ev.defaultPrevented;
      };

      out.s0 = read();
      out.prev0 = fire(-120); out.s1 = read();          // 滚轮上 → 放大
      fire(-120); fire(-120);
      out.s3 = read();
      out.tagAfter = box.querySelector('.map-zoom-tag').textContent;
      out.zoomedClass = view.classList.contains('zoomed');
      out.transformSample = img.style.transform;

      fire(120); out.s4 = read();                        // 滚轮下 → 缩小
      // 一路缩小回 1x 应自动归位
      for (let i = 0; i < 12; i++) fire(120);
      out.sBack = read();
      out.txBack = img.style.transform;

      // 按钮：放大 → 复位
      box.querySelector('.map-tools button').click();
      out.sBtn = read();
      box.querySelectorAll('.map-tools button')[2].click();
      out.sReset = read();
      out.resetTransform = img.style.transform;

      // 上限 12x
      for (let i = 0; i < 30; i++) fire(-120);
      out.sMax = read();

      // 拖拽平移（放大状态下）
      const r2 = img.getBoundingClientRect();
      const before = img.style.transform;
      view.dispatchEvent(new PointerEvent('pointerdown', { clientX: r2.left + 40, clientY: r2.top + 40, button: 0, pointerId: 7, bubbles: true }));
      view.dispatchEvent(new PointerEvent('pointermove', { clientX: r2.left + 80, clientY: r2.top + 70, pointerId: 7, bubbles: true }));
      view.dispatchEvent(new PointerEvent('pointerup', { clientX: r2.left + 80, clientY: r2.top + 70, pointerId: 7, bubbles: true }));
      out.dragChanged = img.style.transform !== before;
      out.dragTransform = img.style.transform;
      return out;
    })()`);
  } catch (e) {
    console.error('executeJavaScript 失败:', e.message);
    app.exit(1);
  }

  const R = [];
  const ok = (c, msg, extra) => R.push((c ? 'PASS ' : 'FAIL ') + msg + (extra ? '  [' + extra + ']' : ''));
  if (res.error) {
    ok(false, 'setupMapZoom 可访问', res.error);
  } else {
    ok(res.hasView, 'T1 地图被 .map-view 包裹');
    ok(res.tools === 3, 'T2 三个工具按钮（+ − ⟲）', 'n=' + res.tools);
    ok(res.tag0 === '100%', 'T3 初始缩放标签 100%', res.tag0);
    ok(res.s0 === 1, 'T4 初始 scale=1');
    ok(res.prev0 === true, 'T5 滚轮事件被 preventDefault（不滚动页面）');
    ok(res.s1 > 1.01, 'T6 滚轮上 → 放大', 'scale=' + res.s1.toFixed(3));
    ok(res.s3 > res.s1, 'T7 连续滚轮持续放大', res.s1.toFixed(2) + ' → ' + res.s3.toFixed(2));
    ok(res.zoomedClass, 'T8 放大后加 .zoomed（光标变抓取）');
    ok(res.s4 < res.s3, 'T9 滚轮下 → 缩小', res.s3.toFixed(2) + ' → ' + res.s4.toFixed(2));
    ok(res.sBack === 1 && /translate\(0px, ?0px\)/.test(res.txBack || ''), 'T10 缩回 1x 自动归位', res.txBack);
    ok(res.sBtn > 1, 'T11 + 按钮放大', 'scale=' + res.sBtn.toFixed(2));
    ok(res.sReset === 1, 'T12 ⟲ 复位', res.resetTransform);
    ok(Math.abs(res.sMax - 12) < 0.01, 'T13 缩放上限 12x', 'scale=' + res.sMax.toFixed(2));
    ok(res.dragChanged, 'T14 拖拽平移改变 transform', res.dragTransform);
  }
  R.forEach(l => console.log(l));
  console.log('---- ' + R.filter(l => l.startsWith('PASS')).length + '/' + R.length + ' PASS');
  app.exit(R.some(l => l.startsWith('FAIL')) ? 1 : 0);
});
