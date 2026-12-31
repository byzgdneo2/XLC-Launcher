/* 在真实主进程窗口里执行：启动指定版本，捕获启动日志与退出事件。
   注意渲染进程没有 process —— 版本号写死（一次性诊断脚本）。 */
const VERSION = '26.1-Fabric';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const logs = [];
const events = [];

window.lmc.on('launch:log', (d) => { logs.push(String(d)); });
window.lmc.on('launch:stage', (d) => { events.push({ t: 'stage', d }); });
window.lmc.on('launch:exit', (d) => { events.push({ t: 'exit', d }); });

const out = { version: VERSION, started: false, launchErr: null, exit: null, logs: [], events: [] };
try {
  /* 主进程就绪后再启动：等配置文件读到 */
  for (let i = 0; i < 40; i++) { if (window.lmc && typeof window.lmc.launch === 'function') break; await sleep(100); }
  out.config = await window.lmc.getConfig().catch(() => ({}));
  const r = await window.lmc.launch({ versionId: VERSION, username: 'Steve' });
  out.started = !!(r && r.started !== false);
  out.launchResp = r;
  if (r && r.started === false) out.launchErr = r.error;

  /* 等游戏进程退出（launch:exit），最多 45 秒；同时收集日志。
     进游戏后不退出是正常的（玩家在玩），所以这里只等一段就返回，靠日志判断是否正常启动。 */
  if (out.started) {
    for (let i = 0; i < 45; i++) {
      if (events.some(e => e.t === 'exit')) break;
      await sleep(1000);
    }
  }
} catch (e) { out.launchErr = (e && e.message) || String(e); }

out.logs = logs;
out.events = events;
const exitEv = events.find(e => e.t === 'exit');
out.exit = exitEv ? exitEv.d : null;

/* 只保留关键字段：config 里有 base64 皮肤数据，又长又干扰解析 */
const brief = {
  version: out.version, started: out.started, launchErr: out.launchErr,
  exit: out.exit, logs: out.logs, events: out.events
};
/* 主进程会把渲染 console 转发到 stdout（[UI-CONSOLE] 前缀）；用单行 JSON 标记让 runner 解析。 */
console.log('[PROBE-RESULT] ' + JSON.stringify(brief));
return { ok: true, lines: ['[PROBE-RESULT] ' + JSON.stringify(brief)], summary: 'probe done' };
