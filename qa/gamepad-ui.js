/* 手柄控制插件 UI 测试（由 main.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-gamepad.js
 *
 * 做法：把 navigator.getGamepads 换成「假手柄」，用真实的按键 / 摇杆输入去驱动插件逻辑，
 *       断言完全落在 DOM 与插件内部状态上 —— 测的是真链路，不是打桩。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const vis = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; };
const out = {};

/* ---------------- 假手柄 ---------------- */
const pad = {
  id: 'QA Fake Gamepad (STANDARD GAMEPAD Vendor: 045e Product: 02fd)',
  index: 0, connected: true, mapping: 'standard', timestamp: 0,
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
  axes: [0, 0, 0, 0],
  vibrationActuator: { playEffect: () => {} }
};
let padPresent = true;
Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => (padPresent ? [pad] : []) });
const setBtn = (i, on) => { pad.buttons[i] = { pressed: !!on, touched: !!on, value: on ? 1 : 0 }; };
const setAxes = (x, y) => { pad.axes[0] = x; pad.axes[1] = y; };
/* 右摇杆：上下 = 鼠标滚轮 */
const setAxesR = (x, y) => { pad.axes[2] = x; pad.axes[3] = y; };
/* 按一下：按下要跨过至少两帧（轮询 33ms）才能被边沿检测到 */
const press = async (i, hold) => { setBtn(i, true); await sleep(hold || 100); setBtn(i, false); await sleep(140); };
const tilt = async (x, y, ms) => { setAxes(x, y); await sleep(ms || 280); setAxes(0, 0); await sleep(150); };
const tiltR = async (x, y, ms) => { setAxesR(x, y); await sleep(ms || 280); setAxesR(0, 0); await sleep(150); };
const GPV = (typeof GP !== 'undefined') ? GP : null;

/* ---------------- 0. 清掉启动引导弹窗 ---------------- */
/* 隔离数据目录 = 首次启动：会依次弹「更新公告 → 无账户引导」，先把它们关掉再测界面 */
for (let i = 0; i < 8; i++) {
  const mask = document.querySelector('#modalMask');
  if (mask && mask.style.display !== 'none') { closeModal(); await sleep(450); }
  else await sleep(300);
}
out.modalCleared = document.querySelector('#modalMask').style.display === 'none';

/* ---------------- 1. 插件卡片 ---------------- */
gotoPage('plugins');
await sleep(700);
const cards = Array.prototype.slice.call(document.querySelectorAll('#pluginsList .plg-card'));
out.cardCount = cards.length;
const gpCard = cards.find(c => /手柄控制/.test(c.textContent));
out.hasCard = !!gpCard;
out.cardTag = gpCard ? (gpCard.querySelector('.plg-tag') || {}).textContent : '';
out.cardIcon = gpCard ? gpCard.querySelector('use').getAttribute('href') : '';
out.cardOn = gpCard ? !gpCard.classList.contains('off') : false;
out.openBtnEnabled = gpCard ? !gpCard.querySelector('[data-open]').disabled : false;

/* ---------------- 2. 面板 + 手柄识别 ---------------- */
openPlugin('gamepad');
out.paneVisible = vis('#plgGamepad');
out.homeHidden = !vis('#plgHome');
await gpSync();                       /* 同步插件状态 / 设置并启动轮询 */
await sleep(500);
out.running = !!(GPV && GPV.running);
out.padSeen = !!(GPV && GPV.pad);
out.connText = (document.querySelector('#gpConnTx') || {}).textContent || '';
out.dotOn = document.querySelector('#gpDot').classList.contains('on');
out.mapRows = document.querySelectorAll('#gpMap .gp-map-row').length;
out.keyCells = document.querySelectorAll('#gpKeys [data-gp]').length;
out.metaText = (document.querySelector('#gpMeta') || {}).textContent || '';

/* ---------------- 3. 实时输入可视化（用未映射的 LT，避免误触发动作） ---------------- */
setBtn(6, true);
await sleep(180);
out.keyLit = document.querySelector('#gpKeys [data-gp="6"]').classList.contains('on');
setBtn(6, false);
await sleep(180);
out.keyUnlit = !document.querySelector('#gpKeys [data-gp="6"]').classList.contains('on');
setAxes(0.9, 0);
await sleep(180);
out.stickLeft = document.querySelector('#gpStickDot').style.left;
setAxes(0, 0);
await sleep(150);

/* ---------------- 3b. 先切到焦点模式 ----------------
 * 光标模式（默认开启）会把摇杆语义改成「推指针」，下面的焦点导航用例必须在焦点模式下跑。
 * 这里点面板开关切换（等价于按 R3），顺便验证开关初始为「开」。 */
const curSwEl = document.querySelector('#gpCursorSw');
out.cursorSwDefaultOn = !!(curSwEl && curSwEl.checked);
if (curSwEl && curSwEl.checked) { curSwEl.click(); await sleep(500); }
out.inFocusMode = !(GPV && GPV.curs.on);

/* ---------------- 4. 焦点导航（下载页控件多、布局典型） ---------------- */
closePlugin();
gotoPage('download');
await sleep(600);
gpResetFocus();
const f0 = GPV && GPV.cur;
out.focus0 = f0 ? (f0.id || f0.className) : '';
out.focusInPage = !!(f0 && document.querySelector('.page.active').contains(f0));
await press(14);                      /* 十字键 ↓ */
const f1 = GPV && GPV.cur;
out.movedDown = !!f1 && f1 !== f0;
out.focus1 = f1 ? (f1.id || f1.className) : '';
await press(13);                      /* ↑ */
out.movedUp = !!(GPV && GPV.cur) && GPV.cur !== f1;
out.focusRing = document.querySelectorAll('.gp-focus').length;

/* ---------------- 5. 摇杆导航 + 死区 ---------------- */
gpResetFocus();
const g0 = GPV && GPV.cur;
await tilt(0.10, 0, 300);             /* 幅度小于死区 0.28 → 不应移动 */
out.deadzoneHeld = !!(GPV && GPV.cur === g0);
await tilt(0, 0.95, 320);             /* 推到底 → 应移动 */
out.stickNav = !!(GPV && GPV.cur && GPV.cur !== g0);

/* ---------------- 6. A 确认 ---------------- */
const tabs = document.querySelectorAll('#dlTabs .tab');
/* FEATURE_OFF 下架时部分 tab 置灰点不动（此前固定取 tabs[1]=快照版）——改取第一个可用且非当前选中的 tab */
const tab2 = [...tabs].find(t => !t.classList.contains('tab-off') && !t.classList.contains('active')) || tabs[1];
gpSetFocus(tab2, true);
await press(0);                       /* A */
await sleep(350);
out.confirmClicked = tab2.classList.contains('active');

/* ---------------- 7. B 返回：可关闭的弹窗 ---------------- */
document.querySelector('#modalBox').innerHTML = '<div class="cl-head">QA 测试弹窗</div>';
openModal(true);
await sleep(300);
await press(1);                       /* B */
await sleep(500);
out.backClosed = document.querySelector('#modalMask').style.display === 'none';

/* ---------------- 8. B 返回：不允许关闭的弹窗只抖动 ---------------- */
openModal(false);
await sleep(300);
/* 按下后立刻检查：抖动的 class 400ms 后会被移除，等太久就看不到证据了 */
setBtn(1, true);
await sleep(130);
out.backHeld = document.querySelector('#modalMask').style.display !== 'none';
out.backNudged = document.querySelector('#modalBox').classList.contains('nudge');
setBtn(1, false);
await sleep(160);
closeModal();
await sleep(450);
out.modalCleared2 = document.querySelector('#modalMask').style.display === 'none';

/* ---------------- 9. LB / RB 切页 ---------------- */
gotoPage('download');
await sleep(450);
await press(5);                       /* RB → 下一页 */
await sleep(500);
out.pageAfterRB = document.querySelector('.page.active').id;
await press(4);                       /* LB → 上一页 */
await sleep(500);
out.pageBackLB = document.querySelector('.page.active').id;

/* ---------------- 10. X 刷新 ---------------- */
gotoPage('plugins');
await sleep(500);
Array.prototype.slice.call(document.querySelectorAll('#toasts .toast')).forEach(t => t.remove());
await press(2);                       /* X */
await sleep(600);
out.refreshToast = Array.prototype.slice.call(document.querySelectorAll('#toasts .toast')).map(t => t.textContent).join('|');

/* ---------------- 11. Y 开关手柄面板 ---------------- */
await press(3);
await sleep(600);
out.yOpen = vis('#plgGamepad');
await press(3);
await sleep(600);
out.yClose = !vis('#plgGamepad');

/* ---------------- 12. 设置项写入配置（持久化） ---------------- */
openPlugin('gamepad');
await sleep(500);
const dead = document.querySelector('#gpDead');
dead.value = '0.42';
dead.dispatchEvent(new Event('input', { bubbles: true }));
dead.dispatchEvent(new Event('change', { bubbles: true }));
await sleep(600);
out.deadLabel = document.querySelector('#gpDeadVal').textContent;
const cfg = await window.lmc.getConfig();
out.cfgDead = cfg.gamepad ? cfg.gamepad.deadzone : null;
const sp = document.querySelector('#gpSpeed');
sp.value = 'fast';
sp.dispatchEvent(new Event('change', { bubbles: true }));
await sleep(500);
const cfg2 = await window.lmc.getConfig();
out.cfgSpeed = cfg2.gamepad ? cfg2.gamepad.speed : null;
out.speedApplied = !!(GPV && GPV.cfg.speed === 'fast');

/* ---------------- 13. 开关 / 插件停用 ---------------- */
const en = document.querySelector('#gpEnable');
en.checked = false;
en.dispatchEvent(new Event('change', { bubbles: true }));
await sleep(400);
out.offRunning = !!(GPV && GPV.running === false);
out.focusCleared = !(GPV && GPV.cur);
en.checked = true;
en.dispatchEvent(new Event('change', { bubbles: true }));
await sleep(400);
out.onRunning = !!(GPV && GPV.running === true);

closePlugin();
await sleep(400);
document.querySelector('#pluginsList .plg-sw[data-sw="gamepad"]').click();
await sleep(800);
const pl1 = await window.lmc.pluginList();
out.pluginOff = pl1.plugins.gamepad === false;
out.pluginOffStops = !!(GPV && GPV.running === false);
document.querySelector('#pluginsList .plg-sw[data-sw="gamepad"]').click();
await sleep(800);
const pl2 = await window.lmc.pluginList();
out.pluginOn = pl2.plugins.gamepad === true;
out.pluginOnRuns = !!(GPV && GPV.running === true);

/* ---------------- 14. 鼠标接手 ---------------- */
gotoPage('home');
await sleep(500);
gpResetFocus();
const hadFocus = !!(GPV && GPV.cur);
window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
await sleep(250);
out.mouseTakesOver = hadFocus && !(GPV && GPV.cur);

/* ---------------- 15. 手柄拔出 ---------------- */
padPresent = false;
await sleep(400);
out.padGone = !(GPV && GPV.pad);
out.stillRunning = !!(GPV && GPV.running === true);
padPresent = true;
await sleep(300);

/* ---------------- 16. 按键提示浮层 ---------------- */
if (GPV) GPV.cfg.osd = true;
gpOsdShow();
await sleep(300);
const osd = document.querySelector('.gp-osd');
out.osdShown = !!(osd && osd.classList.contains('on'));
out.osdItems = osd ? osd.querySelectorAll('span').length : 0;

/* ---------------- 17. 虚拟光标（右摇杆当鼠标） ---------------- */
/* 用面板开关开启（不直接调 gpCursorApply）—— 开关会同步 GP.cfg.cursor，
   否则一旦有别的路径触发 gpApply()（比如打开插件面板），光标会按「配置里的旧值」被关掉。 */
const curSw2 = document.querySelector('#gpCursorSw');
if (!curSw2.checked) { curSw2.click(); await sleep(500); }
gotoPage('download');
await sleep(700);
out.curExists = !!document.querySelector('#gpCursor');
out.curOn = document.querySelector('#gpCursor').classList.contains('on');
out.curFocusCleared = !(GPV && GPV.cur);        /* 光标模式下不留焦点环，避免「A 点哪」歧义 */
const cEl = document.querySelector('#gpCursor');
const cTransform0 = cEl.style.transform;
out.curCentered = /translate3d\(/.test(cTransform0 || '');
const cX0 = GPV ? GPV.curs.x : 0;
await tilt(0.95, 0, 420);             /* 摇杆推右 → 指针右移 */
out.curMovedRight = !!(GPV && GPV.curs.x > cX0 + 8);
const cY0 = GPV ? GPV.curs.y : 0;
await tilt(0, 0.95, 300);             /* 推下 → 指针下移 */
out.curMovedDown = !!(GPV && GPV.curs.y > cY0 + 8);
out.curTransformTracks = cEl.style.transform !== cTransform0;

/* 指针精确压到某个 tab 上 → 悬停虚线环 + A 点击命中它 */
const dlTabs2 = document.querySelectorAll('#dlTabs .tab');
/* 同 G24：被下架置灰的 tab 点不动，取第一个可用且非当前选中的 tab 来测「A 在指针处点击」 */
const hoverTab = [...dlTabs2].find(t => !t.classList.contains('tab-off') && !t.classList.contains('active')) || dlTabs2[1];
const hb = hoverTab.getBoundingClientRect();
GPV.curs.x = hb.left + hb.width / 2;
GPV.curs.y = hb.top + hb.height / 2;
gpCursorPaint();
await sleep(160);
out.hoverIsTab = hoverTab.classList.contains('gp-hover');
out.hoverCount = document.querySelectorAll('.gp-hover').length;
/* 圆形光标（不是鼠标箭头）：外环 + 中心点 + 蓄力环三件套，指到控件上要进入 hot 态 */
out.curParts = document.querySelectorAll('#gpCursor .gp-cur-ring, #gpCursor .gp-cur-dot, #gpCursor .gp-cur-charge').length;
out.curIsArrow = !!document.querySelector('#gpCursor svg');
out.curHot = cEl.classList.contains('hot');
await press(0, 140);                  /* A 单击（短按） */
await sleep(350);
out.curClicked = hoverTab.classList.contains('active');

/* 长按 A 拖动滑块 —— 焦点模式做不到这事，是光标模式的主要价值 */
gotoPage('plugins');                        /* 面板挂在插件页里，不切过去它的子元素尺寸为 0 */
await sleep(500);
openPlugin('gamepad');
await sleep(600);
const rng = document.querySelector('#gpDead');
rng.scrollIntoView({ block: 'center' });   /* 必须滚进视口：elementFromPoint 只认视口内坐标 */
await sleep(260);
const rr = rng.getBoundingClientRect();
GPV.curs.x = rr.left + rr.width * 0.25;
GPV.curs.y = rr.top + rr.height / 2;
gpCursorPaint();
await sleep(140);
setBtn(0, true);                      /* 按住 A */
await sleep(140);                     /* 还没到 360ms：应处于蓄力中 */
out.curCharging = cEl.classList.contains('charging');
out.curChargePct = Number(cEl.style.getPropertyValue('--gpCharge')) || 0;
await sleep(300);                     /* 累计超过 360ms 进入拖拽 */
out.curDragging = cEl.classList.contains('drag');
GPV.curs.x = rr.left + rr.width * 0.82;   /* 指针拖到 82% 处 */
gpCursorPaint();
await sleep(260);
setBtn(0, false);                     /* 松开 */
await sleep(320);
out.curChargeCleared = !cEl.classList.contains('charging') && !cEl.classList.contains('drag');
out.dragPct = Math.round((Number(rng.value) - Number(rng.min)) / (Number(rng.max) - Number(rng.min)) * 100);
out.dragWorked = out.dragPct >= 70;
/* 诊断：拖拽失败时要知道是「循环没跑」还是「指针没对准」（视口外 elementFromPoint 返回 null） */
const gpDbg = () => GPV ? {
  running: GPV.running, pad: !!GPV.pad, on: GPV.curs.on, hidden: GPV.curs.hidden,
  hover: GPV.curs.hover ? (GPV.curs.hover.id || GPV.curs.hover.className || GPV.curs.hover.tagName) : '',
  x: Math.round(GPV.curs.x), y: Math.round(GPV.curs.y)
} : {};
out.dragDbg = Object.assign(gpDbg(), { rectTop: Math.round(rr.top), rectH: Math.round(rr.height), vh: window.innerHeight });

/* 光标速度滑块 → 写入配置 */
const cSpd = document.querySelector('#gpCurSpd');
cSpd.value = '1.8';
cSpd.dispatchEvent(new Event('input', { bubbles: true }));
cSpd.dispatchEvent(new Event('change', { bubbles: true }));
await sleep(450);
out.curSpdLabel = document.querySelector('#gpCurSpdVal').textContent;
out.curSpdApplied = !!(GPV && Number(GPV.cfg.cursorSpeed) === 1.8);
const cfgGp = await window.lmc.getConfig();
out.cfgCursor = cfgGp.gamepad ? cfgGp.gamepad.cursor : null;
out.cfgCursorSpeed = cfgGp.gamepad ? cfgGp.gamepad.cursorSpeed : null;

/* R3 切换两种模式（以当前状态为基准，不假设此刻一定是光标模式） */
const r3Before = !!(GPV && GPV.curs.on);
await press(11);
await sleep(450);
out.r3Toggled = !!(GPV && GPV.curs.on) !== r3Before;
out.r3SwSync = document.querySelector('#gpCursorSw').checked === !!(GPV && GPV.curs.on);
out.r3Dbg = gpDbg();
/* 后面的用例依赖「光标模式」，这里保证切回来 */
if (GPV && !GPV.curs.on) { document.querySelector('#gpCursorSw').click(); await sleep(450); }
out.r3BackCursor = !!(GPV && GPV.curs.on);

/* 鼠标一动 → 光标收起；碰一下摇杆 → 立刻回来 */
window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
await sleep(260);
out.mouseHidesCursor = !document.querySelector('#gpCursor').classList.contains('on');
await tilt(0.95, 0, 280);
out.stickRestoresCursor = document.querySelector('#gpCursor').classList.contains('on');

/* 停用手柄导航 → 光标一并收掉（不留一个动不了的箭头） */
const en2 = document.querySelector('#gpEnable');
en2.checked = false;
en2.dispatchEvent(new Event('change', { bubbles: true }));
await sleep(400);
out.offHidesCursor = !document.querySelector('#gpCursor').classList.contains('on');
en2.checked = true;
en2.dispatchEvent(new Event('change', { bubbles: true }));
await sleep(400);
out.onShowsCursor = document.querySelector('#gpCursor').classList.contains('on');

/* ---------------- 18. 右摇杆 = 鼠标滚轮 ---------------- */
/* 在下载页测：内容足够长，能明确看出滚了没滚 */
gotoPage('download');
await sleep(900);
/* 版本列表来自网络：先等它真的有东西可滚，否则「滚不动」是内容没加载，不是滚轮坏了
   （实测撞到过：同一份代码一次 0px 假失败、一次正常）。
   FEATURE_OFF 下架时游戏版本列表（#verList）隐藏，改等 MOD 资源列表（#resList）可滚。 */
const scrollables = () => ['#verList', '#resList']
  .map(s => document.querySelector(s)).filter(el => el && el.style.display !== 'none');
for (let i = 0; i < 24; i++) {
  const ct = document.querySelector('#content');
  if ((ct && ct.scrollHeight > ct.clientHeight + 60) ||
      scrollables().some(el => el.scrollHeight > el.clientHeight + 60)) break;
  await sleep(500);
}
GPV.curs.x = Math.round(window.innerWidth / 2);   /* 指针挪到中间，避免压在种子地图那种吃滚轮的组件上 */
GPV.curs.y = Math.round(window.innerHeight / 2);
gpCursorPaint();
await sleep(150);
const scrolled = () => (document.querySelector('#content').scrollTop || 0) +
  scrollables().reduce((n, el) => n + (el.scrollTop || 0), 0);
document.querySelector('#content').scrollTop = 0;
scrollables().forEach(el => { el.scrollTop = 0; });
await sleep(150);
out.wheelBefore = scrolled();
await tiltR(0, 0.95, 520);                        /* 右摇杆推下 → 滚轮向下 */
out.wheelDownPx = scrolled() - out.wheelBefore;
out.wheelDown = out.wheelDownPx > 40;
/* 回到底部再看推上 */
document.querySelector('#content').scrollTop = 600;
await sleep(150);
const upBefore = scrolled();
await tiltR(0, -0.95, 520);                       /* 右摇杆推上 → 滚轮向上 */
out.wheelUpPx = upBefore - scrolled();
out.wheelUp = out.wheelUpPx > 40;
/* 死区内不该动（摇杆轻微漂移不能自己滚） */
document.querySelector('#content').scrollTop = 300;
await sleep(150);
const dzBefore = scrolled();
await tiltR(0, 0.15, 480);                        /* 0.15 < 死区 0.28 */
await sleep(120);
out.wheelDeadzone = Math.abs(scrolled() - dzBefore) < 6;
/* 光标模式下右摇杆不再移动光标（它专职当滚轮） */
const cxBefore = GPV.curs.x;
await tiltR(0.95, 0, 400);
out.rightStickNoMove = Math.abs(GPV.curs.x - cxBefore) < 4;

/* ---------------- 19. 手柄操作时隐藏系统鼠标指针 ---------------- */
gotoPage('home');
await sleep(450);
const hmSw = document.querySelector('#gpHideMouse');
out.hideMouseSwExists = !!hmSw;
out.hideMouseDefaultOn = !!(hmSw && hmSw.checked);
const noCursor = () => document.documentElement.classList.contains('gp-nocursor');
/* 先复位成「鼠标刚动过」：指针应该是可见的 */
window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
await sleep(220);
out.nocursorIdle = noCursor();
await tilt(0.95, 0, 320);                 /* 手柄一推摇杆 → 把系统指针藏起来 */
await sleep(160);
out.nocursorOnStick = noCursor();
out.nocursorStateFlag = !!(GPV && GPV.hideMouse === true);
await sleep(320);                         /* 摇杆回中（没有输入）也保持隐藏，不自己冒出来 */
out.nocursorHolds = noCursor();
window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));   /* 鼠标一动 → 立刻显示 */
await sleep(220);
out.mouseShowsPointer = !noCursor();
await tilt(0.95, 0, 320);                 /* 再藏起来，测「点击 / 滚轮同样唤醒」 */
await sleep(160);
window.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 10 }));
await sleep(200);
out.wheelShowsMouse = !noCursor();
/* 手柄自己派发的合成事件（光标模式拖拽用的 mousemove）不能算「鼠标动了」 */
await tilt(0.95, 0, 320);
await sleep(160);
const fakeMove = new MouseEvent('mousemove', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 });
fakeMove.__gp = 1;
document.body.dispatchEvent(fakeMove);
await sleep(200);
out.nocursorSynthIgnored = noCursor();
/* 关掉开关：指针立刻恢复，之后手柄操作也不再隐藏 */
hmSw.checked = false;
hmSw.dispatchEvent(new Event('change', { bubbles: true }));
await sleep(260);
out.nocursorOffNow = !noCursor();
await tilt(0.95, 0, 320);
await sleep(160);
out.nocursorOffStaysVisible = !noCursor();
const cfgHm = await window.lmc.getConfig();
out.cfgHideMouse = cfgHm.gamepad ? cfgHm.gamepad.hideMouse : null;
/* 收尾：开关还原为开启（后面若有别的用例不至于踩到关着的状态） */
hmSw.checked = true;
hmSw.dispatchEvent(new Event('change', { bubbles: true }));
await sleep(220);
window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
await sleep(150);

/* ---------------- 断言 ---------------- */
const R = [];
const ok = (c, msg, extra) => R.push((c ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined && extra !== '' ? '  [' + extra + ']' : ''));
ok(out.modalCleared, 'G1 启动引导弹窗已清掉，界面可操作');
ok(out.cardCount === PLUGIN_DEFS.length, 'G2 插件列表卡片数 = 内置插件数（手柄控制 + 模组翻译器等）', 'n=' + out.cardCount + '/' + PLUGIN_DEFS.length);
ok(out.hasCard, 'G3 存在「手柄控制」插件卡片');
ok(/操作/.test(out.cardTag || ''), 'G4 卡片标签为「操作」', out.cardTag);
ok(out.cardIcon === '#i-gamepad', 'G5 卡片使用手柄图标', out.cardIcon);
ok(out.cardOn && out.openBtnEnabled, 'G6 手柄插件默认启用且可打开');
ok(out.paneVisible && out.homeHidden, 'G7 打开手柄控制面板（列表隐藏）');
ok(out.running, 'G8 手柄轮询已启动');
ok(out.padSeen, 'G9 手柄被识别（假手柄已接入）');
ok(/已连接/.test(out.connText || ''), 'G10 连接状态显示「已连接」', out.connText);
ok(out.dotOn, 'G11 状态指示灯点亮');
ok(/standard|标准/.test(out.metaText || ''), 'G12 显示手柄名称与映射类型', String(out.metaText).slice(0, 70));
ok(out.keyCells === 15, 'G13 实时按键格子 15 个（含 R3）', 'n=' + out.keyCells);
ok(out.mapRows === 10, 'G14 按键映射表 10 行（含光标 / R3）', 'n=' + out.mapRows);
ok(out.keyLit, 'G15 按下 LT → 对应格子亮起');
ok(out.keyUnlit, 'G16 松开后格子熄灭');
ok(out.stickLeft && out.stickLeft !== '50%', 'G17 摇杆实时可视化跟随位移', out.stickLeft);
ok(out.focusInPage, 'G18 焦点落在当前页内的控件上', out.focus0);
ok(out.movedDown, 'G19 十字键 ↓ 移动焦点', out.focus0 + ' → ' + out.focus1);
ok(out.movedUp, 'G20 十字键 ↑ 焦点回移');
ok(out.focusRing === 1, 'G21 焦点高亮同一时刻只有一个', 'n=' + out.focusRing);
ok(out.deadzoneHeld, 'G22 摇杆幅度小于死区时不移动焦点');
ok(out.stickNav, 'G23 摇杆推到底可移动焦点');
ok(out.confirmClicked, 'G24 A 键确认 → 点击当前焦点（tab 被切换）');
ok(out.backClosed, 'G25 B 键关闭可关闭的弹窗');
ok(out.backHeld && out.backNudged, 'G26 不可关闭的弹窗按 B 只抖动不关闭');
ok(out.modalCleared2, 'G27 弹窗可正常收尾（退出动画后隐藏）');
ok(out.pageAfterRB && out.pageAfterRB !== 'page-download', 'G28 RB 切到下一个页面', out.pageAfterRB);
ok(out.pageBackLB !== out.pageAfterRB, 'G29 LB 切回上一个页面', out.pageBackLB);
ok(/已刷新|刷新/.test(out.refreshToast || ''), 'G30 X 键刷新当前页面有反馈', out.refreshToast);
ok(out.yOpen, 'G31 Y 键打开手柄面板');
ok(out.yClose, 'G32 再按 Y 关闭手柄面板');
ok(Math.abs(Number(out.cfgDead) - 0.42) < 1e-6, 'G33 死区设置已写入配置（持久化生效）', 'deadzone=' + out.cfgDead);
ok(out.deadLabel === '0.42', 'G34 死区数值实时回显', out.deadLabel);
ok(out.cfgSpeed === 'fast' && out.speedApplied, 'G35 移动速度档位写入配置并生效', out.cfgSpeed);
ok(out.offRunning && out.focusCleared, 'G36 关闭「手柄导航」后轮询停止且撤掉焦点');
ok(out.onRunning, 'G37 重新开启后轮询恢复');
ok(out.pluginOff && out.pluginOffStops, 'G38 插件停用 → 轮询随之停止');
ok(out.pluginOn && out.pluginOnRuns, 'G39 插件重新启用 → 轮询恢复');
ok(out.mouseTakesOver, 'G40 鼠标一动即撤掉手柄焦点（两套输入不打架）');
ok(out.padGone, 'G41 手柄拔出后不再上报');
ok(out.stillRunning, 'G42 拔出手柄后轮询仍在（插回即用）');
ok(out.osdShown && out.osdItems === 8, 'G43 按键提示浮层出现且条目完整（含 R3 / 右摇杆滚动）', 'n=' + out.osdItems);
/* --- 虚拟光标 --- */
ok(out.cursorSwDefaultOn, 'G44 光标模式默认开启（面板开关为开）');
ok(out.inFocusMode, 'G45 关闭光标模式后回到焦点模式');
ok(out.curExists && out.curOn, 'G46 光标模式下出现可见指针');
ok(out.curFocusCleared, 'G47 光标模式撤掉焦点环（避免「A 点哪」歧义）');
ok(out.curCentered && out.curTransformTracks, 'G48 指针位置随摇杆实时更新', String(out.curTransformTracks));
ok(out.curMovedRight, 'G49 摇杆推右 → 指针右移');
ok(out.curMovedDown, 'G50 摇杆推下 → 指针下移');
ok(out.hoverIsTab && out.hoverCount === 1, 'G51 指针下的控件被高亮（同一时刻只有一个）', 'n=' + out.hoverCount);
ok(out.curClicked, 'G52 A 键在指针处点击（点中的 tab 被激活）');
ok(out.dragWorked, 'G53 长按 A 拖动滑块（焦点模式做不到）', '拖到 ' + out.dragPct + '%');
ok(Math.abs(Number(out.cfgCursorSpeed) - 1.8) < 1e-6 && out.curSpdApplied, 'G54 光标速度写入配置并生效', out.cfgCursorSpeed);
ok(out.curSpdLabel === '1.8', 'G55 光标速度数值实时回显', out.curSpdLabel);
ok(out.r3Toggled, 'G56 R3 在「光标 / 焦点」两种模式间切换');
ok(out.r3SwSync, 'G57 R3 切换后面板开关同步');
ok(out.r3BackCursor, 'G58 回到光标模式（后续用例依赖）');
ok(typeof out.cfgCursor === 'boolean', 'G59 光标模式开关写入配置（持久化）', String(out.cfgCursor));
ok(out.mouseHidesCursor, 'G60 鼠标一动 → 光标收起，让位真鼠标');
ok(out.stickRestoresCursor, 'G61 再碰摇杆 → 光标立刻回来');
ok(out.offHidesCursor, 'G62 关闭手柄导航 → 光标一并收掉');
ok(out.onShowsCursor, 'G63 重新开启后光标恢复');
ok(out.curParts === 3 && !out.curIsArrow, 'G64 光标是圆形准星（外环 + 中心点 + 蓄力环），不是鼠标箭头',
  'parts=' + out.curParts + ' arrow=' + out.curIsArrow);
ok(out.curHot, 'G65 指到可点控件上 → 圆环进入放大高亮态（hot）');
ok(out.curCharging && out.curChargePct > 0 && out.curChargePct < 1, 'G66 长按 A 未满 0.36 秒 → 蓄力环按进度涨出',
  'p=' + out.curChargePct);
ok(out.curDragging, 'G67 蓄力满 → 转入拖拽态（drag）');
ok(out.curChargeCleared, 'G68 松开 A → 蓄力 / 拖拽状态复位');
ok(out.wheelDown, 'G69 右摇杆推下 = 鼠标滚轮向下（内容下滚）', out.wheelDownPx + 'px');
ok(out.wheelUp, 'G70 右摇杆推上 = 鼠标滚轮向上（内容上滚）', out.wheelUpPx + 'px');
ok(out.wheelDeadzone, 'G71 死区内不滚动（摇杆漂移不会自己滚）');
ok(out.rightStickNoMove, 'G72 右摇杆专职当滚轮，不再抢着移光标');
/* --- 手柄操作时隐藏系统鼠标指针 --- */
ok(out.hideMouseSwExists && out.hideMouseDefaultOn, 'G73 面板有「手柄操作时隐藏鼠标指针」开关且默认开启');
ok(!out.nocursorIdle, 'G74 没有手柄输入时不隐藏系统指针（鼠标照常用）');
ok(out.nocursorOnStick && out.nocursorStateFlag, 'G75 手柄一有输入（推摇杆）→ 隐藏系统鼠标指针');
ok(out.nocursorHolds, 'G76 摇杆回中后仍保持隐藏（不会自己闪回来）');
ok(out.mouseShowsPointer, 'G77 鼠标一动 → 指针立刻显示回来');
ok(out.wheelShowsMouse, 'G78 滚轮 / 点击同样让指针现身（不必先晃一下）');
ok(out.nocursorSynthIgnored, 'G79 手柄合成的 mouse 事件不算「鼠标动了」（拖拽途中指针不会闪）');
ok(out.nocursorOffNow && out.nocursorOffStaysVisible, 'G80 关掉开关：指针立刻恢复，且手柄操作不再隐藏它');
ok(out.cfgHideMouse === false, 'G81 开关写入配置（持久化生效）', String(out.cfgHideMouse));

const fail = R.filter(l => l.startsWith('FAIL'));
return {
  ok: !fail.length,
  lines: R,
  summary: (R.length - fail.length) + '/' + R.length + ' PASS' + (fail.length ? ' · 失败项: ' + fail.join(' ; ') : '')
};
