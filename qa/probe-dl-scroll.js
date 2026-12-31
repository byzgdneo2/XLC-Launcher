/* 探针：下载页到底有没有可滚动内容（右摇杆滚轮用例 G69/G70 依赖它）
 * 只在排查「G69/G70 报 0px」时用，不参与回归。
 * 跑法：本文件是渲染层脚本，需由主进程以 LMC_SMOKE_UI_JS 加载 —— 见 qa/probe-dl-run.js */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const out = {};

gotoPage('download');
await sleep(900);
/* 和 gamepad-ui.js 第 18 段完全一样的等待条件：等下载页真长出可滚内容 */
for (let i = 0; i < 24; i++) {
  const vl = document.querySelector('#verList'), ct = document.querySelector('#content');
  if ((vl && vl.scrollHeight > vl.clientHeight + 60) || (ct && ct.scrollHeight > ct.clientHeight + 60)) break;
  await sleep(500);
}
const vl = document.querySelector('#verList'), ct = document.querySelector('#content');
out.activePage = (document.querySelector('.page.active') || {}).id || '';
out.win = window.innerWidth + 'x' + window.innerHeight;
out.dpr = window.devicePixelRatio;
out.content = ct ? ('scrollH=' + ct.scrollHeight + ' clientH=' + ct.clientHeight + ' cls=' + ct.className) : 'none';
out.verList = vl ? ('scrollH=' + vl.scrollHeight + ' clientH=' + vl.clientHeight +
  ' kids=' + vl.children.length + ' htmlLen=' + vl.innerHTML.length +
  ' txt="' + (vl.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 70) + '"') : 'none';
const el = document.elementFromPoint(Math.round(window.innerWidth / 2), Math.round(window.innerHeight / 2));
out.centerEl = el ? ((el.id ? '#' + el.id : '(no-id)') + ' cls=' + (typeof el.className === 'string' ? el.className : '') + ' <' + el.tagName + '>') : 'none';
out.scrollableCenter = !!el && !!(el.closest('#verList') || el.closest('#content'));

return { ok: true, lines: ['[PROBE] ' + JSON.stringify(out, null, 1)], summary: 'probe-dl-scroll' };
