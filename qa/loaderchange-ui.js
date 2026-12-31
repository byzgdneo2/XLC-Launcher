/* 「更改加载器」弹窗的加载器结论展示 · UI 测试
 * 由 qa/e2e-loaderchange.js 以 LMC_SMOKE_UI_JS 方式在真实窗口里执行；直接跑本文件没有意义。
 *
 * 覆盖的核心语义：**查询超时 ≠ 不兼容**。
 * NeoForge 官方源（maven.neoforged.net）在国内常被重置 / 回 502，镜像 BMCLAPI 又要先跳一次
 * 对象存储、延迟在 1~15s 之间乱跳。取不到版本表时如果把结论渲染成「✗ 不兼容」，
 * 用户就会以为这个版本根本不支持 NeoForge（真实误报过）。主安装弹窗早就有
 * 「? 查询超时 + ⚠ 未能确认 + 重新检测」这一支了，而「更改加载器」弹窗原来漏了 —— 这里把它钉死。
 *
 * 做法：把 window.lmc.loaderProbe 换成可控桩（先返回 unknown、点重试后返回 ok），
 * 因此整个用例**不联网、不依赖用户的实例列表**，也不碰任何真实存档。
 *
 * LC11~LC18 顺带钉住版式调整：
 *   · 导出整合包只能有一个入口（游戏设置 → 「导出整合包」tab，原「版本管理」页），
 *     「导入」页不许再出现（两处重复导出是上一轮消灭掉的问题）；
 *   · 「模组加载器」卡搬进「基础设置」；
 *   · 导出**不再挑实例**（PCL 式）：目标跟随「基础设置 → 默认启动实例」，
 *     页面里不该再有任何实例下拉（顶部的、卡片里的都不许有）。
 *
 * LC19~LC24 钉住「设置项按 PCL 版本设置补齐」这一轮：
 *   基础设置里补出「版本」卡（版本名称 / 版本文件夹）、「启动设置」里的游戏窗口标题、
 *   「Java」卡（自动 / 手动 + 浏览）。**页签与按钮位置一律不动** —— 这三条单独断言，
 *   只改内容不改版式，哪天有人顺手搬了 tab 或挪了保存按钮，这里会红。
 *
 * LC29~LC31 钉住「点了谁的设置就切到谁」这一轮：
 *   齿轮 → 整页（默认启动实例 / 版本信息 / 加载器 / 导出整合包目标）全部切到那个实例；
 *   以及实例重命名链路（此前的 ENOENT bug 就是靠 LC31 这种真跑才抓得到）。
 *
 * LC13 系列钉住「导出选项按 PCL2 导出页 1:1 补齐」这一轮：
 *   选项清单由主进程按规则表算好（命中不了的不显示），界面上分父项/子项/动态子项三级，
 *   且「没勾的项（如默认不勾的存档）不会进包」——这条靠 collectExpSelection 直接验。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const txt = (el) => (el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : '');
const cellOf = (name) => Array.from(document.querySelectorAll('#vsLoaderOpts .loader-opt'))
  .find(l => new RegExp(name).test(txt(l)));
const dbg = {};

/* ---------- 1. 把探测通道换成两态可控桩 ---------- */
/* 注意：**不能改 window.lmc.loaderProbe** —— contextBridge 暴露的对象是 frozen 的
   （Object.getOwnPropertyDescriptor(window.lmc,'loaderProbe').writable === false），
   赋值在非严格模式下静默失败、桩根本不生效，测试会退化成"真去联网查"而随机失败。
   探针见 qa/lmcro-ui.js。这里改桩渲染层内部的 probeOneLoader（经典脚本的顶层函数声明，可写），
   契约与真实返回一致：{ ok, why, loaderVer, builds, at }。 */
const origProbeOne = probeOneLoader;
let mode = 'unknown';
probeOneLoader = () => Promise.resolve((mode === 'unknown')
  ? { ok: false, unknown: true, slow: true, at: Date.now(),
      why: 'NeoForge 版本列表获取超时（官方源与 BMCLAPI 镜像均未在超时内响应）', builds: 0 }
  : { ok: true, why: '', loaderVer: '26.1.2.114', builds: 161, at: Date.now() });

/* 顺带把「加载器版本列表」也桩掉：那个接口同样要真联网（Quilt 官方源国内要 25s），
   与本用例无关，不该让测试被它拖慢或受网络波动影响。
   桩的是渲染层顶层函数 fetchLoaderBuilds（window.lmc 是 frozen 的，改不动）。 */
const origFetchBuilds = fetchLoaderBuilds;
fetchLoaderBuilds = () => Promise.resolve({
  ok: true, kind: 'NeoForge', mcVer: '26.1', latest: '26.1.2.114', recommended: '',
  list: [{ v: '26.1.2.114', tag: '最新' }, { v: '26.1.1.99', tag: '' }]
});

/* ---------- 2. 直接打开弹窗（自带一份实例信息，不依赖真实实例列表） ---------- */
vsInfo = { id: 'QA26-NeoForge', loader: 'NeoForge', mcVer: '26.1', isolated: false, hasChildren: false, loaderVer: '' };
openLoaderChangeModal();
await sleep(500);   /* 等后台 refine（走桩，立刻返回）逐个落地并重绘 */

dbg.modalOpened = !!$('#vsWarn');
dbg.warnUnknown = txt($('#vsWarn'));
dbg.cellUnknown = txt(cellOf('NeoForge'));

ok(dbg.modalOpened, 'LC0 弹窗已打开（vsInfo 注入生效）');
ok(!!$('#vsWarn') && /未能确认/.test(dbg.warnUnknown), 'LC1 查询超时显示「⚠ 未能确认」而不是「✗ 不兼容」',
  dbg.warnUnknown.slice(0, 70));
ok(/不代表不兼容/.test(dbg.warnUnknown), 'LC2 明确告诉用户「这不代表不兼容」');
ok(!!$('#vsRetryProbe'), 'LC3 提供「重新检测」按钮（可自助重试）');
ok(!!cellOf('NeoForge') && /\? 查询超时/.test(dbg.cellUnknown), 'LC4 加载器列表里该项标成「? 查询超时」',
  dbg.cellUnknown.slice(0, 50));
ok(($('#vsWarn').innerHTML || '').indexOf('✗') < 0, 'LC5 超时时不出现任何「✗」结论（不把网络问题说成不支持）');
ok($('#vsGo').disabled === true, 'LC6 未能确认时「开始更改」保持禁用（不冒险重建实例）');

/* ---------- 3. 点「重新检测」→ 桩转为 ok → 应变成「✓ 兼容」并放开按钮 ---------- */
/* 清掉在途表：否则复用的可能是上一轮（unknown）的已落地结果，用例会不稳定。
   同一手法见 qa/loadercompat-ui.js 的 C33/C34。 */
loaderProbeInFlight.clear();
mode = 'ok';
const rbEl = $('#vsRetryProbe');
if (rbEl) rbEl.click();
else lines.push('FAIL LC7 前置：没有「重新检测」按钮可点（LC3 已失败，跳过点击）');
await sleep(500);

dbg.cellOk = txt(cellOf('NeoForge'));
dbg.warnOk = txt($('#vsWarn'));
ok(/✓ 兼容/.test(dbg.cellOk), 'LC7 重新检测成功后转为「✓ 兼容」', dbg.cellOk.slice(0, 50));
ok($('#vsGo').disabled === false, 'LC8 确认可用后放开「开始更改」');
ok(/vsRetryProbe/.test($('#vsWarn').innerHTML || '') === false, 'LC9 确认可用后不再显示「重新检测」按钮');

/* LC10：本次新增的「加载器版本」下拉（在「更改加载器」弹窗里也要出现，且带版本选项） */
dbg.buildSelOpts = (document.querySelector('#vsBuildLine .lver-sel') || { options: [] }).options.length;
dbg.buildSelShown = !!$('#vsBuildLine') && $('#vsBuildLine').style.display !== 'none';
ok(dbg.buildSelShown && dbg.buildSelOpts > 1, 'LC10 更改加载器弹窗出现「加载器版本」下拉（含「最新」+ 具体版本）',
  'shown=' + dbg.buildSelShown + ' opts=' + dbg.buildSelOpts);

/* LC11~LC13：导出整合包的入口位置
   —— 以前两处重复（「导入」页一张卡 + 设置页一张卡，做的事一样），现在只保留后者。
   断言写成「在这页有 + 不在导入页」，两边都钉住：只检查「有」的话，
   哪天又把导入页那张加回来，测试是绿的（重复入口正是要消灭的问题）。 */
dbg.vsExportCard = !!document.querySelector('#gsVer .set-card #btnVsExport');
dbg.vsExportText = txt(document.querySelector('#gsVer #btnVsExport'));
ok(dbg.vsExportCard, 'LC11「游戏设置 → 导出整合包」页里有导出卡片（导出入口收在这里）', dbg.vsExportText);
dbg.importPageHasExport = !!$('#btnExportModpack') || !!$('#expVersion');
dbg.importStillHasImport = !!$('#btnImportModpack') && !!$('#btnImportDir');
ok(!dbg.importPageHasExport && dbg.importStillHasImport,
  'LC12「导入」页不再有导出入口（卡片已撤），导入功能本身照旧',
  'export=' + dbg.importPageHasExport + ' import=' + dbg.importStillHasImport);
/* 直接开弹窗（不点按钮）：夹具里预置了 mods / options.txt / 资源包 / 存档 / LICENSE，
   主进程据此算出**真实的**选项清单 —— 一个文件都命不中的项（截图、服务器列表…）本来就不该列出来。
   这一轮把导出选项按 PCL2「导出整合包」页 1:1 补齐（原来只有硬编码的 6 项），这里钉死三件事：
   父项/子项分层、动态子项（资源包/存档逐项）、以及「没勾的项不进包」。 */
await openExportModal('QA-Ren');
await sleep(400);
const expInput = (v) => document.querySelector('#expList input[value="' + v + '"]');
dbg.expRows = document.querySelectorAll('#expList .exp-opt').length;
dbg.expBasic = !!expInput('basic') && expInput('basic').disabled === true;
dbg.expNameVer = !!$('#expName') && !!$('#expVer') && !!$('#expReset');
dbg.expSavesOff = (expInput('saves') || {}).checked === false;
dbg.expModKid = !!document.querySelector('#expList .exp-opt[data-parent="mods"] input[value="mods-config"]');
dbg.expModKid2 = !!document.querySelector('#expList .exp-opt[data-parent="mods"] input[value="mods-disabled"]');
dbg.expKids = document.querySelectorAll('#expList .exp-opt[data-role="kid"]').length;
dbg.expSavesHidden = Array.from(document.querySelectorAll('#expList .exp-opt[data-role="kid"]'))
  .filter(r => r.dataset.parent === 'saves').every(r => r.classList.contains('hide'));
const expSel = collectExpSelection($('#modalBox'));
dbg.expSel = expSel.join(',');
ok(dbg.expRows >= 6 && dbg.expBasic && dbg.expNameVer,
  'LC13 导出弹窗照 PCL 列出选项（游戏本体必选 · 名称/版本可填/可重置）',
  'rows=' + dbg.expRows + ' basicLocked=' + dbg.expBasic + ' nameVer=' + dbg.expNameVer);
ok(dbg.expModKid && dbg.expModKid2, 'LC13b Mod 的子项（Mod 设置 / 已禁用的 Mod …）挂在 Mod 底下',
  'mods-config=' + dbg.expModKid + ' mods-disabled=' + dbg.expModKid2);
ok(dbg.expKids >= 2 && dbg.expSavesHidden && dbg.expSavesOff,
  'LC13c 资源包/存档逐项列出；存档默认不勾 → 它的子项一并收起',
  'kids=' + dbg.expKids + ' savesHidden=' + dbg.expSavesHidden + ' savesOff=' + dbg.expSavesOff);
ok(expSel.includes('mods') && expSel.includes('mods-config') && expSel.includes('options') &&
   expSel.includes('dyn:resourcepacks/QA-RP.zip') && !expSel.includes('mods-disabled') &&
   !expSel.some(v => v.indexOf('dyn:saves/') === 0),
  'LC13d 收集勾选：默认勾上的进包、默认不勾的（已禁用的 Mod / 存档）不进包', dbg.expSel);
closeModal();

/* LC14~LC18：加载器卡搬到「基础设置」+ 导出页整页删掉「选择实例」。
   两边都钉住：只断言「基础设置里有」的话，哪天导出页里又冒出一份也照样绿。 */
dbg.loaderCardInBasic = !!document.querySelector('#gsBasic #btnVsChange') &&
  !!document.querySelector('#gsBasic #btnVsUninstall') && !!document.querySelector('#gsBasic #vsInfo');
dbg.loaderCardLeftInVer = !!document.querySelector('#gsVer #btnVsChange') ||
  !!document.querySelector('#gsVer #vsInfo');
ok(dbg.loaderCardInBasic && !dbg.loaderCardLeftInVer,
  'LC14 模组加载器卡在「基础设置」里（导出页那份已撤）',
  'inBasic=' + dbg.loaderCardInBasic + ' leftInVer=' + dbg.loaderCardLeftInVer);

/* 导出页里不该再有**任何**实例下拉：顶部那行（选择实例 + 刷新）早删了，卡片里那个这轮也删了
   —— 跟 PCL 一样，导出就是当前实例（「基础设置 → 默认启动实例」），不用挑。 */
dbg.verTopHead = !!document.querySelector('#gsVer .dl-res-head');
dbg.verRefreshBtn = !!$('#btnVsRefresh');
dbg.verInstSel = !!$('#vsInstance');
ok(!dbg.verTopHead && !dbg.verRefreshBtn && !dbg.verInstSel,
  'LC15 导出页整页没有实例下拉（顶部那行与卡片里的都已删）',
  'topHead=' + dbg.verTopHead + ' refresh=' + dbg.verRefreshBtn + ' sel=' + dbg.verInstSel);

/* LC16~LC17：导出目标跟随「基础设置 → 默认启动实例」——按钮可用性与目标行都看它。
   夹具里没有实例，所以手动往下拉里塞一个选项，等价于用户切实例后那条路径
   （直接调 syncExportBtn，不派发 change：那会连带触发 refreshMemHint / 真去读实例信息）。 */
const expBtn = document.querySelector('#gsVer #btnVsExport');
const dvEl = document.querySelector('#gsDefaultVer');
const tipEl = document.querySelector('#vsExportTarget');
if (expBtn && dvEl) {
  const dvKeep = dvEl.innerHTML;
  dvEl.value = '';
  syncExportBtn();
  dbg.expBtnDisabledOnEmpty = expBtn.disabled === true;
  dbg.expTipOnEmpty = txt(tipEl);
  dvEl.innerHTML = '<option value="QA-Export-V">QA-Export-V</option>';
  dvEl.value = 'QA-Export-V';
  syncExportBtn();
  dbg.expBtnEnabledAfterPick = expBtn.disabled === false;
  dbg.expTipAfterPick = txt(tipEl);
  dvEl.innerHTML = dvKeep;   /* 还原：夹具本来没有实例，别把状态留在测试里 */
  syncExportBtn();
}
ok(dbg.expBtnDisabledOnEmpty && dbg.expBtnEnabledAfterPick,
  'LC16 导出按钮跟着「基础设置 → 默认启动实例」启用 / 禁用（没选就禁用）',
  'empty=' + dbg.expBtnDisabledOnEmpty + ' picked=' + dbg.expBtnEnabledAfterPick);
ok(/QA-Export-V/.test(dbg.expTipAfterPick || '') && /还没选/.test(dbg.expTipOnEmpty || ''),
  'LC17 目标行直接写出要导出的实例名（没选时给出指路）',
  'picked="' + (dbg.expTipAfterPick || '').slice(0, 46) + '" empty="' + (dbg.expTipOnEmpty || '').slice(0, 30) + '"');

/* LC18：tab 名字 —— 原来的「版本管理」改叫「导出整合包」（用户照着界面找，别留旧名） */
dbg.verTabText = txt(document.querySelector('#gsTabs .tab[data-gs=ver]'));
dbg.anyOldTab = Array.from(document.querySelectorAll('#gsTabs .tab')).some(t => /版本管理/.test(txt(t)));
ok(/导出整合包/.test(dbg.verTabText) && !dbg.anyOldTab,
  'LC18 原「版本管理」tab 已改名为「导出整合包」（界面不再出现该旧名）', dbg.verTabText);

/* LC19~LC24：实例级设置（对齐 PCL「版本设置 → 设置」子页）——
   版本名称（可改）/ 版本文件夹（可打开）/ 游戏窗口标题 / Java 选择（自动 · 手动）。
   顺带钉住「只补内容、不改版式」：页签顺序与保存按钮位置必须原样。 */
dbg.verCardInBasic = !!document.querySelector('#gsBasic #gsVerName') &&
  !!document.querySelector('#gsBasic #btnVsRename') &&
  !!document.querySelector('#gsBasic #gsVerFolder') &&
  !!document.querySelector('#gsBasic #btnVsOpenDir');
ok(dbg.verCardInBasic, 'LC19 基础设置里有「版本」卡（版本名称可改 + 版本文件夹可打开）');

dbg.winTitleInBasic = !!document.querySelector('#gsBasic #gsWinTitle');
dbg.defaultVerInBasic = !!document.querySelector('#gsBasic #gsDefaultVer');
ok(dbg.winTitleInBasic && dbg.defaultVerInBasic,
  'LC20 「启动设置」里新增「游戏窗口标题」，且「默认启动实例」仍在原位',
  'title=' + dbg.winTitleInBasic + ' defaultVer=' + dbg.defaultVerInBasic);

dbg.javaCard = !!document.querySelector('#gsBasic #gsJavaMode') &&
  !!document.querySelector('#gsBasic #gsJavaSel') &&
  !!document.querySelector('#gsBasic #btnJavaBrowse') && !!document.querySelector('#gsBasic #gsJavaNow');
ok(dbg.javaCard, 'LC21 「启动选项」里有 Java：四模式下拉 + 可用 Java 下拉 + 浏览…');

/* 版式不动：7 个 pane、tab 顺序 basic→mods→rp→sp→ver→modify→worlds、保存按钮仍在基础设置末尾
   （1.5-snapshot4 起新增了「世界」页签，所以这里是 7 个 pane） */
dbg.gsTabKeys = Array.from(document.querySelectorAll('#gsTabs .tab')).map(t => t.dataset.gs).join(',');
dbg.gsPaneCount = ['gsBasic', 'gsMods', 'gsRp', 'gsSp', 'gsVer', 'gsModify', 'gsWorlds'].filter(id => !!$('#' + id)).length;
dbg.saveBtnInBasic = !!document.querySelector('#gsBasic #btnSaveGs');
ok(dbg.gsTabKeys === 'basic,mods,rp,sp,ver,modify,worlds' && dbg.gsPaneCount === 7 && dbg.saveBtnInBasic,
  'LC22 页签与按钮位置不变（7 个 pane · basic→mods→rp→sp→ver→modify→worlds · 保存仍在基础设置里）',
  dbg.gsTabKeys + ' panes=' + dbg.gsPaneCount + ' save=' + dbg.saveBtnInBasic);

/* LC23：回填逻辑 —— 实例信息回来要能把这几项写进界面（桩掉 fillJavaSelect，别真去扫盘） */
const origFillJava = fillJavaSelect;
let javaPicked = null;
/* 桩除了记录入参，还要真的把 option 填进下拉 —— showJavaNow() 读的是 DOM（selectedOptions），
   桩只记参数不填 DOM 的话，回填断言会读到空值（上一版就在这假红过） */
fillJavaSelect = (cur) => {
  javaPicked = cur;
  const sel = $('#gsJavaSel');
  sel.innerHTML = '<option value="">（未指定）</option>' +
    (cur ? '<option value="' + cur + '">Java 17 · ' + cur + '</option>' : '');
  sel.value = cur || '';
  return Promise.resolve();
};
gsFilledVer = null;   /* 强制重填 */
fillVersionCard({
  id: 'QA-Set', folder: 'D:\\x\\versions\\QA-Set',
  settings: {
    title: '我的世界', isolated: 'on', javaMode: 'custom',
    javaPath: 'C:\\jdk17\\bin\\javaw.exe', javaMajor: 17,
    ramType: 1, ramCustom: 6, jvmArgs: '-Xmx6G', gameArgs: '--demo'
  }
});
dbg.fillName = $('#gsVerName').value;
dbg.fillFolder = $('#gsVerFolder').value;
dbg.fillTitle = $('#gsWinTitle').value;
dbg.fillIso = $('#gsIsolated').value;
dbg.fillJvm = $('#gsJvm').value;
dbg.fillGame = $('#gsGameArgs').value;
dbg.fillRam = (document.querySelector('input[name=gsRamType]:checked') || {}).value;
dbg.memRowShown = $('#gsMemManualRow').style.display !== 'none';
dbg.javaNowText = txt($('#gsJavaNow'));
ok(dbg.fillName === 'QA-Set' && /QA-Set$/.test(dbg.fillFolder || '') &&
   dbg.fillTitle === '我的世界' && javaPicked === 'C:\\jdk17\\bin\\javaw.exe' && /Java 17/.test(dbg.javaNowText),
  'LC23 实例信息回填：版本名称 / 文件夹 / 窗口标题 / 手动 Java 都写进界面',
  'name=' + dbg.fillName + ' title=' + dbg.fillTitle + ' java=' + String(javaPicked));
ok(dbg.fillIso === 'on' && dbg.fillJvm === '-Xmx6G' && dbg.fillGame === '--demo' &&
   dbg.fillRam === '1' && dbg.memRowShown,
  'LC23b 实例信息回填：版本隔离 / JVM 与游戏参数 / 自定义内存（含滑块行）都写进界面',
  'iso=' + dbg.fillIso + ' ram=' + dbg.fillRam + ' jvm=' + dbg.fillJvm + ' game=' + dbg.fillGame);

/* LC24：同一实例重复进入基础设置不重填（别把用户还没保存的输入冲掉） */
$('#gsWinTitle').value = '临时改的';
fillVersionCard({ id: 'QA-Set', folder: 'D:\\x\\versions\\QA-Set', settings: { title: '我的世界' } });
dbg.titleKept = $('#gsWinTitle').value;
ok(dbg.titleKept === '临时改的',
  'LC24 同实例重复进入不重填（未保存的输入不会被冲掉）', dbg.titleKept);
fillJavaSelect = origFillJava;
gsFilledVer = null;
fillVersionCard(null);   /* 还原界面（夹具本来没有实例） */

/* LC25~LC28：这一轮照 PCL「设置」子页补齐的其余件 ——
   顶部范围提示条 / 版本隔离开关 / 内存三选一 / 高级选项折叠 + 全局 JVM 参数入口 */
dbg.scopeTip = txt($('#gsScopeTip'));
ok(/只对当前实例生效/.test(dbg.scopeTip), 'LC25 顶部有「只对当前实例生效」的范围提示条（PCL 同款位置）', dbg.scopeTip);
dbg.isoOpts = $('#gsIsolated') ? $('#gsIsolated').options.length : 0;
ok(dbg.isoOpts === 3, 'LC26 「版本隔离」下拉有 自动 / 开启 / 关闭 三档（PCL 同款语义）', 'opts=' + dbg.isoOpts);
dbg.radios = document.querySelectorAll('input[name=gsRamType]').length;
dbg.ramLabels = ['跟随全局设置', '自动配置', '自定义'].every(t =>
  Array.from(document.querySelectorAll('input[name=gsRamType]')).some(r =>
    new RegExp(t).test(txt(r.closest('.radio-row')))));
dbg.memRowHiddenByDefault = $('#gsMemManualRow').style.display === 'none';
ok(dbg.radios === 3 && dbg.ramLabels && dbg.memRowHiddenByDefault,
  'LC27 内存分配是三选一（跟随全局 / 自动配置 / 自定义），滑块只在「自定义」时出现',
  'radios=' + dbg.radios + ' labels=' + dbg.ramLabels + ' hidden=' + dbg.memRowHiddenByDefault);
dbg.advIsDetails = !!document.querySelector('#gsBasic details.acc-adv summary');
dbg.advJvm = !!document.querySelector('#gsBasic #gsJvm');
dbg.advGame = !!document.querySelector('#gsBasic #gsGameArgs');
dbg.setJvm = !!$('#setJvm');
ok(dbg.advIsDetails && dbg.advJvm && dbg.advGame && dbg.setJvm,
  'LC28 高级选项可折叠（JVM 参数 + 游戏参数收在里面）；全局默认 JVM 参数在「设置」页',
  'details=' + dbg.advIsDetails + ' jvm=' + dbg.advJvm + ' game=' + dbg.advGame + ' setJvm=' + dbg.setJvm);

/* LC29~LC31：点实例的齿轮 = 打开**那个实例**的设置 + 实例重命名链路。
   用户反馈：「我点了对应版本的那个设置，页面还让我再选一次版本」——
   齿轮原来只切了主页选中项与 MOD 管理 tab，「默认启动实例」没动，于是这页三张跟实例绑定的卡
   （版本信息 / 加载器 / 导出整合包）说的还是上一次那个实例。 */
const dvGear = document.querySelector('#gsDefaultVer');
if (dvGear) {
  const dvGearKeep = dvGear.innerHTML;
  dvGear.innerHTML = '<option value="">（每次启动时选择）</option>' +
    '<option value="QA-A">QA-A</option><option value="QA-B">QA-B</option>';
  dvGear.value = 'QA-A';
  /* 先停在「导出整合包」页再点齿轮：这样能验证「整页」都跟着切，而不只是当前这一屏 */
  $$('#gsTabs .tab').forEach(x => x.classList.toggle('active', x.dataset.gs === 'ver'));
  openInstSettings('QA-B');
  await sleep(400);
  dbg.gearVal = dvGear.value;
  dbg.gearTarget = txt($('#vsExportTarget'));
  dbg.gearModsShown = $('#gsMods').style.display !== 'none';
  dbg.gearBasicHidden = $('#gsBasic').style.display === 'none';
  dbg.gearVerHidden = $('#gsVer').style.display === 'none';
  ok(dbg.gearVal === 'QA-B' && dbg.gearModsShown && dbg.gearBasicHidden && dbg.gearVerHidden,
    'LC29 点齿轮 = 整页切到该实例（默认启动实例跟着换；三个 pane 只显 MOD 管理）',
    'val=' + dbg.gearVal + ' mods=' + dbg.gearModsShown + ' basic=' + dbg.gearBasicHidden + ' ver=' + dbg.gearVerHidden);
  ok(/QA-B/.test(dbg.gearTarget || ''),
    'LC30 「导出整合包」的目标行也跟着切成齿轮点的那个实例（不用再手动选一遍）',
    (dbg.gearTarget || '').slice(0, 40));
  dvGear.innerHTML = dvGearKeep;
}

/* LC31：实例重命名真跑一遍（主进程 instance:rename）。
   它曾经每次都 ENOENT 失败：目录改名之后仍按**新名**去读 <旧名>.json，
   于是「重命名」按钮永远报错、而且目录已经改了一半。这条链路此前没有任何用例覆盖。 */
const rr = await window.lmc.instanceRename({ from: 'QA-Ren', to: 'QA-Ren2' });
await scanDir();
dbg.renOk = !!(rr && rr.ok);
dbg.renErr = (rr && rr.error) || '';
dbg.renNewIn = S.installed.some(v => v.id === 'QA-Ren2');
dbg.renOldGone = !S.installed.some(v => v.id === 'QA-Ren');
ok(dbg.renOk && (rr && rr.id) === 'QA-Ren2' && dbg.renNewIn && dbg.renOldGone,
  'LC31 重命名实例能成功（旧名从列表消失、新名进来）',
  'ok=' + dbg.renOk + ' id=' + ((rr && rr.id) || '') + ' err=' + dbg.renErr);

probeOneLoader = origProbeOne;   /* 还原 */
fetchLoaderBuilds = origFetchBuilds;

lines.push('DBG ' + JSON.stringify(dbg));
const fail = lines.filter(l => l.indexOf('FAIL') === 0);
lines.push('[UI-JS] ' + (fail.length === 0 ? 'PASS' : 'FAIL') + ' · ' + (lines.length - fail.length) + '/' + lines.length + ' PASS');
lines.forEach(l => console.log(l));
return { ok: fail.length === 0, lines, summary: '更改加载器弹窗 ' + (lines.length - fail.length) + '/' + lines.length + ' 通过' };
