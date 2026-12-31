/* 服务端 mod 同步 UI 测试（由 qa/e2e-mods.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-mods.js
 * 依赖运行器准备好的两个夹具服务器：QA-ModSync-Fabric（mods 为空）、QA-ModSync-Paper */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const FAB = 'QA-ModSync-Fabric';
const PAPER = 'QA-ModSync-Paper';

/* ---- 1. 接口存在 ---- */
ok(typeof window.lmc.serverSyncMods === 'function', 'M1 preload 已暴露 serverSyncMods');

/* ---- 2. 打开插件页 / 一键开服面板，列表渲染 ---- */
gotoPage('plugins');
await sleep(400);
openPlugin('server');
await sleep(600);
await loadServerList();
renderServerList();
await sleep(200);

const card = document.querySelector('.srv-card[data-srv="' + FAB + '"]');
ok(!!card, 'M2 Fabric 测试服务器卡片已渲染');
ok(!!(card && card.querySelector('[data-a="sync"]')), 'M3 Fabric 服务器有「同步 mod」按钮');
ok(!!(card && card.querySelector('.srv-modwarn')), 'M4 未装 mod 时显示「未装 mod」警示');
const pcard = document.querySelector('.srv-card[data-srv="' + PAPER + '"]');
ok(!!(pcard && !pcard.querySelector('[data-a="sync"]')), 'M5 非 Fabric 服务器不显示同步按钮');

/* ---- 3. 非 Fabric 核心必须被拒绝 ---- */
const vr = await window.lmc.serverSyncMods({ name: PAPER });
ok(!!(vr && !vr.ok && /核心/.test(vr.error || '')), 'M6 对 Paper 服务器同步被拒绝', vr && vr.error);

/* ---- 4. 真同步：自动识别最近启动实例的 mods 目录 ---- */
const sr = await window.lmc.serverSyncMods({ name: FAB });
ok(!!(sr && sr.ok), 'M7 同步执行成功', (sr && (sr.error || ('来源 ' + sr.from))) || '');
if (!sr || !sr.ok) return { ok: false, lines, summary: 'mod 同步中断（同步本身失败）' };
ok((sr.added || []).length > 0, 'M8 有 mod 被拷入服务端', 'added=' + (sr.added || []).length + ' updated=' + (sr.updated || []).length);
ok((sr.clientOnly || []).length > 0, 'M9 纯客户端 mod 被跳过', 'clientOnly=' + (sr.clientOnly || []).length);
ok(/mods$/.test(sr.from || ''), 'M10 来源目录是某个实例的 mods', sr.from);
ok((sr.added || []).includes('fabric-api-0.161.0+26.3.jar'), 'M11 关键 mod（fabric-api）已同步');

/* ---- 5. 幂等：再同步一次不应重复拷贝 ---- */
const sr2 = await window.lmc.serverSyncMods({ name: FAB });
ok(!!(sr2 && sr2.ok && (sr2.added || []).length === 0 && (sr2.updated || []).length === 0), 'M12 重复同步不会重复拷贝',
  'added=' + (sr2 && (sr2.added || []).length) + ' updated=' + (sr2 && (sr2.updated || []).length));
ok(!!(sr2 && (sr2.clientOnly || []).length === (sr.clientOnly || []).length), 'M13 跳过数保持稳定');

/* ---- 6. 列表自愈：modsCount 与拷入数一致、警示消失 ---- */
await loadServerList();
renderServerList();
await sleep(200);
const card2 = document.querySelector('.srv-card[data-srv="' + FAB + '"]');
const tagTxt = card2 ? [...card2.querySelectorAll('.plg-tag')].map(x => x.textContent.trim()).join('|') : '';
const mm = /mod (\d+)/.exec(tagTxt);
ok(!!(mm && parseInt(mm[1], 10) === (sr.added || []).length), 'M14 列表显示的 mod 数与拷入数一致',
  tagTxt + ' vs added=' + (sr.added || []).length);
ok(!!(card2 && !card2.querySelector('.srv-modwarn')), 'M15 装好 mod 后警示标签消失');

const fail = lines.filter(l => l.indexOf('FAIL') === 0);
return { ok: fail.length === 0, lines, summary: '服务端 mod 同步 ' + (lines.length - fail.length) + '/' + lines.length + ' 通过' };
