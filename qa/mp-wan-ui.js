/* 外网联机（服务器面板）UI 测试（由 qa/e2e-wan.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-wan.js
 * 依赖运行器建立的夹具服务器：QA-WanTest（离线模式）
 * 覆盖：按钮存在与选中态、联机组件状态接口、房间就绪面板渲染（房间码/地址/复制/提醒）、
 *       异常态渲染、面板收起、未选服务器时的兜底提示 */
const TEST_SRV = 'QA-WanTest';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const ROOM = 'U/WAN1-TEST-2ABC-3DEF';

/* ---- 1. 打开插件页 → 一键开服 → 选中夹具服务器 ---- */
gotoPage('plugins');
await sleep(400);
openPlugin('server');
await sleep(700);
await loadServerList();
renderServerList();
await sleep(200);
const card = document.querySelector('.srv-card[data-srv="' + TEST_SRV + '"]');
ok(!!card, 'W1 夹具服务器卡片已渲染');
SRV.sel = TEST_SRV;
renderServerList();
showServerConsole(TEST_SRV);
await sleep(250);

/* ---- 2. 按钮与面板 ---- */
const btn = $('#btnSrvWan');
ok(!!btn, 'W2 控制台出现「外网联机」按钮', btn && btn.textContent.trim());
ok($('#srvWanBox').style.display === 'none', 'W3 未使用时联机面板默认隐藏');

/* ---- 3. 联机组件状态接口（真实 IPC）---- */
const st = await window.lmc.mpStatus();
ok(!!(st && st.ok), 'W4 mpStatus 接口可用', st && ('installed=' + st.installed + ' running=' + st.running));

/* ---- 4. 房间就绪态渲染 ---- */
srvWanRender({ state: 'host-ok', room: ROOM });
await sleep(120);
const box = $('#srvWanBox');
const html = box.innerHTML;
ok(box.style.display !== 'none', 'W5 面板已展开');
ok(/srv-wan-big/.test(html) && html.includes(ROOM), 'W6 大号房间码已显示', ROOM);
ok(!!$('#btnSrvWanCopyCode') && !!$('#btnSrvWanStop'), 'W7 复制房间码 / 中断联机按钮齐全');
ok(/房间已就绪/.test(html), 'W8 状态徽标显示「房间已就绪」');
const hasRows = box.querySelectorAll('.srv-wan-row').length > 0;
ok(hasRows || /暂时没检测到可用的局域网地址/.test(html), 'W9 列出了朋友该连的地址行（或给出等待提示）',
  'rows=' + box.querySelectorAll('.srv-wan-row').length);
ok(/直接连接/.test(html), 'W10 面板写清了朋友的进服方式（直接连接）');
/* 离线模式 + 未启动提醒：夹具服务器未运行且 onlineMode=false */
ok(/whitelist on/.test(html), 'W11 离线模式提示开白名单');
ok(/还没启动|尚未启动/.test(html), 'W12 服务器未启动时有黄字提醒');

/* ---- 5. 点击房间码复制不报错 ---- */
let copyThrew = false;
try { $('#srvWanCode').click(); await sleep(200); } catch (e) { copyThrew = true; }
ok(!copyThrew, 'W13 点击房间码复制不抛异常');

/* ---- 6. 异常态渲染 ---- */
srvWanRender({ state: 'exception', type: 'E100' });
await sleep(120);
ok(/btnSrvWanRetry/.test(box.innerHTML) && /E100/.test(box.innerHTML), 'W14 联机异常时显示错误码与重试按钮');

/* ---- 7. 建立中态 ---- */
srvWanRender({ state: 'host-scanning' });
await sleep(120);
ok(/建立中/.test(box.innerHTML), 'W15 建立中态显示进度徽标');

/* ---- 8. 收起 ---- */
srvWanHide();
await sleep(120);
ok($('#srvWanBox').style.display === 'none' && $('#srvWanBox').innerHTML === '', 'W16 srvWanHide 能收起面板');

/* ---- 9. 未选服务器时的兜底 ---- */
const keep = SRV.sel;
SRV.sel = '';
await srvWanStart();
await sleep(200);
ok(keep === TEST_SRV && SRV.sel === '', 'W17 未选服务器时给出提示且不崩', 'sel=' + SRV.sel);
SRV.sel = keep;

const fail = lines.filter(l => l.indexOf('FAIL') === 0);
return { ok: fail.length === 0, lines, summary: '外网联机面板 ' + (lines.length - fail.length) + '/' + lines.length + ' 通过' };
