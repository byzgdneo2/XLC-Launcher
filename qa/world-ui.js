/* 世界下载页 UI 测试（由 qa/e2e-world.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-world.js
 * 覆盖：下载页「世界」分栏、切栏后只显示世界区块、真实 CurseForge 搜索（classId 17）、
 *       只走 CurseForge 的拦截、详情页文件列表、安装通道的参数校验。
 * 会真的向 CurseForge 镜像发请求（免 key 代理），约 10~30 秒。
 * 不真的下载世界：CF 的世界包动辄几十上百 MB，装完还要解压几十秒 ——
 * 解压本身的正确性由 qa/world-unit.js 用现场造的 zip 覆盖。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));

/* ---- 1. 分栏入口 ---- */
const tab = Array.from($$('#dlTabs .tab')).find(t => t.dataset.cat === 'world');
ok(!!tab && tab.textContent.trim() === '世界', 'D1 下载页有「世界」分栏', tab ? tab.textContent.trim() : '没有');

/* ---- 2. 切栏：只显示世界区块 ---- */
if (tab) {
  tab.click();
  await sleep(300);
  ok($('#wdArea').style.display !== 'none', 'D2 世界区块已显示', $('#wdArea').style.display);
  ok($('#verList').style.display === 'none', 'D3 版本清单已隐藏（不与世界列表混在一起）');
  ok($('#resArea').style.display === 'none' && $('#dpArea').style.display === 'none' &&
     $('#spArea').style.display === 'none' && $('#rpArea').style.display === 'none' &&
     $('#mpArea').style.display === 'none', 'D4 MOD/整合包/资源包/光影/数据包区块都收起来了');
  ok(($('#dlTitle').textContent || '') === '下载世界', 'D5 顶部标题切到「下载世界」', $('#dlTitle').textContent);
  ok(!!$('#wdSearch') && /世界/.test($('#wdSearch').placeholder || ''), 'D6 世界搜索框就位', $('#wdSearch').placeholder);
  ok(!$('#wdArea #wdSource'), 'D7 世界页没有源切换（只有 CurseForge 一个源）');
  /* W1（1.3-pre1）：世界要能装进「目标实例」，否则隔离实例进游戏看不到 */
  ok(!!$('#wdTarget'), 'D7b 世界页有「目标版本」下拉');
  ok($('#wdTarget') && /全部/.test((($('#wdTarget').options || [])[0] || {}).text || ''),
    'D7c 首项是「全部（游戏共享的 saves）」', $('#wdTarget') && (($('#wdTarget').options || [])[0] || {}).text);
  ok(!!$('#wdHint'), 'D7d 有落点提示条（显示将装到哪个 saves）');
}

/* ---- 3. 真实搜索：默认（空关键词）拉下载量最高的世界 ---- */
let rows = [];
for (let i = 0; i < 60; i++) {
  await sleep(500);
  const txt = $('#wdList').textContent || '';
  if (/正在搜索/.test(txt)) continue;
  rows = Array.from($$('#wdList .res-row'));
  if (rows.length || /源不可达|没有匹配|没找到/.test(txt)) break;
}
ok(rows.length > 0, 'D8 世界列表真实拉到条目', '条数=' + rows.length + ' / ' + ($('#wdList').textContent || '').slice(0, 60));
if (rows.length) {
  const btnTexts = rows.map(r => (r.querySelector('.v-act .btn.primary') || {}).textContent || '');
  ok(btnTexts.every(t => /安装世界/.test(t)), 'D9 每行按钮都是「安装世界」', btnTexts[0].trim());
  ok(/CurseForge/.test((rows[0].querySelector('.res-src') || {}).textContent || ''),
    'D10 每行标明来源 CurseForge', (rows[0].querySelector('.res-src') || {}).textContent);
  ok(/\d/.test((rows[0].querySelector('.res-dl') || {}).textContent || ''), 'D11 显示下载量',
    (rows[0].querySelector('.res-dl') || {}).textContent);
  ok(($('#wdPager').textContent || '').length > 0, 'D12 分页/总数有渲染', ($('#wdPager').textContent || '').slice(0, 40));
}

/* ---- 4. IPC：只走 CurseForge ---- */
const bad = await window.lmc.modrinthSearch({ query: '', type: 'world', source: 'modrinth', page: 1 });
ok(bad && bad.ok === false && /CurseForge/.test(bad.error || ''),
  'D13 世界用 Modrinth 源被拦住（Modrinth 没有 world 类目）', bad && bad.error);
const bad2 = await window.lmc.modrinthSearch({ query: '', type: 'world', source: 'all', page: 1 });
ok(bad2 && bad2.ok === false, 'D14 世界用「综合」源同样被拦住', bad2 && bad2.error);

const r = await window.lmc.modrinthSearch({ query: '', type: 'world', source: 'curseforge', page: 1 });
ok(r && r.ok && Array.isArray(r.hits) && r.hits.length > 0, 'D15 世界的 CF 搜索结果结构完整',
  r && r.ok ? ('hits=' + r.hits.length + ' total=' + r.total) : (r && r.error));
if (r && r.ok && r.hits.length) {
  ok(r.hits.every(h => h.src === 'curseforge' && /^cf\d+$/.test(String(h.id))),
    'D16 结果全部来自 CurseForge（id 带 cf 前缀）', r.hits[0].id);
  ok(typeof r.total === 'number' && r.total > 0, 'D17 带总数（可翻页）', r.total);

  /* ---- 5. 详情：世界没有「目标版本」，但文件列表必须出来 ---- */
  const d = await window.lmc.modrinthDetail({ source: 'curseforge', projectId: r.hits[0].id, versionId: '', kind: 'world' });
  ok(d && d.ok && Array.isArray(d.files) && d.files.length > 0,
    'D18 世界详情返回文件列表（不必先选版本）',
    d && d.ok ? ('files=' + d.files.length + ' title=' + d.title) : (d && d.error));
  if (d && d.ok) ok(!!d.title && !!d.pageUrl, 'D19 详情有标题与 CurseForge 页面链接', d.title);
}

/* ---- 6. 安装通道的参数校验（不真的下） ---- */
const e1 = await window.lmc.worldInstall({ source: 'curseforge', projectId: 'notanid' });
ok(e1 && e1.ok === false && /项目 ID/.test(e1.error || ''), 'D20 非法项目 ID 被拒绝', e1 && e1.error);
const wt0 = await window.lmc.worldTargetDir({ instance: '' });
ok(wt0 && wt0.ok && /saves[\\/]?$/.test(String(wt0.dir || '')), 'D22 落点查询通道可用（「全部」→ 游戏共享的 saves）',
  wt0 && wt0.dir);
const wt1 = await window.lmc.worldTargetDir({ instance: '../etc' });
ok(wt1 && wt1.ok === false, 'D23 非法实例名被拒（不拼任意路径）', wt1 && wt1.error);
const e2 = await window.lmc.worldInstall({ source: 'modrinth', projectId: 'cf123' });
ok(e2 && e2.ok === false && /CurseForge/.test(e2.error || ''), 'D21 非 CurseForge 源被拒绝', e2 && e2.error);

const fail = lines.filter(l => l.indexOf('FAIL') === 0);
lines.push('[UI-JS] ' + (fail.length === 0 ? 'PASS' : 'FAIL') + ' · ' + (lines.length - fail.length) + '/' + lines.length + ' PASS');
lines.forEach(l => console.log(l));
return { ok: fail.length === 0, lines, summary: '世界下载页' + (lines.length - fail.length) + '/' + lines.length + ' 通过' };
