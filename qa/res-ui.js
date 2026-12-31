/* 游戏设置「资源包 / 光影包」页 · UI 测试
 * 由 qa/e2e-res.js 以 LMC_SMOKE_UI_JS 方式在真实窗口里执行；直接跑本文件没有意义。
 *
 * 覆盖语义（照 PCL CE 的实例设置 → 资源包 / 光影包）：
 *   · 两个页签，pane 切换只显示一个；目标实例取「基础设置 → 默认启动实例」
 *   · 列表读 pack.mcmeta（描述 / 包格式）与 pack.png；坏包标「错误」；同内容标「重复」；文件夹形式的包也能列出来
 *   · 筛选（全部 / 可更新 / 错误 / 重复，无内容的筛选项不显示）、搜索、排序切换
 *   · 点行选中 → 底部批量条；全选 / 取消选择
 *   · 单个删除走真实 IPC（确认框在冒烟下自动通过），文件是否真删由运行器跨进程核对（K1）
 *   · 「从文件安装」用真实 IPC（res:install 直接给 files，跳过文件对话框）→ K2 核对落盘
 *   · 光影包：有 shaders/ 才有效，描述取 shaders/shaders.properties */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const txt = (el) => (el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : '');
const dbg = {};

/* 每次重新查：列表重绘后旧引用已脱离文档 */
const rpRows = () => Array.from(document.querySelectorAll('#gsRpList .mod-row'));
const spRows = () => Array.from(document.querySelectorAll('#gsSpList .mod-row'));
const findRow = (rowsFn, name) => rowsFn().find(r => txt(r.querySelector('.mod-file')).startsWith(name));
const filterBtn = (host, label) => Array.from(document.querySelectorAll(host + ' .tab')).find(b => txt(b).startsWith(label));
const filterText = (host, label) => { const b = filterBtn(host, label); return b ? txt(b) : '(无)'; };

await sleep(700);
const inst = $('#gsDefaultVer').value;
ok(inst === 'QA-Res', 'R1 目标实例取「默认启动实例」', inst || '(空)');

/* ---------- 资源包页签 ---------- */
document.querySelector('#gsTabs .tab[data-gs=rp]').click();
await sleep(1500);
dbg.tabKeys = Array.from(document.querySelectorAll('#gsTabs .tab')).map(t => t.dataset.gs).join(',');
ok(dbg.tabKeys === 'basic,mods,rp,sp,ver,modify,worlds', 'R2 页签顺序 basic→mods→资源包→光影包→ver→modify→世界', dbg.tabKeys);
ok($('#gsRp').style.display !== 'none' && $('#gsSp').style.display === 'none' && $('#gsBasic').style.display === 'none',
  'R3 只显示资源包 pane（其它 pane 都收起）');
dbg.target = txt($('#gsRpTarget'));
ok(dbg.target.includes('QA-Res') && dbg.target.includes('versions') && dbg.target.includes('resourcepacks'),
  'R4 顶部写明目标实例与目录（版本隔离 → versions/QA-Res/resourcepacks）', dbg.target);

dbg.rpCount = rpRows().length;
ok(dbg.rpCount === 6, 'R5 列表 6 项（5 个 zip + 1 个文件夹）', 'n=' + dbg.rpCount);

const faith = findRow(rpRows, 'Faithful-64x.zip');
ok(!!faith && txt(faith.querySelector('.mod-desc')) === '64x 高清原版风', 'R6 描述来自 pack.mcmeta（§ 颜色码已清掉）',
  faith ? txt(faith.querySelector('.mod-desc')) : '(行不存在)');
ok(!!faith && txt(faith.querySelector('.mod-file')).includes('包格式 15'), 'R7 显示包格式',
  faith ? txt(faith.querySelector('.mod-file')) : '(行不存在)');
ok(!!faith && !!faith.querySelector('img.mod-ic'), 'R8 图标来自包内 pack.png');
const folderRow = findRow(rpRows, 'FolderPack');
ok(!!folderRow && txt(folderRow.querySelector('.mod-file')).includes('文件夹'), 'R9 文件夹形式的包也能列出来');
const brokenRow = findRow(rpRows, 'Broken.zip');
ok(!!brokenRow && /不是有效的资源包/.test(txt(brokenRow.querySelector('.mod-title'))), 'R10 缺 pack.mcmeta 的包标「错误」',
  brokenRow ? txt(brokenRow.querySelector('.mod-title')) : '(行不存在)');

/* 筛选条：只显示有内容的项（PCL 同款），重复按 sha1 判 */
dbg.fAll = filterText('#gsRpFilters', '全部');
dbg.fErr = filterText('#gsRpFilters', '错误');
dbg.fDup = filterText('#gsRpFilters', '重复');
dbg.fUpd = filterText('#gsRpFilters', '可更新');
ok(dbg.fAll === '全部（6）', 'R11 筛选条「全部（6）」', dbg.fAll);
ok(dbg.fErr === '错误（1）', 'R12 筛选条「错误（1）」', dbg.fErr);
ok(dbg.fDup === '重复（2）', 'R13 两个相同内容的包算「重复（2）」', dbg.fDup);
ok(dbg.fUpd === '(无)', 'R14 没有可更新版本时不显示「可更新」筛选', dbg.fUpd);

filterBtn('#gsRpFilters', '错误').click();
await sleep(250);
dbg.errCount = rpRows().length;
ok(dbg.errCount === 1 && txt(rpRows()[0].querySelector('.mod-file')).startsWith('Broken.zip'), 'R15 点「错误」只剩错误包', 'n=' + dbg.errCount);
filterBtn('#gsRpFilters', '全部').click();
await sleep(250);

/* 搜索 */
const s = $('#gsRpSearch');
s.value = 'faithful'; s.dispatchEvent(new Event('input'));
await sleep(250);
dbg.searchN = rpRows().length;
ok(dbg.searchN === 1 && txt(rpRows()[0].querySelector('.mod-file')).startsWith('Faithful-64x.zip'), 'R16 搜索命中 1 项', 'n=' + dbg.searchN);
s.value = ''; s.dispatchEvent(new Event('input'));
await sleep(250);

/* 排序：资源名称 → 文件名 → 大小 → 添加时间 */
dbg.sort0 = txt($('#gsRpSort'));
$('#gsRpSort').click();
await sleep(200);
dbg.sort1 = txt($('#gsRpSort'));
ok(dbg.sort0.includes('资源名称') && dbg.sort1.includes('文件名'), 'R17 排序可切换（资源名称 → 文件名）', dbg.sort0 + ' → ' + dbg.sort1);

/* 选中 / 全选 / 批量条 */
rpRows()[0].click();
await sleep(200);
dbg.batchShow = $('#gsRpBatch').style.display !== 'none';
dbg.batchTx = txt($('#gsRpBatchTx'));
ok(dbg.batchShow && /已选择 1 个资源包/.test(dbg.batchTx), 'R18 点行选中后出现批量条', dbg.batchTx);
$('#gsRpSelectAll').click();
await sleep(200);
dbg.batchTx2 = txt($('#gsRpBatchTx'));
ok(/已选择 6 个资源包/.test(dbg.batchTx2), 'R19 「全选」选中全部 6 项', dbg.batchTx2);
$('#gsRpBatchClear').click();
await sleep(200);
ok($('#gsRpBatch').style.display === 'none', 'R20 「取消选择」收掉批量条');

/* 单个删除：走真实 IPC（res:delete → 回收站），文件是否消失由 K1 核对 */
const keepRow = findRow(rpRows, 'KeepMe.zip');
const delBtn = keepRow && Array.from(keepRow.querySelectorAll('.v-act .btn')).find(b => txt(b) === '删除');
ok(!!delBtn, 'R21 行上有「删除」按钮');
if (delBtn) delBtn.click();
await sleep(2000);
dbg.afterDel = rpRows().length;
ok(dbg.afterDel === 5 && !findRow(rpRows, 'KeepMe.zip'), 'R22 删除后列表剩 5 项且 KeepMe.zip 不在其中', 'n=' + dbg.afterDel);

/* 从文件安装：直接给 files（跳过文件对话框），再重载列表 */
const ROOT = decodeURIComponent(location.pathname).replace(/^\/+/, '').replace(/\/src\/index\.html$/, '');
const srcZip = ROOT + '/qa/fixture-resincoming/Extra-Pack.zip';
const ir = await window.lmc.resInstall({ kind: 'resourcepack', instance: inst, files: [srcZip] });
ok(!!ir && ir.ok && (ir.installed || []).includes('Extra-Pack.zip'), 'R23 从文件安装写入实例 resourcepacks',
  JSON.stringify(ir && (ir.installed || ir.failed)));
await resLoad('rp', false);
await sleep(400);
dbg.afterInstall = rpRows().length;
ok(dbg.afterInstall === 6 && !!findRow(rpRows, 'Extra-Pack.zip'), 'R24 安装后列表刷新为 6 项', 'n=' + dbg.afterInstall);

/* ---------- 光影包页签 ---------- */
document.querySelector('#gsTabs .tab[data-gs=sp]').click();
await sleep(1500);
ok($('#gsSp').style.display !== 'none' && $('#gsRp').style.display === 'none', 'R25 切到光影包后资源包 pane 收起');
dbg.spCount = spRows().length;
ok(dbg.spCount === 2, 'R26 光影包列表 2 项', 'n=' + dbg.spCount);
const bsl = findRow(spRows, 'BSL-v8.zip');
ok(!!bsl && /BSL Shaders/.test(txt(bsl.querySelector('.mod-desc'))), 'R27 光影描述取 shaders/shaders.properties',
  bsl ? txt(bsl.querySelector('.mod-desc')) : '(行不存在)');
const notShader = findRow(spRows, 'NotShader.zip');
ok(!!notShader && /缺少 shaders 目录/.test(txt(notShader.querySelector('.mod-title'))), 'R28 没有 shaders/ 的包标「错误」',
  notShader ? txt(notShader.querySelector('.mod-title')) : '(行不存在)');
dbg.spTarget = txt($('#gsSpTarget'));
ok(dbg.spTarget.includes('shaderpacks'), 'R29 光影包目录指向 shaderpacks', dbg.spTarget);

/* 「下载新资源包 / 光影包」跳转：只验证去了下载页并把分类切过去（不联网） */
document.querySelector('#gsTabs .tab[data-gs=rp]').click();
await sleep(900);
$('#gsRpDownload').click();
await sleep(900);
const actCat = (document.querySelector('#dlTabs .tab.active') || {}).dataset;
const onDownload = (document.querySelector('.page.active') || {}).id;
ok(onDownload === 'page-download' && actCat && actCat.cat === 'resourcepack', 'R30 「下载新资源包」跳到下载页的资源包分类',
  onDownload + ' / ' + (actCat && actCat.cat));

/* 布局不变量（回归守卫）：竖向 flex 列表里的行不许被压扁。
   下载页给 .ver-row 加了 overflow:hidden 裁左侧光刃，这会让 min-height:auto 退化成 0，
   flex-shrink 便把行压成一条缝（图标裁成竖条、模组名与元信息各露半截），
   行高不够时必须滚动而不是压缩。 */
const probeList = document.createElement('div');
probeList.className = 'ver-list';
probeList.style.cssText = 'position:fixed;left:-9999px;top:0;width:900px;height:180px;max-height:180px';
probeList.innerHTML = Array.from({ length: 5 }, () =>
  '<div class="ver-row res-row" style="position:relative;overflow:hidden">' +
  '<div class="res-ic"><span></span></div>' +
  '<div class="v-name res-name"><div class="res-title"><span class="res-title-main">Just Enough Items (JEI)</span></div>' +
  '<div class="res-meta"><span class="res-src">CurseForge</span><span class="res-dl">656.6M</span></div></div>' +
  '<div class="v-act"><button class="btn primary">安装</button></div></div>').join('');
document.body.appendChild(probeList);
await sleep(120);
const probeRows = Array.from(probeList.querySelectorAll('.ver-row'));
const rowH = (el) => Math.round(el.getBoundingClientRect().height);
const icRect = probeRows[0].querySelector('.res-ic').getBoundingClientRect();
ok(rowH(probeRows[0]) >= 60 && Math.round(icRect.height) === 44, 'R31 列表行不被压扁（行高 ' + rowH(probeRows[0]) + 'px，图标 44px）',
  rowH(probeRows[0]) + 'px / ' + Math.round(icRect.width) + 'x' + Math.round(icRect.height));
ok(probeList.scrollHeight > probeList.clientHeight + 10, 'R32 行超出容器时改为滚动而非压缩',
  probeList.scrollHeight + ' > ' + probeList.clientHeight);
probeList.remove();

const passCount = lines.filter(l => l.startsWith('PASS')).length;
const failCount = lines.filter(l => l.startsWith('FAIL')).length;
return { ok: failCount === 0, lines, summary: passCount + '/' + (passCount + failCount) + ' PASS · 资源包 / 光影包页' };
