/* CurseForge 前置依赖轮（由 qa/e2e-cfdep.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 真联网。验证两件事：
 *   ① 数据层：/mods/{id}/files 的 dependencies 被解析成「前置资源」项目卡（Iris → Sodium、JEI → MezzConfig）
 *   ② 界面层：综合/CurseForge 源里点安装 → 详情页前置区出现 Sodium → 点它能钻进去
 * 以前这里写死「CurseForge 不提供依赖信息」，其实 CF 文件对象里就有 dependencies，
 * 只是要再用 POST /v1/mods 把 modId 换成项目名。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const need = (v) => ((v && v.deps) || []).filter(d => (d.type || 'required') === 'required');

/* ---- C1~C4 数据层：Iris（CF 455508）→ Sodium（CF 394468） ---- */
const iris = await window.lmc.modrinthModPage({ projectId: 'cf455508', source: 'curseforge' })
  .catch(e => ({ ok: false, error: e.message }));
ok(iris && iris.ok, 'C1 CurseForge 项目页读取成功', iris && iris.ok ? (iris.project.title + ' / ' + iris.versions.length + ' 个版本') : ((iris && iris.error) || '调用失败'));
ok(iris && iris.ok && iris.depsKnown === true, 'C2 依赖信息标记为「已知」', iris && iris.ok ? String(iris.depsKnown) : 'n/a');
const irisDep = iris && iris.ok ? iris.versions.find(v => need(v).length) : null;
ok(!!irisDep, 'C3 至少一个版本带必需前置', irisDep ? irisDep.name + ' → ' + need(irisDep).map(d => d.pid).join(',') : '无');
const sPid = irisDep ? need(irisDep)[0].pid : '';
const sProj = iris && iris.ok ? iris.depProjects[sPid] : null;
ok(!!sProj && /sodium/i.test(sProj.title || ''), 'C4 前置解析成 Sodium 项目卡', sProj ? sProj.id + '/' + sProj.title : '缺 ' + sPid);
ok(sProj && sProj.source === 'curseforge', 'C4b 前置卡带 CurseForge 来源', sProj ? sProj.source : 'n/a');
ok(sProj && sProj.icon, 'C4c 前置卡带图标', sProj ? (sProj.icon ? '有' : '空') : 'n/a');

/* ---- C5~C6 反向再来一个：JEI（238222）→ MezzConfig（1689768），确认不是只有 Iris 碰巧有 ---- */
const jei = await window.lmc.modrinthModPage({ projectId: 'cf238222', source: 'curseforge' })
  .catch(e => ({ ok: false, error: e.message }));
const jeiDep = jei && jei.ok ? jei.versions.find(v => need(v).length) : null;
const mPid = jeiDep ? need(jeiDep)[0].pid : '';
const mProj = jei && jei.ok ? jei.depProjects[mPid] : null;
ok(!!mProj && /mezzconfig/i.test(mProj.title.replace(/\s+/g, '') || ''),
  'C5 JEI 的前置解析成 MezzConfig', mProj ? mProj.title : '缺 ' + mPid);
/* CF 一页 50 个文件：只取第一页的话，JEI 这种几千个版本的项目在老游戏版本标签会整条消失 */
ok(jei && jei.ok && jei.versions.length > 50,
  'C5b JEI 的 CF 版本列表超过一页（50）', jei && jei.ok ? jei.versions.length + ' 个' : 'n/a');

/* ---- C7~C10 界面层：CurseForge 源搜 iris → 安装 → 前置区出现 Sodium → 钻进去 ---- */
gotoPage('download');
await sleep(400);
const srcBtn = Array.from($$('#resSource button')).find(b => b.dataset.src === 'curseforge');
ok(!!srcBtn, 'C6 下载页有 CurseForge 源按钮', srcBtn ? '有' : '无');
if (srcBtn) { srcBtn.click(); await sleep(300); }

const inp = $('#resSearch');
inp.value = 'iris';
inp.dispatchEvent(new Event('input', { bubbles: true }));
let rows = [];
for (let i = 0; i < 120; i++) {
  await sleep(250);
  rows = Array.from($$('#resList .res-row'));
  const box = ($('#resList').textContent || '');
  if (/正在搜索|加载中/.test(box)) continue;
  if (rows.length) break;
}
ok(rows.length > 0, 'C7 CurseForge 源搜到结果', rows.length + ' 行');

const instBtn = rows[0] && Array.from(rows[0].querySelectorAll('button')).find(b => /安装/.test(b.textContent) && !/整合包/.test(b.textContent));
if (instBtn) instBtn.click();
let page = null;
let depCards = [];
for (let i = 0; i < 120; i++) {
  await sleep(250);
  page = $('#mvPage');
  if (page && page.style.display !== 'none') {
    depCards = Array.from($$('.mvp-dep'));
    if (depCards.length) break;
  }
}
ok(!!page && page.style.display !== 'none', 'C8 打开 CurseForge 模组详情页');
const depText = depCards.map(c => c.textContent.replace(/\s+/g, ' ')).join(' | ');
ok(depCards.length > 0, 'C9 详情页画出前置资源卡', depCards.length + ' 张');
ok(depText && !/cf\d{4,}/.test(depText), 'C9b 前置卡显示项目名而不是原始 modId', depText.slice(0, 80));
const noDepNote = ($('#mvBody').textContent || '').indexOf('不提供依赖信息') >= 0;
ok(!noDepNote, 'C10 不再显示「CurseForge 不提供依赖信息」');

/* 点前置卡钻进它自己的页面（搜「iris」时 CF 首条未必是 Iris，所以按卡片上的名字核对，不写死 Sodium） */
let drilled = false;
const firstName = depCards.length
  ? (depCards[0].querySelector('.mvp-dep-t') ? depCards[0].querySelector('.mvp-dep-t').textContent.trim() : '')
  : '';
if (depCards.length && firstName) {
  depCards[0].click();
  for (let i = 0; i < 120; i++) {
    await sleep(250);
    const t = ($('#mvTitle') ? $('#mvTitle').textContent : '').trim();
    const sub = $('#mvSub') ? $('#mvSub').textContent : '';
    if (t && t.indexOf(firstName) === 0 && /前置资源/.test(sub)) { drilled = true; break; }
  }
}
ok(drilled, 'C11 点前置卡钻进它的前置页', drilled ? $('#mvTitle').textContent : ('期望「' + firstName + '」，实际「' + ($('#mvTitle') ? $('#mvTitle').textContent : '') + '」'));

return { ok: lines.every(l => !l.startsWith('FAIL')), lines, summary: 'cf-dep' };
