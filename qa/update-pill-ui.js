/* 更新下载区在「结果区重绘」下不丢进度 · UI 脚本（由 e2e-update-pill.js 注入真实窗口执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-update-pill.js
 *
 * 钉住审计 P1（2026-11-10 更新功能测试报告）的两条复现路径：
 *   ① 下载中切页 → gotoPage('settings') 触发 refreshUpdatePane → 整块重绘结果区；
 *   ② 下载中后台检测晚到 → applyUpdateInfo 用新结果覆盖结果区。
 * 两种情况下都不许把 #updDlBox（进度条 + 取消按钮）冲掉，也不许把「发现新版本」
 * 改写成「已是最新」；下载完成时「运行安装包」必须还在（以前抛 null.addEventListener）。
 * 顺带钉 P2（错误文案口语化）与 P3（不足 1MB 不再显示 0.0 MB）。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const q = (s) => document.querySelector(s);
const txt = (s) => String((q(s) || {}).textContent || '').replace(/\s+/g, ' ').trim();
const waitFor = async (fn, ms) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(200); }
  return false;
};
const R = [];
const ok = (c, m, x) => R.push((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined && x !== '' ? '  [' + x + ']' : ''));
const note = (m) => R.push('DBG · ' + m);
const ERRS = [];
window.addEventListener('unhandledrejection', (e) => ERRS.push(String((e.reason && e.reason.message) || e.reason)));

/* 关掉可能挡路的引导弹窗 */
for (const id of ['#btnClOk', '#btnAccGuideOk']) { const b = q(id); if (b) { b.click(); await sleep(250); } }

gotoPage('settings');
await sleep(400);
/* 等进设置页的自动检测落定（更新源指向本地假页面，会以失败收场，正好顺带验 P2 的文案） */
await waitFor(() => !(q('#updState') || {}).classList.contains('busy'), 20000);

/* ---- P2 失败文案：底层 fetch 错误翻成人话，原文案放「技术细节」 ----
   （这里必须用构造数据：本地假页面返回的是「解析不出版本号」，那是另一句已经够友好的文案，
     跟 P2 要验的「fetch failed 原样甩给用户」不是一回事） */
applyUpdateInfo({ ok: false, error: 'fetch failed', checkedAt: Date.now(), locked: false, history: [] });
await sleep(250);
const failTx = txt('#updResult');
ok(/网络连接失败/.test(failTx), 'P2 检测失败显示「网络连接失败」而不是 fetch failed', failTx.slice(0, 60));
ok(/技术细节/.test(failTx) && /fetch failed/.test(failTx), 'P2b 原始错误保留在「技术细节」里，便于反馈', failTx.slice(0, 80));

/* ---- 构造「发现新版本」，走真实下载按钮 ---- */
const NAME = 'xlc-upd-pill.exe';
/* 与 e2e-update-pill.js 的本地慢速下载服务对齐（16MB / 64KB per 50ms ≈ 12 秒） */
const SLOW_URL = 'http://127.0.0.1:18957/slow-upd.exe';
const SLOW_SIZE = 16 * 1024 * 1024;
applyUpdateInfo({
  ok: true, current: '1.0', latest: '9.9-test', hasUpdate: true, newerThanRemote: false,
  preRelease: false, skippedPre: false, skipPreEnabled: false,
  downloads: [{ name: NAME, url: SLOW_URL, size: SLOW_SIZE, sha256: '' }],
  notes: '更新下载区重绘保护', history: [], via: '构造', checkedAt: Date.now(), ignored: false
});
await sleep(250);
const dlBtn = q('#updResult [data-upd-dl]');
ok(!!dlBtn, 'U1 构造出「发现新版本」并提供启动器内下载按钮');
if (!dlBtn) return { ok: false, lines: R.concat(['FAIL · 后面全跳过']), summary: '0/0' };
dlBtn.click();

ok(await waitFor(() => !!q('#updBarI'), 8000), 'U2 下载开始，进度条出现在 #updDlBox');
ok(!!q('#btnUpdDlCancel'), 'U3 取消按钮在下载区内');
ok(/发现新版本 9\.9-test/.test(txt('#updResult')), 'U4 结果区显示「发现新版本 9.9-test」');

/* ---- 路径 ① 下载中切页再切回来（refreshUpdatePane 会重绘结果区） ---- */
gotoPage('home');
await sleep(700);
gotoPage('settings');
await sleep(900);
ok(!!q('#updDlBox') && /updBarI|已下载|下载未完成/.test(q('#updDlBox').innerHTML),
  'U5 切页回来后下载区还在（进度条 / 取消按钮没被重绘冲掉）',
  q('#updDlBox') ? q('#updDlBox').innerHTML.replace(/\s+/g, ' ').slice(0, 70) : 'null');
ok(/发现新版本 9\.9-test/.test(txt('#updResult')), 'U6 切页回来后结果区没被改写成「已是最新」',
  txt('#updResult').slice(0, 50));
ok(!!q('#updBarTx') && /正在下载|开始下载|准备下载/.test(txt('#updBarTx')), 'U7 下载文案仍在（不是空壳）', txt('#updBarTx').slice(0, 60));

/* ---- 路径 ② 后台检测晚到：新结果不许覆盖正在进行的下载界面 ---- */
applyUpdateInfo({ ok: true, current: '1.0', latest: '1.0', hasUpdate: false, newerThanRemote: false,
  preRelease: false, skippedPre: false, downloads: [], notes: '', history: [], via: '构造', checkedAt: Date.now() });
await sleep(350);
ok(/发现新版本 9\.9-test/.test(txt('#updResult')), 'U8 迟到检测结果不覆盖结果区（仍显示正在下载的那一版）',
  txt('#updResult').slice(0, 50));
ok(!!q('#updDlBox') && /updBarI|已下载|下载未完成/.test(q('#updDlBox').innerHTML),
  'U9 迟到检测结果不动下载区');

/* ---- 等下载跑完：完成态必须完整（以前这里 null.addEventListener，按钮全丢） ---- */
const doneOk = await waitFor(() => !!q('#btnUpdRun'), 40000);
ok(doneOk, 'U10 下载完成后「运行安装包」按钮在（没有 null.addEventListener）');
ok(!!q('#btnUpdReveal'), 'U11 完成态也有「打开所在文件夹」');
ok(/已下载/.test(txt('#updDlBox')), 'U12 完成态显示落盘路径', txt('#updDlBox').slice(0, 70));
ok(ERRS.length === 0, 'U13 全程没有未捕获异常', ERRS.join(' | ').slice(0, 120));

/* ---- P3 体积格式：小于 1MB 不再显示 0.0 MB ---- */
const s1 = fmtSize(3610), s2 = fmtSize(800), s3 = fmtSize(80 * 1048576), s4 = fmtSize(1536);
ok(s1 === '3.5 KB', 'P3 3610 B → 3.5 KB', s1);
ok(s2 === '800 B', 'P3b 800 B → 800 B', s2);
ok(s3 === '80.0 MB', 'P3c 大文件仍是 MB', s3);
ok(s4 === '1.5 KB', 'P3d 1536 B → 1.5 KB', s4);

/* ---- 更新源不可达的失败态：下载区不应被清掉（同一份容器） ---- */
renderUpdateResult({ ok: false, error: 'fetch failed', checkedAt: Date.now() });
await sleep(200);
ok(/网络连接失败/.test(txt('#updResult')), 'U14 失败态复用友好文案');

const fail = R.filter(l => l.startsWith('FAIL'));
return { ok: fail.length === 0, lines: R, summary: (R.length - fail.length) + '/' + R.length + ' PASS' };
