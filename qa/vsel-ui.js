/* 「选择版本」可用性 —— 鼠标与手柄两条路径都要能选中
 * 背景：版本下拉的行（.vsel-row）、下载页的版本行（.ver-row）都是 div + JS 点击监听，
 *       而手柄的 GP_SEL 只认 button/a/input 这类原生控件 → 手柄点不中它们。
 * 这里同时验证：① 鼠标真实点击（含命中测试，能发现被遮罩吞掉的情况）② 手柄焦点 / 光标能否命中 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const out = {};

gotoPage('home');
await sleep(2000);

/* 开机弹窗（公告 / 无账户引导）会盖住整个界面 —— 有它在就说明「点击无效」另有原因 */
out.maskOpen = document.querySelector('#modalMask').style.display !== 'none';
out.modalText = (() => {
  const b = document.querySelector('#modalBox');
  return out.maskOpen && b ? (b.innerText || '').replace(/\s+/g, ' ').slice(0, 60) : '';
})();

/* ---------------- ① 首页版本下拉：鼠标路径 ---------------- */
out.installedN = S.installed.length;
document.querySelector('#vselBtn').click();
await sleep(360);
const vsel = document.querySelector('#vsel');
const panel = document.querySelector('#vselPanel');
const ps = getComputedStyle(panel);
/* 面板可见性只看「有没有真的显示出来」：不再依赖 opacity / visibility 过渡
   （过渡在无窗口 / 软件渲染下可能不推进，那样面板会永远停在起始态） */
out.panelVis = ps.display + '/' + panel.getBoundingClientRect().height;
out.panelShown = ps.display !== 'none' && panel.getBoundingClientRect().height > 20;
out.rows = Array.from(panel.querySelectorAll('.vsel-row'));
out.rowN = out.rows.length;

const cur = document.querySelector('#selVersion').value;
const row = out.rows.find(r => !r.classList.contains('cur')) || out.rows[0];
if (row) {
  const b = row.getBoundingClientRect();
  const cx = Math.round(b.left + 30), cy = Math.round(b.top + b.height / 2);
  out.rowRect = [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)];
  /* 命中测试：真实鼠标点下去会落在谁身上 */
  const hit = document.elementFromPoint(cx, cy);
  out.hitEl = hit ? String(hit.className || hit.tagName).slice(0, 30) : 'null';
  out.hitIsRow = !!(hit && row.contains(hit));
  /* .vr-name 里还挂着加载器标签（<i class="vr-loader">），只取第一个文本节点 */
  const nameNode = row.querySelector('.vr-name');
  out.wantId = ((nameNode && nameNode.firstChild) ? nameNode.firstChild.textContent : '').trim();
  /* 手柄侧：焦点模式能不能落到这一行、光标模式能不能命中 */
  out.gpFocusHasRow = gpFocusables().some(e => e.classList && e.classList.contains('vsel-row'));
  out.gpCursorRow = (() => { const t = gpCursorTargetAt(cx, cy); return t ? String(t.className || t.tagName).slice(0, 30) : 'null'; })();
  /* 真实点击（完整冒泡链路） */
  row.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, button: 0 }));
  await sleep(420);
}
out.selAfter = document.querySelector('#selVersion').value;
out.closed = !document.querySelector('#vsel').classList.contains('open');

/* ---------------- ② 下载页版本列表 ---------------- */
gotoPage('download');
await sleep(400);
let vrows = [];
for (let i = 0; i < 20 && !vrows.length; i++) { await sleep(700); vrows = Array.from(document.querySelectorAll('#verList .ver-row')); }
out.dlRowN = vrows.length;
if (vrows.length) {
  const r0 = vrows[0];
  const b = r0.getBoundingClientRect();
  const cx = Math.round(b.left + 120), cy = Math.round(b.top + b.height / 2);
  const hit = document.elementFromPoint(cx, cy);
  out.dlHitEl = hit ? String(hit.className || hit.tagName).slice(0, 30) : 'null';
  out.dlHitInside = !!(hit && r0.contains(hit));
  out.dlGpFocus = gpFocusables().filter(e => e.classList && e.classList.contains('ver-row')).length;
  out.dlGpCursor = (() => { const t = gpCursorTargetAt(cx, cy); return t ? String(t.className || t.tagName).slice(0, 30) : 'null'; })();
  /* 点行体：打开「安装版本」整页（1.5-snapshot2 起从弹窗改成了整页，和模组版本页同一种形状） */
  r0.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, button: 0 }));
  await sleep(600);
  out.dlRowOpens = document.getElementById('ipPage').style.display !== 'none';
  out.dlModalVer = (document.getElementById('ipTitle') || {}).textContent || '';
  out.dlRows = document.querySelectorAll('#ipCards .ip-card').length;
  if (out.dlRowOpens) closeInstallPage();
}

/* ---------------- ②b 默认分类 ----------------
   原要求：进下载页默认就是「全部」，不用先手动切 tab。
   功能临时下架（FEATURE_OFF.downloadGame=true）后「全部」tab 置灰，默认迁到第一个可用分类（MOD）。
   同时锁住「HTML 标的 active」与「JS 的 dlCat」必须一致 —— 这两处写死不同值过（HTML 标全部、
   JS 按正式版筛），界面看着是全部、实际只出正式版，最难查。 */
out.activeCat = (() => {
  const a = document.querySelector('#dlTabs .tab.active');
  return a && a.dataset ? a.dataset.cat : '(无 active)';
})();
out.jsCat = typeof dlCat === 'string' ? dlCat : '(读不到)';
out.wantCat = (typeof FEATURE_OFF !== 'undefined' && FEATURE_OFF.downloadGame) ? 'mod' : 'all';
ok(out.activeCat === out.wantCat, '② 下载页默认选中分类（' + (out.wantCat === 'mod' ? '「全部」已下架，迁到 MOD' : '「全部」') + '）', out.activeCat);
ok(out.jsCat === out.activeCat, '② JS 的当前分类与 DOM 一致（不在两处写死默认值）', 'js=' + out.jsCat);
const snapIds = ((S.manifest && S.manifest.versions) || []).filter(v => v.type === 'snapshot').map(v => v.id);
/* 这里不能用 ③ 段才定义的 idOf（const 有 TDZ，会直接抛错）—— 就地取版本名 */
const shownIds = Array.from(document.querySelectorAll('#verList .ver-row')).map(r => {
  const n = r.querySelector('.v-name');
  return ((n && n.firstChild) ? n.firstChild.textContent : '').trim();
});
out.mixedTypes = shownIds.some(id => snapIds.includes(id));
ok(snapIds.length === 0 || out.mixedTypes, '② 默认「全部」：列表里确实混着预发布版本（不是只出正式版）',
  'shown=' + shownIds.length + ' snaps=' + snapIds.length + ' mixed=' + out.mixedTypes);

/* ---------------- ③ 版本列表置顶区：最新正式版 + 最新预览版 ----------------
   要求：这一对固定挂在列表最上面，不用切 tab 就能看到「现在最新的是什么」。
   来源必须是清单自带的 latest.release / latest.snapshot（不是按日期自己猜）。 */
const mLatest = (S.manifest && S.manifest.latest) || {};
/* 清单的 latest.release / latest.snapshot 可能同号（Mojang 把快照与正式发布在同一版本号上，
   实测 2026-12-09：两者都是 26.4），渲染层会去重成一枚置顶 —— 断言按清单实际集合来，
   不能写死「必须两条」，否则就绑死了上游的发布节奏。 */
const wantPins = [...new Set([mLatest.release, mLatest.snapshot].filter(Boolean))];
const pinRows = () => Array.from(document.querySelectorAll('#verList .ver-pin .ver-row'));
const idOf = (row) => { const n = row.querySelector('.v-name'); return ((n && n.firstChild) ? n.firstChild.textContent : '').trim(); };
out.pinN = pinRows().length;
out.pinInList = pinRows().map(r => (r.querySelector('.v-name').innerText || '').replace(/\s+/g, ' ').trim()).join(' | ');
out.pinIds = pinRows().map(idOf);
out.pinIdsOK = out.pinIds.length === wantPins.length && wantPins.every((id, i) => out.pinIds[i] === id);
out.pinFirstIsPin = (() => {
  const all = Array.from(document.querySelectorAll('#verList .ver-row'));
  return all.length > 0 && all[0].classList.contains('pinned');
})();
/* 不能重复：同一个版本 id 在列表里只能出现一行（置顶区给了就不该在下面再来一次） */
out.allIds = Array.from(document.querySelectorAll('#verList .ver-row')).map(idOf);
out.dupCount = out.allIds.length - new Set(out.allIds).size;
/* 搜索时不置顶，清空后恢复 */
out.pinNWhenSearch = -1;
out.pinNAfterClear = -1;
const searchInp = document.querySelector('#verSearch');
if (searchInp) {
  searchInp.value = 'snapshot';
  searchInp.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(150);
  out.pinNWhenSearch = pinRows().length;
  out.searchN = document.querySelectorAll('#verList .ver-row').length;
  searchInp.value = '';
  searchInp.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(150);
  out.pinNAfterClear = pinRows().length;
}

ok(!out.maskOpen, '① 启动弹窗已关闭（不挡界面）', out.modalText);
ok(out.installedN > 0, '① 有已安装实例', 'n=' + out.installedN);
ok(out.panelShown, '① 下拉面板真的显示出来了（不依赖动画是否推进）', out.panelVis);
ok(out.rowN > 0, '① 下拉里有版本行', 'n=' + out.rowN);
ok(out.hitIsRow, '① 版本行没有被遮挡（真实点击能落到行上）', out.hitEl);
ok(out.gpFocusHasRow, '① 手柄焦点模式能选中版本行');
ok(out.gpCursorRow !== 'null', '① 手柄光标模式能命中版本行', out.gpCursorRow);
ok(!!out.selAfter && out.selAfter === out.wantId, '① 点版本行 → 切换成功', 'want=' + out.wantId + ' got=' + out.selAfter);
ok(out.closed, '① 选中后下拉收起');
ok(out.dlRowN > 0, '② 下载页版本列表已加载', 'n=' + out.dlRowN);
/* FEATURE_OFF 下架时「下载游戏」tab 置灰、游戏版本列表隐藏（这是预期行为）——
   可见性 / 手柄类断言只在列表真的显示时才测（display:none 时 querySelector 仍能查到行，
   所以守卫要用「列表是否可见」而不是行数） */
const dlListVisible = (() => { const vl = document.querySelector('#verList'); return !!vl && vl.style.display !== 'none'; })();
ok(!dlListVisible || out.dlHitInside, '② 下载页版本行没有被遮挡', out.dlHitEl);
ok(!dlListVisible || out.dlGpFocus > 0, '② 手柄焦点模式能选中下载页版本行', 'n=' + out.dlGpFocus);
ok(!dlListVisible || out.dlGpCursor !== 'null', '② 手柄光标模式能命中下载页版本行', out.dlGpCursor);
if (!dlListVisible) lines.push('SKIP ② 下载页版本行可见性 / 手柄三连（「下载游戏」已下架，版本列表按预期隐藏）');
ok(out.dlRowN === 0 || out.dlRowOpens, '② 点下载页版本行 → 打开「安装版本」整页', out.dlModalVer);
ok(!out.dlRowOpens || out.dlRows === 5, '② 安装页列出 5 个加载器（Forge/NeoForge/Fabric/Quilt/OptiFine）', 'n=' + out.dlRows);
/* ③ 置顶区是「下载游戏」版本列表的一部分：1.4-snapshot2 起 downloadGame 默认下架，
   版本列表整体隐藏（dlRowN=0），置顶区自然也不存在 —— 这时跳过置顶断言，
   而不是把「本来就没有列表」误判成产品缺陷（审计 2026-11-07 建议 3）。 */
if (dlListVisible) {
  ok(out.pinN === wantPins.length, '③ 置顶区条数 == 清单 latest 去重后的条数', 'n=' + out.pinN + ' want=' + wantPins.length + ' [' + out.pinInList + ']');
  ok(out.pinIdsOK, '③ 置顶内容 == 清单 latest.release / latest.snapshot（同号只留一条）', 'want=' + wantPins.join(',') + ' got=' + out.pinIds.join(','));
  ok(out.pinFirstIsPin, '③ 置顶区在列表最上面（首个版本行就是置顶行）');
  ok(out.dupCount === 0, '③ 置顶版本没有在下面重复出现', 'dup=' + out.dupCount + ' rows=' + out.allIds.length);
  ok(out.pinNWhenSearch === 0, '③ 搜索时不置顶（否则像是搜索没生效）', 'searchN=' + out.searchN);
  ok(out.pinNAfterClear === wantPins.length, '③ 清空搜索后置顶区恢复', 'n=' + out.pinNAfterClear + ' want=' + wantPins.length);
} else {
  lines.push('SKIP ③ 置顶区断言（「下载游戏」已下架，版本列表按预期隐藏）');
}

/* ---------------- ④ 版本行的方块图标（草方块=正式版 / 命令方块=快照 / 圆石=远古版） ----------------
 * 照 PCL 的版本图标映射（McVersionState.DefaultLogo）；素材是自绘的 assets/blocks/*.png。
 * 这组断言钉两件事：图标真的渲染出来 + 图标跟版本类型对得上（防止以后有人把映射改串）。 */
out.blockMapped = 0; out.blockOK = 0; out.blockBad = [];
const typeOfId = new Map(((S.manifest && S.manifest.versions) || []).map(v => [v.id, v.type]));
const WANT_ICON = { release: 'grass', snapshot: 'command', old_beta: 'cobblestone', old_alpha: 'cobblestone' };
Array.from(document.querySelectorAll('#verList .ver-row')).forEach(r => {
  const img = r.querySelector('img.v-block');
  const id = idOf(r);
  const t = typeOfId.get(id);
  if (!img) { out.blockBad.push(id + '(缺图标)'); return; }
  if (!t) return;                                   /* 清单里对不上号的（理论不该有）不强求 */
  out.blockMapped++;
  const want = '../assets/blocks/' + WANT_ICON[t] + '.png';
  if (img.getAttribute('src') === want) out.blockOK++;
  else out.blockBad.push(id + '(应' + want + ' 实' + img.getAttribute('src') + ')');
});
ok(out.dlRowN === 0 || (out.blockOK > 0 && out.blockBad.length === 0),
  '④ 下载页版本行都带方块图标且与版本类型对应',
  'mapped=' + out.blockMapped + ' ok=' + out.blockOK + ' bad=' + out.blockBad.slice(0, 3).join(','));

/* 置顶区图标：两条时 = 草方块(正式) + 命令方块(预览)；同号去重成一条时验草方块在 */
out.pinIconOK = (() => {
  const rs = pinRows();
  if (rs.length === 0) return false;
  const g = rs[0].querySelector('img.v-block');
  const grassOK = !!g && /grass\.png$/.test(g.getAttribute('src') || '');
  if (rs.length === 1) return grassOK;   /* latest.release == latest.snapshot 同号去重 */
  const c = rs[1].querySelector('img.v-block');
  return grassOK && !!c && /command\.png$/.test(c.getAttribute('src') || '');
})();
ok(out.pinN === 0 || out.pinIconOK, '④ 置顶区图标与版本类型对应（两条=草+命令，同号=草）', 'ok=' + out.pinIconOK);

/* 远古版本 tab：整列表都应是圆石（FEATURE_OFF.downloadGame 时该 tab 已下架点不动 → SKIP） */
out.oldIconOK = -1;
if (typeof FEATURE_OFF !== 'undefined' && FEATURE_OFF.downloadGame) {
  lines.push('SKIP ④ 远古版本 tab 图标（该 tab 已随「下载游戏」下架，恢复后本段自动恢复执行）');
} else try {
  const oldTab = document.querySelector('#dlTabs .tab[data-cat="old"]');
  if (oldTab) {
    oldTab.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    await sleep(500);
    const orows = Array.from(document.querySelectorAll('#verList .ver-row'));
    out.oldIconOK = orows.length
      ? orows.filter(r => { const i = r.querySelector('img.v-block'); return i && /cobblestone\.png$/.test(i.getAttribute('src') || ''); }).length
      : -1;
    /* 远古版本的「详情」地址要按维基标题来（Beta_/Alpha_），只有这一页能测到 */
    out.detailOldOK = orows.length ? orows.every(r => {
      const b = Array.from(r.querySelectorAll('.v-act button')).find(x => (x.textContent || '').trim() === '详情');
      const u = String((b && b.dataset.wiki) || '');
      return u.indexOf('https://zh.minecraft.wiki/w/Beta_') === 0 || u.indexOf('https://zh.minecraft.wiki/w/Alpha_') === 0;
    }) : -1;
    out.detailOldSample = (() => {
      const r = orows[0];
      const b = r && Array.from(r.querySelectorAll('.v-act button')).find(x => (x.textContent || '').trim() === '详情');
      return (b && b.dataset.wiki) || '';
    })();
    /* 切回「全部」，别把界面状态留给后面 */
    const allTab = document.querySelector('#dlTabs .tab[data-cat="all"]');
    if (allTab) allTab.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    await sleep(400);
  }
} catch (e) { out.oldIconErr = e.message; }
ok(out.oldIconOK === -1 || out.oldIconOK > 0, '④ 远古版本 tab 的行图标是圆石', 'ok=' + out.oldIconOK);

/* 首页版本下拉：每个已安装实例的行也带方块图标 */
const vselRows = Array.from(document.querySelectorAll('#vselPanel .vsel-row'));
out.vselRows = vselRows.length;
out.vselIconOK = vselRows.length ? vselRows.every(r => !!r.querySelector('img.v-block')) : false;
ok(out.vselRows === 0 || out.vselIconOK, '④ 首页版本下拉每行带方块图标', 'rows=' + out.vselRows + ' ok=' + out.vselIconOK);

/* ---------------- ⑤ 版本行的「详情」按钮 → 中文 Minecraft Wiki ----------------
 * 需求：下载游戏没有 MOD 那样的详情，给每行补一个「详情」，点了跳维基的该版本页面。
 * 这里**故意不真点**：一点就走 shell.openExternal，会在跑测试的机器上弹浏览器，
 * 所以只校验按钮在、地址对（地址由 src/modver-core.js 的 mcWikiUrl 生成，单测 G14 已钉死）。
 * 地址样例：https://zh.minecraft.wiki/w/Java%E7%89%8826.3 */
out.detailBtnN = 0; out.detailWikiN = 0; out.detailBad = [];
if (dlListVisible) {
  Array.from(document.querySelectorAll('#verList .ver-row')).forEach(r => {
    const b = Array.from(r.querySelectorAll('.v-act button')).find(x => (x.textContent || '').trim() === '详情');
    if (!b) { out.detailBad.push(idOf(r) + '(缺详情)'); return; }
    out.detailBtnN++;
    const want = window.lmc.modver.mcWikiUrl({ id: idOf(r), type: typeOfId.get(idOf(r)) });
    if (b.dataset.wiki === want && String(b.dataset.wiki || '').indexOf('https://zh.minecraft.wiki/w/') === 0) out.detailWikiN++;
    else out.detailBad.push(idOf(r) + '(应' + want + ' 实' + (b.dataset.wiki || '空') + ')');
  });
}
ok(!dlListVisible || out.detailBtnN === out.allIds.length,
  '⑤ 每个版本行都有「详情」按钮', 'n=' + out.detailBtnN + '/' + out.allIds.length + ' ' + out.detailBad.slice(0, 3).join(','));
ok(!dlListVisible || out.detailWikiN === out.detailBtnN,
  '⑤ 「详情」指向中文 Minecraft Wiki 的该版本页面', 'ok=' + out.detailWikiN + '/' + out.detailBtnN);
/* 远古版本在维基上不叫「Java版b1.7.3」（实测 404），要按维基自己的标题 Beta_/Alpha_。
   上面「远古版本 tab」那段已经量过一次（那一页才有远古版），这里只在没量到时兜底。 */
if (out.detailOldOK === undefined) out.detailOldOK = (() => {
  const oldRows = Array.from(document.querySelectorAll('#verList .ver-row')).filter(r => {
    const t = typeOfId.get(idOf(r));
    return t === 'old_beta' || t === 'old_alpha';
  });
  if (!oldRows.length) return -1;
  return oldRows.every(r => {
    const b = Array.from(r.querySelectorAll('.v-act button')).find(x => (x.textContent || '').trim() === '详情');
    const u = String((b && b.dataset.wiki) || '');
    return u.indexOf('https://zh.minecraft.wiki/w/Beta_') === 0 || u.indexOf('https://zh.minecraft.wiki/w/Alpha_') === 0;
  });
})();
ok(out.detailOldOK === -1 || out.detailOldOK, '⑤ 远古版本用维基标题（Beta_ / Alpha_，不是 Java版b1.7.3）',
  'ok=' + out.detailOldOK + ' 例=' + (out.detailOldSample || ''));

lines.push('DBG ' + JSON.stringify(out));
const pass = lines.filter(l => l.startsWith('PASS')).length;
const fail = lines.filter(l => l.startsWith('FAIL')).length;
return { ok: fail === 0, summary: pass + '/' + (pass + fail) + ' PASS', lines };
