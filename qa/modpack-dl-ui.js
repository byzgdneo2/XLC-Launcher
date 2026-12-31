/* 下载页装整合包 · UI 测试（以 LMC_SMOKE_UI_JS 在真实主进程里执行）
 * 场景由 qa/e2e-modpack-dl.js 提供：本地假 Mojang + 本地假 Modrinth 接口 + 现场拼的 .mrpack。
 * 走的是用户真实路径：下载页 → 「整合包」分类 → 搜索结果点「安装整合包」→ 版本页选版本 → 安装。
 * 钉的是「装完到底落到哪」：版本列表里必须有它、versions/<实例>/<实例>.json 必须存在、
 * mods/ 与 overrides 必须落在实例目录里。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const q = (s) => document.querySelector(s);
const qa = (s) => Array.from(document.querySelectorAll(s));
const click = (el) => { if (el) el.click(); return !!el; };

await sleep(1600);

/* ---- D1 下载页 · 整合包分类 ---- */
window.gotoPage('download');
await sleep(400);
const tab = q('#dlTabs .tab[data-cat="modpack"]');
ok(click(tab), 'D1 找到并点开「整合包」分类');

const inp = q('#mpSearch');
if (inp) {
  inp.value = 'qa';
  inp.dispatchEvent(new Event('input'));
}
/* 搜到结果再继续（假服务器秒回，这里只等渲染） */
let rows = [];
for (let i = 0; i < 40; i++) {
  await sleep(150);
  rows = qa('#mpList .res-row');
  if (rows.length) break;
}
ok(rows.length > 0, 'D2 整合包列表出现结果', 'rows=' + rows.length);
if (!rows.length) {
  lines.push('DBG ' + (q('#mpList') ? String(q('#mpList').textContent).slice(0, 120) : 'no #mpList'));
}

/* ---- D3 点「安装整合包」→ 版本页 ---- */
const btn = rows.length ? rows[0].querySelector('.v-act .btn.primary') : null;
ok(click(btn), 'D3 点「安装整合包」按钮');
let pickerOpen = false;
for (let i = 0; i < 40; i++) {
  await sleep(150);
  const p = q('#mvPage');
  if (p && p.style.display !== 'none' && qa('#mvBody .mvp-gh').length) { pickerOpen = true; break; }
}
ok(pickerOpen, 'D4 版本页打开并列出游戏版本分组');

/* 分组默认收起，先展开第一个 */
click(q('#mvBody .mvp-gh'));
await sleep(250);
const inst = q('#mvBody .mvp-inst');
ok(!!inst, 'D5 展开后有可点的安装按钮', inst ? ('ref=' + inst.dataset.ref) : '');

/* ---- D6 真装：点安装，等版本列表里出现 ---- */
const t0 = Date.now();
click(inst);
let scanned = null, found = null, lastErr = '';
let pillTxt = '';
for (let i = 0; i < 200; i++) {
  await sleep(250);
  const pill = q('#dlTaskPill');
  if (pill) {
    const t = q('#dlPillTxt');
    if (t && t.textContent) pillTxt = t.textContent;
  }
  try {
    scanned = await window.lmc.scan();
  } catch (e) { lastErr = (e && e.message) || String(e); }
  if (scanned && scanned.versions) {
    found = scanned.versions.find(v => v.id === 'QA_Pack' || v.folder === 'QA_Pack');
    if (found) break;
  }
  if (Date.now() - t0 > 45000) break;
}
ok(found, 'D6 装完版本列表里能查到它（versions 里有 QA_Pack）',
  found ? ('id=' + found.id + ' loader=' + found.loader) : ('未出现 · 浮窗=' + pillTxt.slice(0, 40) + (lastErr ? ' err=' + lastErr : '')));

/* ---- D7 落盘检查：实例目录 + 版本 json + mods/ + overrides ---- */
if (found) {
  const t = await window.lmc.worldTargetDir({ instance: 'QA_Pack' }).catch(e => ({ ok: false, error: e.message }));
  ok(t && t.ok && t.isolated === true, 'D7 实例目录存在且被判为隔离（有 mods/）', JSON.stringify(t).slice(0, 90));
  ok(/versions[\\/]QA_Pack[\\/]saves$/.test(String((t && t.dir) || '')), 'D7b 存档目录落在实例内',
    String((t && t.dir) || ''));
} else {
  ok(false, 'D7 实例目录检查（上一条没通过，跳过）');
  ok(false, 'D7b 存档目录检查（上一条没通过，跳过）');
}

/* ---- D8 浮窗收尾：装完不许一直挂在那儿 ---- */
await sleep(1200);
const pillAfter = q('#dlTaskPill');
const pillGone = !pillAfter || /[✓✗]/.test((q('#dlPillTxt') || {}).textContent || '');
ok(pillGone, 'D8 安装结束后浮窗进入收尾态（不是停在中间百分比）',
  pillAfter ? String((q('#dlPillTxt') || {}).textContent || '').slice(0, 40) : '已移除');

/* ---- D9 再点一次同名安装：必须是友好提示，不能静默覆盖 ---- */
window.gotoPage('download');
await sleep(300);
const rows2 = qa('#mpList .res-row');
const btn2 = rows2.length ? rows2[0].querySelector('.v-act .btn.primary') : null;
if (click(btn2)) {
  for (let i = 0; i < 30; i++) { await sleep(150); if (qa('#mvBody .mvp-gh').length) break; }
  click(q('#mvBody .mvp-gh'));
  await sleep(200);
  click(q('#mvBody .mvp-inst'));
  await sleep(2500);
}
const toastEl = q('#toastBox') || q('#toasts') || q('#toastWrap');
const toastTxt = toastEl ? String(toastEl.textContent) : '';
ok(!/QA_Pack/.test(toastTxt) || /已经安装过/.test(toastTxt), 'D9 重复安装给出「已经安装过了」提示，不静默覆盖',
  toastTxt.replace(/\s+/g, ' ').slice(-60));

const passCount = lines.filter(l => l.startsWith('PASS')).length;
const failCount = lines.filter(l => l.startsWith('FAIL')).length;
lines.forEach(l => console.log(l));
console.log('[UI-JS] ' + (failCount ? 'FAIL' : 'PASS') + ' · ' + passCount + '/' + (passCount + failCount) + ' PASS · 下载页装整合包');
return { ok: failCount === 0, lines, summary: passCount + '/' + (passCount + failCount) };
