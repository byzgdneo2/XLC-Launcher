/* 诊断链路 UI 测试（由 qa/e2e-diag.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-diag.js
 * 依赖运行器准备好的夹具游戏目录 qa/fixture-diag：
 *   - 根级 crash-reports/ + logs/latest.log（OOM + class file version 65 + 涉及 mod）
 *   - versions/QA-iso/crash-reports/（MOD 依赖缺失，版本隔离实例）
 *   - versions/QA-old/crash-reports/（Mixin 失败，mtime 已被拨到 3 小时前 → reportFresh 应为 false）
 * 覆盖：游戏崩溃诊断引擎 / 新鲜度标记 / 版本隔离实例 / 空数据兜底 /
 *       诊断页 UI 渲染 / 启动器崩溃记录接口 / AI 未配置报错 / 渲染错误留档 */
const FX = 'qa/fixture-diag';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const norm = (s) => String(s || '').replace(/\\/g, '/');

/* ---- 1. 诊断页元素齐全 ---- */
ok(!!$('#diagInstance') && !!$('#diagGameOut') && !!$('#diagLaunchList') && !!$('#btnDiagGame'), 'D1 诊断页元素齐全');

/* ---- 2. 游戏崩溃诊断（全局 .minecraft，新鲜崩溃）---- */
const cg = await window.lmc.saveConfig({ gameDir: FX });
ok(!!(cg && cg.gameDir && norm(cg.gameDir).endsWith('fixture-diag')), 'D2 config:save 已把 gameDir 指向夹具', cg && cg.gameDir);
await sleep(200);

const r1 = await window.lmc.diagGame({ instance: '' });
const d1 = r1 && r1.diag;
ok(!!(r1 && r1.ok && d1 && d1.found === true), 'D3 根目录新鲜崩溃被识别', r1 && r1.error);
ok(!!(d1 && (d1.rules || []).some(r => /内存不足/.test(r.title))), 'D4 规则命中「内存不足（OOM）」',
  d1 && d1.rules.map(r => r.title).join('|'));
ok(!!(d1 && d1.rules.some(r => /Java 版本过旧/.test(r.title))), 'D5 规则命中「Java 版本过旧」(class file version 65)');
ok(d1 && d1.javaNeed === 21, 'D6 class file version 65 解析出 Java 21', 'javaNeed=' + (d1 && d1.javaNeed));
ok(!!(d1 && (d1.modsInvolved || []).some(n => /sodium-extra-0\.6\.3\.jar/i.test(n))), 'D7 提取到涉及的 MOD 文件',
  d1 && (d1.modsInvolved || []).join(','));
ok(!!(d1 && d1.reportFresh === true && d1.logFresh === true), 'D8 新鲜度标记 reportFresh/logFresh 均为 true',
  d1 && ('report=' + d1.reportFresh + ' log=' + d1.logFresh));
ok(!!(d1 && d1.reportPath && /crash-reports[\\/]crash-/.test(norm(d1.reportPath))), 'D9 崩溃报告路径正确', d1 && d1.reportPath);

/* ---- 3. 版本隔离实例崩溃（versions/QA-iso）---- */
const r2 = await window.lmc.diagGame({ instance: 'QA-iso' });
const d2 = r2 && r2.diag;
ok(!!(d2 && d2.found), 'D10 版本隔离实例崩溃被识别');
ok(!!(d2 && (d2.rules || []).some(r => /MOD 依赖缺失/.test(r.title))), 'D11 隔离实例命中「MOD 依赖缺失」',
  d2 && d2.rules.map(r => r.title).join('|'));
ok(!!(d2 && d2.reportPath && norm(d2.reportPath).includes('versions/QA-iso')), 'D12 崩溃报告取自 versions/QA-iso 下', d2 && d2.reportPath);

/* ---- 4. 陈旧崩溃（3 小时前）：仍可分析但标记非新鲜 ---- */
const r3 = await window.lmc.diagGame({ instance: 'QA-old' });
const d3 = r3 && r3.diag;
ok(!!(d3 && d3.found), 'D13 陈旧崩溃仍可分析（36 小时窗口内）');
ok(!!(d3 && d3.reportFresh === false), 'D14 陈旧崩溃 reportFresh=false（不冒充本次崩溃）', 'reportFresh=' + (d3 && d3.reportFresh));

/* ---- 5. 无数据兜底（gameDir 临时指向一个空目录，无任何崩溃报告/日志）---- */
await window.lmc.saveConfig({ gameDir: FX + '/QA-empty' });
await sleep(150);
const r4 = await window.lmc.diagGame({ instance: '' });
ok(!!(r4 && r4.ok && r4.diag && r4.diag.found === false && r4.diag.note), 'D15 无崩溃数据时 found=false + 说明', r4 && r4.diag && r4.diag.note);
await window.lmc.saveConfig({ gameDir: FX });

/* ---- 6. 诊断页 UI 渲染 ---- */
gotoPage('diag');
await sleep(300);
ok(document.querySelector('#page-diag').classList.contains('active'), 'D16 诊断页可打开（侧栏脉冲图标）');
ok(!![...$('#diagInstance').options].some(o => o.value === ''), 'D17 实例下拉含「全局 .minecraft」项');
renderDiagResult(d1);
const outHtml = $('#diagGameOut').innerHTML;
ok(/diag-rule/.test(outHtml) && /原因/.test(outHtml) && /建议/.test(outHtml), 'D18 诊断结果渲染出规则卡（原因/建议）');
ok(/sodium-extra/.test(outHtml), 'D19 渲染含涉及的 MOD 名');
ok(/crash-/.test(outHtml), 'D20 渲染含崩溃报告路径');
/* 手动按钮触发同一条链路（runGameDiag：读下拉实例 → diag:game → 渲染结果） */
$('#diagGameOut').innerHTML = '';
await runGameDiag();
ok(/diag-rule/.test($('#diagGameOut').innerHTML), 'D21 手动「诊断最近一次崩溃」按钮链路可用');

/* ---- 7. 启动器崩溃记录接口 ---- */
const rl = await window.lmc.diagLauncher();
ok(!!(rl && rl.ok && Array.isArray(rl.crashes) && rl.diagDir), 'D22 diagLauncher 接口可用', rl && rl.error);

/* ---- 8. AI 深度分析未配置时的友好报错 ---- */
const ra = await window.lmc.diagAi({ excerpt: 'test', rules: [] });
ok(!!(ra && !ra.ok && /AI 接口/.test(ra.error || '')), 'D23 AI 未配置时给出可读提示', ra && ra.error);

/* ---- 9. 渲染端错误上报 → 主进程留档（启动器崩溃捕获链路）---- */
window.lmc.rendererError('XLC-DIAG-E2E-MARKER 渲染错误留档验证');
await sleep(300);
ok(true, 'D24 rendererError 已上报（落盘由运行器核对临时 diagnostics 目录）');

/* ---- 10. v2 引擎：崩溃报告列表 / 指定报告诊断 / 结构解析 / 纯日志分析 ---- */
const rr0 = await window.lmc.diagReports({ instance: '' });
ok(!!(rr0 && rr0.ok && (rr0.reports || []).length >= 1), 'DR1 diagReports 列出全局崩溃报告', rr0 && rr0.error);
const rrp = rr0.reports && rr0.reports[0];
ok(!!(rrp && rrp.path && rrp.headline), 'DR2 报告带解析标题', rrp && rrp.headline);
/* 实例维度的列表（QA-old 隔离目录） */
const rr1 = await window.lmc.diagReports({ instance: 'QA-old' });
ok(!!(rr1 && rr1.ok && (rr1.reports || []).length >= 1 && rr1.reports[0].path.includes('QA-old')),
  'DR3 隔离实例的报告列表取自 versions/QA-old', rr1 && JSON.stringify(rr1.reports || []).slice(0, 120));
/* 显式指定陈旧报告 → 照常分析且命中 Mixin 规则（不再有 30 分钟门槛） */
const r5 = await window.lmc.diagGame({ instance: 'QA-old', report: rr1.reports[0].path });
const d5 = r5 && r5.diag;
ok(!!(d5 && d5.found && (d5.rules || []).some(r => /Mixin/.test(r.title))), 'DR4 指定陈旧报告照常分析并命中 Mixin 规则',
  d5 && d5.rules.map(r => r.title).join('|'));
ok(!!(d5 && d5.reportFresh === false), 'DR5 陈旧报告 reportFresh=false 但不拒绝分析');
/* 结构解析：根级报告的 headline / evidence / Caused by */
ok(!!(d1 && d1.headline && /Initializing game|OutOfMemoryError/.test(d1.headline)), 'DR6 解析出崩溃标题 Description', d1 && d1.headline);
ok(!!(d1 && (d1.evidence || []).length >= 3), 'DR7 提取到关键日志行（证据行）', d1 && (d1.evidence || []).length);
ok(!!(d1 && d1.rules.every(r => r.tier === 'sure' || r.tier === 'maybe')), 'DR8 规则带确定/疑似分级');
/* 纯日志模式：干净日志 → clean=true；带错误日志 → 命中规则 */
await window.lmc.saveConfig({ gameDir: FX + '/QA-cleanlog' });
await sleep(150);
const r6 = await window.lmc.diagGame({ instance: '', report: '' });
ok(!!(r6 && r6.ok && r6.diag && r6.diag.found && r6.diag.clean === true), 'DR9 干净日志 clean=true（不再误报「没有数据」）',
  r6 && r6.diag && JSON.stringify({ found: r6.diag.found, clean: r6.diag.clean, note: r6.diag.note }));
await window.lmc.saveConfig({ gameDir: FX });
await sleep(150);
/* 只传日志（logOnly 语义 = report:''）也能走通（D3 已覆盖带报告的场景） */
const r7 = await window.lmc.diagGame({ instance: '', report: '' });
ok(!!(r7 && r7.ok && r7.diag && r7.diag.found && r7.diag.reportPath), 'DR10 report 为空时退回「最新报告」语义', r7 && r7.error);

/* ---- 11. 诊断页 v2 UI：报告下拉 / 新按钮 / 结果渲染新元素 ---- */
gotoPage('diag');
await sleep(400);
ok(!!$('#diagReport') && !!$('#btnDiagLog') && !!$('#btnDiagRefresh'), 'DR11 报告下拉与「只分析日志 / 刷新」按钮存在');
/* 实例下拉可能保留着上一页选中的真实实例（其目录在夹具里不存在 → 列表为空属正确行为），
   显式切到「全局 .minecraft」再验证填充 */
$('#diagInstance').value = '';
await loadDiagReports();
ok(($('#diagReport').options || []).length >= 1, 'DR12 进入诊断页自动填充报告下拉',
  'inst=' + $('#diagInstance').value + ' opts=' + $('#diagReport').innerHTML.slice(0, 100));
const rrdbg = await window.lmc.diagReports({ instance: $('#diagInstance').value || '' });
ok(!!(rrdbg.ok && (rrdbg.reports || []).length >= 1), 'DR12b 当前实例下拉值能取到报告列表',
  'inst=' + $('#diagInstance').value + ' resp=' + JSON.stringify(rrdbg).slice(0, 160));
$('#diagGameOut').innerHTML = '';
await runGameDiag(true);
ok(/诊断失败|diag-verdict|empty-sm/.test($('#diagGameOut').innerHTML), 'DR13 「只分析游戏日志」按钮链路可用');
/* 只分析日志：不读崩溃报告（reportPath 为空、logOnly=true） */
const r8 = await window.lmc.diagGame({ instance: '', logOnly: true });
ok(!!(r8 && r8.ok && r8.diag && r8.diag.logOnly === true && !r8.diag.reportPath),
  'DR13b logOnly 只分析 latest.log，不掺入崩溃报告', r8 && r8.diag && JSON.stringify({ logOnly: r8.diag.logOnly, rp: r8.diag.reportPath }));
$('#diagGameOut').innerHTML = '';
await runGameDiag(false);
const html2 = $('#diagGameOut').innerHTML;
ok(/diag-headline|diag-evidence|确定原因|疑似原因/.test(html2), 'DR14 结果渲染含标题/证据/分级元素');
ok(/关键日志行/.test(html2), 'DR15 关键日志行折叠区已渲染');
ok(/〔最新〕/.test($('#diagReport').innerHTML), 'DR16 报告下拉标记最新一份',
  'inst=' + $('#diagInstance').value + ' html=' + $('#diagReport').innerHTML.slice(0, 100));

/* ---- 9. 导出崩溃日志按钮（DE1~DE4）---- */
ok(!!$('#btnDiagExportLog'), 'DE1 游戏崩溃诊断卡底部有「导出崩溃日志」按钮');
ok(!!$('#btnDiagExportLog') && $('#btnDiagExportLog').classList.contains('primary'),
  'DE2 导出按钮用主色（显眼）样式');
/* 先把 gameDir 恢复成有崩溃报告的夹具，再走 bridge 调用（运行器设了 SMOKE_SAVE_MODE=path）。
   同时确认按钮的点击处理器确实绑到了这个 bridge —— 由运行器检查 renderer 源码。 */
await window.lmc.saveConfig({ gameDir: FX });
await sleep(150);
const ex = await window.lmc.diagExportLog({ instance: '' });
ok(!!(ex && ex.ok && ex.path), 'DE3 导出桥接生成了 zip 文件', JSON.stringify(ex));
ok(!!(ex && ex.files >= 3 && ex.bytes > 200), 'DE4 zip 内含多份日志（报告/日志/摘要）',
  'files=' + (ex && ex.files) + ' bytes=' + (ex && ex.bytes));

const fail = lines.filter(l => l.indexOf('FAIL') === 0);
return { ok: fail.length === 0, lines, summary: '诊断链路 ' + (lines.length - fail.length) + '/' + lines.length + ' 通过' };
