/* 验证：OptiFine 以「mod 丢进 mods/」方式安装（新版 OptiFine 本质是 Forge/NeoForge 模组）
 *
 * 流程：装 NeoForge 实例 → 下载 OptiFine jar → 放进该实例 mods/ → 校验落到正确位置
 * 只做技术路径验证，不依赖 OptiFine 官方 GUI 安装器（它在无头环境必挂）
 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
/* 分步进度：本脚本是「全部跑完才 return」，中途挂起时主进程看不到任何输出（曾白等 900 秒）。
   每一步都往渲染进程 console 打一条，冒烟壳会把渲染进程日志实时转发到 stdout —— 卡在哪步一目了然。 */
const step = (s) => { try { console.log('[OPTIFINE] ' + s); } catch (_) {} };

const MCVER = '1.20.1';           /* 有 Forge 与 OptiFine 构建的稳定版本，体积小 */
const NF_NAME = 'QA-OptiFine-Carrier';

/* 1. 清单就绪 */
step('M1 等待版本清单…');
let entry = null;
for (let i = 0; i < 40; i++) {
  const mf = S.manifest;
  if (mf && Array.isArray(mf.versions)) { entry = mf.versions.find(x => x.id === MCVER) || null; if (entry) break; }
  if (i === 0) { try { const r = await window.lmc.getManifest(); if (r && r.ok) { S.manifest = r.manifest; S.manifestVia = r.via; } } catch (_) {} }
  await sleep(500);
}
ok(!!entry, 'M1 版本清单含 ' + MCVER, entry ? ('type=' + entry.type) : '未找到');

/* 2. OptiFine 探针：该版本是否有构建 */
step('M2 探测 OptiFine 构建…');
const probe = await window.lmc.loaderProbe('OptiFine', MCVER);
ok(!!(probe && probe.ok), 'M2 OptiFine 在该版本有构建',
  'builds=' + (probe && probe.builds) + ' ver=' + (probe && probe.loaderVer));

/* 3. 装 Forge 实例（OptiFine 的前置） —— 最慢的一步：要下安装器 + 装依赖库（上限 600 秒） */
step('M3 开始安装 Forge 实例（1.20.1，可能要几分钟）…');
let nf = null;
const nfDone = new Promise(resolve => {
  let settled = false;
  const to = setTimeout(() => { if (!settled) { settled = true; resolve({ ok: false, error: 'Forge 安装超时' }); } }, 600000);
  window.lmc.on('install:done', (d) => { if (settled) return; settled = true; clearTimeout(to); resolve(d); });
});
try {
  const r = await window.lmc.install({ id: MCVER, loader: 'Forge', customName: NF_NAME, reinstall: true });
  nf = (r && r.started === false) ? { ok: false, error: r.reason } : await nfDone;
} catch (e) { nf = { ok: false, error: String((e && e.message) || e) }; }
ok(!!(nf && nf.ok), 'M3 Forge 实例安装成功', nf ? (nf.ok ? ('versionId=' + nf.versionId) : ('error=' + String(nf.error).slice(0, 200))) : 'null');
step('M3 结束：' + (nf && nf.ok ? 'ok' : '失败 → ' + String(nf && nf.error).slice(0, 80)));

/* 4. 下载 OptiFine jar 并放进实例 mods/ */
step('M4 下载 OptiFine jar…');
let placed = null;
try {
  placed = await window.lmc.optifineAsMod(MCVER, NF_NAME);
} catch (e) { placed = { ok: false, error: String((e && e.message) || e) }; }
ok(!!(placed && placed.ok), 'M4 OptiFine 以 mod 形式放入实例 mods/',
  placed ? (placed.ok ? ('file=' + placed.file + ' size=' + placed.size + ' inst=' + placed.instance) : ('error=' + String(placed.error).slice(0, 200))) : 'null');
step('M4 结束：' + (placed && placed.ok ? ('ok ' + placed.file + ' ' + placed.size + 'B') : '失败'));

/* 5. 复扫，实例仍在且识别为 Forge */
step('M5 复扫实例列表…');
if (nf && nf.ok) {
  await scanDir();
  const inst = (S.installed || []).find(v => v.id === NF_NAME);
  ok(!!inst, 'M5 实例仍在版本列表', inst ? ('loader=' + inst.loader) : '未找到');
  ok(!!inst && inst.inherits === true, 'M6 实例正确继承原版（json 完整）',
    inst ? ('inherits=' + inst.inherits + ' mcVer=' + inst.mcVersion) : 'n/a');
} else {
  ok(false, 'M5 跳过（Forge 未装成）');
  ok(false, 'M6 跳过（Forge 未装成）');
}

const fail = lines.filter(l => l.indexOf('FAIL') === 0);
lines.push('[UI-JS] ' + (fail.length === 0 ? 'PASS' : 'FAIL') + ' · ' + (lines.length - fail.length) + '/' + lines.length + ' PASS');
lines.forEach(l => console.log(l));
return { ok: fail.length === 0, lines, summary: 'OptiFine-as-mod ' + (lines.length - fail.length) + '/' + lines.length + ' 通过' };
