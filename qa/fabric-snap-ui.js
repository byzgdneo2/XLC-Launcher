/* 真实安装 Fabric @ 26.4-snapshot-2 · UI 测试
 * 由 qa/e2e-fabric-snap.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行。
 *
 * 这是用户报的 bug 的最终验收：不只是「界面显示兼容」，而是真的能把 Fabric 装上。
 * 会把实例装到隔离的临时 gameDir（由运行器传入 LMC_SNAP_GAMEDIR），跑完由运行器清理。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));

const MCVER = '26.4-snapshot-2';

/* 1. 该版本在清单里应该找得到（用户点安装的前提）。
   清单可能是异步加载的，这里等一会儿（最多 20s），避免抢跑导致假失败。 */
let entry = null;
for (let i = 0; i < 40; i++) {
  const mf = S.manifest;
  if (mf && Array.isArray(mf.versions)) { entry = mf.versions.find(x => x.id === MCVER) || null; if (entry) break; }
  /* 主动催一次清单加载（首页 init 会拉，但可能还没完成） */
  if (i === 0) { try { const r = await window.lmc.getManifest(); if (r && r.ok) { S.manifest = r.manifest; S.manifestVia = r.via; } } catch (_) {} }
  await sleep(500);
}
ok(!!entry, 'S1 版本清单含 ' + MCVER, entry ? ('type=' + entry.type) : '未找到');

/* 2. 安装弹窗里 Fabric 应判为可用（联网确认后） */
if (entry) {
  const ov = await loaderCompatAsync(entry);
  const compat = Object.assign({}, loaderCompat(entry), ov);
  ok(compat.Fabric.ok, 'S2 弹窗判定：Fabric 兼容 ' + MCVER,
    'ok=' + compat.Fabric.ok + ' builds=' + (compat.Fabric.builds || 0));
  ok(!compat.Quilt.ok, 'S3 弹窗判定：Quilt 不兼容（确实无构建）', 'why=' + compat.Quilt.why);
}

/* 3. 真的发起安装：走 install:start 真实链路（下载 Fabric 元数据 + 库 + 原版文件） */
const INSTALL_NAME = 'QA-FabricSnap';
let installResult = null;
const doneP = new Promise(resolve => {
  let settled = false;
  const to = setTimeout(() => { if (!settled) { settled = true; resolve({ ok: false, error: '安装超时（240s）' }); } }, 240000);
  window.lmc.on('install:done', (d) => {
    if (settled) return;
    settled = true;
    clearTimeout(to);
    resolve(d);
  });
});
try {
  /* reinstall: true = 允许覆盖已安装实例（对应界面「再装一份」） */
  const r = await window.lmc.install({ id: MCVER, loader: 'Fabric', customName: INSTALL_NAME, reinstall: true });
  if (r && r.started === false) installResult = { ok: false, error: r.reason };
  else installResult = await doneP;
} catch (e) {
  installResult = { ok: false, error: String((e && e.message) || e) };
}
ok(!!(installResult && installResult.ok), 'S4 Fabric 在 ' + MCVER + ' 上安装成功',
  installResult ? (installResult.ok ? ('versionId=' + installResult.versionId) : ('error=' + installResult.error)) : 'null');

/* 4. 装完的实例应能被扫描到，且识别为 Fabric */
if (installResult && installResult.ok) {
  await scanDir();
  const inst = (S.installed || []).find(v => v.id === INSTALL_NAME);
  ok(!!inst, 'S5 安装后的实例出现在版本列表', inst ? ('id=' + inst.id) : '未找到');
  ok(!!inst && inst.loader === 'Fabric', 'S6 实例被正确识别为 Fabric', inst ? ('loader=' + inst.loader) : 'n/a');
  /* Fabric 实例是 inheritsFrom（继承原版 json / jar），自己不带 jar 是正常的；
     要确认的是「版本 JSON 存在且指向原版父版本」= 安装完整，不是半截 */
  ok(!!inst && inst.inherits === true, 'S7 Fabric 实例正确继承原版（json 完整，非半截安装）',
    inst ? ('inherits=' + inst.inherits + ' mcVer=' + inst.mcVersion) : 'n/a');
} else {
  ok(false, 'S5 安装失败，跳过实例检查');
  ok(false, 'S6 安装失败，跳过实例检查');
  ok(false, 'S7 安装失败，跳过实例检查');
}

const fail = lines.filter(l => l.indexOf('FAIL') === 0);
lines.push('[UI-JS] ' + (fail.length === 0 ? 'PASS' : 'FAIL') + ' · ' + (lines.length - fail.length) + '/' + lines.length + ' PASS');
lines.forEach(l => console.log(l));
return { ok: fail.length === 0, lines, summary: 'Fabric@快照版安装 ' + (lines.length - fail.length) + '/' + lines.length + ' 通过' };
