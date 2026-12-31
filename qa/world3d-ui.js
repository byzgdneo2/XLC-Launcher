/* 世界 3D 预览：真实渲染用例（需要真 Java 25 + 真存档）
 * 以 LMC_SMOKE_UI_JS 方式在真实窗口里跑；主进程会包一层 (async()=>{…})()。
 * 跑法：node qa/e2e-world3d.js（不带 XLC_BM_FAKE，真的调 BlueMap）
 */
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + String(extra).slice(0, 160) + ']' : ''));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

if (typeof gotoPage === 'function') gotoPage('gsettings');
else {
  const b = document.querySelector('.rail-btn[data-page="gsettings"]');
  if (b) b.click();
}
await sleep(450);
const tab = document.querySelector('#gsTabs .tab[data-gs="worlds"]');
if (!tab) return { ok: false, summary: '0/1 PASS', lines: ['FAIL Z1 没有世界页签'] };
tab.click();
await sleep(300);

/* 在实例下拉里找一个真的有存档的实例 */
const sel = document.querySelector('#gsDefaultVer');
let hit = null;
const ids = sel ? Array.from(sel.options).map(o => o.value).filter(Boolean) : [];
for (const id of ids) {
  sel.value = id;
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(250);
  document.querySelector('#btnWorldsRefresh').click();
  await sleep(1200);
  if (document.querySelectorAll('#gsWorldList .wb-card').length) { hit = id; break; }
}
if (!hit) {
  const id0 = ids[0] || '';
  let dbg = null;
  try { dbg = await window.lmc.worldsList({ instance: id0 }); } catch (e) { dbg = { err: e.message }; }
  lines.push('DBG 实例列表=' + JSON.stringify(ids) + ' 首个=' + id0);
  lines.push('DBG worldsList=' + JSON.stringify(dbg).slice(0, 400));
  lines.push('DBG 面板HTML=' + (document.querySelector('#gsWorldList') || {}).innerHTML);
  lines.push('DBG 下拉值=' + (sel ? sel.value : 'no-sel'));
}
ok(!!hit, 'Z1 找到有存档的实例', hit + ' / 共 ' + ids.length + ' 个实例');
if (!hit) {
  const p0 = lines.filter(l => l.startsWith('PASS')).length;
  const f0 = lines.filter(l => l.startsWith('FAIL')).length;
  return { ok: false, summary: p0 + '/' + (p0 + f0) + ' PASS', lines };
}
const cards = Array.from(document.querySelectorAll('#gsWorldList .wb-card'));
ok(cards.length > 0, 'Z2 存档卡片出现', cards.length + ' 个');

/* 点第一个世界 → 真渲染 */
window.__wbLast = null;
cards[0].click();
/* 命中缓存的存档会秒完成，所以用轮询记录「弹窗是否出现过」，而不是固定时刻检查 */
const mask = document.querySelector('#worldMask');
let sawMask = false;
for (let i = 0; i < 60; i++) {
  if (mask && mask.classList.contains('on')) { sawMask = true; break; }
  await sleep(25);
}
ok(sawMask, 'Z3 进度窗已打开');

let maxPct = 0, lastText = '';
for (let i = 0; i < 1200; i++) {          /* 最多等 10 分钟（大世界首次渲染慢） */
  await sleep(500);
  const bar = document.querySelector('#worldBar');
  maxPct = Math.max(maxPct, parseFloat((bar && bar.style.width) || '0') || 0);
  lastText = (document.querySelector('#worldPhase') || {}).textContent || '';
  if (mask && !mask.classList.contains('on')) break;
}
ok(maxPct > 0, 'Z4 渲染进度有推进', maxPct + '% · ' + lastText);
ok(mask && !mask.classList.contains('on'), 'Z5 进度窗已关闭（渲染流程结束）');
const r = window.__wbLast || {};
ok(r.ok === true, 'Z6 BlueMap 渲染成功并开出预览窗口', JSON.stringify(r).slice(0, 120));
ok(typeof r.url === 'string' && r.url.indexOf('http://127.0.0.1:') === 0, 'Z7 预览地址是本地服务器', r.url || '');

const pass = lines.filter(l => l.startsWith('PASS')).length;
const fail = lines.filter(l => l.startsWith('FAIL')).length;
return { ok: fail === 0, summary: pass + '/' + (pass + fail) + ' PASS', lines };
