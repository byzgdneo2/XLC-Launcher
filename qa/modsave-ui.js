/* 「先选模组版本」直调轮（由 qa/e2e-modsave.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 覆盖：modrinth:mod-versions 两个源的版本列表、pickPath 直调真实下载落盘、
 *       Vanilla 实例被主进程版本校验拦截（零网络）。
 * 落盘文件本体由 runner（node 侧）校验 —— 渲染层没有 fs。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));

/* ---- A1~A4 版本列表（两个源） ---- */
const mr = await window.lmc.modrinthModVersions({ projectId: 'sodium', source: 'modrinth' })
  .catch(e => ({ ok: false, error: e.message }));
ok(mr && mr.ok && Array.isArray(mr.versions) && mr.versions.length > 0,
  'A1 Modrinth 版本列表非空', mr && mr.ok ? mr.versions.length + ' 个' : ((mr && mr.error) || '调用失败'));
const v0 = mr && mr.ok ? mr.versions[0] : null;
ok(v0 && v0.ref && v0.name, 'A2 版本条目带 ref/name', v0 ? v0.ref + '/' + v0.name : 'n/a');
ok(v0 && !!v0.filename, 'A2b 版本条目带文件名', v0 ? v0.filename : 'n/a');

const cf = await window.lmc.modrinthModVersions({ projectId: 'cf238222', source: 'curseforge' })
  .catch(e => ({ ok: false, error: e.message }));
ok(cf && cf.ok && Array.isArray(cf.versions) && cf.versions.length > 0,
  'A3 CurseForge 版本列表非空', cf && cf.ok ? cf.versions.length + ' 个' : ((cf && cf.error) || '调用失败'));

const dates = (mr && mr.ok ? mr.versions : []).map(v => new Date(v.date || 0).getTime());
ok(dates.length > 1 && dates.every((d, i) => i === 0 || dates[i - 1] >= d),
  'A4 Modrinth 版本列表按发布时间倒序', dates.slice(0, 3).join(','));

/* ---- A5 pickPath 直调：选定版本 + 冒烟另存为 → 真实下载（rr 带路径与大小） ---- */
const rr = await window.lmc.modrinthInstallMod({
  projectId: 'sodium', source: 'modrinth', fileRef: v0 ? v0.ref : undefined,
  jobKey: 'ms|A5', pickPath: true
}).catch(e => ({ ok: false, error: e.message }));
ok(rr && rr.ok && rr.saved, 'A5 pickPath+fileRef 真实下载成功', rr && rr.ok ? rr.file + ' ' + rr.size + 'B' : ((rr && rr.error) || '?'));
ok(rr && rr.ok && /\.jar$/i.test(rr.file || ''), 'A5b 保存的文件名以 .jar 结尾', rr && rr.file);

/* ---- A7 Vanilla 实例直调：进入版本校验被拦（零网络） ---- */
const VAN = 'QA-Vanilla';
const rr2 = await window.lmc.modrinthInstallMod({
  projectId: 'sodium', source: 'modrinth', versionId: VAN, instance: VAN
}).catch(e => ({ ok: false, error: e.message }));
ok(rr2 && !rr2.ok && /Vanilla|加载器/.test(rr2.error || ''),
  'A7 Vanilla 实例被明确拦截', (rr2 && rr2.error || '').slice(0, 60));

return { ok: lines.every(l => !l.startsWith('FAIL')), lines, summary: 'modsave 直调轮' };
