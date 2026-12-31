/* 一键开服「链路探针」：只跑 取版本 → 创建服务器 → 列表读地址 → 删除，
 * 不做下载后的启动/停止，用于快速判断开服链路（含连接地址）是否正常。
 * 运行：LMC_SMOKE_UI_JS=qa/probe-server-create.js electron . （结果落盘 qa/out/ui-js-result*.log）
 * 完整链路测试请用：node qa/e2e-server.js */
const NAME = 'QA-Probe';
const out = {};
try { await window.lmc.serverDelete({ name: NAME }); } catch (_) {}

try {
  const vr = await window.lmc.serverVersions({ core: 'paper' });
  out.versionsOk = !!(vr && vr.ok);
  out.verCount = ((vr && vr.versions) || []).length;
  out.verErr = (vr && vr.error) || '';
  const vs = (vr && vr.versions) || [];
  out.verPick = vs.includes('1.20.1') ? '1.20.1' : (vs[0] || '');
} catch (e) { out.verThrow = e.message; }

let cr = null;
try {
  cr = await window.lmc.serverCreate({
    name: NAME, core: 'paper', ver: out.verPick, port: 25598,
    memMB: 1024, maxPlayers: 5, motd: 'probe', onlineMode: false
  });
} catch (e) { out.createThrow = e.message; }
out.createOk = !!(cr && cr.ok);
out.createErr = (cr && cr.error) || '';
out.createAddr = (cr && cr.addr) || null;

const lr = await window.lmc.serverList();
out.lan = lr && lr.lan;
const s = ((lr && lr.servers) || []).find(x => x.name === NAME);
out.listAddr = (s && s.addr) || null;

try { await window.lmc.serverDelete({ name: NAME }); out.deleteOk = true; } catch (e) { out.deleteErr = e.message; }

return { ok: true, lines: ['PROBE ' + JSON.stringify(out, null, 1)] };
