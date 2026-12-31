/* 种子手册 + 会话页 UI 端到端（由 e2e-seed-session.js 注入真实窗口执行）
 * UI 脚本由主进程包在 (async()=>{…})() 里 → 这里只写顶层代码 + return，别再套 IIFE。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const q = (s) => document.querySelector(s);
const txt = (s) => String((q(s) || {}).textContent || '').replace(/\s+/g, ' ').trim();
const R = [];
const ok = (c, m, x) => R.push((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined && x !== '' ? '  [' + x + ']' : ''));
const notesBefore = [];
window.lmc.on('app:toast', (d) => notesBefore.push(String(d && d.msg || d || '')));

/* ---- 入口按钮 ---- */
ok(!!q('#btnSeedBook') && !!q('#btnSessions'), 'E1 主页两个入口按钮都在');
ok(!!q('[data-page="seeds"]') && !!q('[data-page="sessions"]'), 'E2 侧栏两个入口按钮都在');

/* ---- 种子手册页 ---- */
gotoPage('seeds');
await sleep(1200);
ok(!!q('#page-seeds') && q('#page-seeds').classList.contains('active'), 'E3 种子手册页可进入');
const cards = document.querySelectorAll('#seedList .save-card');
ok(cards.length >= 2, 'E4 列出夹具里的存档', cards.length + ' 张');
ok(/种子/.test(txt('#seedList')), 'E5 列表显示种子');
/* 搜索纯前端：监听 IPC 不该新增 saves:list */
let ipcCalls = 0;
const origInvoke = window.lmc.savesList;
window.lmc.savesList = function () { ipcCalls++; return origInvoke.apply(this, arguments); };
const inp = q('#seedSearch');
inp.value = '有区块';
inp.dispatchEvent(new Event('input', { bubbles: true }));
await sleep(250);
ok(document.querySelectorAll('#seedList .save-card').length === 1, 'E6 搜索在前端过滤存档',
  document.querySelectorAll('#seedList .save-card').length + ' 张');
ok(ipcCalls === 0, 'E7 搜索过程没有打 saves:list IPC', ipcCalls + ' 次');
inp.value = '';
inp.dispatchEvent(new Event('input', { bubbles: true }));
await sleep(200);
const firstCard = document.querySelector('#seedList .save-card');
ok(!!firstCard, 'E8a 详情可选中');
if (firstCard) firstCard.click();
await sleep(400);
ok(!!q('#seedNote'), 'E8c detail rendered');
ok(!!q('#btnSeedMap') && !!q('#btnSeedCopy') && !!q('#btnSeedLaunch'), 'E8b 详情区有种子地图/复制/启动按钮');
ok(!!q('#seedNote') && !!q('#seedTags') && !!q('#btnSeedSaveNote'), 'E9 详情区有备注输入与保存按钮');
if (!q('#seedNote')) return { ok: false, lines: R, summary: 'detail-not-rendered' };
/* 备注保存 → 读回验证 */
q('#seedNote').value = '单测备注';
q('#seedTags').value = 'tagA, tagB';
q('#btnSeedSaveNote').click();
await sleep(500);
const reread = await window.lmc.seedbookGet();
const hasNote = Object.values(reread.notes || {}).some(v => v.note === '单测备注');
ok(hasNote, 'E10 备注写入后可读回', JSON.stringify(reread.notes || {}).slice(0, 80));

/* ---- 会话页 ---- */
gotoPage('sessions');
await sleep(800);
ok(!!q('#page-sessions') && q('#page-sessions').classList.contains('active'), 'E11 会话页可进入');
const sr = await window.lmc.sessionList();
ok(sr && sr.ok && Array.isArray(sr.sessions), 'E12 session:list 返回纯数据快照');
ok(sr.sessions.every(s => !('proc' in s)), 'E13 快照不含 child 对象');
/* 非法 slot 被拒（不发真启动） */
const bad = await window.lmc.launch({ versionId: '../evil', slot: '../evil' });
ok(bad && bad.started === false, 'E14 非法版本/slot 的启动请求被拒', bad && bad.error);

q('#btnSeedBack') && q('#btnSeedBack').click();
gotoPage('home');
await sleep(300);
ok(q('#page-home').classList.contains('active'), 'E15 能回到主页');
return { ok: true, lines: R, summary: R.filter(x => x.startsWith('PASS')).length + '/' + R.length };
