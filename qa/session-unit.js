'use strict';
/* 多实例会话纯逻辑单测：node qa/session-unit.js
 * 守四条：slot 防穿越、准备闸门串行、备份串行、事件按 slot 隔离。 */
const C = require('../src/session-core');
const ok = (c, m, x) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined && x !== '' ? '  [' + x + ']' : ''));
  if (!c) process.exitCode = 1;
};

/* ---- slot / versionId 防目录穿越 ---- */
ok(C.safeId('26.1-Fabric') === '26.1-Fabric' && C.safeId('main') === 'main', 'C1 正常 id 原样保留');
ok(C.safeId('../evil') === '' && C.safeId('a\\b') === '' && C.safeId('a/b') === '', 'C2 带 ../ 或分隔符的 id 拒绝');
ok(C.safeId('') === '' && C.safeId('.') === '' && C.safeId('..') === '' && C.safeId(null) === '', 'C3 空 / 点 id 拒绝');
ok(C.safeId('a\nb') === '' && C.safeId('a\x00b') === '', 'C4 控制字符拒绝');
const slot = C.makeSlot('26.1-Fabric', 1234);
ok(slot === 's-26.1-Fabric-1234', 'C5 并行 slot 带版本与时间戳', slot);
ok(C.makeSlot('../evil', 1) === '', 'C6 非法版本不起 slot');

/* ---- 准备闸门：串行 ---- */
(async () => {
  const g = C.createGate();
  const a = g.acquire('s-a');
  ok(a.ok && a.waited === null && g.stats().preparing === true, 'C7 第一个会话立刻拿到闸门');
  const b = g.acquire('s-b');
  ok(b.ok && b.waited && g.stats().queued === 1, 'C8 第二个会话排队，不并发准备');
  const dup = g.acquire('s-a');
  ok(!dup.ok, 'C9 同 slot 重复请求被拒绝');
  const bad = g.acquire('../evil');
  ok(!bad.ok, 'C10 闸门也挡非法 slot');
  let bGot = false;
  b.waited.then(() => { bGot = true; });
  await new Promise(r => setImmediate(r));
  ok(!bGot && g.stats().preparing === true, 'C11 释放前排队者没被提前放行');
  g.release('s-a');
  await b.waited;
  await new Promise(r => setImmediate(r));
  ok(bGot && g.stats().preparing === true && g.stats().holder === 's-b' && g.stats().queued === 0,
    'C12 释放后队首拿到闸门，闸门仍被 s-b 占用');
  ok(g.release('s-a') === false && g.stats().holder === 's-b', 'C12b 错误 slot 释放不动闸门');
  g.release('s-b');
  ok(g.stats().preparing === false, 'C13 全部释放后闸门空闲');

  /* ---- 备份串行 ---- */
  const L = C.createBackupLock();
  const order = [];
  let resolveA;
  const pA = L.run(() => new Promise(r => { resolveA = r; order.push('A-start'); }));
  const pB = L.run(() => { order.push('B-start'); return Promise.resolve('B'); });
  await new Promise(r => setImmediate(r));
  ok(order.join(',') === 'A-start' && L.stats().running === true && L.stats().pending === 2,
    'C14 备份 B 排队，A 没结束时 B 不开始', order.join(','));
  resolveA();
  await Promise.all([pA, pB]);
  ok(order.join(',') === 'A-start,B-start' && L.stats().pending === 0, 'C15 A 结束后 B 才开始（串行）', order.join(','));
  const pC = L.run(() => Promise.reject(new Error('boom')));
  const pD = L.run(() => Promise.resolve('D'));
  await Promise.allSettled([pC, pD]);
  ok(L.stats().running === false && L.stats().pending === 0, 'C16 一个任务失败不卡住后续队列');

  /* ---- 事件 payload 兼容 ---- */
  ok(C.slotOf('raw log') === 'main' && C.slotOf({ code: 0 }) === 'main', 'C17 旧格式（字符串/无 slot）当 main');
  ok(C.slotOf({ slot: 's-a', line: 'x' }) === 's-a', 'C18 新格式读 slot');
  ok(C.slotOf({ slot: '../evil' }) === 'main', 'C19 非法 slot 回落 main');
  ok(C.logPayload('hello').line === 'hello' && C.logPayload('hello').slot === 'main', 'C20 裸日志包成 main');
  ok(C.logPayload({ slot: 's-b', line: 'y' }).line === 'y' && C.logPayload({ slot: 's-b', line: 'y' }).slot === 's-b',
    'C21 显式 slot 的日志原样保留');
  ok(C.logPayload({ slot: 's-c', text: 'z' }).line === 'z', 'C22 logPayload 兼容 text 字段');

  /* ---- 窗口隐藏：只 main ---- */
  ok(C.shouldHideForSlot('main') === true && C.shouldHideForSlot('s-a') === false,
    'C23 并行会话隐藏启动器窗口被挡住');

  /* ---- 会话快照：纯数据，不含 child ---- */
  const snap = C.sessionSnapshot({ slot: 's-a', versionId: '26.1-Fabric', proc: { pid: 123, on() {} }, startedAt: 5, state: 'running' });
  ok(snap && snap.pid === 123 && snap.slot === 's-a' && !('proc' in snap), 'C24 快照只含纯数据，不序列化 child');
  ok(C.sessionSnapshot(null) === null && !C.sessionSnapshot({}).pid, 'C25 空会话安全兜底');
  console.log('session-unit DONE');
})();
