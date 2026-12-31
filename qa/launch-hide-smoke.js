/* 启动器可见性（启动后隐藏窗口）回归：
 *   复现用户报的那个 bug ——「点了启动，启动器窗口直接消失，但游戏（bat）根本没起来」。
 *
 * 根因：老实现是 spawn 之后无条件 setTimeout(win.hide, 1200)。
 *   进程要是在这 1.2 秒内就退出了（版本损坏 / Java 报错 / 用户秒关）：
 *     ① exit 事件先把窗口收回（那时窗口本来就可见，等于啥也没干）；
 *     ② 1.2 秒后挂起的定时器仍然把窗口藏掉 —— 而这时已经没有游戏可退回，
 *        用户看到的就是「启动器凭空消失」，且再也找不回来。
 *
 * 现实现拆成三个可测单元：
 *   shouldHideLauncherOnGame() 纯判定（进程必须还活着且是当前那个游戏进程）
 *   scheduleLauncherHide()     安排隐藏（到点前再校验一次，返回取消函数）
 *   restoreLauncherWindow()    恢复窗口（清挂起定时器 + 把藏起来的窗口 show 回来）
 * 外加一个隐藏后的看门狗做最后兜底。
 *
 * 用法：node qa/launch-hide-smoke.js */
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(os.tmpdir(), 'xlc-launchhide-smoke-' + process.pid);
fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(DATA, { recursive: true });
process.env.LMC_DATA_DIR = DATA;
process.env.HEADLESS = 'SMOKE_EARLY';
/* 预置一份「上一版留下的配置」：可见性还是旧默认值 hide（就是用户报障时机器上的样子）。
   1.2 起主进程启动时要把它迁成 keep —— 否则老用户更新完照样「点启动窗口就消失」。 */
fs.writeFileSync(path.join(DATA, 'lmc.config.json'),
  JSON.stringify({ launcherVisibility: 'hide', mem: 4 }, null, 2));

/* 用桩顶掉 electron：纯 Node 环境下 main.js 顶部会直接退出（照 skin-blockhelm-smoke 的做法） */
const Module = require('module');
const handlers = {};
const electronStub = {
  app: {
    isPackaged: false, getPath: () => os.tmpdir(), whenReady: () => new Promise(() => {}),
    requestSingleInstanceLock: () => true, quit() {}, disableHardwareAcceleration() {},
    commandLine: { appendSwitch() {} }, on() {}, setAppUserModelId() {}, getVersion: () => '0.0.0-test'
  },
  BrowserWindow: class { static getAllWindows() { return []; } },
  ipcMain: { handle: (n, f) => { handlers[n] = f; }, on() {} },
  dialog: {}, shell: {}, clipboard: {}, session: {}, Menu: { setApplicationMenu() {} },
  nativeTheme: { on() {} }, screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1280, height: 800 } }) }
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  const p = String(request);
  if (p.startsWith('./')) return origLoad.call(this, path.join(ROOT, p), this);
  return origLoad.apply(this, arguments);
};

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  PASS ' + label + (extra ? ' · ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + label + (extra ? ' · ' + extra : '')); }
};

/* 假窗口：只记 hide/minimize/show 的调用次数 */
function makeWin() {
  return {
    hid: 0, min: 0, shown: 0, focused: 0, destroyed: false,
    isDestroyed() { return this.destroyed; },
    hide() { this.hid++; }, minimize() { this.min++; },
    show() { this.shown++; }, focus() { this.focused++; }
  };
}
/* 假游戏进程：exitCode / killed 可以随时改，模拟「延时内退出」 */
function makeChild(over) {
  return Object.assign({ pid: 4242, exitCode: null, killed: false }, over || {});
}

(async () => {
  const mainSrc = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8') +
    '\n;globalThis.__X = { shouldHideLauncherOnGame, scheduleLauncherHide, restoreLauncherWindow,' +
    ' startLauncherHideWatchdog, stopLauncherHideWatchdog, launcherHidden: () => LAUNCHER_HIDDEN_FOR_GAME,' +
    ' resetLauncherHideState: () => { if (LAUNCHER_HIDE_TIMER) { clearTimeout(LAUNCHER_HIDE_TIMER); LAUNCHER_HIDE_TIMER = null; }' +
    ' stopLauncherHideWatchdog(); LAUNCHER_HIDDEN_FOR_GAME = false; } };';
  /* main.js 首行 'use strict' → eval 顶层声明不外泄，必须在源码尾部追加 globalThis.__X。
     eval 出来的函数体里看不到外面的 require/__dirname，得作为形参显式喂进去。 */
  const src = mainSrc.replace(/^['"]use strict['"];?\s*\n/, '');
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  await new AsyncFunction('require', '__dirname', '__filename', src)(
    require, path.join(ROOT, 'qa'), path.join(ROOT, 'qa', 'main-eval.js'));
  const X = globalThis.__X;

  console.log('---- 启动器可见性（启动后隐藏窗口）----');

  /* ================= A. 纯判定 ================= */
  const live = makeChild();
  ok(X.shouldHideLauncherOnGame('keep', live, live) === false, 'L1 可见性=keep → 永不隐藏');
  ok(X.shouldHideLauncherOnGame('hide', live, live) === true, 'L2 进程活着且是当前游戏进程 → 该隐藏');
  ok(X.shouldHideLauncherOnGame('hide', makeChild({ exitCode: 0 }), null) === false, 'L3 进程已退出（exitCode 非空）→ 不隐藏');
  ok(X.shouldHideLauncherOnGame('hide', makeChild({ killed: true }), null) === false, 'L4 进程已被 kill → 不隐藏');
  ok(X.shouldHideLauncherOnGame('hide', live, makeChild()) === false, 'L5 已不是当前游戏进程 → 不隐藏');
  ok(X.shouldHideLauncherOnGame('hide', null, null) === false, 'L6 没有进程 → 不隐藏');

  /* ================= B. 时序：延时内进程退出 ================= */
  X.resetLauncherHideState();
  let w = makeWin(), proc = makeChild();
  X.scheduleLauncherHide('hide', proc, { delay: 60, getWin: () => w, getGameProc: () => proc, log: () => {} });
  ok(X.launcherHidden() === true, 'L7 安排隐藏后立刻进入「待隐藏」状态（窗口还看得见）');
  proc.exitCode = 0;                       /* 进程在延时内退出 —— 就是用户碰到的那种情况 */
  await sleep(140);
  ok(w.hid === 0, 'L8 【核心】延时内进程已退出 → 窗口不会被隐藏（修掉「启动器凭空消失」）', 'hide=' + w.hid);
  ok(X.launcherHidden() === false, 'L9 这种情况下列状态已复位（不会污染下一次启动）');

  /* ================= C. 时序：退出事件先把窗口收回，定时器不得再藏 ================= */
  X.resetLauncherHideState();
  w = makeWin(); proc = makeChild();
  X.scheduleLauncherHide('hide', proc, { delay: 80, getWin: () => w, getGameProc: () => proc, log: () => {} });
  X.restoreLauncherWindow({ getWin: () => w });   /* 模拟 exit 事件：进程秒退时它会先跑 */
  await sleep(160);
  ok(w.hid === 0, 'L10 退出事件恢复过之后，挂起的定时器不得再把窗口藏掉（定时器已被清）', 'hide=' + w.hid);
  ok(w.shown === 1, 'L11 恢复时把窗口带回前台（show 被调用一次）', 'show=' + w.shown);
  ok(X.launcherHidden() === false, 'L12 恢复后列状态复位');

  /* ================= D. 正常路径：进程活着 → 到点隐藏 ================= */
  X.resetLauncherHideState();
  w = makeWin(); proc = makeChild();
  X.scheduleLauncherHide('hide', proc, { delay: 60, getWin: () => w, getGameProc: () => proc, log: () => {} });
  await sleep(140);
  ok(w.hid === 1, 'L13 进程一直活着 → 到点正常隐藏窗口', 'hide=' + w.hid);
  ok(X.launcherHidden() === true, 'L14 隐藏后保持「因游戏而隐藏」状态（游戏退出时才需要恢复）');

  /* 游戏退出 → 窗口收回 */
  proc.exitCode = 0;
  X.restoreLauncherWindow({ getWin: () => w });
  ok(w.shown === 1, 'L15 游戏退出 → 被隐藏的窗口自动收回前台', 'show=' + w.shown);
  ok(X.launcherHidden() === false, 'L16 收回后状态复位');

  /* ================= E. 最小化模式 / keep 模式 ================= */
  X.resetLauncherHideState();
  w = makeWin(); proc = makeChild();
  X.scheduleLauncherHide('min', proc, { delay: 50, getWin: () => w, getGameProc: () => proc, log: () => {} });
  await sleep(120);
  ok(w.min === 1 && w.hid === 0, 'L17 可见性=最小化 → 走 minimize 而不是 hide', 'min=' + w.min + ' hide=' + w.hid);

  X.resetLauncherHideState();
  w = makeWin(); proc = makeChild();
  const cancel = X.scheduleLauncherHide('keep', proc, { delay: 40, getWin: () => w, getGameProc: () => proc, log: () => {} });
  await sleep(110);
  ok(w.hid === 0 && w.min === 0, 'L18 可见性=保持 → 什么都不做', 'hide=' + w.hid + ' min=' + w.min);
  ok(typeof cancel === 'function', 'L19 keep 模式也返回可调用的取消函数（调用方不必分支判断）');

  /* ================= F. 看门狗：藏了但游戏没了 ================= */
  X.resetLauncherHideState();
  w = makeWin(); proc = makeChild();
  X.scheduleLauncherHide('hide', proc, {
    delay: 50, getWin: () => w, getGameProc: () => proc, log: () => {}, watchdogMs: 40
  });
  await sleep(120);
  ok(w.hid === 1, 'L20 正常隐藏（看门狗已启动）', 'hide=' + w.hid);
  proc = null;                              /* 游戏没了 —— 但假设退出事件没送达（例如崩溃/事件丢失） */
  await sleep(180);
  ok(w.shown === 1, 'L21 看门狗发现「没有游戏在跑却仍隐藏」→ 自动把窗口拉回来', 'show=' + w.shown);
  ok(X.launcherHidden() === false, 'L22 看门狗恢复后状态复位、看门狗自身停掉');
  X.stopLauncherHideWatchdog();

  /* ================= G. 源码形状（防改回无条件隐藏） ================= */
  ok(/child\.once\('spawn'/.test(mainSrc), 'L23 隐藏安排在 spawn 成功之后（不是 spawn 完就立刻挂定时器）');
  ok(!/setTimeout\(\(\) => \{[^}]*win\.hide\(\)/.test(mainSrc), 'L24 主流程里没有「无条件 setTimeout → win.hide()」的老写法');
  ok(/shouldHideLauncherOnGame\(vis, child, getProc\(\)\)/.test(mainSrc), 'L25 到点隐藏前会再校验进程是否还活着');

  /* ================= H. 默认值 + 旧配置迁移（1.2） =================
     用户报障：每次点启动，启动器窗口直接没了（像是崩溃）——因为上一版的默认可见性就是
     「启动游戏后隐藏启动器」。1.2 把默认改成「保持显示」，并把老配置里存着的 hide 迁过来。 */
  let cfgNow = {};
  try { cfgNow = JSON.parse(fs.readFileSync(path.join(DATA, 'lmc.config.json'), 'utf8')); } catch (_) {}
  ok(/launcherVisibility: 'keep'/.test(mainSrc), 'L26 默认可见性已改成「保持显示」（不再是启动后隐藏）',
    '默认值 ' + (mainSrc.match(/launcherVisibility: '(\w+)'/) || [])[1]);
  ok(cfgNow.launcherVisibility === 'keep', 'L27 【核心】旧配置里的「启动后隐藏」已被迁移为「保持显示」',
    'now=' + cfgNow.launcherVisibility);
  ok(cfgNow.visKeepMigrated === true, 'L28 迁移标记已落盘（只迁一次，之后用户手动选「隐藏」不再被覆盖）');
  ok(!/launcherVisibility \|\| 'hide'/.test(mainSrc) && /launcherVisibility \|\| 'keep'/.test(mainSrc),
    'L29 启动时读配置的兜底值同样不再是 hide');
  ok(X.shouldHideLauncherOnGame(cfgNow.launcherVisibility, makeChild(), makeChild()) === false,
    'L30 迁移后的取值走「保持显示」路径 → 不会再安排隐藏');

  console.log('\n==== 结果: ' + (fail ? 'FAIL' : 'PASS') + ' ====');
  console.log('  启动器可见性 ' + pass + '/' + (pass + fail) + ' 通过');
  process.exit(fail ? 1 : 0);
})();
