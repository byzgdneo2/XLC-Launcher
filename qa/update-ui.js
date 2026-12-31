/* 版本更新功能 UI 测试脚本（由 main.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-update.js */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const q = (s) => document.querySelector(s);
const txt = (s) => (q(s) || {}).textContent || '';
const waitFor = async (fn, ms) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(300); }
  return false;
};
const out = { prog: [] };

/* ---- 1. 设置页里的「版本更新」卡片 ---- */
gotoPage('settings');
await sleep(400);
out.activePage = (q('.page.active') || {}).id;
out.hasCard = !!q('#updResult') && !!q('#setUpdateUrl') && !!q('#setAutoUpd') &&
  !!q('#btnCheckUpdate') && !!q('#btnUpdOpenPage') && !!q('#updLockPill') && !!q('#updCurVer');

const cfg = await window.lmc.getConfig();
out.appVersion = cfg.appVersion;
out.portableMode = !!cfg.portableMode;
out.curVerText = txt('#updCurVer');
out.urlValue = q('#setUpdateUrl').value;
out.defaultUrl = cfg.updateDefaultUrl;
/* 1.2 起「更新检测地址」这一行在界面上隐藏（内置并锁定 + 双通道，用户不需要也不允许改）；
   元素仍在 DOM 里供安全兜底逻辑使用 —— 所以验的是「不可见」而不是「不存在」 */
out.urlRowHidden = (() => {
  const r = q('#updUrlRow');
  if (!r) return false;
  const cs = getComputedStyle(r);
  return cs.display === 'none' || r.getBoundingClientRect().height === 0;
})();
out.autoChecked = q('#setAutoUpd').checked;
out.cardTitle = (txt('#page-settings')).indexOf('版本更新') >= 0;

/* ---- 2. 进设置页自动检测：等状态从「正在检测」变成结果 ---- */
out.autoPicked = await waitFor(() => {
  const st = q('#updState');
  return st && !st.classList.contains('busy') && !!q('#updResult .upd-box');
}, 45000);
out.autoStateCls = q('#updState').className;
out.autoStateTx = txt('#updStateTx');

/* ---- 3. 手动检测（真实访问官方下载页） ---- */
q('#btnCheckUpdate').click();
out.manualPicked = await waitFor(() => !q('#updState').classList.contains('busy') && !/正在检测/.test(txt('#updResult')), 45000);
out.manualStateTx = txt('#updStateTx');
out.resultCls = q('#updResult').firstElementChild ? q('#updResult').firstElementChild.className : '';

/* ---- 4. 直接走 IPC 拿检测结果，核对字段 ---- */
let info = null;
try { info = await window.lmc.updateCheck({}); } catch (e) { info = { ok: false, error: e.message }; }
out.ipcOk = !!(info && info.ok);
out.ipcCurrent = info && info.current;
out.ipcLatest = info && info.latest;
out.ipcHasUpdate = info && info.hasUpdate;
out.ipcNewerThanRemote = info && info.newerThanRemote;
out.ipcDl = (info && info.downloads) || [];
out.ipcDlNames = out.ipcDl.map(d => d.name).join(' | ');
/* 2026-11-13 起官网直链带 ?sharecode=xxx —— 判 .exe 只能看 pathname，否则 ".exe$" 永远不成立 */
const dlPathOf = (u) => { try { return new URL(u).pathname; } catch (_) { return String(u || ''); } };
out.ipcAllHttps = out.ipcDl.length > 0 && out.ipcDl.every(d => /^https:\/\//.test(d.url) && /\.exe$/i.test(dlPathOf(d.url)));
out.ipcSameHost = out.ipcDl.length > 0 && out.ipcDl.every(d => d.url.indexOf('neo2-pan.app.workbuddy.host') > 0);
out.ipcPageUrl = info && info.pageUrl;
out.ipcVia = info && info.via;
out.ipcNotesLen = (info && info.notes || '').length;
out.ipcIgnored = info && info.ignored;

/* ---- 5. 已是最新版本的展示（更新源上的版本 == 本机版本） ---- */
if (info && info.ok && !info.hasUpdate) {
  out.latestBoxTx = txt('#updResult');
  out.latestStateOk = q('#updState').classList.contains('ok');
}

/* ---- 6. 「发现新版本」的界面渲染（用构造数据走真实渲染路径） ---- */
renderUpdateResult({
  ok: true, current: cfg.appVersion, latest: 'Beta1.1', hasUpdate: true, via: 'GitHub',
  downloads: [
    { name: 'XLC-Launcher-Beta1.1-Setup.exe', url: 'https://neo2-pan.app.workbuddy.host/pan/xlc-launcher/XLC-Launcher-Beta1.1-Setup.exe', kind: '安装版' },
    { name: 'XLC-Launcher-Beta1.1-portable.exe', url: 'https://neo2-pan.app.workbuddy.host/pan/xlc-launcher/XLC-Launcher-Beta1.1-portable.exe', kind: '便携版' }
  ],
  notes: '本次更新：新增版本更新检测功能。', checkedAt: Date.now()
});
await sleep(200);
out.newStateCls = q('#updState').className;
out.newStateTx = txt('#updStateTx');
out.newRows = document.querySelectorAll('#updResult .upd-dl').length;
out.newRowBtns = document.querySelectorAll('#updResult .upd-dl [data-upd-dl]').length;
out.newBrowserBtns = document.querySelectorAll('#updResult .upd-dl [data-upd-browser]').length;
out.newNotes = txt('#updResult .upd-notes');
out.newViaTx = txt('#updResult .upd-box.new > p');
out.hasIgnoreBtn = !!q('#btnUpdIgnore');
out.boxCls = q('#updResult .upd-box').className;
out.rowNames = [...document.querySelectorAll('#updResult .upd-dl-meta b')].map(x => x.textContent).join(' | ');
out.barBoxExists = !!q('#updDlBox');

/* ---- 7. 下载完成后的操作区（构造数据，不实际下载大文件） ---- */
renderUpdateDownloaded({ ok: true, path: 'D:\\tmp\\XLC-Launcher-Beta1.1-Setup.exe', name: 'XLC-Launcher-Beta1.1-Setup.exe', size: 83 * 1024 * 1024, dir: 'D:\\tmp' });
await sleep(150);
out.dlRunBtn = !!q('#btnUpdRun');
out.dlRevealBtn = !!q('#btnUpdReveal');
out.dlSelfBtn = !!q('#btnUpdSelf');
out.dlTx = txt('#updDlBox');

/* ---- 7b. 下到便携版 exe：只能「替换并重启」，绝不能给「运行安装包」。
   1.5 正式版实测的坑：安装版用户下到便携版后点「运行安装包」，结果只是另起一个
   空白启动器（数据目录在下载目录里、账户全空），当前程序一个字节没变。 ---- */
renderUpdateDownloaded({ ok: true, path: 'D:\\tmp\\XLC-Launcher-Beta1.1-portable.exe', name: 'XLC-Launcher-Beta1.1-portable.exe', size: 83 * 1024 * 1024, dir: 'D:\\tmp' });
await sleep(150);
out.dlPortableSwap = !!q('#btnUpdSwap');
out.dlPortableRun = !!q('#btnUpdRun');
out.dlPortableReveal = !!q('#btnUpdReveal');
out.dlPortableTx = txt('#updDlBox');

/* ---- 8. 跳过此版本（写入配置，可恢复） ---- */
q('#btnUpdIgnore').click();
await sleep(600);
const cfg2 = await window.lmc.getConfig();
out.ignoredSaved = cfg2.ignoredVersion;
out.ignoreStateTx = txt('#updStateTx');
const info2 = await window.lmc.updateCheck({});
out.ignoredFlagForOther = info2 && info2.ignored;   // 跳过的是 Beta1.1，与更新源上的版本不同 → false
await window.lmc.updateIgnore({ version: '' });
const cfg3 = await window.lmc.getConfig();
out.ignoredCleared = cfg3.ignoredVersion === '';

/* ---- 9. 更新源锁定：地址不可自定义、也不能被第三方地址顶掉 ---- */
out.urlReadonly = q('#setUpdateUrl').readOnly === true;
out.urlLockedFlag = cfg.updateLocked === true;
out.noResetBtn = !q('#btnUpdResetUrl');
const save1 = await window.lmc.saveConfig({ updateUrl: 'https://evil.example.com/index5.html' });
out.urlSaveIgnored = !save1.updateUrl;
const cfg4 = await window.lmc.getConfig();
out.urlStillOfficial = !cfg4.updateUrl && q('#setUpdateUrl').value === cfg4.updateDefaultUrl;
/* 直接往只读框里写（模拟改 DOM / 注入）：界面回弹官方地址，主进程也不采纳 */
q('#setUpdateUrl').value = 'https://evil.example.com/index5.html';
q('#setUpdateUrl').dispatchEvent(new Event('change'));
await sleep(400);
out.urlReverted = q('#setUpdateUrl').value === cfg4.updateDefaultUrl;

/* ---- 10. 自动检测开关 ---- */
q('#setAutoUpd').checked = false;
q('#setAutoUpd').dispatchEvent(new Event('change'));
await sleep(500);
const cfg6 = await window.lmc.getConfig();
out.autoOffSaved = cfg6.autoCheckUpdate === false;
q('#setAutoUpd').checked = true;
q('#setAutoUpd').dispatchEvent(new Event('change'));
await sleep(500);
const cfg7 = await window.lmc.getConfig();
out.autoOnSaved = cfg7.autoCheckUpdate === true;

/* ---- 11. 异常路径：非官方地址一律被拒绝（更新源锁定） ---- */
let bad = null;
try { bad = await window.lmc.updateCheck({ url: 'https://evil.example.com/index5.html' }); } catch (e) { bad = { ok: false, error: e.message }; }
out.badUrlErr = bad && bad.error;
out.badUrlLocked = !!(bad && bad.ok === false && bad.locked === true);
let badScheme = null;
try { badScheme = await window.lmc.updateCheck({ url: 'not-a-url' }); } catch (e) { badScheme = { ok: false, error: e.message }; }
out.badSchemeLocked = !!(badScheme && badScheme.ok === false && badScheme.locked === true);
let dead = null;
try { dead = await window.lmc.updateCheck({ url: 'https://127.0.0.1:9/none.html' }); } catch (e) { dead = { ok: false, error: e.message }; }
out.deadHostOk = !!(dead && dead.ok === false && dead.error);
out.deadHostLocked = !!(dead && dead.locked === true);
/* 第三方地址进不来之后，失败态 / 锁定态由构造结果渲染（异步取结果后再渲染） */
renderUpdateResult({ ok: false, error: '获取更新源失败：HTTP 502 · ' + (cfg.updateDefaultUrl || '') });
await sleep(300);
out.errPicked = q('#updState').classList.contains('err');
out.errStateTx = txt('#updStateTx');
out.errBoxTx = txt('#updResult');
renderUpdateResult({ ok: false, locked: true, error: '更新源已锁定：启动器只从官方下载页检测更新（' + (cfg.updateDefaultUrl || '') + '），该地址不可修改' });
await sleep(300);
out.lockedBoxTx = txt('#updResult');
/* 恢复正常展示 */
await window.lmc.updateCheck({});

/* ---- 12. 其余 IPC 的边界行为（不应误伤文件） ---- */
const c1 = await window.lmc.updateCancel();
out.cancelNoJob = c1 && c1.ok === false && /没有正在进行的下载/.test(c1.error || '');
const c2 = await window.lmc.updateReveal({ path: 'D:\\definitely\\not\\here.exe' });
out.revealMissing = c2 && c2.ok === false && /文件不存在/.test(c2.error || '');
const c3 = await window.lmc.updateRun({ path: 'D:\\definitely\\not\\here.exe' });
out.runMissing = c3 && c3.ok === false && /不存在/.test(c3.error || '');
const c4 = await window.lmc.updateSelfReplace({ path: 'D:\\definitely\\not\\here.exe' });
out.selfMissing = c4 && c4.ok === false;
const c5 = await window.lmc.updateDownload({ url: 'not-a-url' });
out.dlBadUrl = c5 && c5.ok === false;
/* 第三方主机（哪怕地址看起来很正常）也必须被挡在下载之前 */
const c5b = await window.lmc.updateDownload({ url: 'https://evil.example.com/xlc/XLC-Launcher-RC2-Setup.exe', name: 'XLC-Launcher-RC2-Setup.exe' });
out.dlForeignHost = c5b && c5b.ok === false;
out.dlForeignHostErr = (c5b && c5b.error) || '';
/* 备用通道（alt）里混进第三方主机 → 整单拒绝：不能「官网失败就随手换个来路不明的包」 */
const c5c = await window.lmc.updateDownload({
  url: 'https://neo2-pan.app.workbuddy.host/pan/xlc-launcher/xlc-alpha-probe-404.exe?sharecode=AN4WYT6D57',
  alt: ['https://evil.example.com/XLC-Launcher-probe-404.exe'],
  name: 'xlc-alt-probe.exe'
});
out.dlAltForeign = c5c && c5c.ok === false;
out.dlAltForeignErr = (c5c && c5c.error) || '';
/* 两条通道都下不下来（官网 + 备用都是 404）→ 直接报「下载更新失败」，不是干等着 */
const c5d = await window.lmc.updateDownload({
  url: 'https://neo2-pan.app.workbuddy.host/pan/xlc-launcher/xlc-probe-404a.exe?sharecode=AN4WYT6D57',
  alt: ['https://neo2-pan.app.workbuddy.host/pan/xlc-launcher/xlc-probe-404b.exe?sharecode=AN4WYT6D57'],
  name: 'xlc-both-fail-probe.exe'
});
out.dlBothFail = c5d && c5d.ok === false;
out.dlBothFailErr = (c5d && c5d.error) || '';
/* 官网那条走不通（404）→ 自动改用第二条直链并真的下下来（正式版更新的真实路径） */
let c5e = null;
try {
  c5e = await window.lmc.updateDownload({
    url: 'https://neo2-pan.app.workbuddy.host/pan/xlc-launcher/xlc-probe-404c.exe?sharecode=AN4WYT6D57',
    alt: ['https://neo2-pan.app.workbuddy.host/index5.html?sharecode=AN4WYT6D57'],
    name: 'xlc-fallback-probe.html'
  });
} catch (e) { c5e = { ok: false, error: e.message }; }
out.dlFallbackOk = !!(c5e && c5e.ok);
out.dlFallbackPath = (c5e && c5e.path) || '';
out.dlFallbackErr = (c5e && c5e.error) || '';

/* ---- 13. 真实小文件下载（验证启动器内下载链路 + 进度推送；测试后由外部清理） ---- */
const off = window.lmc.on('update:progress', (d) => { if (d && d.phase) out.prog.push(d.phase); });
let rdl = null;
try {
  rdl = await window.lmc.updateDownload({ url: 'https://neo2-pan.app.workbuddy.host/index5.html?sharecode=AN4WYT6D57', name: 'xlc-update-probe.html' });
} catch (e) { rdl = { ok: false, error: e.message }; }
out.dlOk = !!(rdl && rdl.ok);
out.dlPath = rdl && rdl.path;
out.dlSize = rdl && rdl.size;
out.progPhases = out.prog.join(',');
try { off(); } catch (_) {}

/* ---- 14. 更新公告（内置 CHANGELOG + 首次运行自动弹出） ---- */
const cl = await window.lmc.updateChangelog();
out.clOk = !!(cl && cl.ok);
out.clCurrent = cl && cl.current;
out.clEntryVer = cl && cl.entry && cl.entry.version;
out.clItemCount = cl && cl.entry ? (cl.entry.items || []).length : 0;
/* 开发中的版本（entry.dev）公告还没写完，条目数断言据此放宽 —— 别的约束照旧 */
out.clDev = !!(cl && cl.entry && cl.entry.dev === true);
out.clNoticeLen = cl && cl.entry ? (cl.entry.notice || '').length : 0;
out.clListLen = cl && cl.list ? cl.list.length : 0;
out.clEntryMatchesApp = !!(cl && cl.entry && cl.entry.version === cl.current);
/* 更新公告只保留当前版本（历史原文归档到 docs/CHANGELOG-history.md），
   所以模板校验对象就是当前条目本身：分组、组标题、正文条目、notice 都要齐全。
   clFull 优先取带 groups 的那条，兜底用当前 entry。 */
const clFull = ((cl && cl.list) || []).find(x => (x.groups || []).length >= 3)
  || ((cl && cl.list) || [])[0] || (cl && cl.entry) || {};
out.clFullVersion = clFull.version || '';
out.clFullGroups = (clFull.groups || []).length;
out.clFullGroupTitles = (clFull.groups || []).map(g => g.title).join(' | ');
out.clFullBody = (clFull.groups || []).map(g => (g.title || '') + '\n' + (g.items || []).join('\n')).join('\n') +
  '\n' + (clFull.notice || '');
/* 手动打开（走真实按钮 + 共用弹窗） */
q('#btnUpdChangelog').click();
await sleep(500);
out.clMaskShown = q('#modalMask').style.display === 'flex';
out.clModalHead = txt('#modalBox .cl-head-tx h3');
out.clModalVer = txt('#modalBox .cl-ver');
out.clModalTag = txt('#modalBox .cl-tag');
out.clModalItems = document.querySelectorAll('#modalBox .cl-list li').length;
out.clModalBody = txt('#modalBox .cl-body');
out.clModalGroups = document.querySelectorAll('#modalBox .cl-group').length;
out.clModalGroupTitles = Array.prototype.map.call(document.querySelectorAll('#modalBox .cl-group-head b'), function (e) { return e.textContent; }).join(' | ');
out.clModalNotice = txt('#modalBox .cl-notice');
out.clOkBtn = !!q('#btnClOk');
q('#btnClOk').click();
await sleep(400);
out.clClosed = q('#modalMask').style.display === 'none';
/* 首次运行自动弹出：清掉 seenVersion 后走启动引导链 */
await window.lmc.saveConfig({ seenVersion: '' });
const cl2 = await window.lmc.updateChangelog();
out.clUnseenAfterReset = cl2 && cl2.unseen;
await bootGuideChain();
await sleep(300);
out.clBootShown = q('#modalMask').style.display === 'flex';
const cfgSeen = await window.lmc.getConfig();
out.clSeenWritten = cfgSeen.seenVersion === cfgSeen.appVersion;

/* ---- 无账户引导链：公告「知道了」→ 账户引导窗 → 「知道了」→ 跳账户页 ---- */
out.accountsEmpty = (await window.lmc.accountList()).accounts.length === 0;
q('#btnClOk').click();                       /* 点公告「知道了」 */
await sleep(700);
out.accGuideShown = q('#modalMask').style.display === 'flex' && !!q('#btnAccGuideOk');
out.accGuideTitle = txt('#modalBox .cl-head-tx h3');
out.accGuideBody = txt('#modalBox .cl-notice');
out.clOkGone = !q('#btnClOk');
q('#btnAccGuideOk').click();                 /* 点账户引导「知道了」 */
await sleep(500);
out.accGuideClosed = q('#modalMask').style.display === 'none';
const act = document.querySelector('.page.active');
out.accPageAfter = act ? act.id : '';
out.accNameFocused = !!(document.activeElement && document.activeElement.id === 'accName');

const cl3 = await window.lmc.updateChangelog();
out.clUnseenAfterSeen = cl3 && cl3.unseen;   /* false：不再重复弹 */

/* ---- 已有账户 → 完全不打扰 ---- */
await window.lmc.accountAdd({ name: 'GuideTest' });
await window.lmc.updateSeen();               /* 公告也置为已读，只验证账户那一步 */
accGuideShown = false;                       /* 放开「本次启动只引导一次」的闸 */
q('#modalMask').style.display = 'none';
await bootGuideChain();
await sleep(600);
out.noGuideWhenHasAcc = q('#modalMask').style.display === 'none';
out.hasAccNow = (await window.lmc.accountList()).accounts.length > 0;

/* ---- 15. 跳过快照版更新（新开关 + 检测结果里的「跳过」说明） ---- */
out.skipSwExists = !!q('#setSkipPreUpd');
out.skipSwInCard = !!(q('#setSkipPreUpd') && q('#setSkipPreUpd').closest('.set-card'));
out.skipSwLabel = (q('#setSkipPreUpd').closest('.check-row') || {}).textContent || '';
out.skipSwHint = !!q('#setSkipPreUpd').closest('.set-card').querySelector('.hint');
out.skipSwDefault = q('#setSkipPreUpd').checked;
/* 开启 → 更新源上是快照 / 预发布时不再提示更新；
   开关一改就会自动重新检测一次（不用手点），所以这里等它自己跑完 */
const tSkip0 = (await window.lmc.getConfig()).lastUpdateCheck || 0;
q('#setSkipPreUpd').checked = true;
q('#setSkipPreUpd').dispatchEvent(new Event('change'));
await sleep(700);
out.skipAutoBusy = q('#updState').classList.contains('busy');   /* 打开开关后自动进入检测中 */
await waitFor(() => !q('#updState').classList.contains('busy'), 45000);
await sleep(300);
const cfg8 = await window.lmc.getConfig();
out.skipAutoCheckedAt = cfg8.lastUpdateCheck || 0;
out.skipAutoRechecked = out.skipAutoCheckedAt > tSkip0;
out.skipOnSaved = cfg8.skipPreviewUpdate === true;
const infoPre = await window.lmc.updateCheck({});
out.skipInfoOk = !!(infoPre && infoPre.ok);
out.skipInfoEnabled = !!(infoPre && infoPre.skipPreEnabled);
out.skipInfoPre = !!(infoPre && infoPre.preRelease);
out.skipInfoLatest = infoPre && infoPre.latest;
out.skipInfoHasUpdWhenPre = infoPre ? (infoPre.preRelease ? infoPre.hasUpdate : null) : null;
/* 关掉 → 恢复「照旧都提示」 */
q('#setSkipPreUpd').checked = false;
q('#setSkipPreUpd').dispatchEvent(new Event('change'));
await sleep(700);
await waitFor(() => !q('#updState').classList.contains('busy'), 45000);
await sleep(300);
out.skipOffSaved = (await window.lmc.getConfig()).skipPreviewUpdate === false;
const infoPre2 = await window.lmc.updateCheck({});
out.skipOffSkipped = !!(infoPre2 && infoPre2.skippedPre);
/* 渲染分支（构造数据走真实渲染路径：跳过态要说明白，且不给下载按钮） */
renderUpdateResult({
  ok: true, current: cfg.appVersion, latest: '1.1-snapshot2',
  hasUpdate: false, newerThanRemote: false, preRelease: true, skippedPre: true, skipPreEnabled: true,
  downloads: [{ name: 'XLC-Launcher-1.1-snapshot2-Setup.exe', url: 'https://neo2-pan.app.workbuddy.host/pan/xlc-launcher/x.exe', kind: '安装版' }],
  notes: '', checkedAt: Date.now()
});
await sleep(200);
out.skipStateCls = q('#updState').className;
out.skipStateTx = txt('#updStateTx');
out.skipBoxTx = txt('#updResult');
out.skipDlBtns = document.querySelectorAll('#updResult [data-upd-dl]').length;
/* 「已是最新」时若更新源上是预发布，文案会注明是预发布（正式版不注） */
renderUpdateResult({
  ok: true, current: cfg.appVersion, latest: '1.1-snapshot2',
  hasUpdate: false, newerThanRemote: false, preRelease: true, skippedPre: false, skipPreEnabled: false,
  downloads: [], notes: '', checkedAt: Date.now()
});
await sleep(150);
out.latestPreTx = txt('#updResult');
renderUpdateResult({
  ok: true, current: cfg.appVersion, latest: '1.0',
  hasUpdate: false, newerThanRemote: true, preRelease: false, skippedPre: false, skipPreEnabled: false,
  downloads: [], notes: '', checkedAt: Date.now()
});
await sleep(150);
out.latestRelTx = txt('#updResult');
/* 恢复真实状态展示 */
await window.lmc.updateCheck({});

/* ---- 11b. 更新回退（历史版本档案） ---- */
/* 真实检测结果里应带 history（主进程从下载页把历史版本一个个解析出来） */
const infoHist = await window.lmc.updateCheck({});
out.histIsArr = Array.isArray(infoHist && infoHist.history);
out.histReal = (infoHist && Array.isArray(infoHist.history))
  ? infoHist.history.map(h => h.version + ':' + h.relation).join(' ') : '';
out.histOlderN = (infoHist && Array.isArray(infoHist.history))
  ? infoHist.history.filter(h => h.relation === 'older').length : 0;
/* 构造一份 history 走真实渲染路径（不依赖当时线上挂着哪些版本） */
renderUpdateHistory({
  ok: true, current: '1.1-snapshot1',
  history: [
    { version: '1.1-snapshot1', pre: true, relation: 'same', downloads: [
      { name: 'XLC-Launcher-1.1-snapshot1-Setup.exe', url: 'https://example.invalid/a.exe', kind: '安装版' }] },
    { version: '1.0', pre: false, relation: 'older', downloads: [
      { name: 'XLC-Launcher-1.0-Setup.exe', url: 'https://example.invalid/s.exe', kind: '安装版' },
      { name: 'XLC-Launcher-1.0-portable.exe', url: 'https://example.invalid/p.exe', kind: '便携版' }] },
    { version: 'RC1', pre: true, relation: 'older', downloads: [
      { name: 'XLC-Launcher-RC1-Setup.exe', url: 'https://example.invalid/r.exe', kind: '安装版' }] }
  ]
});
await sleep(250);
out.histBox = !!q('#updHistory .upd-hist');
out.histRows = document.querySelectorAll('#updHistory .upd-hist-row').length;
out.histRowTxt = Array.from(document.querySelectorAll('#updHistory .upd-hist-row')).map(el => el.textContent).join(' ');
out.histTxt = txt('#updHistory');
out.histFallback = !!q('#updHistory .upd-fallback');
out.histBtnN = document.querySelectorAll('#updHistory [data-hv]').length;
out.histRelTagN = document.querySelectorAll('#updHistory .tag.rel').length;
out.histPreTagN = document.querySelectorAll('#updHistory .tag.pre').length;
out.histHost = !!q('#updHistDl');
out.histHas10 = !!q('#updHistory [data-hv="1.0"]');
out.histHasRC1 = !!q('#updHistory [data-hv="RC1"]');
/* 回退只给一个按钮，且优先免安装的便携版 exe（1.0 有两个文件：Setup + portable）
   注意只统计「回退列表行」里的按钮 —— 上面那张「回到稳定版」提示卡里还会再给一个 1.0 的按钮 */
out.hist10Btns = Array.from(document.querySelectorAll('#updHistory .upd-hist-row [data-hv="1.0"]')).map(b => b.textContent.trim());
out.histRc1Btns = Array.from(document.querySelectorAll('#updHistory .upd-hist-row [data-hv="RC1"]')).map(b => b.textContent.trim());
/* 说明文字：写明「免安装 / 不需要跑安装向导」——不能出现「安装向导会保留…」那套旧说法 */
out.histNoInstaller = /免安装/.test(out.histTxt) && /不需要跑安装向导/.test(out.histTxt) && !/安装向导会保留/.test(out.histTxt);
/* 回退下载完成后的操作：给「替换并重启」，不给「运行安装包」（回退不需要安装） */
out.histDone = (() => {
  renderUpdateDownloaded({ path: 'XLC-Launcher-1.0-portable.exe', size: 123456 }, q('#updHistDl'), { mode: 'revert', version: '1.0' });
  const t = txt('#updHistDl');
  const r = { swap: !!q('#btnUpdSwap'), run: !!q('#btnUpdRun'), reveal: !!q('#btnUpdReveal'), text: t };
  q('#updHistDl').innerHTML = '';   /* 清掉，免得影响后面点击回退按钮的断言 */
  return r;
})();
/* 点回退按钮：进度/结果必须落在回退区自己的容器里（这里故意用非官方地址，
   主进程会立刻拒绝，正好验证「结果落到 #updHistDl」而不用真下 80MB） */
const hb = q('#updHistory [data-hv="1.0"]');
if (hb) hb.click();
/* 等最终态（主进程拒绝非官方地址 → 写「下载未完成」），别在「准备下载」阶段就收工 */
out.histDlFlowed = await waitFor(() => /下载未完成/.test(txt('#updHistDl')), 12000);
out.histDlRejected = /下载未完成/.test(txt('#updHistDl'));
out.histDlNoLeak = !q('#updDlBox') || !txt('#updDlBox').trim();
/* 历史里只有预发布、没有正式版 → 不该出现「回到正式版」提示卡 */
out.histNoFallbackNoRel = (() => {
  renderUpdateHistory({
    ok: true, current: '1.0',
    history: [
      { version: '1.0', pre: false, relation: 'same', downloads: [{ name: 'XLC-Launcher-1.0-Setup.exe', url: 'https://example.invalid/s.exe', kind: '安装版' }] },
      { version: 'Beta1.0', pre: true, relation: 'older', downloads: [{ name: 'XLC-Launcher-Beta1.0-Setup.exe', url: 'https://example.invalid/b.exe', kind: '安装版' }] }
    ]
  });
  return !q('#updHistory .upd-fallback');
})();
/* 没有比当前更旧的版本 → 整个回退区不出现 */
out.histHiddenWhenNone = (() => {
  renderUpdateHistory({ ok: true, current: '1.0', history: [
    { version: '1.0', pre: false, relation: 'same', downloads: [{ name: 'XLC-Launcher-1.0-Setup.exe', url: 'https://example.invalid/s.exe', kind: '安装版' }] }] });
  return !q('#updHistory .upd-hist');
})();
/* 恢复真实展示 */
applyUpdateInfo(await window.lmc.updateCached() || { ok: false, error: '' });

/* ---- 断言 ---- */
const R = [];
const ok = (c, msg, extra) => R.push((c ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined && extra !== '' ? '  [' + extra + ']' : ''));
ok(out.activePage === 'page-settings', 'T1 gotoPage(settings) 激活设置页', out.activePage);
ok(out.hasCard, 'T2 设置页存在「版本更新」卡片（锁定地址/开关/检测/下载页/更新公告）');
ok(out.cardTitle, 'T3 卡片展示在设置页内');
ok(out.curVerText && out.curVerText === out.appVersion, 'T4 展示当前版本号', out.curVerText);
ok(out.urlValue === out.defaultUrl, 'T5 默认填充官方更新地址', out.urlValue);
ok(out.urlRowHidden, 'T5b 「更新检测地址」一行在界面上隐藏（元素保留，安全兜底用）',
  'row=' + !!q('#updUrlRow') + ' · hidden=' + out.urlRowHidden);
ok(out.autoChecked === true, 'T6 默认开启「启动时自动检测更新」');
ok(out.autoPicked, 'T7 进入设置页自动检测并出结果', out.autoStateTx);
ok(out.manualPicked, 'T8 手动「检测更新」出结果', out.manualStateTx);
ok(out.ipcOk, 'T9 真实检测官方下载页成功', out.ipcLatest);
ok(out.ipcCurrent === out.appVersion, 'T10 返回的本机版本与启动器一致', out.ipcCurrent);
/* 允许带预发布后缀（1.1-snapshot2 / 1.0-rc1）—— 官方源哪天直接发快照版时本断言不该假失败 */
ok(/^(alpha|beta|rc|pre)?[0-9]+(\.[0-9]+)*([-_][a-z]+[0-9]*)?$/i.test(out.ipcLatest || ''), 'T11 解析出版本号', out.ipcLatest);
ok(!!out.ipcHasUpdate === (out.ipcNewerThanRemote === false && out.ipcLatest !== out.ipcCurrent),
  'T11b 三方判定自洽（有更新 / 本地领先 / 同版本 互斥）',
  out.ipcLatest + ' vs ' + out.ipcCurrent + ' · hasUpdate=' + out.ipcHasUpdate + ' · newerThanRemote=' + out.ipcNewerThanRemote);
ok(out.ipcDl.length >= 1, 'T12 解析出下载直链', 'n=' + out.ipcDl.length + ' · ' + out.ipcDlNames);
ok(out.ipcAllHttps, 'T13 直链为 https 且指向 .exe', out.ipcDl[0] && out.ipcDl[0].url);
ok(out.ipcSameHost, 'T14 直链补全为官方站点绝对地址');
ok(/index5\.html/.test(out.ipcPageUrl || ''), 'T15 记录更新源地址', out.ipcPageUrl);
ok(out.ipcVia === '官网下载页', 'T15b 更新来源标记为官网下载页（XLC_UPDATE_URL 封闭页面源）', out.ipcVia);
ok(/GitHub/.test(out.newViaTx || ''), 'T15c 界面展示更新来源（构造数据 via=GitHub）', out.newViaTx);
/* 「打开下载页」不受这次检测走哪条通道影响：永远是官网下载页 */
out.openPageUrl = updateOpenPageUrl();
ok(out.openPageUrl === cfg.updateDefaultUrl, 'T15d 「打开下载页」始终打开官网下载页', out.openPageUrl);
ok(out.ipcNotesLen > 0, 'T16 解析出版本说明', 'len=' + out.ipcNotesLen);
ok(out.ipcLatest !== out.appVersion || out.ipcHasUpdate === false, 'T17 同版本时判定为「无更新」');
ok(out.newStateCls === 'upd-state new', 'T18 发现新版本时状态标记为 new', out.newStateCls);
ok(/Beta1\.1/.test(out.newStateTx), 'T19 状态文字显示新版本号', out.newStateTx);
ok(out.newRows === 2 && out.newRowBtns === 2 && out.newBrowserBtns === 2, 'T20 每个更新包一行，含「启动器内下载」+「浏览器下载」', 'rows=' + out.newRows);
ok(/Setup\.exe/.test(out.rowNames) && /portable\.exe/.test(out.rowNames), 'T21 下载项名称正确', out.rowNames);
ok(out.newNotes.indexOf('新增版本更新检测功能') >= 0, 'T22 展示更新说明');
ok(out.hasIgnoreBtn, 'T23 提供「跳过此版本」按钮');
ok(out.boxCls.indexOf('new') >= 0, 'T24 新版本结果区高亮样式');
ok(out.dlRunBtn && out.dlRevealBtn, 'T25 下载完成区提供「运行安装包」+「打开所在文件夹」（下到的是安装版）');
ok(out.dlSelfBtn === false, 'T26 下到安装版时不再给「一键更新并重启」（用安装包覆盖便携版会变成假启动器）', 'self=' + out.dlSelfBtn);
ok(/已下载/.test(out.dlTx) && /83\.0 MB/.test(out.dlTx), 'T27 显示下载路径与体积', out.dlTx.slice(0, 60));
ok(out.dlPortableSwap && !out.dlPortableRun && out.dlPortableReveal,
  'T27a 下到便携版只给「替换并重启」+「打开所在文件夹」，不给「运行安装包」',
  'swap=' + out.dlPortableSwap + ' run=' + out.dlPortableRun);
ok(/不需要安装向导/.test(out.dlPortableTx), 'T27b 便携版完成区写明不需要安装向导', out.dlPortableTx.slice(0, 60));
ok(out.ignoredSaved === 'Beta1.1', 'T28 跳过版本写入配置', out.ignoredSaved);
ok(out.ignoredFlagForOther === false, 'T29 跳过的是其他版本时不误伤当前检测');
ok(out.ignoredCleared, 'T30 可清除跳过记录');
ok(out.urlReadonly && out.urlLockedFlag && out.noResetBtn,
  'T31 更新检测地址为只读，不再提供「自定义 / 恢复默认」入口', 'readonly=' + out.urlReadonly);
ok(out.urlSaveIgnored && out.urlStillOfficial && out.urlReverted,
  'T32 更新源锁定：config:save 写入被忽略、界面写入被回弹为官方地址');
ok(out.autoOffSaved && out.autoOnSaved, 'T33 自动检测开关可持久化（关 → 开）');
ok(out.badUrlLocked, 'T34 第三方更新源被拒绝（返回 locked）', out.badUrlErr);
ok(out.badSchemeLocked && out.deadHostLocked, 'T34b 非 http(s) 与内网地址同样被拒绝（不回退到旧的取址逻辑）');
ok(out.deadHostOk, 'T35 被拒绝的更新源返回失败而非抛异常');
ok(out.errPicked && /检测失败/.test(out.errStateTx), 'T36 检测失败时状态标记为 err', out.errStateTx);
ok(/检测更新失败/.test(out.errBoxTx), 'T37 失败时给出可操作提示', out.errBoxTx.slice(0, 60));
ok(/锁定/.test(out.lockedBoxTx || ''), 'T37b 被拒绝的地址给出「已锁定」说明，而不是让用户去改地址', out.lockedBoxTx.slice(0, 60));
ok(out.cancelNoJob, 'T38 无下载任务时取消被拒');
ok(out.revealMissing && out.runMissing && out.selfMissing, 'T39 更新包不存在时各操作安全报错');
ok(out.dlBadUrl && out.dlForeignHost, 'T40 下载地址非法 / 第三方主机时被拦截', out.dlForeignHostErr.slice(0, 48));
ok(out.dlAltForeign, 'T40b 备用通道里混进第三方主机也整单拒绝（不能官网失败就下来路不明的包）',
  out.dlAltForeignErr.slice(0, 48));
ok(out.dlBothFail && /更新包下载失败/.test(out.dlBothFailErr) && /官网/.test(out.dlBothFailErr),
  'T40c 官网与备用通道都下不下来时直接报「更新包下载失败」（写清是哪条通道）', out.dlBothFailErr.slice(0, 60));
ok(out.dlFallbackOk && /xlc-fallback-probe\.html$/.test(out.dlFallbackPath),
  'T40d 官网那条走不通时自动改用备用直链，并能真的下完', out.dlFallbackOk ? out.dlFallbackPath : out.dlFallbackErr.slice(0, 60));
ok(out.dlOk && out.dlSize > 1000, 'T41 启动器内下载链路可用（真实下载小文件）', out.dlSize + ' B');
ok(/start/.test(out.progPhases) && /done/.test(out.progPhases), 'T42 下载进度事件正常推送', out.progPhases);
ok(/xlc-update-probe\.html$/.test(out.dlPath || ''), 'T43 下载文件按给定名称落盘', out.dlPath);
/* 更新公告 */
ok(out.clOk && out.clEntryMatchesApp, 'T44 内置更新公告可读取且对应当前版本', out.clCurrent + ' / ' + out.clEntryVer);
ok(out.clItemCount >= 3 || out.clDev === true, 'T45 公告列出本版本改动（开发中的快照允许先少）',
  'n=' + out.clItemCount + (out.clDev ? ' · 开发中' : ''));
ok(out.clListLen >= 1, 'T46 公告保留历史版本列表', 'n=' + out.clListLen);
ok(out.clMaskShown && out.clModalHead === '更新公告', 'T47 点「更新公告」按钮弹出公告窗口', out.clModalHead);
ok(out.clModalVer === out.clCurrent && !!out.clModalTag, 'T48 弹窗展示版本号与阶段标签', out.clModalVer + ' / ' + out.clModalTag);
ok(out.clModalItems === out.clItemCount, 'T49 弹窗条目数与内置公告一致', 'n=' + out.clModalItems);
ok(out.clModalNotice.length > 10, 'T50 展示版本说明（notice）', out.clModalNotice.slice(0, 40));
ok(out.clOkBtn && out.clClosed, 'T51 「知道了」可关闭公告窗口');
ok(out.clUnseenAfterReset === true, 'T52 未读过时 unseen 为真（会触发自动弹出）');
ok(out.clBootShown, 'T53 新版本首次启动自动弹出公告');
ok(out.clSeenWritten && out.clUnseenAfterSeen === false, 'T54 弹过即记录已读，不再重复弹出');
/* 历史公告已删，别再锚定 Pre1 的「种子地图 / 一键开服 / 工具箱」文案（必然假红）。
   改成校验当前公告自身的结构完整性，与 main.js 自测 T19~T22 同口径。 */
const clItems = (clFull.groups || []).reduce((a, g) => a.concat(g.items || []), []);
ok(out.clFullGroups >= 3 && clItems.length >= 6 && clItems.every(t => typeof t === 'string' && t.trim().length > 4),
  'T55 当前公告按功能分组且每条正文完整（非空、非占位）',
  out.clFullVersion + ' · ' + out.clFullGroups + ' 组 / ' + clItems.length + ' 条');
ok((clFull.notice || '').length > 10 && (clFull.groups || []).every(g => (g.title || '').trim().length > 1),
  'T56 当前公告有一句话说明 + 每组都有标题', out.clFullVersion);
ok(!/<[a-zA-Z/][^>]*>/.test(clItems.join('\n')) && clItems.some(t => /\*\*/.test(t)),
  'T57 公告正文用 Markdown 加粗、没有裸 HTML', out.clFullVersion);
ok(out.clFullGroups >= 3 && new Set((clFull.groups || []).map(g => g.title)).size === out.clFullGroups,
  'T58 公告按功能分组展示（组标题互不重复）', out.clFullGroups + ' 组 · ' + out.clFullGroupTitles);

/* ---- 无账户引导链（替代原来右下角不起眼的 toast） ---- */
ok(out.accountsEmpty, 'T59 测试环境确实没有账户（隔离数据目录）', 'hasAcc=' + !out.accountsEmpty);
ok(out.accGuideShown && /账户/.test(out.accGuideTitle),
  'T60 公告「知道了」之后紧接着弹出「还没有账户」窗口', out.accGuideTitle);
ok(/创建账户|玩家名|皮肤/.test(out.accGuideBody), 'T61 引导窗说明了为什么要创建账户', out.accGuideBody.slice(0, 30));
ok(out.clOkGone, 'T62 公告窗已让位给账户引导窗（不是两个窗叠着）');
ok(out.accGuideClosed, 'T63 账户引导窗「知道了」可关闭');
ok(out.accPageAfter === 'page-account', 'T64 关闭后自动跳转到账户页（创建账户界面）', out.accPageAfter);
ok(out.accNameFocused, 'T65 光标自动落在玩家名输入框，可直接开始创建');
ok(out.noGuideWhenHasAcc && out.hasAccNow, 'T66 已有账户时启动不再弹任何提示', 'hasAcc=' + out.hasAccNow);

/* ---- 跳过快照版更新 ---- */
ok(out.skipSwExists && out.skipSwInCard && /跳过快照版更新/.test(out.skipSwLabel),
  'T67 「版本更新」卡片里有「跳过快照版更新」开关', out.skipSwLabel.trim().slice(0, 32));
ok(out.skipSwHint, 'T68 开关下有说明（写清只跳过预发布、想装可随时关掉）');
ok(out.skipSwDefault === false, 'T69 该开关默认关闭（默认照旧提示所有更新）');
ok(out.skipOnSaved && out.skipOffSaved, 'T70 开关状态可持久化（开 → 关）',
  'on=' + out.skipOnSaved + ' off=' + out.skipOffSaved);
ok(out.skipInfoOk && out.skipInfoEnabled, 'T71 检测结果带回开关状态（界面才能解释为什么跳过）',
  'enable=' + out.skipInfoEnabled + ' · 源上 ' + out.skipInfoLatest);
/* 真实数据的不变式：开着开关时，更新源上是预发布就一定不提示更新（不依赖当时发布的是哪一版） */
ok(out.skipInfoHasUpdWhenPre === null || out.skipInfoHasUpdWhenPre === false,
  'T72 开启后预发布不再算「有更新」', 'pre=' + out.skipInfoPre + ' · hasUpdate=' + out.skipInfoHasUpdWhenPre);
ok(out.skipOffSkipped === false, 'T73 关掉后不再出现「已跳过」判定');
ok(out.skipStateCls === 'upd-state ok' && /跳过/.test(out.skipStateTx) && /1\.1-snapshot2/.test(out.skipStateTx),
  'T74 跳过时状态明确写出「已跳过快照版 X」，不含糊说成「已是最新」', out.skipStateTx);
ok(/快照|预发布/.test(out.skipBoxTx) && /跳过快照版更新/.test(out.skipBoxTx) && out.skipDlBtns === 0,
  'T75 结果区说明是快照 / 预发布且已按设置跳过，不给下载按钮', out.skipBoxTx.slice(0, 48));
ok(/（快照 \/ 预发布版）/.test(out.latestPreTx), 'T76 「已是最新」时注明源上是预发布版', out.latestPreTx.slice(0, 60));
ok(/（快照 \/ 预发布版）/.test(out.latestRelTx) === false, 'T77 正式版不出现预发布标注');
ok(out.skipAutoRechecked === true, 'T78 打开「跳过快照版更新」后自动重新检测（无需手点，检测时间已更新）',
  'busySeen=' + out.skipAutoBusy + ' · at=' + out.skipAutoCheckedAt);

/* ---- 更新回退（历史版本档案） ---- */
ok(out.histIsArr === true, 'T80 检测结果里带历史版本清单（history 数组）');
/* 不绑线上具体挂了几个旧版：用户要求官网只留当前版本后，older 可能是 0。
   这里只验「每个条目的 relation 都是合法值」；older 的渲染由 T82~T86 的构造数据覆盖。 */
ok((infoHist.history || []).every(h => ['older', 'same', 'newer'].indexOf(h.relation) >= 0),
  'T81 历史版本清单的 relation 都是合法值（不依赖线上是否挂旧版）', out.histReal);
ok(out.histBox && out.histRows === 2, 'T82 回退区只列比当前旧的版本（当前版本不入列）', 'rows=' + out.histRows);
ok(!/1\.1-snapshot1/.test(out.histRowTxt || ''), 'T83 正在用的版本不出现在回退列表里', String(out.histRowTxt || '').slice(0, 40));
/* 1.2-snapshot2 起当前跑的又是快照版 → 「回到稳定版」提示卡恢复。
   1.2 正式版定版后回退卡按 appVersionPre 自然隐藏（正式版用户本来就不该看到），
   断言改为阶段感知：本机是预发布 → 卡出现（历史正式版 +1 按钮）；本机是正式版 → 卡不出现。 */
ok(out.histFallback === !!cfg.appVersionPre,
  'T84 「回到稳定版」提示卡随本机版本阶段正确显隐', 'appVersionPre=' + !!cfg.appVersionPre + ' · fallback=' + out.histFallback);
ok(out.histBtnN === (cfg.appVersionPre ? 3 : 2),
  'T85 两个历史版本各一个回退按钮' + (cfg.appVersionPre ? ' + 提示卡里多一个' : '（正式版期间无提示卡按钮）'),
  'n=' + out.histBtnN);
ok(out.histRelTagN === 1 && out.histPreTagN === 1, 'T86 正式版 / 快照版徽标区分正确',
  'rel=' + out.histRelTagN + ' pre=' + out.histPreTagN);
ok(out.histHas10 && out.histHasRC1 && out.hist10Btns.length === 1 && /便携版/.test(out.hist10Btns[0]) && out.histRc1Btns.length === 1,
  'T87 每个历史版本只给一个回退按钮，有便携版时优先免安装的便携版 exe（只有安装包的版本才退回安装版）',
  '1.0 → ' + JSON.stringify(out.hist10Btns) + ' · RC1 → ' + JSON.stringify(out.histRc1Btns));
ok(out.histHost && out.histDlFlowed && out.histDlRejected, 'T88 回退下载的进度 / 结果落在回退区自己的容器里');
ok(out.histDlNoLeak === true, 'T89 回退下载不会把进度写到「更新」那块的容器（两处不串台）',
  'leak=' + out.histDlNoLeak);
ok(out.histNoFallbackNoRel === true, 'T90 快照 / 预发布行仍正常列出，提示卡不再出现');
ok(out.histHiddenWhenNone === true, 'T91 没有更旧的版本时整个回退区不出现');
ok(out.histDone && out.histDone.swap && out.histDone.run === false && /不需要安装向导/.test(out.histDone.text),
  'T92 回退下载完成后给「替换并重启」，不给「运行安装包」',
  'swap=' + (out.histDone && out.histDone.swap) + ' · run=' + (out.histDone && out.histDone.run));
ok(out.histNoInstaller === true, 'T93 回退区说明写明「免安装」，不再提安装向导');

const fail = R.filter(l => l.startsWith('FAIL'));
return {
  ok: !fail.length,
  lines: R,
  summary: (R.length - fail.length) + '/' + R.length + ' PASS' + (fail.length ? ' · 失败项: ' + fail.join(' ; ') : ''),
  probe: out.dlPath || ''
};
