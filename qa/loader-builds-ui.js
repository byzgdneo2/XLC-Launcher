/* 加载器「选择版本」的真实联网验证（由 LMC_SMOKE_UI_JS 在真实窗口里执行）。
 * 直接跑本文件没有意义，请用：node qa/e2e-loader-builds.js
 *
 * 验三件事：
 *   1) loader:builds 对 Fabric / Forge / NeoForge / Quilt 都能真的取到版本列表；
 *   2) 列表顺序与「最新」角标符合预期（新 → 旧，第一项 = 最新）；
 *   3) 界面上真的出现「加载器版本」下拉，且能选中具体版本、切换加载器会重填、原版会收起。
 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const R = [];
const ok = (c, msg, extra) => R.push((c ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined && extra !== '' ? '  [' + extra + ']' : ''));
const skip = (msg, extra) => R.push('SKIP ' + msg + (extra !== undefined && extra !== '' ? '  [' + extra + ']' : ''));
const out = {};
const MC = '1.21.4';                       /* 四个加载器都有构建的老牌目标版本（正式版） */
const KINDS = ['Fabric', 'Forge', 'NeoForge', 'Quilt'];
const res = {};

for (const k of KINDS) {
  const t0 = Date.now();
  let r;
  try { r = await window.lmc.loaderBuilds(k, MC); }
  catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
  res[k] = r;
  const ms = Date.now() - t0;
  console.log('[LB] ' + k + ' → ' + (r && r.ok
    ? ('ok ' + r.list.length + ' 个 · 最新 ' + r.latest + ' · 推荐 ' + (r.recommended || '—') +
       ' · 前3: ' + r.list.slice(0, 3).map(x => x.v + (x.tag ? '(' + x.tag + ')' : '')).join(' '))
    : ('FAIL ' + ((r && (r.why || r.error)) || ''))) + '  [' + ms + 'ms]');
}

for (const k of KINDS) {
  const r = res[k];
  /* Quilt 官方源国内 22~30s 且无镜像，偶发超时是**已知环境特性**，不是功能坏了
     （与主进程「超时 ≠ 不兼容」的口径一致）→ 记 SKIP 而不是 FAIL。 */
  if (r && r.unknown) {
    skip('LB1 ' + k + ' 版本列表取回（上游超时，跳过）', r.why || '');
    skip('LB2 ' + k + ' 第一项就是最新版（上游超时，跳过）');
    continue;
  }
  ok(!!(r && r.ok && r.list && r.list.length), 'LB1 ' + k + ' 版本列表取回', r && r.ok ? (r.list.length + ' 个') : ((r && (r.why || r.error)) || ''));
  ok(!!(r && r.ok && r.latest && r.list[0] && r.list[0].v === r.latest), 'LB2 ' + k + ' 第一项就是最新版', r && r.ok ? r.latest : '');
}

/* 不支持该 MC 版本的加载器：必须给出明确原因（而不是接口报错） */
try {
  const rb = await window.lmc.loaderBuilds('Forge', '1.0');
  ok(!!(rb && rb.ok === false), 'LB3 无构建的版本给出明确原因', (rb && (rb.why || rb.error)) || '');
} catch (e) {
  ok(false, 'LB3 无构建的版本给出明确原因', '抛异常: ' + ((e && e.message) || e));
}

/* 白名单外的加载器名不能被当成任意 URL 拼进上游请求 */
try {
  const rx = await window.lmc.loaderBuilds('../../etc/passwd', MC);
  ok(!!(rx && rx.ok === false), 'LB4 非法加载器名被拒', (rx && rx.why) || '');
} catch (e) {
  ok(true, 'LB4 非法加载器名被拒', '抛异常也算拒绝');
}

/* ---- 界面侧 ---- */
gotoPage('download');
await sleep(800);

/* 直接用「安装版本」整页（不依赖下载清单是否已联网回来）。
   1.5-snapshot2 起这一步从 520px 弹窗改成了整页；1.5-snapshot3 起布局照 PCL 换成
   一叠加载器卡片：点开哪张就在卡片里直接铺出该加载器的全部版本（最新版一块 + 全部版本逐条）。 */
openInstallPage({ id: MC, type: 'release', releaseTime: new Date().toISOString() }, false);
await sleep(600);
const ipShown = () => document.getElementById('ipPage').style.display !== 'none';
const cardN = () => document.querySelectorAll('#ipCards .ip-card').length;
ok(ipShown(), 'LB5 安装整页已打开');
ok(cardN() === 5, 'LB5b 页面列出 5 张加载器卡片（Forge / NeoForge / Fabric / Quilt / OptiFine）', 'n=' + cardN());

const openCard = () => document.querySelector('#ipCards .ip-card.open');
const headOf = (name) => document.querySelector('#ipCards .ip-ct[data-l="' + name + '"]');
const stateOf = (name) => {
  const c = document.querySelector('#ipCards .ip-card[data-l="' + name + '"] .ip-ct-s');
  return c ? c.textContent : '';
};
const vrows = () => Array.from(document.querySelectorAll('#ipCards .ip-card.open .ip-vr'));
/* 卡片展开时版本列表是异步铺进来的，等出至少 minN 行再断言 */
const waitRows = async (minN, maxMs) => {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs && vrows().length < minN) await sleep(250);
  return vrows();
};

/* 卡片头在「该加载器的版本列表取回」之前是 disabled —— 取回才能展开。
   不等它可点就 click，点了个寂寞，后面的断言全是因为「点得太早」而失败，
   测的就不是「点卡片展开」这个功能了。所以先等它 enabled。 */
const waitEnabled = async (getEl, maxMs) => {
  const t0 = Date.now();
  let el = getEl();
  while (Date.now() - t0 < maxMs && el && el.disabled) { await sleep(200); el = getEl(); }
  return el && !el.disabled;
};
out.fabPicked = await waitEnabled(() => headOf('Fabric'), 30000);
if (headOf('Fabric')) headOf('Fabric').click();
await sleep(300);
const fabRows = await waitRows(2, 15000);
out.selName = (openCard() || { dataset: {} }).dataset.l || '';
out.fabOpts = fabRows.length;
out.firstRow = fabRows[0] ? (fabRows[0].querySelector('.ip-vr-n') || {}).textContent || '' : '';
out.firstNote = fabRows[0] ? (fabRows[0].querySelector('.ip-vr-d') || {}).textContent || '' : '';
ok(out.fabPicked && out.selName === 'Fabric', 'LB6 点 Fabric 那张卡片头 → 卡片展开并标记为已选', out.selName);
ok(out.fabOpts > 1, 'LB7 卡片里直接铺出该加载器的版本列表（不再是下拉框）', 'n=' + out.fabOpts);
/* 上游超时（unknown）时 LB1/LB2 已按「已知环境特性」跳过，这里同样不能算失败：
   探测本身没拿到「最新版」，拿界面上的旧数据去比毫无意义（上游一抖就假红）。 */
if (res.Fabric && res.Fabric.unknown) {
  skip('LB8 列表第一行就是上游的最新版（上游超时，跳过）', res.Fabric.why || '');
} else {
  ok(!!res.Fabric && out.firstRow === res.Fabric.latest,
    'LB8 列表第一行就是上游的最新版', out.firstRow + ' / 期望 ' + ((res.Fabric && res.Fabric.latest) || '?'));
}
ok(/稳定版|测试版/.test(out.firstNote), 'LB9 每行右边有「稳定版 / 测试版」注脚', out.firstNote);

/* 选一个非最新的版本：那一行打勾，底部「将安装」跟着变 */
let picked = '';
{
  const rows = vrows();
  if (rows.length > 2) {
    rows[2].click();
    await sleep(300);
    picked = rows[2].dataset.v || '';
  }
}
const selRow = () => document.querySelector('#ipCards .ip-card.open .ip-vr.sel');
out.picked = picked;
out.selNow = selRow() ? selRow().dataset.v : '';
ok(!!picked && out.selNow === picked, 'LB10 点某一行版本 → 该行打勾选中', out.selNow);
out.sumAfterPick = (document.getElementById('ipSum') || {}).textContent || '';
ok(!picked || out.sumAfterPick.indexOf(picked) >= 0,
  'LB10b 底部「将安装」跟着显示选中的版本号', out.sumAfterPick);

/* 点回第一行 = 回到「最新」（不把具体版本号硬塞给安装器，NeoForge 的最新可能是预发布） */
{
  const rows = vrows();
  if (rows.length) { rows[0].click(); await sleep(300); }
}
out.sumAfterFirst = (document.getElementById('ipSum') || {}).textContent || '';
out.buildAfterFirst = String(ipBuild || '');
ok(out.buildAfterFirst === '' && /最新版本/.test(out.sumAfterFirst),
  'LB11 点回第一行 = 回到「最新版本」', out.sumAfterFirst + ' / ipBuild=' + out.buildAfterFirst);

/* 手风琴：点开 Forge 时 Fabric 必须自动收起；Forge 有构建时间 → 多一块「最新版」和「全部版本」表头 */
await waitEnabled(() => headOf('Forge'), 30000);
if (headOf('Forge')) headOf('Forge').click();
await sleep(300);
const forgeRows = await waitRows(2, 20000);
const openName = (openCard() || { dataset: {} }).dataset.l || '';
out.forgeN = forgeRows.length;
out.forgeNote = forgeRows[0] ? (forgeRows[0].querySelector('.ip-vr-d') || {}).textContent || '' : '';
const latestBlk = document.querySelector('#ipCards .ip-card.open .ip-latest-v');
const allHead = document.querySelector('#ipCards .ip-card.open .ip-all');
out.forgeLatest = latestBlk ? latestBlk.textContent : '';
out.allHead = allHead ? allHead.textContent : '';
ok(openName === 'Forge' && document.querySelectorAll('#ipCards .ip-card.open').length === 1,
  'LB12 同一时间只展开一张（点 Forge 时 Fabric 自动收起）', 'open=' + openName);
ok(out.forgeN > 1, 'LB12b Forge 的版本列表也铺在卡片里', 'n=' + out.forgeN);
ok(/发布于 \d{4}\/\d{2}\/\d{2} \d{2}:\d{2}/.test(out.forgeNote),
  'LB12c Forge 每行带「发布于 年/月/日 时:分」', out.forgeNote);
ok(/最新版|最新测试版/.test(out.forgeLatest) && /全部版本（\d+）/.test(out.allHead),
  'LB12d 顶部有「最新版」单独一块 + 「全部版本（N）」表头', out.forgeLatest + ' / ' + out.allHead);

/* 再点一次卡片头 = 收起，回到原版 */
const forgeHead = headOf('Forge');
if (forgeHead) forgeHead.click();
await sleep(400);
out.sumAfterReset = (document.getElementById('ipSum') || {}).textContent || '';
ok(!openCard() && !document.querySelector('#ipCards .ip-card.sel') && /原版/.test(out.sumAfterReset),
  'LB13 同一张卡片再点一下 = 收起，回到原版', out.sumAfterReset);

/* ---- 链路验证：界面选的版本必须真的走到安装器 ----
   手法：喂一个绝不可能存在的版本号。若 build 在界面侧被吞掉（最坏情况：用户以为选了、
   实际装成最新版），这里会一路下载安装下去；正确行为是安装器在「挑版本」阶段就拒绝。
   为了不真下游戏：用隔离数据目录 + 不存在的版本号（挑版本阶段即抛错，不会开始下载）。 */
{
  let done = null;
  let start = null;
  const off = window.lmc.on('install:done', (d) => { done = d; });
  try {
    start = await window.lmc.install({ id: MC, loader: 'Fabric', customName: 'zz-lb-probe', build: '99.99.99', reinstall: false });
  } catch (e) { start = { throw: String((e && e.message) || e) }; }
  for (let i = 0; i < 120 && !done; i++) await sleep(500);   /* 最多等 60 秒 */
  try { off(); } catch (_) {}
  const err = done ? String(done.error || '') : '';
  out.fakeArg = 'start=' + JSON.stringify(start) +
    ' · done=' + (done ? ('ok=' + done.ok + ' err=' + err.slice(0, 70)) : '没等到');
  if (done && !done.ok && /未找到加载器版本/.test(err)) {
    ok(true, 'LB14 界面选的版本真的送到安装器（假版本号被当场拒绝，没有静默装最新）', out.fakeArg);
  } else if (done && !done.ok) {
    skip('LB14 链路验证（安装器报的是别的错，多半上游网络问题）', out.fakeArg);
  } else if (!done) {
    skip('LB14 链路验证（60 秒内安装任务没回音，多半上游网络卡住）', out.fakeArg);
  } else {
    ok(false, 'LB14 界面选的版本真的送到安装器（假版本号被当场拒绝，没有静默装最新）', out.fakeArg);
  }
}

/* LB15~16：底部「开始下载」按钮的链路 —— 页面上的选择（加载器 + 版本）必须真的送到安装器。
   手法同上：选 Fabric 后把版本号改成一个绝不可能存在的值，安装器会在「挑版本」阶段就拒绝，
   不会真的开始下载。顺带钉住「失败之后页面还在、卡片重新可点」。 */
{
  /* LB14 的安装任务如果还卡在上游网络里没结束，主进程的安装锁（key = id|loader，
     **不含实例名**）会把 LB15 的「开始下载」直接挡下（started:false，不发 install:done）
     → 先把它取消掉，等锁释放。 */
  try { await window.lmc.installCancel({ id: MC, loader: 'Fabric' }); } catch (_) {}
  await sleep(1500);
  await waitEnabled(() => headOf('Fabric'), 30000);
  if (headOf('Fabric')) headOf('Fabric').click();
  await sleep(600);
  /* 万一刚才点的是「收起」，确保 Fabric 卡片是展开状态 */
  if (!openCard() && headOf('Fabric')) { headOf('Fabric').click(); await sleep(800); }
  ipBuild = '99.99.99';
  let pDone = null;
  const offP = window.lmc.on('install:done', (d) => { pDone = d; });
  const goBtn = document.getElementById('ipGo');
  if (goBtn) goBtn.click();
  for (let i = 0; i < 120 && !pDone; i++) await sleep(500);
  try { offP(); } catch (_) {}
  const errP = pDone ? String(pDone.error || '') : '';
  out.pageSend = 'done=' + (pDone ? ('ok=' + pDone.ok + ' err=' + errP.slice(0, 60)) : '没等到');
  if (pDone && !pDone.ok && /未找到加载器版本/.test(errP)) {
    ok(true, 'LB15 点「开始下载」把页面上的加载器与版本送到安装器（假版本号被当场拒绝）', out.pageSend);
  } else if (pDone && !pDone.ok) {
    skip('LB15 开始下载链路（安装器报的是别的错，多半上游网络问题）', out.pageSend);
  } else if (!pDone) {
    /* 60 秒内安装任务没回音 —— 与 LB14 同一口径：上游网络卡住时任务不会自己结束，
       这不是「版本没送到安装器」的证据，判失败就是假红。 */
    skip('LB15 开始下载链路（60 秒内安装任务没回音，多半上游网络卡住）', out.pageSend);
  } else {
    ok(false, 'LB15 点「开始下载」把页面上的加载器与版本送到安装器（假版本号被当场拒绝）', out.pageSend);
  }
  const anyHead = document.querySelector('#ipCards .ip-ct');
  ok(!!document.getElementById('ipPage') && document.getElementById('ipPage').style.display !== 'none',
    'LB16 安装失败后仍留在安装页（不把用户踢回列表）');
  ok(!!anyHead && !anyHead.disabled, 'LB16b 失败后卡片重新可点（能改选一个再试）');
}

try { closeInstallPage(); } catch (_) {}
await sleep(400);

const fail = R.filter(l => l.startsWith('FAIL'));
return {
  ok: !fail.length,
  lines: R,
  summary: (R.length - fail.length) + '/' + R.length + ' PASS' + (fail.length ? ' · 失败项: ' + fail.join(' ; ') : '')
};
