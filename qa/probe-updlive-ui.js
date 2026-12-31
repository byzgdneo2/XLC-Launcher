/* 临时排查脚本：真机走一遍「检测更新」全链路（真实网络 + 真实 IPC + 真实界面） */
const lines = [];
const log = (s) => { lines.push(String(s)); try { console.log('[PROBE] ' + s); } catch (_) {} };

let cfg = {};
try { cfg = await window.lmc.getConfig(); } catch (e) { log('getConfig ERR ' + e.message); }
log('appVersion=' + cfg.appVersion + ' pre=' + cfg.appVersionPre + ' skipPre=' + cfg.skipPreviewUpdate +
  ' autoCheck=' + cfg.autoCheckUpdate + ' seen=' + cfg.seenVersion + ' ignored=' + JSON.stringify(cfg.ignoredVersion || ''));

let r = null;
try {
  r = await window.lmc.updateCheck({});
  log('updateCheck = ' + JSON.stringify({
    ok: r.ok, locked: r.locked, error: r.error, current: r.current, latest: r.latest,
    hasUpdate: r.hasUpdate, newerThanRemote: r.newerThanRemote, preRelease: r.preRelease,
    skippedPre: r.skippedPre, skipPreEnabled: r.skipPreEnabled, ignored: r.ignored,
    pageUrl: r.pageUrl, downloads: (r.downloads || []).map(d => d.name),
    history: (r.history || []).map(h => h.version + ':' + h.relation)
  }));
} catch (e) { log('updateCheck ERR ' + e.message); }

try {
  const cl = await window.lmc.updateChangelog();
  log('changelog current=' + cl.current + ' entry=' + (cl.entry && cl.entry.version) +
    ' groups=' + ((cl.entry && cl.entry.groups) || []).length + ' unseen=' + cl.unseen);
} catch (e) { log('changelog ERR ' + e.message); }

/* 界面：进设置页 → 更新分区，直接看它怎么写「最新版本」 */
try {
  gotoPage('settings');
  await new Promise(res => setTimeout(res, 400));
  const stabs = [...document.querySelectorAll('#page-settings [data-stab], #page-settings .seg-btn, #page-settings .set-tab')]
    .map(b => (b.dataset.stab || b.textContent.trim())).join('|');
  log('设置页分区按钮 = ' + stabs);
  const updBtn = [...document.querySelectorAll('#page-settings button')].find(b => /检测更新/.test(b.textContent));
  log('检测更新按钮存在=' + !!updBtn);
  if (updBtn) {
    updBtn.click();
    await new Promise(res => setTimeout(res, 6000));
    const box = document.querySelector('#page-settings');
    log('页面文本(截 700) = ' + JSON.stringify((box ? box.textContent : '').replace(/\s+/g, ' ').slice(0, 700)));
  }
} catch (e) { log('UI ERR ' + e.message + '\n' + (e.stack || '')); }

return { ok: true, lines: lines, summary: 'probe 完成' };
