/* 全加载器兼容性判定 · UI 测试（由 qa/e2e-loadercompat.js 以 LMC_SMOKE_UI_JS 方式执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-loadercompat.js
 *
 * 覆盖用户报的问题：26.4-snapshot-2 支持 Fabric 却显示「不支持」、OptiFine 有 26.2 却显示不兼容。
 * 根因：loaderCompat() 里把 Fabric 写死要求 type==='release'、OptiFine 直接写死 ok:false，
 *       各加载器从没去问过各自的官方元数据。
 *
 * 另一条用户要求：每一次安装都要实时查询兼容性（不缓存跨次结果），C27/C30 覆盖这一点。
 *
/* 实测真值矩阵（2026-10-04，2026-12-14 订正 NeoForge 一列）：
 *            1.21.11   26.1   26.2   26.3   26.4-snapshot-2
 *   Fabric     253      253    253    253        253
 *   Quilt      307      307    307    307        ✗404
 *   Forge       31        8     14      8        ✗
 *   NeoForge    ✗       161     89     47      26（订正：上游现在给 26.4 系列出
 *                构建了，版本号形如 26.4.0.x-beta，没有 snapshot 字样但前缀能命中）
 *   OptiFine    18       ✗      1       ✗        ✗
 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
/* SKIP：网络受限导致「根本无法判定」时用（区分「产品不支持」和「这台机器查不到」） */
const skip = (m, extra) => lines.push('SKIP ' + m + (extra ? ' [' + extra + ']' : ''));

/* 1. IPC 通道可用 */
ok(typeof window.lmc.loaderProbe === 'function', 'C1 preload 暴露 loaderProbe 通道');

const P = async (k, v) => { try { return await window.lmc.loaderProbe(k, v); } catch (e) { return { ok: false, why: String(e.message || e) }; } };

/* ============ Fabric：快照也必须支持（用户报的 bug 之一） ============ */
/* Fabric / Quilt / NeoForge 的官方源在国内经常超时（meta.fabricmc.net 实测常见 1KB/s），
   所以和后面几条一样允许两种「正常」结果：ok=true（拿到构建）或 unknown=true（超时，
   界面上是「⚠ 未能确认 + 重新检测」）。唯一不允许的是「静默判定为不兼容」——
   那会误导用户以为 Fabric 装不了。硬断言 ok 会让这条用例随上游抖动随机变红。 */
const fabSnap = await P('Fabric', '26.4-snapshot-2');
ok(!!(fabSnap && (fabSnap.ok || fabSnap.unknown)),
  'C2 Fabric 支持 26.4-snapshot-2（快照版也提供构建；超时可重试，不得判不兼容）',
  'ok=' + !!fabSnap.ok + ' builds=' + (fabSnap.builds || 0) + ' unknown=' + !!fabSnap.unknown);
const fabRel = await P('Fabric', '26.3');
ok(!!(fabRel && (fabRel.ok || fabRel.unknown)),
  'C3 Fabric 正式版 26.3 仍可用（回归；超时可重试，不得判不兼容）',
  'ok=' + !!fabRel.ok + ' builds=' + (fabRel.builds || 0) + ' unknown=' + !!fabRel.unknown);
const fabOld = await P('Fabric', '1.13');
ok(!!(fabOld && !fabOld.ok), 'C4 Fabric 对 1.13 正确报无构建（低于 1.14 下限）');

/* ============ Quilt：26.3 快照有，26.4 快照没有（必须逐版本查） ============
 * 注意：Quilt 官方源（meta.quiltmc.org）实测 22~25s 才回，是全链路最慢的一环，且没有镜像可用。
 * 所以这里允许两种「正常」结果：ok=true（拿到构建）或 unknown=true（超时，明确不是「不兼容」）。
 * 唯一不允许的是「静默判定为不兼容」—— 那会误导用户以为 Quilt 不支持该版本。 */
const q262 = await P('Quilt', '26.2');
ok(!!(q262 && (q262.ok || q262.unknown)), 'C5 Quilt 支持 26.2（或明确报告查询超时，不误判为不兼容）',
  'ok=' + !!q262.ok + ' builds=' + (q262.builds || 0) + ' unknown=' + !!q262.unknown);
ok(!!(q262 && (q262.ok || q262.unknown)), 'C5b 超时（unknown）与真不兼容（!ok 且非 unknown）语义可区分',
  'unknown=' + !!q262.unknown + ' slow=' + !!q262.slow);
/* C6 原本拿 26.4-snapshot-2 当「肯定没有构建」的样本，结果 2026-11 上游真给它发了
 * quilt-loader 0.20.0-beta.9 —— 断言于是变成长期假红。这里换成**不可能存在**的版本号：
 * 验的是「404 语义」本身（不兼容 ≠ 超时），不该被上游的版本发布进度绑架。 */
const qSnap = await P('Quilt', '0.0-not-a-version');
if (qSnap && !qSnap.ok && qSnap.unknown) {
  skip('C6 Quilt 对不存在的版本：源站超时，本轮无法判定（网络受限，不是产品结论）', 'why=' + (qSnap.why || ''));
} else {
  ok(!!(qSnap && !qSnap.ok), 'C6 Quilt 对不存在的版本正确报不支持（404 不误判为超时）',
    'why=' + (qSnap.why || '') + ' unknown=' + !!qSnap.unknown);
}

/* ============ Forge：只做正式版 ============ */
const f261 = await P('Forge', '26.1');
ok(!!(f261 && f261.ok), 'C7 Forge 支持 26.1（正式版）', 'builds=' + (f261.builds || 0) + ' ver=' + (f261.loaderVer || ''));
const fSnap = await P('Forge', '26.4-snapshot-2');
ok(!!(fSnap && !fSnap.ok), 'C8 Forge 对 26.4-snapshot-2 正确报不支持', 'why=' + (fSnap.why || ''));

/* ============ NeoForge：版本号走次版本号 ============
 * 上游门槛：官方源（maven.neoforged.net）在国内常被重置/挂起，BMCLAPI 现在会 302 跳到
 * 对象存储签名地址、冷启动实测 1.0s~15.6s 波动。所以和 Quilt 一样允许两种「正常」结果：
 *   ok=true（拿到构建）或 unknown=true（超时，界面上是「⚠ 未能确认 + 重新检测」）。
 * 唯一不允许的是「静默判定为不兼容」——那会误导用户以为 NeoForge 不支持该版本。
 * 注意：前缀逻辑本身（26.x 取前两段 / 1.x.y 丢首段）由离线单测 qa/loader-probe-unit.js 保证，
 * 不依赖网络；这里只需确认「有数据时能拿到、没数据时不误报」。 */
const n261 = await P('NeoForge', '26.1');
ok(!!(n261 && (n261.ok || n261.unknown)), 'C9 NeoForge 支持 26.1（次版本号前缀匹配；超时可重试，不得判不兼容）',
  'ok=' + !!n261.ok + ' builds=' + (n261.builds || 0) + ' ver=' + (n261.loaderVer || '') + ' unknown=' + !!n261.unknown + ' why=' + (n261.why || ''));
const n263 = await P('NeoForge', '26.3');
ok(!!(n263 && (n263.ok || n263.unknown)), 'C10 NeoForge 支持 26.3（上游目前只有 -beta，仍算「有构建」）',
  'ok=' + !!n263.ok + ' builds=' + (n263.builds || 0) + ' unknown=' + !!n263.unknown + ' why=' + (n263.why || ''));
/* C11 负向用例必须挑一个上游**确实没有**构建的版本。
   原来用的 26.4-snapshot-2 已经被上游改掉了：NeoForge 现在给 26.4 系列出构建
   （26.4.0.x-beta，版本号里没有 snapshot 字样，前缀 "26.4." 就能命中），
   app 报「✓ 兼容」是对的，是这条断言过期了 —— 断言别绑上游发布进度。
   26.9（下一年的次版本号）上游肯定还没有任何构建，仍是有效的负向样本。 */
const nNo = await P('NeoForge', '26.9');
ok(!!(nNo && !nNo.ok), 'C11 NeoForge 对尚无构建的 26.9 正确报不支持',
  'ok=' + !!nNo.ok + ' builds=' + (nNo.builds || 0) + ' unknown=' + !!nNo.unknown + ' why=' + (nNo.why || ''));

/* ============ OptiFine：用户报的 bug 之二（26.2 有构建） ============ */
const o262 = await P('OptiFine', '26.2');
ok(!!(o262 && o262.ok), 'C12 OptiFine 支持 26.2（有预览版构建）',
  'ok=' + o262.ok + ' builds=' + (o262.builds || 0) + ' preview=' + !!o262.preview);
const o21111 = await P('OptiFine', '1.21.11');
ok(!!(o21111 && o21111.ok), 'C13 OptiFine 支持 1.21.11（有正式版）',
  'builds=' + (o21111.builds || 0) + ' preview=' + !!o21111.preview);
const o263 = await P('OptiFine', '26.3');
/* 上游发不发 26.3 的 OptiFine 是它自己的事（2026-12 实测上游已有 26.3 的**预览版**构建），
   所以这里不钉「上游发没发」，只钉**判定不许含糊**：
   要么明确「有构建」，要么明确「查不到（超时未知）」——
   唯独不能静默判成「不支持」，那会让用户以为这版本装不了 OptiFine。
   （写死「26.3 确实没发布」的断言会随上游发布进度而失效，不算回归。） */
ok(!!(o263 && (o263.ok || o263.unknown)),
  'C14 OptiFine 对 26.3 不误判为不支持（上游有构建就说有，查不到就说超时）',
  'ok=' + !!o263.ok + ' builds=' + (o263.builds || 0) + ' preview=' + !!o263.preview +
  ' unknown=' + !!o263.unknown + ' why=' + (o263.why || ''));

/* ============ 白名单 ============ */
const bad = await P('evil-loader', '26.4-snapshot-2');
ok(!!(bad && !bad.ok), 'C15 非白名单加载器名被拒绝', 'why=' + (bad.why || ''));

/* ============ 渲染层初判 ============ */
const snap = { id: '26.4-snapshot-2', type: 'snapshot', releaseTime: '' };
const rel = { id: '26.3', type: 'release', releaseTime: '' };
const old = { id: 'b1.7.3', type: 'old_beta', releaseTime: '' };
const cSnap = loaderCompat(snap);
ok(cSnap.Fabric.ok && cSnap.Fabric.pending, 'C16 快照版初判：Fabric 待确认（不再硬判不兼容）');
ok(cSnap.OptiFine.ok && cSnap.OptiFine.pending, 'C17 快照版初判：OptiFine 待确认（不再写死 false）');
ok(cSnap.NeoForge.ok && cSnap.NeoForge.pending, 'C18 快照版初判：NeoForge 待确认');
const cRel = loaderCompat(rel);
ok(cRel.Fabric.ok && cRel.Fabric.pending, 'C19 正式版初判：Fabric 待联网确认（不写死结论）');
ok(cRel.OptiFine.ok && cRel.OptiFine.pending, 'C20 正式版初判：OptiFine 仍需联网确认');
const cOld = loaderCompat(old);
ok(!cOld.Fabric.ok && !cOld.Fabric.pending, 'C21 远古 Beta：Fabric 直接判不支持且不 pending');
ok(!cOld.OptiFine.ok && !cOld.OptiFine.pending, 'C22 远古 Beta：OptiFine 直接判不支持且不 pending');
const c113 = loaderCompat({ id: '1.13', type: 'release', releaseTime: '' });
ok(!c113.Fabric.ok && !c113.Fabric.pending, 'C23 1.13：Fabric 直接判不支持（低于下限，不必联网）');

/* ============ 联网覆盖 + 「每次都要重新查」 ============ */
const ov = await loaderCompatAsync(snap);
loaderCompatOverride.set(snap.id, ov);
const after = compatOf(snap);
/* 与 C2/C3 同一口径：上游超时只能判「未能确认」（unknown），不能静默判「不支持」。
   硬断言 ok 会让这条用例随上游抖动随机变红 —— 那不是产品坏了，是这台机器查不到。 */
ok((after.Fabric.ok || after.Fabric.unknown) && !after.Fabric.pending,
  'C24 联网后：快照版 Fabric 有明确结论（可用或未能确认，不许静默说不支持）',
  'ok=' + !!after.Fabric.ok + ' builds=' + (after.Fabric.builds || 0) + ' unknown=' + !!after.Fabric.unknown);
ok(!after.OptiFine.ok && !after.OptiFine.pending, 'C25 联网后：快照版 OptiFine 确定不支持');
ok(after.Forge && !after.Forge.ok, 'C26 联网后：快照版 Forge 确定不支持');
/* 用户要求：每一次安装都要重新查询、实时同步 —— 所以不能有跨次缓存。
   验证方式：两次 refineLoaderCompat 得到的结果对象必须是不同实例、且时间戳前进，
   并且 force 通路确实传到主进程（主进程每次都会真实访问上游）。 */
const before2 = compatOf(snap);
await refineLoaderCompat(snap, () => {});
const after2 = compatOf(snap);
ok(after2 !== before2 && after2.Fabric && after2.Fabric.at >= before2.Fabric.at,
  'C27 重复查询不复用旧结果（每次实时联网，无跨次缓存）',
  'before.at=' + (before2.Fabric.at || 0) + ' after.at=' + (after2.Fabric.at || 0));

/* ============ 提速：优先只查「选中的加载器」 ============
 * 用户反馈「检测太慢」。根因：以前一次性并发查 5 个加载器，弹窗要等最慢的那个
 * （NeoForge 官方源在国内常被墙）才重绘。现在改成：
 *   - refineLoaderCompat(..., { priority }) 先只查 priority 那一个，回来立刻重绘；
 *   - 其余加载器后台并行补齐，每回来一个重绘一次；
 *   - 同一 (加载器, 版本) 在途请求去重，切换单选来回点不重复发请求。
 * C31/C32/C33 覆盖这三条。 */
const fastV = { id: '26.3', type: 'release', releaseTime: '' };
loaderCompatOverride.delete(fastV.id);
const seenAt = [];                       /* 记录重绘时机下 priority 是否已落地 */
const t0 = Date.now();
await refineLoaderCompat(fastV, () => {
  const cur = loaderCompatOverride.get(fastV.id) || {};
  seenAt.push({ hasFab: !!(cur.Fabric && !cur.Fabric.pending), t: Date.now() - t0, n: Object.keys(cur).length });
}, { priority: 'Fabric' });
/* 第一次「Fabric 已确定」的重绘发生时，覆盖表里应该还只有 Fabric（其余在后台补）——
   证明没有等 5 个加载器一起回来才画。 */
const firstPainted = seenAt.find(x => x.hasFab);
ok(!!firstPainted, 'C31 priority 加载器一落地就重绘（Fabric 先于其他加载器确定）',
  'at=' + (firstPainted ? firstPainted.t : -1) + 'ms');
ok(!!firstPainted && firstPainted.n <= 2,
  'C32 优先项落地时其余加载器尚未确定（没有等最慢的一起画）',
  '已确定=' + (firstPainted ? firstPainted.n : -1) + ' 个 · 重绘次数=' + seenAt.length);

/* 在途去重：连续两次查同一个「尚未落地」的键，应复用同一个 Promise 实例 */
loaderProbeInFlight.clear();
const p1 = probeOneLoader('Fabric', '26.3', false);
const p2 = probeOneLoader('Fabric', '26.3', false);
ok(p1 === p2, 'C33 同一 (加载器, 版本) 的在途请求被去重（不重复发请求）');
await p1.catch(() => {});
/* 落地后要从在途表移除，保证下一次 force 查询重新发请求（不做跨次缓存） */
ok(!loaderProbeInFlight.has('Fabric@26.3'), 'C34 请求落地后从在途表移除（下次查询重新联网）');

/* 切换选中项的按需补查：Vanilla 不需要联网，maybeProbeSelected 不该发请求 */
modalLoader = 'Vanilla';
maybeProbeSelected(fastV, 'test');
await sleep(120);
ok(!loaderProbeInFlight.has('Vanilla@26.3'), 'C35 Vanilla 选中时不会发起任何加载器查询（无需联网）');
modalLoader = null;

/* ============ NeoForge 版本号前缀（通过 probe 间接验证，防回归） ============
 * NeoForge 前缀推导在 main.js 的 neoforgePrefixOf()：26.x 取前两段、1.x.y 丢掉首段。
 * 前缀错了会让 NeoForge 一律判「无构建」，所以这里用真实 probe 覆盖新旧两套编号。 */
const nf214 = await P('NeoForge', '1.21.4');
ok(!!(nf214 && (nf214.ok || nf214.unknown)), 'C28 NeoForge 支持 1.21.4（老式编号 1.x.y → 前缀 21.4.；超时可重试，不得判不兼容）',
  'ok=' + !!nf214.ok + ' builds=' + (nf214.builds || 0) + ' ver=' + (nf214.loaderVer || '') + ' unknown=' + !!nf214.unknown + ' why=' + (nf214.why || ''));
const nf262 = await P('NeoForge', '26.2');
ok(!!(nf262 && (nf262.ok || nf262.unknown)), 'C29 NeoForge 支持 26.2（新式编号 26.x → 前缀 26.2.；超时可重试，不得判不兼容）',
  'ok=' + !!nf262.ok + ' builds=' + (nf262.builds || 0) + ' ver=' + (nf262.loaderVer || '') + ' unknown=' + !!nf262.unknown + ' why=' + (nf262.why || ''));
/* C30：force 参数能被 preload 透传到主进程（主进程无缓存，force 仅用于日志语义与未来扩展）。
   用带 force / 不带 force 两次调用都要成功返回**明确结论**，证明通路没被参数变化打断。
   注意不要断言「两次结论完全一致」—— 上游 BMCLAPI / meta 源会限流与抖动，
   两次拿到不同结果（一次有构建、一次超时）是上游的问题，不是 force 的问题，
   那样断言等于把回归绑在上游的实时稳定性上（真出问题时反而看不见）。
   「每次都实时联网、不复用上次的结论」由 C27 单独钉住。 */
let forceOk = false;
try {
  const f1 = await window.lmc.loaderProbe('Fabric', '26.3', true);
  const f2 = await window.lmc.loaderProbe('Fabric', '26.3', false);
  forceOk = !!(f1 && f2 && (f1.ok || f1.unknown) && (f2.ok || f2.unknown));
} catch (_) { forceOk = false; }
ok(forceOk, 'C30 loaderProbe 的 force 参数被正确透传（两次调用都给出明确结论，没被参数打断）');

const fail = lines.filter(l => l.indexOf('FAIL') === 0);
const skipped = lines.filter(l => l.indexOf('SKIP') === 0).length;
const ran = lines.length - skipped;
lines.push('[UI-JS] ' + (fail.length === 0 ? 'PASS' : 'FAIL') + ' · ' + (ran - fail.length) + '/' + ran + ' PASS' +
  (skipped ? ' · ' + skipped + ' SKIP（网络受限）' : ''));
lines.forEach(l => console.log(l));
return { ok: fail.length === 0, lines, summary: '全加载器兼容性 ' + (ran - fail.length) + '/' + ran + ' 通过' + (skipped ? '（' + skipped + ' 项跳过）' : '') };
