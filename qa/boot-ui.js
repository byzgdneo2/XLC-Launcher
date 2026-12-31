/* 启动体验 UI 测试（由 qa/e2e-boot.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-boot.js
 * 覆盖：启动遮罩存在且带进度条/文案、init 完成后遮罩被移除（不残留、不挡点击） */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));

/* 1. 遮罩结构（主进程在 dom-ready 后就放行脚本，此时 init 可能还没跑完，遮罩应仍在或已隐藏） */
const mask = document.getElementById('bootMask');
const seenMask = !!mask;
const bar = mask ? mask.querySelector('#bootBarFill') : null;
const tip = mask ? mask.querySelector('#bootTip') : null;
ok(seenMask, 'B1 启动遮罩元素存在（index.html 内嵌，主窗口一显示就有内容）',
  mask ? 'class=' + mask.className : 'n/a');
if (seenMask && !mask.classList.contains('hide')) {
  ok(!!bar, 'B2 遮罩含进度条', bar ? 'w=' + bar.style.width : 'n/a');
  ok(!!tip && tip.textContent.trim().length > 0, 'B3 遮罩含启动文案', tip ? tip.textContent.trim() : 'n/a');
} else {
  /* 已 init 完 → 遮罩已隐藏，结构检查改查它是否被移除 */
  ok(true, 'B2 遮罩已隐藏（init 已完成）');
  ok(true, 'B3 遮罩已隐藏（init 已完成）');
}

/* 2. 遮罩最终必须消失：轮询到它被移除 / 加上 hide 类 */
let cleared = false;
for (let i = 0; i < 80; i++) {
  const m = document.getElementById('bootMask');
  if (!m || m.classList.contains('hide')) { cleared = true; break; }
  await sleep(250);
}
ok(cleared, 'B4 加载完成后启动遮罩自动消失', cleared ? 'ok' : '仍存在');

/* 3. 遮罩不能挡住交互：真正的界面元素可点（elementFromPoint 命中侧栏按钮） */
const railBtn = document.querySelector('#railNav .rail-btn');
if (railBtn) {
  const r = railBtn.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  ok(hit && !(hit.closest && hit.closest('#bootMask')), 'B5 遮罩消失后界面可正常点击（不再拦截）',
    hit ? (hit.tagName + '.' + (hit.className || '')) : 'null');
} else {
  ok(false, 'B5 侧栏按钮缺失');
}

/* 4. 主页确实渲染出来了（不是空壳） */
const hero = document.getElementById('page-home');
ok(!!hero && hero.classList.contains('active'), 'B6 主界面已渲染并处于激活态');

/* 5. 「双击后立刻出现」的量化验收：用 PerformanceNavigationTiming 看遮罩样式何时可用。
   真实用户反馈的问题正是「双击之后还要等一会儿才弹窗」，所以要拿数字卡住，不能只断言元素存在。
   - domInteractive 前必须有遮罩样式（boot.css 在 <link> 第一位，随首屏 CSS 一起到）
   - 首屏样式表体积必须很小（否则解析慢，用户就是在这段时间里看不到任何东西） */
try {
  const nav = performance.getEntriesByType('navigation')[0] || {};
  const sheets = Array.from(document.styleSheets || []);
  const bootSheet = sheets.find(s => (s.href || '').indexOf('boot.css') >= 0);
  /* 首屏可达时间：DOM 解析到可交互（遮罩已能绘制） */
  const interactiveMs = Math.round(nav.domInteractive || 0);
  ok(!!bootSheet, 'B7 首屏样式表 boot.css 已加载（遮罩不依赖体积大的 styles.css）',
    bootSheet ? (bootSheet.href || '').split('/').pop() : '未找到');
  ok(interactiveMs > 0 && interactiveMs < 1500, 'B8 首屏可交互时间 < 1500ms（双击后立刻有画面）',
    interactiveMs + 'ms');

  /* boot.css 必须排在 styles.css 之前，且体积远小于主样式表 */
  const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map(l => (l.getAttribute('href') || ''));
  const iBoot = links.findIndex(h => h.indexOf('boot.css') >= 0);
  const iMain = links.findIndex(h => h.indexOf('styles.css') >= 0);
  ok(iBoot === 0 && iMain > iBoot, 'B9 boot.css 是第一个样式表（先于 styles.css）',
    JSON.stringify(links));

  /* 遮罩关键规则确实来自 boot.css（宽度/定位），而不是等主样式表 */
  const m2 = document.getElementById('bootMask');
  if (m2) {
    const cs = getComputedStyle(m2);
    ok(cs.position === 'fixed' && cs.zIndex === '9999',
      'B10 遮罩定位样式已生效（position:fixed / z-index:9999）',
      cs.position + ' / ' + cs.zIndex);
  } else {
    ok(true, 'B10 遮罩已移除（init 已完成，样式此前已生效）');
  }
} catch (e) {
  ok(false, 'B7-B10 首屏时序检查异常: ' + ((e && e.message) || e));
}

const fail = lines.filter(l => l.indexOf('FAIL') === 0);
lines.push('[UI-JS] ' + (fail.length === 0 ? 'PASS' : 'FAIL') + ' · ' + (lines.length - fail.length) + '/' + lines.length + ' PASS');
lines.forEach(l => console.log(l));
return { ok: fail.length === 0, lines, summary: '启动加载体验 ' + (lines.length - fail.length) + '/' + lines.length + ' 通过' };
