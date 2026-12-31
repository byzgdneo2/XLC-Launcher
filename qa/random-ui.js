/* 「今天玩什么转盘」UI 测试（由 qa/e2e-random.js 以 LMC_SMOKE_UI_JS 在真实窗口内执行）
 * 候选池只在内存里构造 S.installed，不写盘、不扫目录、不新增 IPC。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const origInstalled = S.installed.slice();
const FAKE = [
  { id: '26.3', title: '我的世界 26.3', loader: 'Fabric', mcVersion: '26.3' },
  { id: '1.21.11', title: '整合包测试', loader: 'Forge', mcVersion: '1.21.11' },
  { id: '1.20.4', title: '原版生存', loader: 'Vanilla', mcVersion: '1.20.4' }
];
const closeTip = () => Array.from($$('#toasts .toast')).map(x => x.textContent).join(' | ');
const modalOpen = () => $('#modalMask').style.display !== 'none';

gotoPage('home');
await sleep(300);

/* ---- 1. 结构与纯函数 ---- */
const acts = Array.from($$('#page-home .hero-actions button')).map(b => b.id);
ok(acts.indexOf('btnLaunch') < acts.indexOf('btnRandom') && acts.indexOf('btnRandom') < acts.indexOf('btnSessions'),
  'R1 按钮位于启动与会话之间', acts.join(' → '));
ok(!!document.querySelector('#i-dice'), 'R2 SVG sprite 内含 #i-dice 图标');
ok(pickRandomInstance([], null) === null, 'R3 纯函数：空候选返回 null');
const s1 = pickRandomInstance([FAKE[0]], FAKE[0].id);
ok(s1 && s1.id === FAKE[0].id, 'R4 纯函数：单实例直接返回该实例');
const picks = Array.from({ length: 12 }, (_, i) =>
  pickRandomInstance(FAKE, FAKE[1].id, () => 0.999 - i * 0.01).id);
ok(picks.every(id => id !== FAKE[1].id), 'R5 纯函数：多实例尽量避免连续重复 lastId', picks.join(','));

/* ---- 2. 无实例：只 toast 不弹窗（先排除启动时的账户引导弹窗） ---- */
closeModal();
await sleep(240);
S.installed = [];
refreshHome();
$('#btnRandom').click();
await sleep(120);
ok(!modalOpen() && /还没有安装实例/.test(closeTip()), 'R6 无实例时不弹窗，只提示', closeTip().slice(0, 60));

/* ---- 3. 单实例：直接展示，不播放动画、不自动启动 ---- */
S.installed = [FAKE[0]];
refreshHome();
resetLaunchState();
$('#btnRandom').click();
await sleep(150);
ok(modalOpen() && /今天玩什么/.test($('#modalBox').textContent) && /已安装 1 个实例/.test($('#modalBox').textContent),
  'R7 单实例弹窗标题与副标题正确');
ok(!!$('#randomGo') && !$('#randomStart') && !$('#randomAgain') &&
  /我的世界 26\.3/.test($('#randomStage').textContent) && /Fabric/.test($('#randomStage').textContent) && /26\.3/.test($('#randomStage').textContent),
  'R8 单实例直接展示图标/名称/加载器/MC 版本且无开始转盘', $('#randomStage').textContent.trim().replace(/\s+/g, ' '));
ok(!S.launching && !/转盘选中/.test(logPanel.textContent), 'R8b 单实例不会自动启动');
closeModal();
await sleep(240);

/* ---- 4. 多实例：轮播、结果、不自动启动、就玩这个 ---- */
S.installed = FAKE.slice();
refreshHome();
resetLaunchState();
$('#btnRandom').click();
await sleep(150);
ok(modalOpen() && /已安装 3 个实例/.test($('#modalBox').textContent) && !!$('#randomStart'),
  'R9 多实例副标题与「开始转盘」就绪');
$('#randomStart').click();
await sleep(120);
const spinDisabled = !!$('#randomActions button[disabled]');
$('#randomStart') && $('#randomStart').click();  /* 动画期间按钮已替换，防连点 */
ok(spinDisabled && !$('#randomStart'), 'R10 转盘进行中禁用开始按钮，防连点');
await sleep(1550);
const pickedName = ($('#randomStage .random-name') || {}).textContent || '';
const picked = FAKE.find(v => v.title === pickedName);
ok(!!picked && !!$('#randomGo') && !!$('#randomAgain') && !S.launching && !/转盘选中/.test(logPanel.textContent),
  'R11 动画结束后显示结果且未自动启动', pickedName);
ok($$('#randomGo').length === 1 && $$('#randomAgain').length === 1, 'R12 连点不会生成多个操作按钮');
$('#randomGo').click();
await sleep(200);
ok($('#selVersion').value === picked.id && !modalOpen() && /今天玩什么转盘选中了「/.test(logPanel.textContent) &&
  logPanel.textContent.includes('今天玩什么转盘选中了「' + picked.title + '」'),
  'R13 就玩这个切换版本、关弹窗并写入正确 reason', $('#selVersion').value + ' / ' + logPanel.textContent.split('\n')[0]);

/* ---- 5. 运行状态与弹窗内游戏运行 ---- */
resetLaunchState();
S.gameRunning = true; applyLaunchUI();
const d1 = $('#btnRandom').disabled;
S.gameRunning = false; S.launching = true; applyLaunchUI();
const d2 = $('#btnRandom').disabled;
S.launching = false; S.gameStopping = true; applyLaunchUI();
const d3 = $('#btnRandom').disabled;
resetLaunchState();
ok(d1 && d2 && d3 && !$('#btnRandom').disabled, 'R14 运行/启动/关闭中禁用按钮，复位后恢复', [d1, d2, d3].join(','));

S.installed = [FAKE[0]];
refreshHome();
$('#btnRandom').click();
await sleep(120);
S.gameRunning = true; applyLaunchUI();
await sleep(60);
ok(!!$('#randomGo') && $('#randomGo').disabled && /请先关闭游戏/.test($('#randomGo').textContent),
  'R15 弹窗打开期间游戏运行则禁用「就玩这个」并提示', $('#randomGo').textContent);
resetLaunchState();
await sleep(60);
ok(!!$('#randomGo') && !$('#randomGo').disabled && $('#randomGo').textContent === '就玩这个', 'R15b 复位后恢复可用');

/* ---- 6. 关闭弹窗清理定时器 ---- */
closeModal();
await sleep(240);
S.installed = FAKE.slice();
refreshHome();
$('#btnRandom').click();
await sleep(120);
$('#randomStart').click();
await sleep(150);
closeModal();
await sleep(1700);
ok(!modalOpen(), 'R16a 转盘中途关闭后弹窗保持关闭（无旧定时器改内容）');
$('#btnRandom').click();
await sleep(150);
ok(modalOpen() && !!$('#randomStart'), 'R16b 再次打开正常，无旧定时器串扰');
closeModal();
await sleep(240);

S.installed = origInstalled;
refreshHome();
resetLaunchState();
const fail = lines.filter(l => l.indexOf('FAIL') === 0);
lines.push('[UI-JS] ' + (fail.length === 0 ? 'PASS' : 'FAIL') + ' · ' + (lines.length - fail.length) + '/' + lines.length + ' PASS');
lines.forEach(l => console.log(l));
return { ok: fail.length === 0, lines, summary: '今天玩什么转盘 ' + (lines.length - fail.length) + '/' + lines.length + ' 通过' };
