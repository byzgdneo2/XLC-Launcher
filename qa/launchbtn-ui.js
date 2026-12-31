/* 主页「启动游戏」按钮的两副面孔（由 qa/e2e-launchbtn.js 在真实窗口内执行）
 * 背景：游戏跑起来后这个按钮要变成「关闭游戏」（▶ → ■，跟视频播放器的开始 / 停止一样）。
 * 运行中的判定来自主进程（launch:stage / launch:exit），这里验证 UI 状态机与关闭链路。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const out = {};

gotoPage('home');
await sleep(900);

/* ⓪ 开机弹窗（公告 / 无账户引导）会盖住界面，先关掉 */
const maskEl = () => $('#modalMask');
if (maskEl().style.display !== 'none') {
  const b = $('#btnClOk') || $('#modalBox .btn.primary') || $('#modalBox .btn');
  if (b) b.click();
  await sleep(600);
}
ok(maskEl().style.display === 'none', '⓪ 开机弹窗已处理，主页可交互');

const btn = () => $('#btnLaunch');
const iconHref = () => {
  const u = btn().querySelector('use');
  return u ? (u.getAttribute('href') || u.getAttribute('xlink:href') || '') : '(无 use)';
};

/* ---- ① 待机：播放三角 ---- */
out.idleIcon = iconHref();
out.idleCls = btn().classList.contains('running');
out.idleTitle = btn().title;
out.idleDisabled = btn().disabled;
ok(out.idleIcon === '#i-play' && !out.idleCls && /启动游戏/.test(out.idleTitle),
  '① 待机时是播放图标 + 「启动游戏」', out.idleIcon + ' / ' + out.idleTitle);
ok(!out.idleDisabled, '① 待机时按钮可点');
out.stopDef = (() => {
  const s = document.querySelector('#i-stop');
  return s ? (s.firstElementChild ? s.firstElementChild.getAttribute('fill') : '') : '';
})();
ok(out.stopDef === 'currentColor', '① 页面里有实心方块停止图标定义（#i-stop）', out.stopDef || '(缺失)');

/* ---- ② 游戏跑起来：换成关闭 ---- */
S.gameRunning = true;
applyLaunchUI();
await sleep(90);
out.runIcon = iconHref();
out.runCls = btn().classList.contains('running');
out.runTitle = btn().title;
out.runBg = String(getComputedStyle(btn()).backgroundImage || getComputedStyle(btn()).backgroundColor);
out.runDisabled = btn().disabled;
out.heroRun = $('#heroState').textContent;
ok(out.runIcon === '#i-stop' && out.runCls, '② 游戏运行中 → 同一个按钮换成「关闭」方块图标', out.runIcon);
ok(/关闭游戏/.test(out.runTitle), '② 悬浮提示改成「关闭游戏」', out.runTitle);
ok(/gradient|rgb/.test(out.runBg), '② 运行态底色变成关闭色（与启动态区分）', out.runBg.slice(0, 46));
ok(!out.runDisabled, '② 关闭按钮可点（不是灰掉的禁用态）');
ok(out.heroRun === '运行中', '② 主页副标题显示「运行中」', out.heroRun);

/* ---- ③ 点它 = 关闭游戏，不会又启动一次 ---- */
out.logBefore = (logPanel.innerText || '').slice(-200);
btn().click();
await sleep(900);
out.logAfter = (logPanel.innerText || '').slice(-200);
out.relaunch = /准备启动/.test(out.logAfter) && !/准备启动/.test(out.logBefore);
ok(!out.relaunch, '③ 运行中点击走「关闭游戏」，没有再发起一次启动（日志里没有新的「准备启动」）');
out.stopRpc = await window.lmc.stopGame();
ok(out.stopRpc && out.stopRpc.ok === false && /没有正在运行/.test(String(out.stopRpc.error || '')),
  '③ launch:stop 接口可用；没有游戏在跑时明确返回失败（不假报成功）', JSON.stringify(out.stopRpc));

/* ---- ④ 关闭后复位（主进程 launch:exit 会带上 byUser，这里直接驱动复位链路） ---- */
S.gameStopping = false;
resetLaunchState();
await sleep(90);
out.backIcon = iconHref();
out.backCls = btn().classList.contains('running');
out.backTitle = btn().title;
out.backHero = $('#heroState').textContent;
ok(out.backIcon === '#i-play' && !out.backCls, '④ 游戏退出 → 按钮变回「启动游戏」', out.backIcon);
ok(/启动游戏/.test(out.backTitle) && out.backHero === '就绪', '④ 提示与副标题一并复位', out.backTitle + ' / ' + out.backHero);

/* ---- ⑤ 启动准备中：禁用防连点 ---- */
S.launching = true;
applyLaunchUI();
await sleep(80);
out.busyDisabled = btn().disabled;
out.busyIcon = iconHref();
ok(out.busyDisabled && out.busyIcon === '#i-play', '⑤ 启动准备中按钮禁用（防连点双开），图标仍是播放', 'disabled=' + out.busyDisabled);
resetLaunchState();

/* ---- ⑥ 运行中再发起启动会被拦下（存档 / 最近游玩 / 版本行的启动按钮共用 startGame） ---- */
S.gameRunning = true;
applyLaunchUI();
out.doubleStarted = await startGame({ versionId: 'QA-No-Such-Version' });
ok(out.doubleStarted === false, '⑥ 游戏运行中再次发起启动被拦下（不会双开）', String(out.doubleStarted));
resetLaunchState();
await sleep(60);
out.finalIcon = iconHref();
ok(out.finalIcon === '#i-play' && !btn().classList.contains('running'), '⑥ 收尾后回到待机播放态', out.finalIcon);

lines.push('DBG ' + JSON.stringify(out));
const pass = lines.filter(l => l.startsWith('PASS')).length;
const fail = lines.filter(l => l.startsWith('FAIL')).length;
return { ok: fail === 0, summary: pass + '/' + (pass + fail) + ' PASS', lines };
