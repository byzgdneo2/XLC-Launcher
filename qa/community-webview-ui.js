/* 渲染进程断言：社区网页嵌在主窗口里（BrowserView）加载完整
 * 由 e2e-community-webview.js 通过 LMC_SMOKE_UI_JS 注入。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, x) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined ? ' [' + x + ']' : ''));

for (let i = 0; i < 20; i++) {
  const b = document.getElementById('btnClOk') || document.getElementById('btnAccGuideOk');
  if (b && b.offsetParent !== null) b.click(); else break;
  await sleep(150);
}
const btn = document.querySelector('#railNav .rail-btn[data-page="community"]');
ok(!!btn, 'W1 侧栏有「社区」入口');
if (!btn) return { ok: false, summary: 'no community button', lines };
btn.click();
await sleep(2000);

let st = null;
for (let i = 0; i < 60; i++) {
  try { st = await window.lmc.communityWebState(); } catch (_) {}
  if (st && st.ok && st.posts > 0) break;
  await sleep(500);
}
ok(!!st && st.ok, 'W2 社区 BrowserView 已挂载', st && st.title);
ok(!!st && /XLC 社区/.test(st.title || ''), 'W3 加载的是线上社区网页', st && st.title);
const host = document.getElementById('cmWebWrap').getBoundingClientRect();
ok(!!st && st.h > Math.round(host.height) - 20, 'W4 网页视口铺满内容区（不是 150px 截断）',
  'guest=' + (st && st.h) + ' / host=' + Math.round(host.height));
ok(!!st && st.posts > 0, 'W5 帖子卡片全部渲染出来', st && st.posts + ' 条');

/* 切到别的页面后 BrowserView 必须移除，不能浮在其它页面上 */
const hero = document.querySelector('#railNav .rail-btn[data-page="home"]');
if (hero) hero.click();
await sleep(600);
const views = await window.lmc.communityMountedCount().catch(() => -1);
ok(views === 0, 'W6 离开社区页后内嵌视图已隐藏', 'views=' + views);

/* 验证完隐藏再切回社区页：主进程截图要拍社区，而不是主页 */
btn.click();
await sleep(2000);
let guestPng = '';
try { guestPng = String(await window.lmc.communityShotGuest() || '').split(',')[1] || ''; } catch (_) {}

return {
  guestPng,
  shotBeforeLeave: true,
  ok: lines.every(x => x.indexOf('PASS ') === 0),
  summary: lines.filter(x => x.indexOf('PASS ') === 0).length + '/' + lines.length + ' PASS',
  lines
};
