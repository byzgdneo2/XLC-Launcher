/* 一键开服「完整链路探针」：创建 → 连接地址 → 启动 → 等 Done → 控制台命令 → 停止 → 删除
 * 与 qa/e2e-server.js 的区别：不经过 runner，直接
 *   LMC_SMOKE_UI_JS=qa/probe-server-full.js electron .
 * 结果落盘 qa/out/ui-js-result-<pid>.log（Windows 下主进程 stdout 常拿不到） */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const TAG = Math.random().toString(36).slice(2, 6);
const NAME = 'QA-Full-' + TAG;
const PORT = 25900 + Math.floor(Math.random() * 90);
const ADDR = '127.0.0.1:' + PORT;
const lines = [];
const ok = (c, m, x) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (x ? '  [' + x + ']' : ''));
const LOGS = [];
const states = [];
window.lmc.on('server:log', d => { if (d && d.name === NAME) { LOGS.push(d.line); if (LOGS.length > 3000) LOGS.shift(); } });
window.lmc.on('server:state', d => { if (d && d.name === NAME) states.push(d); });

try { await window.lmc.serverDelete({ name: NAME }); } catch (_) {}

/* 1. 创建 */
let cr = null;
try {
  cr = await window.lmc.serverCreate({
    name: NAME, core: 'paper', ver: '1.20.1', memMB: 2048, port: PORT, maxPlayers: 5,
    motd: 'XLC QA', difficulty: 'easy', gamemode: 'survival', seed: '12345', onlineMode: false
  });
} catch (e) { ok(false, 'S4 创建服务器异常', e.message); }
ok(!!(cr && cr.ok), 'S4 下载并创建服务器成功', (cr && cr.error) || '');
ok(!!(cr && cr.addr && cr.addr.local === ADDR), 'S5a 创建完成返回本机地址', cr && cr.addr && cr.addr.local);
ok(!!(cr && cr.addr && Array.isArray(cr.addr.lan) && cr.addr.lan.every(a => a.endsWith(':' + PORT))),
  'S5a2 局域网地址格式正确', cr && cr.addr && JSON.stringify(cr.addr.lan));

/* 2. 列表 + 配置 + 界面面板 */
const lr = await window.lmc.serverList();
const s0 = ((lr && lr.servers) || []).find(x => x.name === NAME);
ok(!!s0, 'S5 服务器出现在列表');
ok(!!(s0 && s0.addr && s0.addr.local === ADDR), 'S5b 列表附带连接地址', s0 && s0.addr && s0.addr.local);
ok(!!(s0 && s0.props && s0.props.motd === 'XLC QA' && s0.props['server-port'] === String(PORT) &&
  s0.props['online-mode'] === 'false' && s0.props['level-seed'] === '12345'),
  'S6b server.properties 与界面设置一致',
  s0 && s0.props && ('motd=' + s0.props.motd + ' port=' + s0.props['server-port'] + ' online=' + s0.props['online-mode']));
try {
  SRV.list = (lr && lr.servers) || [];
  SRV.lan = (lr && lr.lan) || [];
  SRV.sel = NAME;
  showServerConsole(NAME);
  const box = document.getElementById('srvAddrBox');
  const txt = box ? box.textContent.replace(/\s+/g, ' ') : '';
  ok(!!(box && box.style.display !== 'none' && txt.indexOf(ADDR) >= 0 && box.querySelectorAll('[data-addr]').length >= 1),
    'S5c 界面「连接地址」面板显示本机地址并带复制按钮', txt.slice(0, 120));
} catch (e) { ok(false, 'S5c 界面「连接地址」面板', e.message); }

/* 3. 启动 + 等 Done */
let sr = null;
try { sr = await window.lmc.serverStart({ name: NAME }); } catch (e) { ok(false, 'S8 启动异常', e.message); }
ok(!!(sr && sr.ok), 'S8 启动服务器进程', (sr && (sr.java || sr.error)) || '');
ok(!!(sr && sr.addr && sr.addr.local === ADDR), 'S8b 启动返回连接地址', sr && sr.addr && sr.addr.local);

const t0 = Date.now();
let done = false;
for (;;) {
  const txt = LOGS.join('\n');
  if (/Done \([\d.]+s\)!/.test(txt)) { done = true; break; }
  if (/Exception in thread "main"|UnsupportedClassVersionError|You need to agree to the EULA/i.test(txt)) break;
  if (Date.now() - t0 > 180000) break;
  await sleep(1000);
}
ok(done, 'S9 服务器完成启动（日志出现 Done）',
  '耗时 ' + Math.round((Date.now() - t0) / 1000) + 's · ' + LOGS.slice(-2).join(' | ').slice(0, 120));

/* 4. 控制台命令 + 停止 */
if (done) {
  LOGS.length = 0;
  const c = await window.lmc.serverCmd({ name: NAME, cmd: 'list' });
  await sleep(2500);
  ok(!!(c && c.ok) && /players online/i.test(LOGS.join('\n')), 'S10 控制台命令生效（list）', LOGS.join(' | ').slice(0, 120));

  LOGS.length = 0;
  await window.lmc.serverStop({ name: NAME });
  const t1 = Date.now();
  let stopped = null;
  for (;;) {
    const last = states[states.length - 1];
    if (last && last.running === false) { stopped = last; break; }
    if (Date.now() - t1 > 70000) break;
    await sleep(500);
  }
  const logTxt = LOGS.join('\n');
  ok(!!stopped && stopped.code === 0 && !stopped.signal, 'S11 停止服务器：保存世界并正常退出（exit 0）',
    '耗时 ' + Math.round((Date.now() - t1) / 1000) + 's · code=' + (stopped && stopped.code) +
    ' · 保存世界=' + (/All dimensions are saved|Saving worlds/i.test(logTxt) ? '是' : '否'));
}

/* 5. 删除 */
let delOk = false;
try { const dr = await window.lmc.serverDelete({ name: NAME }); delOk = !!(dr && dr.ok); } catch (_) {}
const lr2 = await window.lmc.serverList();
ok(delOk && !((lr2 && lr2.servers) || []).some(x => x.name === NAME), 'S12 删除服务器');

const fail = lines.filter(l => l.startsWith('FAIL'));
return {
  ok: !fail.length,
  lines,
  summary: (lines.length - fail.length) + '/' + lines.length + ' PASS' + (fail.length ? ' · 失败: ' + fail.join(' ; ') : '')
};
