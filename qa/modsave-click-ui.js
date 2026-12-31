/* 「先选模组版本」界面轮（由 qa/e2e-modsave.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 流程：真实搜索 sodium → 点列表行「安装」→ 弹出版本选择（真实拉取版本列表）→
 *       点第一个版本「安装」→ 目标停在「全部」→ 冒烟另存为真实下载 → toast「已保存到」。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));

/* toast 收集：轮询会错过 3.4s 窗口，用 MutationObserver 盯住 */
const seenToasts = [];
try {
  new MutationObserver(muts => {
    for (const m of muts) for (const n of m.addedNodes) {
      if (n.nodeType === 1 && n.classList.contains('toast')) seenToasts.push(n.textContent);
    }
  }).observe($('#toasts'), { childList: true });
} catch (_) {}

gotoPage('download');
await sleep(400);

/* ---- 搜一个真实存在的 MOD（英文直查，不走中文翻译链路） ---- */
const inp = $('#resSearch');
inp.value = 'sodium';
inp.dispatchEvent(new Event('input', { bubbles: true }));
let rows = [];
let searched = false;
for (let i = 0; i < 140; i++) {
  await sleep(250);
  rows = Array.from($$('#resList .res-row'));
  const box = $('#resList').textContent || '';
  if (/正在搜索|加载中/.test(box)) continue;
  if (rows.length) { searched = true; break; }
}
ok(searched, 'B1 真实搜索出结果', rows.length + ' 行');
const instBtn = rows[0] && Array.from(rows[0].querySelectorAll('button')).find(b => /安装/.test(b.textContent) && !/整合包/.test(b.textContent));
ok(!!instBtn, 'B2 首行有「安装」按钮', instBtn ? instBtn.textContent.trim() : '无');

/* ---- 点安装 → 打开模组详情页（真实拉取项目信息 + 版本 + 前置） ---- */
instBtn.click();
let pageShown = false;
let pickBtns = [];
for (let i = 0; i < 120; i++) {
  await sleep(250);
  const page = $('#mvPage');
  if (page && page.style.display !== 'none') {
    pickBtns = Array.from($$('.mvp-inst'));
    if (pickBtns.length) { pageShown = true; break; }
  }
}
ok(pageShown, 'B3 点安装打开模组详情页（项目卡 + 版本列表）', pickBtns.length + ' 个版本');
ok(!!$('.mvp-hero h3'), 'B3a 顶部有项目卡（模组名 / 分类 / 下载量）', ($('.mvp-hero h3') || {}).textContent || '');
const firstName = ($('.mvp-row-n') || {}).textContent || '';
ok(firstName.length > 0, 'B4 版本行带版本号', firstName);
const rowMeta = ($('.mvp-row-m') || {}).textContent || '';
ok(/·/.test(rowMeta), 'B5 版本行带加载器/前置数/大小/更新时间等元信息', rowMeta);

/* ---- B3b~B3e 游戏版本标签（PCL 式：全部 + 每个游戏版本，不是加载器） ---- */
const tabs = Array.from($$('.mvp-tab'));
ok(tabs.length >= 2, 'B3b 顶部有游戏版本标签（全部 + 至少一个版本）',
  tabs.map(t => t.textContent.trim().replace(/\s+/g, ' ')).join(' | '));
const onTab = ($('.mvp-tab.on') || {}).textContent || '';
ok(/全部/.test(onTab), 'B3c 默认停在「全部」', onTab.replace(/\s+/g, ' '));
const gvTab = tabs.find(t => t.dataset.gv && t.dataset.gv !== '__all__');
if (!gvTab) {
  ok(false, 'B3d 找不到游戏版本标签', '');
} else {
  const allRows = $$('.mvp-row').length;
  const gv = gvTab.dataset.gv;
  gvTab.click();
  await sleep(300);
  const rowsG = Array.from($$('.mvp-row'));
  const allMatch = rowsG.length > 0 && rowsG.every(r => String(r.dataset.gv || '').split(',').indexOf(gv) >= 0);
  ok(allMatch, 'B3d 切到「' + gv + '」后只剩支持该版本的文件', rowsG.length + '/' + allRows);
  const allTab = Array.from($$('.mvp-tab')).find(t => t.dataset.gv === '__all__');
  allTab.click();
  await sleep(250);
  ok($$('.mvp-row').length === allRows, 'B3e 切回「全部」列表恢复完整', $$('.mvp-row').length + '/' + allRows);
}

/* ---- 选第一个版本 → 详情页收起 → 冒烟另存为真实下载 → 等「已保存到」toast ---- */
pickBtns = Array.from($$('.mvp-inst'));
const page = $('#mvPage');
pickBtns[0].click();
await sleep(400);
ok(!page || page.style.display === 'none', 'B6 选定版本后详情页收起', '');

let savedToast = '';
for (let i = 0; i < 240; i++) {
  await sleep(500);
  savedToast = seenToasts.find(t => /已保存到/.test(t)) || '';
  if (savedToast) break;
}
ok(!!savedToast, 'B7 真实下载完成并弹「已保存到」', savedToast);
ok(/\.jar/.test(savedToast), 'B8 toast 里是 jar 文件名', savedToast);

return { ok: lines.every(l => !l.startsWith('FAIL')), lines, summary: 'modsave 界面轮' };
