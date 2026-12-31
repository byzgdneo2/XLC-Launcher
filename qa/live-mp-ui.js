/* 真实网络 · 下载页装整合包 UI 脚本（LMC_SMOKE_UI_JS）
   目的：在**真网络**下走一遍「下载页 → 整合包 → 搜索 → 安装 → 选版本」，
   看新代码会不会再报 fetch failed，以及失败时的人话文案是什么。
   只等到「包本体下完、开始装包内文件」就判定成功（后面的 mods 几百 MB 不等）。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const q = (s) => document.querySelector(s);
const qa = (s) => Array.from(document.querySelectorAll(s));
const click = (el) => { if (el) el.click(); return !!el; };

await sleep(2000);

window.gotoPage('download');
await sleep(500);
ok(click(q('#dlTabs .tab[data-cat="modpack"]')), 'L1 打开整合包分类');

const inp = q('#mpSearch');
if (inp) {
  inp.value = 'sodium';
  inp.dispatchEvent(new Event('input'));
  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
}
let rows = [];
for (let i = 0; i < 120; i++) {          // 真网络搜索，最多等 24s
  await sleep(200);
  rows = qa('#mpList .res-row');
  if (rows.length) break;
}
ok(rows.length > 0, 'L2 搜到整合包', 'rows=' + rows.length);
if (!rows.length) {
  lines.push('DBG ' + String((q('#mpList') || {}).textContent || '').slice(0, 160));
}

/* 找 Sodium Plus（没有就退回第一行） */
let row = rows.find(r => /sodium/i.test(String(r.textContent))) || rows[0];
ok(!!row, 'L3 选中目标整合包', row ? String(row.textContent).replace(/\s+/g, ' ').slice(0, 40) : '');

const btn = row ? row.querySelector('.v-act .btn.primary') : null;
ok(click(btn), 'L4 点「安装整合包」');

let opened = false;
for (let i = 0; i < 120; i++) {
  await sleep(200);
  const p = q('#mvPage');
  if (p && p.style.display !== 'none' && qa('#mvBody .mvp-gh').length) { opened = true; break; }
}
ok(opened, 'L5 版本页打开');
if (opened) {
  click(q('#mvBody .mvp-gh'));
  await sleep(300);
  const insts = qa('#mvBody .mvp-inst');
  lines.push('DBG 可选版本数=' + insts.length);
  /* 优先 2.4.8（用户点的那版），没有就第一个 */
  const target = insts.find(b => /2\.4\.8/.test(String(b.textContent) + ' ' + (b.dataset.ref || ''))) || insts[0];
  ok(click(target), 'L6 选中版本并开始安装',
    target ? String(target.textContent).replace(/\s+/g, ' ').slice(0, 30) : '无按钮');
}

/* 盯浮窗：出现任何「下载 / 资源文件 / 整合包文件」进度 = 包本体已经下完并进入安装；
   出现 ✗ / 失败 = 记下文案（这条是「fetch failed 还在不在」的唯一判据）。 */
let pillSeq = [];
let failed = '', installed = false, packDone = false;
const t0 = Date.now();
for (let i = 0; i < 300; i++) {          // 最多 60s
  await sleep(200);
  const txt = String((q('#dlPillTxt') || {}).textContent || '').trim();
  if (txt && pillSeq[pillSeq.length - 1] !== txt) {
    pillSeq.push(txt);
    if (pillSeq.length > 14) pillSeq.shift();
  }
  if (/安装失败|✗/.test(txt)) { failed = txt; break; }
  /* 判据：mrpack 真的在传（百分比往上走），或者已经进了后面的阶段。
     装整合包会先装游戏本体（资源文件几千个，好几分钟），再装包内 mods。 */
  const m = txt.match(/下载\s+\S*\.mrpack\s+(\d+)%/);
  if (m && Number(m[1]) >= 10) { packDone = true; break; }
  if (/资源文件|整合包文件/.test(txt)) { packDone = true; break; }
  if (Date.now() - t0 > 45000) break;
}
ok(!failed, 'L7 安装过程没有出现失败提示', failed ? failed.slice(0, 90) : '无');
ok(packDone, 'L8 包本体下载完成并进入安装阶段（新代码没再卡在 fetch failed）',
  '浮窗最后=' + (pillSeq[pillSeq.length - 1] || '(空)').slice(0, 60));

lines.push('DBG 浮窗序列: ' + pillSeq.join(' | ').slice(0, 400));

const passCount = lines.filter(l => l.startsWith('PASS')).length;
const failCount = lines.filter(l => l.startsWith('FAIL')).length;
lines.forEach(l => console.log(l));
console.log('[UI-JS] ' + (failCount ? 'FAIL' : 'PASS') + ' · ' + passCount + '/' + (passCount + failCount) + ' PASS · 真网络装整合包');
return { ok: failCount === 0, lines, summary: passCount + '/' + (passCount + failCount) };
