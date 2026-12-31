/* 游戏设置「修改」页（PCL 版本设置 → 修改 式组件行）· UI 测试
 * 由 qa/e2e-modify.js 以 LMC_SMOKE_UI_JS 方式在真实窗口里执行；直接跑本文件没有意义。
 *
 * 覆盖语义：
 *   · 一行一个组件：Forge / NeoForge / Fabric / Quilt / Fabric API / OptiFine；
 *   · 当前加载器显示版本（可 ✕ 移除 / › 换版本），别的加载器占着时按 PCL 写「与 X 不兼容」；
 *   · Fabric API / OptiFine 是 mods 里的 jar：认文件名显示已装版本，✕ 走真实删除；
 *   · 对齐 PCL 的真实行为：点 ✕ → 行进对比视图「旧版本 » 新状态」+ ↻ 撤销更改；
 *     移除 Fabric 时 Fabric API 联动挂起并灰字注明原因；多个改动可同时挂起；
 *     「开始修改」先弹修改确认（冒烟测试下确认框自动通过）；
 *   · 查询超时 ≠ 不兼容（与更改加载器弹窗同一套语义，见 loaderchange-ui）。
 * 联网通道全部桩掉（probeOneLoader / fetchLoaderBuilds），只有 modsDelete 走真实 IPC；
 * 删除是否真的落盘由运行器在子进程退出后跨进程核对（K1）。
 * 注意：任何一次挂起 / 重绘都会整块重画 #gsModRows —— 断言与点击前必须**重新取行**，
 * 拿旧引用点按钮是不会冒泡到委托监听的（元素已脱离文档）。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const txt = (el) => (el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : '');
/* 每次都重新查：重绘后旧引用已脱离文档 */
const rowOf = (name) => Array.from(document.querySelectorAll('#gsModRows .mrow'))
  .find(l => txt(l.querySelector('.mrow-name')) === name);
const rowTxt = (name) => { const r = rowOf(name); return r ? txt(r) : '(行不存在)'; };
const dbg = {};

/* ---------- 探测 / 版本列表全部换桩（window.lmc 是 frozen 的，改渲染层顶层函数） ---------- */
const origProbeOne = probeOneLoader;
let mode = 'unknown';
probeOneLoader = () => Promise.resolve((mode === 'unknown')
  ? { ok: false, unknown: true, slow: true, at: Date.now(), why: '版本列表获取超时', builds: 0 }
  : { ok: true, why: '', loaderVer: '0.16.9', builds: 42, at: Date.now() });
const origFetchBuilds = fetchLoaderBuilds;
fetchLoaderBuilds = () => Promise.resolve({
  ok: true, kind: 'Fabric', mcVer: '1.21.11', latest: '0.16.9', recommended: '',
  list: [{ v: '0.16.9', tag: '最新' }, { v: '0.16.5', tag: '' }]
});

async function pickInstance(id) {
  const dv = $('#gsDefaultVer');
  dv.value = id;
  dv.dispatchEvent(new Event('change'));
  await sleep(250);
  document.querySelector('#gsTabs .tab[data-gs=modify]').click();
  /* 等 versionInfo + modsList + refine 落地重绘。原来写死 sleep(700)：本机「开始修改」之后
     要真扫一次 mods 目录，700ms 不够 → 行还没画出来，后面 rowOf() 拿到 undefined 直接崩。
     改成「等行数够 + 顶部实例名对得上」，最多 6 秒；正常情况一两百毫秒就走。 */
  for (let i = 0; i < 40; i++) {
    const n = document.querySelectorAll('#gsModRows .mrow').length;
    const nm = $('#gsModName') ? $('#gsModName').value : '';
    if (n >= 6 && (!nm || nm === id)) break;
    await sleep(150);
  }
  await sleep(250);   /* 再给兼容性结论（refine）一点时间落地 */
}

/* ---------- 1. Fabric 实例：QA-Fab（loader 0.16.9 · MC 1.21.11 · 带 fabric-api jar） ---------- */
await pickInstance('QA-Fab');

dbg.rowCount = document.querySelectorAll('#gsModRows .mrow').length;
dbg.nameVal = $('#gsModName').value;
dbg.tabKeys = Array.from(document.querySelectorAll('#gsTabs .tab')).map(t => t.dataset.gs).join(',');
ok(dbg.tabKeys === 'basic,mods,rp,sp,ver,modify,worlds', 'M0 页签齐全（basic→mods→资源包→光影包→ver→modify→世界）', dbg.tabKeys);
ok(dbg.rowCount === 6, 'M1 六行组件（四个加载器 + Fabric API + OptiFine）', 'n=' + dbg.rowCount);
ok(dbg.nameVal === 'QA-Fab', 'M2 顶部实例名显示 QA-Fab', dbg.nameVal);

const fabRow = rowOf('Fabric');
dbg.fabText = txt(fabRow);
dbg.fabX = !!fabRow && !!fabRow.querySelector('.mrow-btn[data-x]');
dbg.fabMore = !!fabRow && !!fabRow.querySelector('.mrow-btn.more');
ok(/0\.16\.9/.test(dbg.fabText) && !/不兼容/.test(dbg.fabText), 'M3 当前加载器 Fabric 行显示版本 0.16.9', dbg.fabText);
ok(dbg.fabX && dbg.fabMore, 'M4 Fabric 行有 ✕（卸载）和 ›（换版本）');

ok(/与 Fabric 不兼容/.test(rowTxt('Forge')) && /与 Fabric 不兼容/.test(rowTxt('NeoForge')),
  'M5 Forge / NeoForge 行按 PCL 写「与 Fabric 不兼容」', rowTxt('Forge') + ' | ' + rowTxt('NeoForge'));
ok(/与 Fabric 不兼容/.test(rowTxt('OptiFine')), 'M6 OptiFine 行与 Fabric 不兼容', rowTxt('OptiFine'));

dbg.faText = rowTxt('Fabric API');
ok(/已安装/.test(dbg.faText) && /0\.116\.0\+1\.21\.11/.test(dbg.faText),
  'M7 Fabric API 认出 mods 里的 jar 并显示版本', dbg.faText);

/* 挂起：点 Fabric 的 ✕ → 行进对比视图「0.16.9 » 移除」，且 Fabric API 联动挂起（PCL 同款） */
rowOf('Fabric').querySelector('.mrow-btn[data-x]').click();
await sleep(120);
const fabPend = rowOf('Fabric');
dbg.cmp1 = txt(fabPend.querySelector('.mrow-compare'));
dbg.undo1 = !!fabPend.querySelector('.mrow-btn[data-undo]');
dbg.xGone = !fabPend.querySelector('.mrow-btn[data-x]');
dbg.more1 = !!fabPend.querySelector('.mrow-btn.more');
ok(/0\.16\.9\s*»\s*移除/.test(dbg.cmp1), 'M8 点 ✕ 后行进对比视图「0.16.9 » 移除」', dbg.cmp1);
ok(dbg.undo1 && dbg.xGone && dbg.more1, 'M8b 挂起行换成 ↻ 撤销 + › 换目标版本、✕ 消失（PCL 的 RestoreButton 同位互换）');
dbg.faCmp = txt(rowOf('Fabric API').querySelector('.mrow-compare'));
ok(/0\.116\.0\+1\.21\.11\s*»\s*移除（需要安装 Fabric）/.test(dbg.faCmp),
  'M9 移除 Fabric 时 Fabric API 联动挂起并灰字注明原因', dbg.faCmp);
dbg.faUndo = !!rowOf('Fabric API').querySelector('.mrow-btn[data-undo]');
ok(!dbg.faUndo, 'M9c 联动行不出现 ↻（PCL 同款：依赖移除跟着加载器走，不能单独撤销）');
dbg.applyOn1 = !$('#btnGsModApply').disabled;
ok(dbg.applyOn1, 'M9b 有挂起改动时「开始修改」放开');

/* 点 Fabric 行的 ↻ → 加载器与联动挂起的 Fabric API 一并还原（PCL 的「还原初始选择」） */
rowOf('Fabric').querySelector('.mrow-btn[data-undo]').click();
await sleep(120);
ok(/0\.16\.9/.test(rowTxt('Fabric')) && !rowOf('Fabric').querySelector('.mrow-compare'),
  'M10 点 ↻ 后 Fabric 行还原', rowTxt('Fabric'));
ok(!rowOf('Fabric API').querySelector('.mrow-compare') && /已安装/.test(rowTxt('Fabric API')),
  'M10b 联动挂起的 Fabric API 一并还原', rowTxt('Fabric API'));
ok($('#btnGsModApply').disabled, 'M10c 没有挂起时「开始修改」禁用');

/* 点 › 换版本 → 弹窗（桩的版本列表）→ 选 0.16.5 确定 → 挂起改写为「0.16.9 » 0.16.5」 */
rowOf('Fabric').querySelector('.mrow-btn.more').click();
await sleep(350);
dbg.pickShown = !!$('#gsModPick') && $('#gsModPick').style.display !== 'none';
dbg.pickOpts = (document.querySelector('#gsModPick .lver-sel') || { options: [] }).options.length;
ok(dbg.pickShown && dbg.pickOpts >= 3, 'M11a 「›」弹出版本挑选（最新 + 2 个桩版本）', 'opts=' + dbg.pickOpts);
const sel = document.querySelector('#gsModPick .lver-sel');
if (sel) {
  sel.value = '0.16.5';
  sel.dispatchEvent(new Event('change'));
  $('#gsModPickOk').click();
  await sleep(150);
  dbg.cmp2 = txt(rowOf('Fabric').querySelector('.mrow-compare'));
  ok(/0\.16\.9\s*»\s*0\.16\.5/.test(dbg.cmp2), 'M11 选 0.16.5 确定后对比视图变为「0.16.9 » 0.16.5」', dbg.cmp2);
} else lines.push('FAIL M11 前置：版本下拉没出现');

/* 撤销换版本，单独挂起 Fabric API 的移除 → 开始修改（冒烟下确认框自动通过）走真实 modsDelete */
rowOf('Fabric').querySelector('.mrow-btn[data-undo]').click();
await sleep(120);
ok(!rowOf('Fabric').querySelector('.mrow-compare'), 'M11b 换版本挂起已撤销');
rowOf('Fabric API').querySelector('.mrow-btn[data-x]').click();
await sleep(120);
dbg.faCmp2 = txt(rowOf('Fabric API').querySelector('.mrow-compare'));
ok(/0\.116\.0\+1\.21\.11\s*»\s*移除/.test(dbg.faCmp2) && !/需要安装/.test(dbg.faCmp2),
  'M12 单独点 Fabric API 的 ✕ → 挂起为「版本 » 移除」（无联动原因）', dbg.faCmp2);
$('#btnGsModApply').click();
await sleep(4000);   /* modsDelete 很快，但之后还有 scanDir + loadModifyPage 重绘；
                        低配机 / 杀软正在扫 jar 时 1.2s 不够（审计建议 2，实测 6s 才稳） */
dbg.faText2 = rowTxt('Fabric API');
dbg.applyOff = $('#btnGsModApply').disabled;
ok(/未安装/.test(dbg.faText2), 'M13 开始修改后 Fabric API 已删除，行变「未安装」', dbg.faText2);
ok(dbg.applyOff, 'M14 应用完改动「开始修改」回到禁用（没有挂起了）');

/* ---------- 2. 原版实例：QA-Van（MC 1.20.4，无加载器）—— 超时 / 重试 / 未安装语义 ---------- */
await pickInstance('QA-Van');   /* mode 仍是 unknown → 兼容性探询全部超时 */
dbg.vanQuilt = rowTxt('Quilt');
ok(/\? 查询超时/.test(dbg.vanQuilt), 'M15 原版实例 + 探测超时 → Quilt 行显示「? 查询超时」而不是不兼容', dbg.vanQuilt);
ok(/\? 查询超时/.test(rowTxt('Forge')), 'M16 Forge 行同样超时（查询超时 ≠ 不兼容）', rowTxt('Forge'));

loaderProbeInFlight.clear();
mode = 'ok';
rowOf('Quilt').click();   /* 超时行可点：重新探测 */
await sleep(500);
dbg.vanQuilt2 = rowTxt('Quilt');
ok(/可以添加/.test(dbg.vanQuilt2) && !/超时/.test(dbg.vanQuilt2), 'M17 重试成功 → Quilt 行变「可以添加」可点安装', dbg.vanQuilt2);
ok(/需要先安装 Fabric \/ Quilt/.test(rowTxt('Fabric API')), 'M18 原版实例的 Fabric API 行提示要先装 Fabric / Quilt', rowTxt('Fabric API'));
/* OptiFine 的可用性也按 MC 版本探测：同样点一下重试，成功后提示会自动补 NeoForge 前置 */
rowOf('OptiFine').click();
await sleep(500);
dbg.vanOf = rowTxt('OptiFine');
ok(/未安装/.test(dbg.vanOf) && /NeoForge/.test(dbg.vanOf), 'M19 原版实例的 OptiFine 行说明会自动补 NeoForge 前置', dbg.vanOf);

/* 点 Forge 行 → 此时还是「查询超时」态，先点一下触发重探；变「未安装」后再点 → 挑版本弹窗 → 确定挂起 */
rowOf('Forge').click();
await sleep(500);
ok(/可以添加/.test(rowTxt('Forge')), 'M20a Forge 行重探成功变「可以添加」', rowTxt('Forge'));
rowOf('Forge').click();
await sleep(350);
const okBtn = $('#gsModPickOk');
if (okBtn) {
  okBtn.click();
  await sleep(150);
  dbg.cmp4 = txt(rowOf('Forge').querySelector('.mrow-compare'));
  ok(/未安装\s*»\s*最新/.test(dbg.cmp4), 'M20 原版实例点 Forge 行挂起安装（未安装 » 最新）', dbg.cmp4);
} else lines.push('FAIL M20 前置：Forge 安装弹窗没出现（#gsModPickOk 不存在）');

/* 还原桩（防串扰） */
probeOneLoader = origProbeOne;
fetchLoaderBuilds = origFetchBuilds;

const passCount = lines.filter(l => l.startsWith('PASS')).length;
const failCount = lines.filter(l => l.startsWith('FAIL')).length;
return { ok: failCount === 0, lines, summary: passCount + '/' + (passCount + failCount) + ' PASS · 修改页（PCL 式组件行）' };
