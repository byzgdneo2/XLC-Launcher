/* 插件功能 UI 测试脚本（由 main.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-plugins.js */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const vis = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; };
const out = {};

/* ---- 1. 侧栏入口 + 页面激活 ---- */
gotoPage('plugins');
await sleep(500);
out.activePage = document.querySelector('.page.active') && document.querySelector('.page.active').id;
const rail = document.querySelector('#railNav .rail-btn[data-page=plugins]');
out.railIcon = rail && rail.querySelector('use').getAttribute('href');
await sleep(600);

/* ---- 2. 插件列表（只数内置插件：社区插件由运行器预置，在下面第 4 段单独测） ---- */
const __cards = [...document.querySelectorAll('#pluginsList .plg-card')];
const __builtin = __cards.filter(c => !c.querySelector('.plg-tag.comm'));
out.cards = __builtin.length;
out.names = __builtin.map(c => ((c.querySelector('.plg-main > b') || {}).textContent || '').replace(/\s+/g, '')).join(' | ');
out.switches = __builtin.filter(c => c.querySelector('.plg-sw')).length;
out.swOnAll = __builtin.length > 0 && __builtin.every(c => { const s = c.querySelector('.plg-sw'); return !!s && s.classList.contains('on'); });
out.openBtns = __builtin.filter(c => c.querySelector('[data-open]')).length;
out.gridClass = document.querySelector('#pluginsList').className;

/* ---- 3. 种子地图面板 ---- */
openPlugin('seedmap');
out.smVisible = vis('#plgSeedmap');
out.homeHidden = !vis('#plgHome');
await sleep(1200);
out.platforms = document.querySelectorAll('#smPlatform option').length;
out.platformDefault = document.querySelector('#smPlatform').value;
out.smGroups = [...document.querySelectorAll('#smPlatform optgroup')].map(g => g.label).join('|');
out.smCodes = [...document.querySelectorAll('#smPlatform option')].map(o => o.value);
out.smFirst = out.smCodes[0];
out.seedAuto = document.querySelector('#smSeed').value;
out.saveOptions = document.querySelectorAll('#smSave option').length;
const before = document.querySelector('#smSeed').value;
document.querySelector('#btnSmRand').click();
out.randWorks = document.querySelector('#smSeed').value !== before;
/* 空种子 → 前端拦截 */
document.querySelector('#smSeed').value = '';
const toastCountBefore = document.querySelectorAll('#toasts .toast').length;
document.querySelector('#btnSmOpen').click();
await sleep(350);
out.emptySeedToast = [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent).join('|');
out.newToast = document.querySelectorAll('#toasts .toast').length > toastCountBefore;

/* ---- 4. 主进程参数校验（走真实 IPC） ---- */
try { await window.lmc.seedmapOpen({ seed: '', platform: 'java_1_21' }); out.emptySeedErr = ''; }
catch (e) { out.emptySeedErr = e.message; }
try { await window.lmc.seedmapOpen({ seed: 'a"b<c', platform: 'java_1_21' }); out.illegalSeedErr = ''; }
catch (e) { out.illegalSeedErr = e.message; }
try { await window.lmc.seedmapOpen({ seed: '12345', platform: 'evil; rm' }); out.badPlatformErr = ''; }
catch (e) { out.badPlatformErr = e.message; }
/* 形状合法但不在清单里的编码，也要被白名单挡下 */
try { await window.lmc.seedmapOpen({ seed: '12345', platform: 'java_9_9' }); out.unknownPlatformErr = ''; }
catch (e) { out.unknownPlatformErr = e.message; }

/* ---- 5. 返回列表 ---- */
document.querySelector('#btnSeedBack').click();
out.backHome = vis('#plgHome') && !vis('#plgSeedmap');

/* ---- 6. 一键开服面板 ---- */
openPlugin('server');
out.srvVisible = vis('#plgServer');
await sleep(500);
out.cores = document.querySelectorAll('#srvCores .core-card').length;
const onCore = document.querySelector('#srvCores .core-card.on');
out.coreSel = onCore ? onCore.dataset.core : '';
for (let i = 0; i < 40; i++) {
  if (document.querySelectorAll('#srvVersion option').length > 1) break;
  await sleep(500);
}
out.verOpts = document.querySelectorAll('#srvVersion option').length;
out.verFirstText = (document.querySelector('#srvVersion option') || {}).textContent || '';
const purpur = document.querySelector('#srvCores .core-card[data-core=purpur]');
out.hasPurpur = !!purpur;
if (purpur) {
  purpur.click();
  await sleep(150);
  out.verReloading = /正在获取版本/.test(document.querySelector('#srvVersion').textContent);
  const on2 = document.querySelector('#srvCores .core-card.on');
  out.coreSelAfter = on2 ? on2.dataset.core : '';
}
out.srvListHtmlLen = document.querySelector('#srvList').innerHTML.length;
out.srvCards = document.querySelectorAll('#srvList .srv-card').length;
out.consoleHiddenInitially = !vis('#srvConsole');

/* ---- 6b. 模组翻译器面板（只验界面骨架：真选文件会弹系统对话框，不能点） ---- */
openPlugin('translator');
await sleep(300);
out.trVisible = vis('#plgTranslator');
out.trListHidden = !vis('#plgHome');
out.trTitle = (document.querySelector('#plgTranslator .plg-head-tx h2') || {}).textContent || '';
out.trPickBtn = !!document.querySelector('#btnTrPick');
out.trDrop = !!document.querySelector('#trDrop');
out.trRunHidden = !vis('#trInfoCard');
document.querySelector('#btnTrBack').click();
await sleep(300);
out.trBackHome = vis('#plgHome') && !vis('#plgTranslator');

/* ---- 7. 创建表单校验 ---- */
document.querySelector('#srvName').value = '';
document.querySelector('#btnSrvCreate').click();
await sleep(300);
out.createNoName = [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent).join('|');
document.querySelector('#srvName').value = '测试服';
document.querySelector('#srvVersion').value = '';
document.querySelector('#btnSrvCreate').click();
await sleep(300);
out.createNoVer = [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent).join('|');

/* ---- 8. 停用 / 启用（持久化） ---- */
document.querySelector('#btnSrvBack').click();
await sleep(400);
document.querySelector('#pluginsList [data-sw]').click();
await sleep(700);
out.offCard = document.querySelector('#pluginsList .plg-card').classList.contains('off');
out.offSwitch = !document.querySelector('#pluginsList .plg-sw').classList.contains('on');
out.offBtnDisabled = document.querySelector('#pluginsList [data-open]').disabled;
openPlugin('seedmap');
out.blockedOpen = !vis('#plgSeedmap');
out.blockedToast = [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent).join('|');
const pl1 = await window.lmc.pluginList();
out.persistedOff = pl1.plugins.seedmap === false;
document.querySelector('#pluginsList [data-sw]').click();
await sleep(700);
out.onAgain = document.querySelector('#pluginsList .plg-sw').classList.contains('on');
const pl2 = await window.lmc.pluginList();
out.persistedOn = pl2.plugins.seedmap === true && typeof pl2.plugins.server === 'boolean';

/* ---- 断言 ---- */
const R = [];
const ok = (c, msg, extra) => R.push((c ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined && extra !== '' ? '  [' + extra + ']' : ''));
ok(out.activePage === 'page-plugins', 'T1 gotoPage(plugins) 激活插件页', out.activePage);
ok(out.railIcon === '#i-puzzle', 'T2 侧栏插件入口使用拼图图标', out.railIcon);
/* 数量一律跟着 PLUGIN_DEFS 走：以后再加内置插件不用回来改数（曾经写死 4 个，加插件就假红） */
const BUILTIN_N = PLUGIN_DEFS.length;
ok(out.cards === BUILTIN_N, 'T3 插件列表渲染出全部内置插件', 'n=' + out.cards + '/' + BUILTIN_N);
ok(['种子地图', '一键开服', '手柄控制', '模组翻译器', '存档备份', '模组清单对齐'].every(x => out.names.indexOf(x) >= 0), 'T4 插件名称正确', out.names);
ok(out.switches === BUILTIN_N && out.swOnAll, 'T5 内置插件默认全部启用', 'n=' + out.switches + '/' + BUILTIN_N);
ok(out.openBtns === BUILTIN_N, 'T6 每个插件有「打开」按钮', 'n=' + out.openBtns + '/' + BUILTIN_N);
ok(out.gridClass === 'plg-grid', 'T7 列表使用网格布局', out.gridClass);
ok(out.smVisible && out.homeHidden, 'T8 打开种子地图面板（列表隐藏）');
ok(out.trVisible && out.trListHidden && out.trTitle === '模组翻译器', 'T8b 打开模组翻译器面板（列表隐藏）', out.trTitle);
ok(out.trPickBtn && out.trDrop, 'T8c 面板有「选择 JAR 文件」按钮与拖放区');
ok(out.trRunHidden, 'T8d 还没选文件时不显示翻译表单（不白占地方）');
ok(out.trBackHome, 'T8e 返回键回到插件列表');
ok(out.platforms >= 30, 'T9 平台/版本下拉已填充', 'n=' + out.platforms);
ok(out.platformDefault === 'java_26_3', 'T10 默认平台 Java 26.3', out.platformDefault);
ok(out.smCodes.includes('java_26_3') && out.smCodes.includes('bedrock_26_50'),
  'T10b 版本清单覆盖 Java 26.3 与基岩版 26.50', 'first=' + out.smFirst + ' 末项=' + out.smCodes[out.smCodes.length - 1]);
ok(out.smGroups === 'Java 版|基岩版', 'T10c 平台按 Java 版 / 基岩版 分组', out.smGroups);
ok(!!out.seedAuto, 'T11 种子自动预填', out.seedAuto);
ok(out.saveOptions >= 1, 'T12 存档下拉已加载', 'n=' + out.saveOptions);
ok(out.randWorks, 'T13 随机种子按钮生效');
ok(/请先输入种子/.test(out.emptySeedToast || ''), 'T14 空种子前端拦截提示', out.emptySeedToast);
ok(/请先输入种子/.test(out.emptySeedErr || ''), 'T15 主进程拦截空种子', out.emptySeedErr);
ok(/非法字符/.test(out.illegalSeedErr || ''), 'T16 主进程拦截非法种子字符', out.illegalSeedErr);
ok(/平台参数不合法/.test(out.badPlatformErr || ''), 'T17 主进程拦截非法平台参数', out.badPlatformErr);
ok(/平台参数不合法/.test(out.unknownPlatformErr || ''), 'T17b 主进程拦截清单外的平台编码', out.unknownPlatformErr);
ok(out.backHome, 'T18 返回按钮回到插件列表');
ok(out.srvVisible, 'T19 打开一键开服面板');
ok(out.cores === 4, 'T20 4 个服务端核心可选', 'n=' + out.cores);
ok(out.coreSel === 'paper', 'T21 默认选中 Paper', out.coreSel);
ok(out.verOpts > 1, 'T22 版本列表加载成功', out.verFirstText + ' … 共 ' + out.verOpts + ' 个');
ok(out.hasPurpur && out.verReloading && out.coreSelAfter === 'purpur', 'T23 切换核心触发版本重载', out.coreSelAfter);
ok(out.srvListHtmlLen > 0, 'T24 服务器列表区域已渲染');
ok(out.consoleHiddenInitially, 'T25 未选中服务器时控制台隐藏');
ok(/请填写服务器名称/.test(out.createNoName || ''), 'T26 缺名称时创建被拦截', out.createNoName);
ok(/请选择游戏版本/.test(out.createNoVer || ''), 'T27 缺版本时创建被拦截', out.createNoVer);
ok(out.offCard && out.offSwitch && out.offBtnDisabled, 'T28 停用插件：卡片变灰 + 开关关闭 + 按钮禁用');
ok(out.blockedOpen, 'T29 停用后无法打开该插件', out.blockedToast);
ok(out.persistedOff, 'T30 停用状态写入配置');
ok(out.onAgain && out.persistedOn, 'T31 重新启用并持久化');

/* ---- 4. 社区插件（拓展插件）：卡片 / 「打开」→ 独立窗口面板 / 权限闸门 ----
   fixture 由 qa/e2e-plugins.js 在隔离数据目录里预先放好（见那个文件顶部注释）：
   qa-demo（带面板，用来验桥与权限闸门）+ qa-tmp-del（无面板，末尾那段删除测试拿它开刀）。
   面板是**独立窗口**，渲染层看不到它 —— 所以这里只测渲染层这一侧能观测到的东西：
     · 卡片信息、图标（file:// 图片能不能加载）
     · 点「打开」走的真实入口（openThirdParty → plugin:panel-open）有没有报错
     · 主进程返回的「开了 / 只开一个 / 停用就打不开」
   面板窗口内部的事（桥、storage 落盘、越权被拒）由运行器在测试结束后直接读
   <DATA_DIR>/plugins/qa-demo/.xlc-data.json 跨进程核对。 */
gotoPage('plugins');
await sleep(300);
await renderPlugins(true);
await sleep(600);
const plgCards = () => [...document.querySelectorAll('#pluginsList .plg-card')];
const qaFind = () => plgCards().find(c => /QA 社区插件/.test(c.textContent));
let qaCard = qaFind();
out.commCardCount = plgCards().length;
out.commCard = !!qaCard;
out.commTags = qaCard ? [...qaCard.querySelectorAll('.plg-tag')].map(t => t.textContent).join('|') : '';
out.commMeta = qaCard ? (qaCard.querySelector('.plg-main > span') || {}).textContent : '';
/* 社区插件没有「面板页」了：卡片下方（.plg-foot）的文件夹按钮负责打开它的目录 */
out.commDirBtn = !!(qaCard && qaCard.querySelector('[data-dir]'));
/* 卡片**下方**必须有两个按钮：「打开目录」与「删除插件」（删除按钮带 danger 样式） */
out.commFootBtns = qaCard ? qaCard.querySelectorAll('.plg-foot button').length : 0;
const delBtn0 = qaCard ? qaCard.querySelector('.plg-foot [data-rm]') : null;
out.commDelBtn = !!delBtn0;
out.commDelText = delBtn0 ? delBtn0.textContent.replace(/\s+/g, '') : '';
out.commDelDanger = !!(delBtn0 && delBtn0.classList.contains('danger'));
/* 「每个插件卡片下方都有」= 每张社区插件卡片都自带一个删除按钮，不是只有某一张有 */
const commCards = plgCards().filter(c => c.querySelector('.plg-tag.comm'));
out.commCount = commCards.length;
out.commAllHaveDel = commCards.length > 1 && commCards.every(c => c.querySelector('.plg-foot [data-rm]'));

/* ① 直接问主进程要一次「打开面板」——返回里带插件名与权限清单，说明窗口真建了 */
let rOpen = null;
try { rOpen = await window.lmc.pluginPanelOpen({ id: 'qa-demo', theme: 'dark' }); }
catch (e) { rOpen = { ok: false, error: (e && e.message) || String(e) }; }
out.openOk = !!(rOpen && rOpen.ok);
out.openName = (rOpen && rOpen.name) || '';
out.openPerms = (rOpen && Array.isArray(rOpen.perms)) ? rOpen.perms.join(',') : '';

/* ② 再点一次卡片上的「打开」：走渲染层真实入口，此时应该提示「本来就开着，已切到前台」 */
const toastBox = document.querySelector('#toasts');
if (toastBox) toastBox.innerHTML = '';
if (qaCard) qaCard.querySelector('[data-open]').click();
await sleep(1500);
out.commOpenToast = [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent).join('|');
/* 面板不再占用插件页：列表必须原样留着（不像内置插件那样把列表换掉） */
out.commListIntact = vis('#plgHome') && !document.querySelector('#plgThird');

/* ③ 同一个插件只开一个窗口：再要一次应该拿到 focused 而不是新窗口 */
let rAgain = null;
try { rAgain = await window.lmc.pluginPanelOpen({ id: 'qa-demo' }); }
catch (e) { rAgain = { ok: false, error: (e && e.message) || String(e) }; }
out.reOpenFocused = !!(rAgain && rAgain.ok && rAgain.focused);

/* ④ 不存在的插件必须被拒（顺便证明这个接口不是「什么都 ok」） */
let rBad = null;
try { rBad = await window.lmc.pluginPanelOpen({ id: 'no-such-plugin' }); }
catch (e) { rBad = { ok: false, error: (e && e.message) || String(e) }; }
out.badPluginRejected = !!(rBad && !rBad.ok);

/* ⑤ 社区插件卡片的图标走 file:// —— 等它加载完（顺带验证页面 CSP 的 img-src 留了 file:） */
const iconImg = qaCard ? qaCard.querySelector('.plg-img') : null;
for (let i = 0; i < 20 && iconImg && !(iconImg.complete && iconImg.naturalWidth > 0); i++) await sleep(200);
out.commIconOk = !!(iconImg && iconImg.complete && iconImg.naturalWidth > 0);
out.commIconSrc = iconImg ? String(iconImg.getAttribute('src')).slice(0, 30) : '';

/* 面板窗口加载后会经桥写 storage：留够时间，运行器稍后在磁盘上核对 */
await sleep(4000);

/* ⑥ 停用 → 主进程负责关掉面板窗口，并且再想打开会被拦 */
if (qaCard) qaCard.querySelector('.plg-sw').click();
await sleep(1200);
const cardOff = qaFind();
out.commCardOff = !!cardOff && cardOff.classList.contains('off');
let rOff = null;
try { rOff = await window.lmc.pluginPanelOpen({ id: 'qa-demo' }); }
catch (e) { rOff = { ok: false, error: (e && e.message) || String(e) }; }
out.offBlocked = !!(rOff && !rOff.ok && /停用/.test(rOff.error || ''));

/* ⑦ 重新启用：这次再打开必须拿到一个**新窗口**（带 name，不是 focused）——
   反过来说明停用时旧窗口确实被关掉了，而不是被留在后台 */
if (cardOff) qaFind().querySelector('.plg-sw').click();
await sleep(1200);
const cardOn = qaFind();
out.commCardBackOn = !!cardOn && !cardOn.classList.contains('off');
let rReopen = null;
try { rReopen = await window.lmc.pluginPanelOpen({ id: 'qa-demo' }); }
catch (e) { rReopen = { ok: false, error: (e && e.message) || String(e) }; }
out.reopenFresh = !!(rReopen && rReopen.ok && rReopen.name && !rReopen.focused);

/* ⑧ 删除插件：卡片下方的「删除插件」→ 先弹确认 → 确认了才真删
   确认框是主进程的原生**模态**对话框（ui:confirm），自动化里没法人手点它 —— 这里把渲染层的
   askConfirm 换成桩（全局函数声明，可以整个替换），分两次把整条链路走完：
   先「取消」（插件必须原样还在），再「确认」（插件必须被删掉）。
   刻意删的是**另一个**插件 qa-tmp-del：qa-demo 的落盘数据要留给运行器跨进程核对。
   打不了桩就只记录、绝不点击 —— 点下去会弹原生模态框，把整个测试卡到超时。 */
window.__realAskConfirm = window.askConfirm;
out.canStubConfirm = typeof window.askConfirm === 'function';
if (out.canStubConfirm) {
  const tmpCard = () => plgCards().find(c => /QA 待删插件/.test(c.textContent));
  out.tmpCardBefore = !!tmpCard();
  const listBefore = await window.lmc.pluginList();
  out.tmpInListBefore = (listBefore.third || []).some(p => p.id === 'qa-tmp-del');

  window.askConfirm = async () => false;              /* 用户在确认框上点了「取消」 */
  if (tmpCard()) tmpCard().querySelector('.plg-foot [data-rm]').click();
  await sleep(1000);
  out.cancelKeepsCard = !!tmpCard();
  const listAfterCancel = await window.lmc.pluginList();
  out.cancelKeepsMain = (listAfterCancel.third || []).some(p => p.id === 'qa-tmp-del');

  window.askConfirm = async () => true;               /* 用户点了「删除」 */
  const toastBox2 = document.querySelector('#toasts');
  if (toastBox2) toastBox2.innerHTML = '';
  if (tmpCard()) tmpCard().querySelector('.plg-foot [data-rm]').click();
  await sleep(1500);
  out.delGoneCard = !tmpCard();
  out.delCardsAfter = plgCards().length;
  const listAfterDel = await window.lmc.pluginList();
  out.delGoneMain = !(listAfterDel.third || []).some(p => p.id === 'qa-tmp-del');
  out.delKeptOther = (listAfterDel.third || []).some(p => p.id === 'qa-demo');
  out.delToast = [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent).join('|');
  window.askConfirm = window.__realAskConfirm;
}

ok(out.commCardCount === PLUGIN_DEFS.length + 2, 'T32 社区插件卡片出现在插件页（内置 + 2 社区）', 'n=' + out.commCardCount);
ok(/社区/.test(out.commTags || '') && /QA/.test(out.commTags || ''), 'T33 卡片带「社区」标签与作者', out.commTags);
ok(/权限 1\/3/.test(out.commMeta || ''), 'T34 卡片写明授权情况（1/3 项）', out.commMeta);
ok(out.commFootBtns === 2 && out.commDirBtn && out.commDelBtn && out.commDelDanger,
  'T35 卡片下方有「打开目录 / 删除插件」两个按钮（删除为危险色）', 'n=' + out.commFootBtns + ' · ' + out.commDelText);
ok(out.commIconOk, 'T36 插件图标经 file:// 加载成功（页面 CSP 允许 file: 图片）', out.commIconSrc + ' …');
ok(out.openOk && out.openName === 'QA 社区插件', 'T37 打开面板：主进程建了独立窗口并回报插件名', out.openName + ' · ' + (rOpen && rOpen.error || ''));
ok(out.openPerms === 'notify,storage,launcher', 'T38 回报的权限清单来自 plugin.json（界面不写死）', out.openPerms);
ok(/已打开「QA 社区插件」面板/.test(out.commOpenToast || ''), 'T39 点卡片「打开」走真实入口并提示成功', out.commOpenToast);
ok(out.commListIntact, 'T40 社区插件面板不占用插件页（列表照旧留在原地）');
ok(out.reOpenFocused, 'T41 同一个插件只开一个面板窗口（重复打开 → 切到前台）');
ok(out.badPluginRejected, 'T42 打开不存在的插件被拒', (rBad && rBad.error) || '');
ok(out.commCardOff && out.offBlocked, 'T43 停用社区插件后无法再打开面板', (rOff && rOff.error) || '');
ok(out.commCardBackOn && out.reopenFresh, 'T44 停用时旧面板窗口已关闭（重新启用后打开拿到的是新窗口）');
ok(out.commAllHaveDel, 'T45 每张社区插件卡片下方都带自己的删除按钮', 'n=' + out.commCount);
ok(out.canStubConfirm && out.tmpCardBefore && out.tmpInListBefore,
  'T46 待删插件在卡片上与主进程清单里都在（删除测试的前置）');
ok(out.cancelKeepsCard && out.cancelKeepsMain,
  'T47 确认框点「取消」→ 插件原样留着（先问、再动手）', '卡片=' + out.cancelKeepsCard + ' 清单=' + out.cancelKeepsMain);
ok(out.delGoneCard && out.delGoneMain && /已删除/.test(out.delToast || ''),
  'T48 确认后插件被真删（卡片消失 + 主进程清单里也没了 + 提示）',
  '剩 ' + out.delCardsAfter + ' 张 · ' + out.delToast);
ok(out.delKeptOther, 'T49 只删掉目标插件，别的插件不受牵连');

/* 收尾：把面板窗口关掉（停用即关窗），免得测试进程退出时还挂着窗口 */
try { await window.lmc.pluginToggle({ id: 'qa-demo', enabled: false }); } catch (_) {}
await sleep(300);

const fail = R.filter(l => l.startsWith('FAIL'));
return {
  ok: !fail.length,
  lines: R,
  summary: (R.length - fail.length) + '/' + R.length + ' PASS' + (fail.length ? ' · 失败项: ' + fail.join(' ; ') : '')
};
