/* 渲染进程断言：启动器内嵌社区（BrowserView）真实画面 —— 公测宣传片素材
 * 由 shot-cm-embed.js 通过 LMC_SMOKE_UI_JS 注入。
 * 流程：关引导 → 点侧栏「社区」→ 等线上社区页在窗口内加载完 → 截图。
 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, x) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined ? ' [' + x + ']' : ''));

/* 关掉首次引导弹窗 */
for (let i = 0; i < 20; i++) {
  const b = document.getElementById('btnClOk') || document.getElementById('btnAccGuideOk');
  if (b && b.offsetParent !== null) b.click(); else break;
  await sleep(150);
}

const btn = document.querySelector('#railNav .rail-btn[data-page="community"]');
ok(!!btn, 'E1 侧栏有「社区」入口');
if (!btn) return { ok: false, summary: 'no community button', lines };

btn.click();
await sleep(2500);

/* 等 BrowserView 里的线上社区页真正加载出来 */
let st = null;
for (let i = 0; i < 60; i++) {
  try { st = await window.lmc.communityWebState(); } catch (_) {}
  if (st && st.ok && st.posts > 0) break;
  await sleep(500);
}
ok(!!st && st.ok, 'E2 社区页已在启动器内挂载', st && st.title);
ok(!!st && st.posts > 0, 'E3 帖子渲染出来', st && (st.posts + ' 条'));

/* 多等一会儿，让 guest 页面把云端内容拉完（线上社区同步约需 4~5 秒） */
await sleep(6000);
try { st = await window.lmc.communityWebState(); } catch (_) {}

/* 截 guest 页面（社区内容区）—— 单独存一份，主窗口截图里也能看到 BrowserView */
let guestPng = '';
try { guestPng = String(await window.lmc.communityShotGuest() || '').split(',')[1] || ''; } catch (_) {}
ok(!!guestPng, 'E4 社区内容区截图已获取', guestPng ? (guestPng.length + ' B') : '空');

/* BrowserView 是独立原生层，主窗口 capturePage 拍不到它；
   这里改用 guest 截图，主进程会把 guestPng 存成 community-guest.png。 */
return {
  guestPng,
  shotBeforeLeave: true,
  ok: lines.every(x => x.indexOf('PASS ') === 0),
  summary: lines.filter(x => x.indexOf('PASS ') === 0).length + '/' + lines.length + ' PASS',
  lines
};
