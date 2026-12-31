/* 「补全文件」UI 测试（以 LMC_SMOKE_UI_JS 在真实窗口里执行）
 * 场景由 qa/e2e-repair.js 提供：本地文件服务器 + 两个「文件被删」的实例。
 * 这里点的是真实按钮（#btnRepairFiles），走 preload → IPC → repairInstanceFiles 全链路。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const $ = (s) => document.querySelector(s);
const A = 'QA-Repair';
const B = '1.20.1-fabric-0.16.9';

await sleep(1500);

/* 实例下拉由 scanDir 填充，等它出现我们的两个实例 */
const sel = $('#gsDefaultVer');
for (let i = 0; i < 60; i++) {
  const vals = sel ? Array.from(sel.options).map(o => o.value) : [];
  if (vals.includes(A) && vals.includes(B)) break;
  await sleep(250);
}
const vals0 = sel ? Array.from(sel.options).map(o => o.value) : [];
ok(vals0.includes(A) && vals0.includes(B), 'R0 实例列表已就绪', vals0.join(','));

function pick(id) {
  const s = $('#gsDefaultVer');
  s.value = id;
  try { s.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
}
async function waitIdle() {
  for (let i = 0; i < 200; i++) {
    if (!$('#btnRepairFiles').disabled) return true;
    await sleep(150);
  }
  return false;
}
async function waitDone() {
  const box = $('#repairStatus');
  for (let i = 0; i < 400; i++) {
    const t = box.textContent || '';
    if (/补下|失败|全部就绪/.test(t) && !/正在核对|正在补全/.test(t)) return t;
    await sleep(150);
  }
  return box.textContent || '';
}
async function runRepair(id) {
  pick(id);
  await sleep(300);
  $('#btnRepairFiles').click();
  await sleep(200);
  const done = await waitDone();
  await waitIdle();
  return done;
}

/* ---- R1：缺三个文件，点一次全补齐 ---- */
const t1 = await runRepair(A);
ok(/缺\s*3\b/.test(t1), 'R1 扫描出 3 个缺失文件（客户端 jar / 依赖库 / 资源索引）', t1);
ok(/补下\s*3\b/.test(t1), 'R1b 三个文件都补下来了', t1);
ok(!/失败/.test(t1), 'R1c 没有失败项', t1);

/* ---- R2：再点一次应该「什么都不缺」（幂等，也证明文件真的落盘了） ---- */
const t2 = await runRepair(A);
ok(/缺\s*0\b/.test(t2) && /补下\s*0\b/.test(t2), 'R2 再点一次：缺 0、补 0（幂等）', t2);

/* ---- R3：Fabric 实例缺加载器记录 → 补记进版本 json ---- */
const t3 = await runRepair(B);
ok(/已把加载器补记进版本 json/.test(t3), 'R3 Fabric 实例的加载器记录被写回版本 json', t3);
ok(/补下\s*0\b/.test(t3), 'R3b 加载器 jar 本来就在盘上，不重复下载', t3);

/* ---- R4：再补一次不该重复写 json ---- */
const t4 = await runRepair(B);
ok(!/已把加载器补记/.test(t4), 'R4 写回只做一次（第二次不再提示补记）', t4);

/* ---- R5：没选实例时点按钮只提示、不报错 ---- */
pick('');
await sleep(200);
$('#btnRepairFiles').click();
await sleep(400);
ok(($('#repairStatus').textContent || '').length > 0, 'R5 未选实例时不崩（仍停在提示文案）');

return { ok: lines.every(l => l.startsWith('PASS')), lines, summary: lines.filter(l => l.startsWith('PASS')).length + '/' + lines.length };
