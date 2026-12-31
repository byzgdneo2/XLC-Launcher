/* 一键开服插件真实链路测试脚本（由 main.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 覆盖：版本清单 → 真实下载创建服务器 → 文件生成 → 启动 → 日志出现 Done → 命令 → 停止 → 删除
 * 直接运行本文件没有意义，请用：node qa/e2e-server.js */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
/* 服务器名 / 端口都带随机后缀：万一同时跑了多个测试实例，
   不会互删服务器目录、也不会抢同一个端口（那会让测试莫名失败） */
const TAG = Math.random().toString(36).slice(2, 6);
const NAME = 'QA-Test-' + TAG;
const PORT = 25600 + Math.floor(Math.random() * 300);
const ADDR_LOCAL = '127.0.0.1:' + PORT;
const out = { logs: 0, states: [] };
const LOGS = [];
window.lmc.on('server:log', (d) => { LOGS.push(d.line); if (LOGS.length > 3000) LOGS.shift(); });
window.lmc.on('server:state', (d) => { if (d && d.name === NAME) out.states.push(d); });
window.lmc.on('server:progress', (d) => { if (d) out.lastProgress = d.text; });

/* 0. 清理上次遗留 */
try { await window.lmc.serverDelete({ name: NAME }); } catch (_) {}

/* 1. 版本清单（Paper 走新的 fill.papermc.io v3） */
const vr = await window.lmc.serverVersions({ core: 'paper' });
out.versionsOk = !!(vr && vr.ok) && (vr.versions || []).length > 5;
out.verCount = (vr.versions || []).length;
const vers = (vr && vr.versions) || [];
out.verPick = vers.includes('1.20.1') ? '1.20.1' : (vers[0] || '');
out.verSample = vers.slice(0, 4).join(', ');
/* 其他核心的清单也要能取到 */
const vp = await window.lmc.serverVersions({ core: 'purpur' });
out.purpurOk = !!(vp && vp.ok) && (vp.versions || []).length > 5;
const vf = await window.lmc.serverVersions({ core: 'fabric' });
out.fabricOk = !!(vf && vf.ok) && (vf.versions || []).length > 5;

/* 2. 创建服务器（真实下载服务端） */
const cr = await window.lmc.serverCreate({
  name: NAME, core: 'paper', ver: out.verPick,
  memMB: 2048, port: PORT, maxPlayers: 5,
  motd: 'XLC QA Server', difficulty: 'easy', gamemode: 'survival',
  seed: '12345', onlineMode: false
});
out.createOk = !!(cr && cr.ok);
out.createErr = (cr && cr.error) || '';
/* 创建完成必须带连接地址（本机 + 局域网），界面要靠它告诉玩家怎么进服 */
out.createAddr = (cr && cr.addr) || null;

/* 3. 列表元数据 + 生成文件 */
const lr = await window.lmc.serverList();
const s0 = ((lr && lr.servers) || []).find(x => x.name === NAME);
out.listOk = !!s0;
out.lan = (lr && lr.lan) || [];
out.listAddr = (s0 && s0.addr) || null;
out.files = s0 && s0.files;
out.meta = s0 ? { core: s0.core, ver: s0.ver, port: s0.port, onlineMode: s0.onlineMode, memMB: s0.memMB, motd: s0.motd, seed: s0.seed } : null;
out.props = (s0 && s0.props) || null;

/* 3b. 渲染层：选中服务器后「连接地址」面板要真的显示出来（不是只有数据没有 UI） */
try {
  SRV.list = (lr && lr.servers) || [];
  SRV.lan = (lr && lr.lan) || [];
  SRV.sel = NAME;
  showServerConsole(NAME);
  const box = document.getElementById('srvAddrBox');
  out.addrBoxShown = !!(box && box.style.display !== 'none');
  out.addrBoxText = box ? box.textContent.replace(/\s+/g, ' ').trim().slice(0, 240) : '';
  out.addrBoxCopies = box ? box.querySelectorAll('[data-addr]').length : 0;
  out.addrBoxLocal = box ? ((box.querySelector('.srv-addr-val') || {}).textContent || '') : '';
  const card = document.querySelector('#srvList .srv-card[data-srv="' + NAME + '"]');
  out.cardAddr = card ? ((card.querySelector('.srv-addr-line') || {}).textContent || '') : '';
} catch (e) { out.addrBoxErr = e.message; }

/* 4. 启动并等待 Done */
LOGS.length = 0;
let startErr = '';
try { const sr = await window.lmc.serverStart({ name: NAME }); out.startOk = !!(sr && sr.ok); out.javaUsed = sr && sr.java; }
catch (e) { startErr = e.message; out.startOk = false; }
out.startErr = startErr;
const t0 = Date.now();
for (;;) {
  const txt = LOGS.join('\n');
  if (/Done \([\d.]+s\)!/.test(txt)) break;
  if (/You need to agree to the EULA|Exception in thread "main"|Failed to start the minecraft server|UnsupportedClassVersionError/i.test(txt)) break;
  if (Date.now() - t0 > 300000) break;
  await sleep(1000);
}
const txt = LOGS.join('\n');
out.bootMs = Date.now() - t0;
out.done = /Done \([\d.]+s\)!/.test(txt);
out.eulaError = /You need to agree to the EULA/i.test(txt);
out.fatalSample = (txt.match(/(You need to agree to the EULA|Exception in thread "main"|UnsupportedClassVersionError)[^\n]*/) || [''])[0].slice(0, 160);
out.logLines = LOGS.length;
out.logSample = txt.split('\n').filter(l => /Done|Starting minecraft server|Loading libraries|Version|paper|Preparing/i.test(l)).slice(-5).join(' || ').slice(0, 400);

/* 5. 控制台命令 */
if (out.done) {
  LOGS.length = 0;
  const cmdR = await window.lmc.serverCmd({ name: NAME, cmd: 'list' });
  out.cmdOk = !!(cmdR && cmdR.ok);
  await sleep(2500);
  out.cmdOut = LOGS.join(' | ').slice(0, 200);
}

/* 6. 停止（走 stop 指令，让服务器保存世界后退出） */
if (out.done) {
  LOGS.length = 0;
  const t2 = Date.now();
  const stR = await window.lmc.serverStop({ name: NAME });
  out.stopSent = !!(stR && stR.ok);
  const t1 = Date.now();
  for (;;) {
    const last = out.states[out.states.length - 1];
    if (last && last.running === false) break;
    if (Date.now() - t1 > 70000) break;
    await sleep(500);
  }
  out.stopMs = Date.now() - t1;
  out.stopDuration = Math.round((Date.now() - t2) / 1000);
  const last = out.states[out.states.length - 1];
  out.stopped = !!(last && last.running === false);
  out.exitCode = last ? last.code : null;
  out.exitSignal = last ? last.signal || null : null;
  out.stopLog = LOGS.join('\n').slice(-700);
  out.savedWorld = /Saving worlds|Saving chunks|Saving the game/i.test(LOGS.join('\n'));
}

/* 7. 删除（回收站） */
try { const dr = await window.lmc.serverDelete({ name: NAME }); out.deleteOk = !!(dr && dr.ok); }
catch (e) { out.deleteOk = false; out.deleteErr = e.message; }
const lr2 = await window.lmc.serverList();
out.goneAfterDelete = !((lr2 && lr2.servers) || []).some(x => x.name === NAME);

/* ---- 断言 ---- */
const R = [];
const ok = (c, msg, extra) => R.push((c ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined && extra !== '' ? '  [' + extra + ']' : ''));
ok(out.versionsOk, 'S1 Paper 版本清单可用（新 API）', out.verCount + ' 个 · ' + out.verSample);
ok(out.purpurOk, 'S2 Purpur 版本清单可用');
ok(out.fabricOk, 'S3 Fabric 版本清单可用');
ok(out.createOk, 'S4 下载并创建服务器成功', out.createOk ? ('版本 ' + out.verPick) : out.createErr);
ok(out.listOk, 'S5 服务器出现在列表中');
ok(!!out.createAddr && out.createAddr.local === ADDR_LOCAL && Array.isArray(out.createAddr.lan) &&
  out.createAddr.lan.every(a => a.endsWith(':' + PORT)),
  'S5a 创建完成即返回连接地址（本机 + 局域网）',
  JSON.stringify(out.createAddr) + ' · 本机网卡 ' + JSON.stringify(out.lan));
ok(!!out.listAddr && out.listAddr.local === ADDR_LOCAL, 'S5b 服务器列表附带连接地址', JSON.stringify(out.listAddr));
ok(out.addrBoxShown && out.addrBoxText.indexOf(ADDR_LOCAL) >= 0 && out.addrBoxCopies >= 1,
  'S5c 界面「连接地址」面板显示本机地址并带复制按钮',
  '显示=' + out.addrBoxShown + ' 按钮=' + out.addrBoxCopies + ' 卡片=' + JSON.stringify((out.cardAddr || '').trim()) +
  ' 面板=' + out.addrBoxText + (out.addrBoxErr ? ' 异常=' + out.addrBoxErr : ''));
ok(out.files && out.files.jar && out.files.eula && out.files.props && out.files.bat,
  'S6 生成 jar / eula.txt / server.properties / start.bat', JSON.stringify(out.files));
ok(!!out.props && out.props.motd === 'XLC QA Server' && out.props['server-port'] === String(PORT) &&
  out.props['online-mode'] === 'false' && out.props['max-players'] === '5' && out.props['level-seed'] === '12345',
  'S6b server.properties 写入的是真实配置（MOTD / 端口 / 正版验证 / 人数 / 种子），与列表显示一致',
  out.props ? ('motd=' + out.props.motd + ' port=' + out.props['server-port'] + ' online=' + out.props['online-mode'] +
    ' max=' + out.props['max-players'] + ' seed=' + out.props['level-seed']) : '读取失败');
ok(out.meta && out.meta.port === PORT && out.meta.onlineMode === false && out.meta.memMB === 2048 && out.meta.seed === '12345',
  'S7 配置元数据写入正确', JSON.stringify(out.meta));
ok(out.startOk, 'S8 启动服务器进程成功', out.startOk ? out.javaUsed : out.startErr);
ok(out.done && !out.eulaError, 'S9 服务器完成启动（日志出现 Done）', '耗时 ' + Math.round((out.bootMs || 0) / 1000) + 's · ' + out.logSample);
ok(out.cmdOk && /There are 0 of a max of 5 players online|players online/i.test(out.cmdOut || ''),
  'S10 控制台命令生效（list）', out.cmdOut);
ok(out.stopSent && out.stopped && out.exitCode === 0 && !out.exitSignal, 'S11 停止服务器：保存世界并正常退出（exit code 0）',
  '耗时 ' + (out.stopDuration || 0) + 's · code=' + out.exitCode + (out.exitSignal ? ' signal=' + out.exitSignal : '') +
  ' · 保存世界=' + (out.savedWorld ? '是' : '否'));
ok(out.deleteOk && out.goneAfterDelete, 'S12 删除服务器（移入回收站）');

R.push('---- 停止阶段日志（诊断）----');
R.push((out.stopLog || '(无)').split('\n').slice(-12).join('\n'));
R.push('---- 启动日志样本 ----');
R.push(out.logSample || '(无)');

const fail = R.filter(l => l.startsWith('FAIL'));
return {
  ok: !fail.length,
  lines: R,
  summary: (R.length - fail.length) + '/' + R.length + ' PASS' + (fail.length ? ' · 失败项: ' + fail.join(' ; ') : '')
};
