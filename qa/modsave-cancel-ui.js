/* 「先选模组版本」取消轮（由 qa/e2e-modsave.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 目标停在「全部」+ LMC_SMOKE_SAVE_MODE=cancel：模拟用户在系统「选择保存位置」里点取消。
 * 取消判定在 installModPicked 最前，本轮零网络、瞬间返回。 */
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));

const rr = await window.lmc.modrinthInstallMod({
  projectId: 'sodium', source: 'modrinth', jobKey: 'ms|C1', pickPath: true
}).catch(e => ({ ok: false, error: e.message }));
ok(rr && rr.ok === false && rr.canceled === true, 'C1 系统对话框取消 → canceled:true，不算安装失败',
  JSON.stringify(rr).slice(0, 80));

return { ok: lines.every(l => !l.startsWith('FAIL')), lines, summary: 'modsave 取消轮' };
