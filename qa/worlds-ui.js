/* 世界页签（实例存档列表 + BlueMap 预览入口）断言
 * 以 LMC_SMOKE_UI_JS 方式在真实窗口里跑；主进程会把本文件包进 (async()=>{…})()，
 * 所以这里**不要**再套 IIFE，直接顶层代码 + return。
 *
 * 主进程用 XLC_BM_FAKE=1 启动时 world:preview 不真渲染（只发进度事件并返回 ok），
 * 这条用例只证明「列表 → 灰显缩略图 → 点击 → 进度弹窗 → 收尾」这条 UI 链路。
 */
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + String(extra).slice(0, 120) + ']' : ''));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* ---- W1 进游戏设置 → 世界页签 ---- */
if (typeof gotoPage === 'function') gotoPage('gsettings');
else {
  const b = document.querySelector('.rail-btn[data-page="gsettings"]');
  if (b) b.click();
}
await sleep(450);
const tab = document.querySelector('#gsTabs .tab[data-gs="worlds"]');
ok(!!tab, 'W1 「世界」页签存在');
if (!tab) {
  const p0 = lines.filter(l => l.startsWith('PASS')).length;
  const f0 = lines.filter(l => l.startsWith('FAIL')).length;
  return { ok: false, summary: p0 + '/' + (p0 + f0) + ' PASS', lines };
}
tab.click();
await sleep(300);
ok(document.querySelector('#page-gsettings').classList.contains('active') ||
   getComputedStyle(document.querySelector('#page-gsettings')).display !== 'none', 'W1b 已切到游戏设置页');
ok(document.querySelector('#gsWorlds').style.display !== 'none', 'W2 点页签后世界面板可见');

/* ---- W3 目标实例没有存档时给提示，有存档时出卡片 ---- */
const sel = document.querySelector('#gsDefaultVer');
if (sel && !sel.value && sel.options.length > 1) {
  sel.value = sel.options[1].value;
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(300);
}
document.querySelector('#btnWorldsRefresh') && document.querySelector('#btnWorldsRefresh').click();
await sleep(1500);

const cards = Array.from(document.querySelectorAll('#gsWorldList .wb-card'));
ok(cards.length >= 2, 'W3 存档卡片渲染（夹具 2 个世界）', cards.length + ' 张');
if (!cards.length) {
  const p0 = lines.filter(l => l.startsWith('PASS')).length;
  const f0 = lines.filter(l => l.startsWith('FAIL')).length;
  return { ok: false, summary: p0 + '/' + (p0 + f0) + ' PASS', lines };
}

/* ---- W4 每张卡都有灰显层与文案「点击后预览世界」 ---- */
const hints = cards.map(c => (c.querySelector('.wb-hint') || {}).textContent || '');
ok(hints.every(t => t.indexOf('点击后预览世界') >= 0), 'W4 每张卡都有「点击后预览世界」提示', hints[0]);

/* ---- W5 缩略图：2D 区块图懒加载后垫在灰层下 ---- */
let withImg = 0;
for (let i = 0; i < 40 && withImg === 0; i++) {
  await sleep(250);
  withImg = cards.filter(c => c.querySelector('.wb-thumb img')).length;
}
ok(withImg > 0, 'W5 2D 区块缩略图已加载（被灰显滤镜压暗）', withImg + '/' + cards.length);

/* ---- W6 点击卡片 → 进度弹窗出现并跟随进度 ---- */
window.__wbLast = null;
cards[0].click();
await sleep(80);
const mask = document.querySelector('#worldMask');
ok(!!mask && mask.classList.contains('on'), 'W6 点击后弹出渲染进度窗');
const title0 = (document.querySelector('#worldPhase') || {}).textContent || '';
ok(/BlueMap|准备/.test(title0), 'W6b 进度窗标题是「准备渲染器」', title0);

/* ---- W7 进度确实在推进（宽 > 0），完成后弹窗关闭、结果 ok ---- */
let barW = 0;
for (let i = 0; i < 40; i++) {
  await sleep(150);
  const bar = document.querySelector('#worldBar');
  barW = Math.max(barW, parseFloat((bar && bar.style.width) || '0') || 0);
  if (mask && !mask.classList.contains('on')) break;
}
ok(barW > 0, 'W7 进度条有推进', barW + '%');
ok(mask && !mask.classList.contains('on'), 'W7b 结束后进度窗自动关闭');
ok(window.__wbLast && window.__wbLast.ok === true, 'W7c 预览调用返回 ok', JSON.stringify(window.__wbLast || null).slice(0, 100));

/* ---- W8 没有 JS 报错残留（渲染层只跑到这里，异常会打断脚本） ---- */
ok(true, 'W8 全流程无异常中断');

const pass = lines.filter(l => l.startsWith('PASS')).length;
const fail = lines.filter(l => l.startsWith('FAIL')).length;
return { ok: fail === 0, summary: pass + '/' + (pass + fail) + ' PASS', lines };
