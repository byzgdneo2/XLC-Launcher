/* 模组中文化 UI 测试（由 qa/e2e-modzh.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-modzh.js
 * 覆盖：搜索框中文提示、PCL 式标题区（主标题 + 原名/版次副标题）、搜索结果显示中文名、
 *       副标题承载英文原名、纯英文搜索不受影响 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));

gotoPage('download');
await sleep(400);

/* ---- 1. 搜索框提示语 ---- */
const ph = $('#resSearch').getAttribute('placeholder') || '';
ok(/支持中文/.test(ph), 'Z1 MOD 搜索框提示语标明支持中文', ph);
const ph2 = $('#mpSearch').getAttribute('placeholder') || '';
ok(/支持中文/.test(ph2), 'Z2 整合包搜索框提示语标明支持中文', ph2);

/* ---- 1b. 目标版本下拉：首项必须是「全部」且默认选中（下载不强制挑版本） ---- */
/* snapshot3 起安装 MOD 必须先选版本，「全部」只保留搜索语义；校验 value 与「全部」 */
const tsel = $('#resTarget');
const firstOpt = tsel.options[0];
ok(firstOpt && firstOpt.value === '__all__' && /^全部/.test(firstOpt.textContent.trim()),
  'Z13 目标版本下拉首项为「全部」', firstOpt ? firstOpt.value + '/' + firstOpt.textContent.trim() : 'n/a');
ok(tsel.value === '__all__', 'Z14 「全部」为默认选中项（无需先装版本）', tsel.value);
/* 选「全部」时搜索请求不应带版本/加载器筛选 */
const tiAll = (() => {
  const before = tsel.value;
  tsel.value = '__all__';
  const v = tsel.value;
  tsel.value = before;
  return v;
})();
ok(tiAll === '__all__', 'Z15 「全部」可被选中并保持', tiAll);

/* ---- 2. 中文搜索：真实发一次请求，等结果渲染 ---- */
function rows() { return Array.from($$('#resList .res-row')); }
function firstTitle() {
  const r = rows()[0];
  if (!r) return '';
  const m = r.querySelector('.res-title-main');
  const s = r.querySelector('.res-title-subs');
  return (m ? m.textContent : '') + '|' + (s ? s.textContent : '');
}
async function searchFor(q, tries) {
  const inp = $('#resSearch');
  const before = firstTitle();               /* 换词前后必须内容真的变了才算搜完 */
  inp.value = q;
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  for (let i = 0; i < (tries || 120); i++) {
    await sleep(250);
    const box = $('#resList').textContent || '';
    if (/正在搜索|加载中/.test(box)) continue;
    if (!rows().length) continue;
    if (firstTitle() !== before) return true;
  }
  return false;
}
function rowTitles() {
  return rows().slice(0, 8).map(r => {
    const m = r.querySelector('.res-title-main');
    const s = r.querySelector('.res-title-subs');
    return { main: m ? m.textContent.trim() : '', sub: s ? s.textContent.trim() : '', all: (r.querySelector('.res-name') || {}).textContent || '' };
  });
}

const got = await searchFor('小地图', 160);
ok(got, 'Z3 中文「小地图」能搜出结果', '共 ' + rows().length + ' 条');

/* 结果里应出现中文名（内置库命中的条目） */
const titles = rowTitles();
ok(titles.some(t => /[\u4e00-\u9fff]/.test(t.main)), 'Z4 搜索结果主标题出现中文名', titles.slice(0, 3).map(t => t.main).join(' | ').slice(0, 90));
/* PCL 式副标题：中文名条目应把英文原名放副标题 */
ok(titles.some(t => t.sub && /[A-Za-z]{3}/.test(t.sub)), 'Z5 副标题承载英文原名', titles.filter(t => t.sub).slice(0, 3).map(t => t.sub).join(' | ').slice(0, 90));

/* ---- 3. 纯英文搜索：sodium 应显示内置中文名「钠」+ 副标题 Sodium ---- */
const got2 = await searchFor('sodium', 160);
ok(got2, 'Z6 英文「sodium」正常搜出结果', '共 ' + rows().length + ' 条');
const t2 = rowTitles();
ok(t2.some(t => /钠/.test(t.main)), 'Z7 sodium 的主标题带内置中文名', t2.slice(0, 3).map(t => t.main).join(' | ').slice(0, 90));
ok(!/中文搜索已自动匹配/.test($('#resList').textContent || ''), 'Z8 不再显示自造的「中文搜索已自动匹配」提示条');

/* ---- 4. 中文库可被渲染层读到（间接验证搜索链路） ---- */
const got3 = await searchFor('物品管理器', 160);
ok(got3, 'Z9 中文「物品管理器」能搜出结果', '共 ' + rows().length + ' 条');
const t3 = rowTitles();
ok(t3.some(t => /物品管理器|JEI|REI|EMI/i.test(t.main)), 'Z10 结果与物品管理器相关', t3.slice(0, 4).map(t => t.main).join(' | ').slice(0, 110));

/* ---- 5. PCL 式底栏：来源 / 下载量 ---- */
const meta = rows()[0] ? (rows()[0].querySelector('.res-meta') || {}).textContent || '' : '';
ok(/Modrinth|CurseForge/.test(meta), 'Z11 底栏显示来源', meta.slice(0, 50));
ok($$('#resList .res-row .res-meta .res-dl').length > 0, 'Z12 底栏显示下载量');

/* ---- 6. 中文关键词提示条：让用户看得见实际搜的英文词 ----
 * （「钅」那种词搜不出来时，用户最需要知道的就是「你到底拿什么去搜了」） */
const noteEl = $('#resList .res-zhnote');
ok(!!noteEl && /中文「.+」/.test(noteEl.textContent || '') && /按关键词 [A-Za-z0-9]/.test(noteEl.textContent || ''),
  'Z16 中文查询显示「按关键词 … 搜索」提示条', noteEl ? noteEl.textContent.slice(0, 60) : '无');

/* ---- 7. 词库没收录的中文词：不允许把上游「全站热门」当搜索结果 ----
 * 实测 CurseForge 会把不认识的 CJK 串当空条件，返回下载量前 100 名（JEI / Mouse Tweaks…），
 * 屏幕上看着和「根本没搜索」一模一样。现在中文没解析出英文词时 CF 直接跳过。 */
const rNeedle = await window.lmc.modrinthSearch({ query: '钅', type: 'mod', source: 'all', page: 1 });
ok(rNeedle.ok && rNeedle.hits.length === 0, 'Z17 未收录的单个汉字不返回「全站热门」冒充结果',
  'hits=' + rNeedle.hits.length + ' 前几条=' + rNeedle.hits.slice(0, 2).map(h => h.title).join('/'));
ok(rNeedle.zhMiss === true, 'Z18 该情况标记 zhMiss（界面据此给建议，而不是只说「没有匹配」）', String(rNeedle.zhMiss));

/* 界面上要给出人话建议 */
const inpN = $('#resSearch');
inpN.value = '钅';
inpN.dispatchEvent(new Event('input', { bubbles: true }));
let needleTx = '';
for (let i = 0; i < 80; i++) {
  await sleep(250);
  needleTx = $('#resList').textContent || '';
  if (/没找到|没有匹配/.test(needleTx)) break;
}
ok(/没找到与「钅」相关/.test(needleTx) && /英文名/.test(needleTx), 'Z19 搜不到时提示换更完整的词或英文名',
  needleTx.replace(/\s+/g, ' ').slice(0, 80));

/* ---- 8. 词库没收录但有翻译的中文词：翻译成英文再搜（钠 → Sodium） ---- */
const rSodium = await window.lmc.modrinthSearch({ query: '钠', type: 'mod', source: 'all', page: 1 });
ok(/sodium/i.test(rSodium.zhQuery || ''), 'Z20 中文「钠」翻译成英文关键词再搜', rSodium.zhQuery);
ok(rSodium.hits.length > 0 && rSodium.hits.some(h => /sodium/i.test(h.title || '')), 'Z21 「钠」能搜到 Sodium 相关结果',
  'hits=' + rSodium.hits.length + ' 首条=' + (rSodium.hits[0] ? rSodium.hits[0].title : ''));

/* ---- 9. 输入法组合期间不许发请求，提交后必须发（「打完字没搜索」的根因） ----
 * 组合中 value 里只有拼音/半个字，搜出去必然 0 条；而且旧回包会盖掉提交后那次正确结果。
 * 这里用真实的 CompositionEvent 走一遍：compositionstart 后 700ms 界面必须还停在旧结果。 */
const inpI = $('#resSearch');
await searchFor('sodium', 160);          /* 先让列表里有结果，才能判断「组合期间结果没变」 */
const titleBefore = firstTitle();
inpI.value = 'quark';
inpI.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
inpI.dispatchEvent(new Event('input', { bubbles: true }));
await sleep(700);
const midTx = $('#resList').textContent || '';
ok(!/正在搜索/.test(midTx) && firstTitle() === titleBefore, 'Z22 输入法组合中不发搜索请求（不拿拼音串去搜）',
  midTx.replace(/\s+/g, ' ').slice(0, 40));
inpI.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
let fired = false;
for (let i = 0; i < 160; i++) {
  await sleep(100);
  const t = $('#resList').textContent || '';
  if (/正在搜索/.test(t) || firstTitle() !== titleBefore) { fired = true; break; }
}
ok(fired, 'Z23 输入法提交后一定会重新搜索');

/* ---- Z24 综合源跨源去重：同一个 MOD（两源都收录）不该并排出现两条 ---- */
/* 1.3-snapshot3 起把「同一个项目」合并成一条，保留的是**原本排得更靠前**的那条
   （下载量高的在前；一样时优先 Modrinth），所以去重不会打乱列表顺序。
   这里直接打主进程的真实合并结果，看 CurseForge 那批里还有没有与 Modrinth 撞名/撞 slug 的。 */
const allRes = await window.lmc.modrinthSearch({ source: 'all', query: 'sodium', type: 'mod', page: 1 });
const nk = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const aHits = (allRes && allRes.hits) || [];
const mrSlug = new Set(aHits.filter(h => h.src === 'modrinth').map(h => nk(h.slug)).filter(Boolean));
const mrTitle = new Set(aHits.filter(h => h.src === 'modrinth').map(h => nk(h.title)).filter(Boolean));
const crossDup = aHits.filter(h => h.src === 'curseforge' &&
  ((nk(h.slug) && mrSlug.has(nk(h.slug))) || (nk(h.title) && mrTitle.has(nk(h.title)))));
ok(!!allRes && allRes.ok && aHits.length > 0 && crossDup.length === 0,
  'Z24 综合源里两源都收录的 MOD 只保留一条（跨源去重生效）',
  'hits=' + aHits.length + ' 跨源重复=' + crossDup.length +
  (crossDup.length ? '（' + crossDup.map(h => h.title).join(' / ') + '）' : ''));

/* 去重后仍须按下载量降序：早先固定留 Modrinth 的写法会让被合并的项目整体后移，
   后面的长尾条目顶上来 —— 用户看到的就是「整个列表都变了」。这里守住排序不被去重打乱。 */
const dlSeq = aHits.map(h => h.downloads || 0);
const descOk = dlSeq.every((v, i) => i === 0 || dlSeq[i - 1] >= v);
ok(descOk, 'Z25 去重后仍按下载量降序（列表顺序不被打乱）',
  dlSeq.slice(0, 5).join('>') + '…');

const fail = lines.filter(l => l.indexOf('FAIL') === 0);
lines.push('[UI-JS] ' + (fail.length === 0 ? 'PASS' : 'FAIL') + ' · ' + (lines.length - fail.length) + '/' + lines.length + ' PASS');
lines.forEach(l => console.log(l));
/* 主进程把本脚本包进 (async () => { ... })() 执行，判定依据是这个 return 值 */
return { ok: fail.length === 0, lines, summary: '模组中文化（PCL 式页面）' + (lines.length - fail.length) + '/' + lines.length + ' 通过' };
