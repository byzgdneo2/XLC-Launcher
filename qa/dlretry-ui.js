/* 下载重试 / 停滞超时 UI 测试（以 LMC_SMOKE_UI_JS 在真实主进程里执行）
 * 场景由 qa/e2e-dlretry.js 的本地服务器提供：
 *   /ok     正常返回固定内容
 *   /flaky  第一次 500，第二次 200（验证重试）
 *   /stall  发完响应头就不再给数据（验证「无字节停滞」超时，XLC_DL_IDLE_MS 已压到 1.2s）
 * 渲染层没有 require，落盘与否看主进程返回的 destExists / tmpExists。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const BASE = 'http://127.0.0.1:18924';
const DEST = 'D:/tmp/xlc-dlretry/';

await sleep(1200);

/* ---- R1 正常下载 ---- */
const r1 = await window.lmc.smokeDownload({ url: BASE + '/ok', dest: DEST + 'ok.bin', via: 'to' });
ok(r1.ok && r1.got > 0, 'R1 正常文件走 downloadTo 下载成功', 'got=' + r1.got + ' err=' + (r1.error || ''));
ok(r1.destExists, 'R1b 文件落到目标位置');
ok(!r1.tmpExists, 'R1c 没有残留临时文件');

/* ---- R2 首次 500 → 重试成功 ---- */
const r2 = await window.lmc.smokeDownload({ url: BASE + '/flaky', dest: DEST + 'flaky.bin', via: 'to' });
ok(r2.ok && r2.got > 0, 'R2 首次失败后自动重试成功（不再一次失败就整批放弃）', 'got=' + r2.got + ' err=' + (r2.error || ''));
ok(r2.destExists && !r2.tmpExists, 'R2b 重试成功后没有半截临时文件');

/* ---- R3 连接停滞 → 超时掐断并重试，最终失败但不会永远挂着 ---- */
const t0 = Date.now();
const r3 = await window.lmc.smokeDownload({ url: BASE + '/stall', dest: DEST + 'stall.bin', via: 'to' });
const cost = Date.now() - t0;
ok(!r3.ok, 'R3 永远不给数据的连接最终被判失败（不再把进度吊死）', String(r3.error || '').slice(0, 60));
ok(cost < 12000, 'R3b 停滞在设定的空闲超时内被掐断，而不是无限等待', cost + 'ms');
ok(/停滞/.test(String(r3.error || '')), 'R3c 错误信息说清楚是「连接停滞」', String(r3.error || '').slice(0, 60));
ok(!r3.destExists && !r3.tmpExists, 'R3d 失败后不留半截文件');

/* ---- R4 SHA1 不符 → 不落盘 ---- */
const r4 = await window.lmc.smokeDownload({
  url: BASE + '/ok', dest: DEST + 'badhash.bin', via: 'to',
  sha1: '0000000000000000000000000000000000000000'
});
ok(!r4.ok && /SHA1/.test(String(r4.error || '')), 'R4 校验不符判失败', String(r4.error || '').slice(0, 60));
ok(!r4.destExists, 'R4b 校验失败的文件不会留在目标位置');

const passCount = lines.filter(l => l.startsWith('PASS')).length;
const failCount = lines.filter(l => l.startsWith('FAIL')).length;
lines.forEach(l => console.log(l));
console.log('[UI-JS] ' + (failCount ? 'FAIL' : 'PASS') + ' · ' + passCount + '/' + (passCount + failCount) + ' PASS · 下载重试');
return { ok: failCount === 0, lines, summary: passCount + '/' + (passCount + failCount) };
