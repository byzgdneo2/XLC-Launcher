/* 插件页面（page.html）UI 测试脚本（由 main.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-plugin-page.js
 * 断言协议与 plugins-ui.js 相同：ok() 收集、结尾 return { ok, lines, summary }。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const vis = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; };
const R = [];
function ok(cond, name, detail) { R.push((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' · ' + (detail == null ? '' : detail))); }

/* 假插件 qa-page 由运行器预置（有 page.html + Images/Logo.png，无面板）。
   启动初始化会 renderPlugins(true) → refreshPluginPages 装侧栏入口，轮询等它出现。 */
let btn = null;
for (let i = 0; i < 48 && !btn; i++) {
  btn = document.querySelector('#railNav .rail-btn[data-page="plugin-qa-page"]');
  if (!btn) await sleep(250);
}
ok(!!btn, 'P1 侧栏出现插件页面入口（page.html 被认出来）', btn ? 'ok' : '等了 12 秒没出现（启动时 refreshPluginPages 没跑？）');
const plgBtn = document.querySelector('#railNav .rail-btn[data-page="plugins"]');
ok(!!plgBtn && btn && btn.previousElementSibling === plgBtn, 'P2 入口插在「插件」按钮后面（侧栏顺序约定）',
  btn ? ('前一个=' + ((btn.previousElementSibling || {}).dataset || {}).page) : '没有按钮');
ok(!!btn && !!btn.querySelector('img.rail-img'), 'P3 入口图标用的是插件 Images/Logo.png', btn ? (btn.querySelector('img') || {}).src : '');
ok(!!btn && /测试页面/.test(btn.title), 'P4 侧栏名字来自清单 pageTitle', btn ? btn.title : '');

/* 点击入口 → 主窗口内切换（不开新窗口） */
if (btn) btn.click();
await sleep(500);
ok((document.querySelector('.page.active') || {}).id === 'page-plugin-qa-page', 'P5 点入口切到插件页面（pane 激活）',
  (document.querySelector('.page.active') || {}).id);
ok(vis('#page-plugin-qa-page'), 'P6 页面在主窗口内容区里显示（没有开新窗口）');
ok(/测试页面/.test((document.querySelector('#page-plugin-qa-page .pp-title') || {}).textContent || ''),
  'P7 页面顶部标题条显示插件页名');

/* webview 懒创建 + 属性正确 */
let wv = null;
for (let i = 0; i < 60 && !wv; i++) {
  wv = document.querySelector('#pp-host-qa-page webview');
  if (!wv) await sleep(250);
}
ok(!!wv, 'P8 进入页面后懒创建了 <webview>', wv ? 'ok' : '等了 15 秒没出现');
if (wv) {
  ok(wv.getAttribute('partition') === 'persist:xlc-plugin-qa-page', 'P9 webview 用插件自己的 session 分区', wv.getAttribute('partition'));
  ok(/plugin-preload\.js$/.test(String(wv.getAttribute('preload') || '')), 'P10 webview 挂了插件桥 preload（window.xlcPlugin）', wv.getAttribute('preload'));
}

/* guest 里的 page.js 会 info() → storage.set('page','alive:qa-page')，
   跨进程核对由运行器读插件目录的 .xlc-data.json —— 这里等 guest 跑完即可。 */
await sleep(2500);

/* 停用 → 入口和页面一起消失；再启用 → 入口回来。都走真实 UI（点卡片上的开关），
   与用户操作一致 —— 直接调 IPC 不会触发列表刷新，状态会错乱。 */
gotoPage('plugins');
await sleep(700);
let sw = document.querySelector('#pluginsList .plg-sw[data-sw="qa-page"]');
ok(!!sw, 'P11 前置：插件页里有 qa-page 的开关（插件列表正常）', sw ? 'ok' : '没找到开关');
if (sw) {
  sw.click();   /* 停用 */
  await sleep(1000);
  const gone = !document.querySelector('#railNav .rail-btn[data-page="plugin-qa-page"]');
  ok(gone, 'P11b 停用插件后侧栏入口跟着消失', gone ? 'ok' : '入口还在');
  sw = document.querySelector('#pluginsList .plg-sw[data-sw="qa-page"]');   /* 列表重建过，重新拿 */
  if (sw) sw.click();   /* 再启用 */
  let back = null;
  for (let i = 0; i < 20 && !back; i++) {
    await sleep(300);
    back = document.querySelector('#railNav .rail-btn[data-page="plugin-qa-page"]');
  }
  ok(!!back, 'P12 停用再启用后侧栏入口回来（refreshPluginPages 随列表重建）',
    back ? 'ok' : ('6 秒没回来 · PLG.on=' + JSON.stringify(PLG.on && PLG.on['qa-page']) +
      ' · items=' + PLUGIN_PAGES.items.map(x => x.id).join(',') +
      ' · third=' + (PLG.third || []).filter(p => p.hasPage).map(p => p.id + ':' + (PLG.on[p.id] !== false)).join(',')));
}

const fail = R.filter(l => l.startsWith('FAIL'));
return {
  ok: !fail.length,
  lines: R,
  summary: (R.length - fail.length) + '/' + R.length + ' PASS' + (fail.length ? ' · 失败项: ' + fail.join(' ; ') : '')
};
