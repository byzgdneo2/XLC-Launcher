/* 探针：定位「手柄操作时隐藏鼠标指针」为何不生效（诊断用，不进回归）
 * 运行：node qa/probe-hidemouse.js */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const out = {};

const pad = {
  id: 'QA Fake Gamepad', index: 0, connected: true, mapping: 'standard', timestamp: 0,
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
  axes: [0, 0, 0, 0],
  vibrationActuator: { playEffect: () => {} }
};
Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] });
const setAxes = (x, y) => { pad.axes[0] = x; pad.axes[1] = y; };
const GPV = (typeof GP !== 'undefined') ? GP : null;

for (let i = 0; i < 8; i++) {
  const m = document.querySelector('#modalMask');
  if (m && m.style.display !== 'none') { closeModal(); await sleep(400); }
  else await sleep(250);
}

gotoPage('plugins');
openPlugin('gamepad');
await gpSync();
await sleep(700);

out.hasGP = !!GPV;
out.cfgHideMouse = GPV ? String(GPV.cfg.hideMouse) : 'noGP';
out.cfgRaw = GPV ? JSON.stringify(GPV.cfg) : '';
out.fnHide = typeof gpMouseHide;
out.fnAny = typeof gpAnyInput;
out.tickRunning = GPV ? GPV.running : 'n/a';
out.padSeen = GPV ? !!GPV.pad : 'n/a';
out.anyIdle = (typeof gpAnyInput === 'function') ? gpAnyInput(pad.buttons, pad.axes) : 'n/a';
setAxes(0.95, 0);
out.anyTilt = (typeof gpAnyInput === 'function') ? gpAnyInput(pad.buttons, pad.axes) : 'n/a';
out.stateBefore = GPV ? String(GPV.hideMouse) : '';
out.clsBefore = document.documentElement.classList.contains('gp-nocursor');

/* 直接调一次，看 class 加不加得上 */
try { gpMouseHide(true); } catch (e) { out.directErr = String(e && e.message); }
out.clsDirect = document.documentElement.classList.contains('gp-nocursor');
out.stateDirect = GPV ? String(GPV.hideMouse) : '';
out.htmlClass = document.documentElement.className;

/* 让轮询跑几帧：手柄仍在推摇杆，看它会不会把状态改回去 */
await sleep(400);
out.clsTicks = document.documentElement.classList.contains('gp-nocursor');
out.stateTicks = GPV ? String(GPV.hideMouse) : '';
out.htmlClassTicks = document.documentElement.className;

setAxes(0, 0);
await sleep(300);
out.clsCentered = document.documentElement.classList.contains('gp-nocursor');

/* 合成 mousemove（带 __gp）经过 window 会不会被误判 */
const fake = new MouseEvent('mousemove', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 });
fake.__gp = 1;
document.body.dispatchEvent(fake);
await sleep(200);
out.clsAfterSynth = document.documentElement.classList.contains('gp-nocursor');

return { ok: true, lines: Object.keys(out).map(k => k + ' = ' + out[k]), summary: 'probe done' };
