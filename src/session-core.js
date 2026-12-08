/* 多实例会话的纯逻辑：slot 校验、准备闸门、备份串行调度（单测在 qa/session-unit.js）
 *
 * 核心约束：准备阶段串行（版本链 / Java / 文件补全 / 自动备份会抢同一批文件），
 * 运行阶段并行（只有 spawn 出来的游戏进程允许并存）。这里不碰任何 Electron API，
 * 只提供规则和调度骨架，主进程按它接线，单测可以离线跑。
 */

/* slot / versionId 一律过 path.basename(x) === x 校验，防目录穿越。
   path.basename 的纯逻辑版：带 / 或 \ 都判非法（Windows 下 basename 只认 \，但 URL 风格也要挡）。 */
function safeId(x) {
  const s = String(x == null ? '' : x);
  if (!s || s === '.' || s === '..') return '';
  if (/[\\/]/.test(s)) return '';
  if (/[\x00-\x1f\x7f]/.test(s)) return '';
  return s;
}

/* 生成并行 slot：s-<versionId>-<时间戳>，非法 versionId 返回空串 */
function makeSlot(versionId, now) {
  const id = safeId(versionId);
  if (!id) return '';
  return 's-' + id + '-' + (Number(now) || Date.now());
}

/* 准备闸门：一个时刻只允许一个会话在准备。
   返回 true 拿到闸门；同 slot 已在 SESSIONS 里由调用方先挡掉。 */
function createGate() {
  let holder = '';   /* 当前持有闸门的 slot；空串 = 空闲 */
  const queue = [];
  const busySlots = () => {
    const s = new Set(queue.map(x => x.slot));
    if (holder) s.add(holder);
    return s;
  };
  /* 同步返回 { ok, slot, waited }：拿到闸门 waited=null；要排队 waited=Promise。
     不要直接返回 Promise —— await 会把它拆开，调用方就分不清「立刻拿到」还是「排了队」。 */
  const acquire = (slot) => {
    if (!safeId(slot)) return { ok: false, error: '非法 slot' };
    if (busySlots().has(slot)) return { ok: false, error: '该会话已在准备中 / 队列中' };
    if (holder) {
      let resolve;
      const waited = new Promise(r => { resolve = r; });
      queue.push({ slot, resolve });
      return { ok: true, slot, waited };
    }
    holder = slot;
    return { ok: true, slot, waited: null };
  };
  /* release(slot) 可选指定持有者：传错就不动（防止 A 的释放把 B 的闸门放掉）。
     把闸门直接交给队首，不出现「空档」—— 中途任何时刻最多一个 slot 在准备。 */
  const release = (slot) => {
    if (slot && holder && slot !== holder) return false;
    const next = queue.shift();
    holder = next ? next.slot : '';
    if (next) next.resolve({ ok: true, slot: next.slot, waited: null });
    return true;
  };
  const stats = () => ({ preparing: !!holder, holder, queued: queue.length });
  return { acquire, release, stats };
}

/* 备份串行：同一时间只允许一个备份在跑，后来的排队而不是丢弃。
   run 是返回 Promise 的函数；用链把任务串起来。 */
function createBackupLock() {
  let tail = Promise.resolve();
  let pending = 0;
  let running = false;
  return {
    run(runFn) {
      pending++;
      const job = tail.then(async () => {
        running = true;
        try { return await runFn(); }
        finally { running = false; pending--; }
      });
      tail = job.catch(() => {});
      return job;
    },
    stats: () => ({ running, pending })
  };
}

/* 从事件 payload 取 slot：新格式带 slot，旧格式（字符串/无 slot）一律当 'main'。
   兼容 1.5 老界面 + 第三方调用，别让旧日志整行消失。 */
function slotOf(payload) {
  if (payload && typeof payload === 'object' && typeof payload.slot === 'string' && safeId(payload.slot)) {
    return payload.slot;
  }
  return 'main';
}
function logPayload(payload) {
  if (payload && typeof payload === 'object') {
    const slot = slotOf(payload);
    return { slot, line: String(payload.line == null ? (payload.text || '') : payload.line) };
  }
  return { slot: 'main', line: String(payload == null ? '' : payload) };
}

/* 只对 main 会话隐藏启动器窗口：并行会话藏了界面用户就找不回来了 */
function shouldHideForSlot(slot) { return slot === 'main'; }

/* 会话快照（主进程给渲染层的纯数据，绝不序列化 child 对象） */
function sessionSnapshot(s) {
  if (!s) return null;
  return {
    slot: String(s.slot || 'main'),
    versionId: String(s.versionId || ''),
    username: String(s.username || ''),
    world: s.world ? String(s.world) : '',
    pid: s.proc && s.proc.pid ? s.proc.pid : 0,
    startedAt: Number(s.startedAt) || 0,
    stopByUser: !!s.stopByUser,
    state: s.state || (s.proc ? 'running' : 'preparing')
  };
}

module.exports = {
  safeId, makeSlot, createGate, createBackupLock, slotOf, logPayload, shouldHideForSlot, sessionSnapshot
};
