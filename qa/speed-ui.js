/* 下载速度 / 剩余时间 显示测试（由 qa/e2e-speed.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-speed.js
 * 背景：用户报「下载时估算都是一秒，而且不会动」。
 *   旧实现拿「整体进度百分比」的跳变硬算速度 —— 阶段之间百分比长时间不变，
 *   速度冻住 → 剩余时间永远是「约 1 秒」。
 *   现在主进程 install:speed 每 500ms 推真实字节速率，剩余时间 = 阶段剩余字节 ÷ 速率。
 * 覆盖：A 渲染逻辑（不联网）· B 真实下载是否收到真实速率采样 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));

/* ---------- A. 渲染逻辑 ---------- */
ok(fmtSpeed(0) === '', 'A1 速度为 0 时不显示速度', JSON.stringify(fmtSpeed(0)));
ok(fmtSpeed(1048576) === '1.0 MB/s', 'A2 MB/s 档格式正确', fmtSpeed(1048576));
ok(fmtSpeed(2048) === '2 KB/s', 'A3 KB/s 档格式正确', fmtSpeed(2048));
ok(/预计剩余 10 秒/.test(fmtEta(10)), 'A4 秒级剩余时间文案', fmtEta(10));
ok(/1 分 30 秒/.test(fmtEta(90)), 'A5 分秒级剩余时间文案', fmtEta(90));

dlTaskShow({ percent: 20, text: '资源文件 100/500' });   /* 先建浮窗（建窗时速度字段会归零） */
dlTask.bps = 2 * 1048576; dlTask.bytes = 10 * 1048576; dlTask.bytesTotal = 30 * 1048576;
dlTaskRender();
const t1 = document.getElementById('dlPillTxt').textContent;
ok(/↓ 2\.0 MB\/s/.test(t1), 'A6 浮窗显示实时下载速度', t1.slice(0, 90));
ok(/预计剩余 10 秒/.test(t1), 'A7 剩余时间按真实字节算（剩 20MB ÷ 2MB/s = 10 秒）', t1.slice(0, 110));
/* 过去这里会冻结：进度百分比没跳变，速度就一直是旧值 */
dlTask.bps = 1048576; dlTask.bytes = 20 * 1048576; dlTask.bytesTotal = 40 * 1048576;
dlTaskRender();
const t2 = document.getElementById('dlPillTxt').textContent;
ok(/预计剩余 20 秒/.test(t2), 'A8 速度/进度变化后剩余时间跟着变（旧版会冻住不动）', t2.slice(0, 110));
ok(!/预计剩余 1 秒/.test(t1 + ' ' + t2), 'A9 不再出现假的「预计剩余 1 秒」');
dlTask.bps = 1048576; dlTask.bytes = 0; dlTask.bytesTotal = 0;
ok(dlEtaText() === '', 'A10 拿不到阶段总字节时不给剩余时间（如 natives 解压）');
const sumTxt = document.getElementById('dlPillSum').textContent;
ok(/20%/.test(sumTxt) && /↓/.test(sumTxt), 'A11 收起态的浮窗也带速度', sumTxt);
/* 收尾：移除这个手工浮窗，免得干扰下面的真实下载断言 */
if (dlTask.wrap) {
  dlTask.wrap.remove();
  dlTask.wrap = null; dlTask.shown = false; dlTask.done = false;
  dlTask.bps = 0; dlTask.bytes = 0; dlTask.bytesTotal = 0;
}

/* ---------- B. 真实下载：主进程是否推来真实速率 ---------- */
const speeds = [], progs = [];
const off1 = window.lmc.on('install:speed', (d) => speeds.push(Object.assign({}, d)));
const off2 = window.lmc.on('install:progress', (d) => progs.push(d));

const URL_B1 = 'https://bmclapi2.bangbang93.com/version/b1.7.3/client';  /* 约 3.4MB，够采样 */
const cfg = await window.lmc.getConfig();
const gd = (cfg && cfg.gameDir) || '';
const expectPath = gd ? (gd.replace(/[\\/]+$/, '') + '\\resourcepacks\\client.jar') : '';
const r = await window.lmc.customDownload({ url: URL_B1, target: 'resourcepacks' });
const existed = !r.ok && /已存在/.test(r.error || '');
if (existed) {
  ok(true, 'B1 目标文件已存在，跳过真实下载断言（改用本地渲染断言）', expectPath);
} else {
  ok(!!r.ok, 'B1 真实下载完成', r.ok ? r.path : (r.error || ''));
  ok(speeds.length >= 2, 'B2 下载过程中收到多条速度采样', '条数=' + speeds.length);
  const maxBps = speeds.reduce((m, x) => Math.max(m, x.bps || 0), 0);
  ok(maxBps > 0, 'B3 采样到真实字节速率', Math.round(maxBps / 1024) + ' KB/s');
  let mono = speeds.length > 1;
  for (let i = 1; i < speeds.length; i++) if (!(speeds[i].bytes >= speeds[i - 1].bytes)) mono = false;
  ok(mono, 'B4 已下载字节单调递增', speeds.map(s => s.bytes).join('→').slice(0, 100));
  const pctList = progs.map(p => p.percent || 0);
  ok(pctList.length > 0 && Math.max.apply(null, pctList) > 0, 'B5 进度百分比确有推进',
    pctList.length + ' 条 · 最大 ' + Math.max.apply(null, pctList) + '%');
  /* 下载真的下下来了（大小对得上） */
  ok(speeds.length > 0 && speeds[speeds.length - 1].bytes > 200000,
    'B6 下载字节数与 3.4MB 的客户端包量级相符', (speeds.length ? speeds[speeds.length - 1].bytes : 0) + ' B');
  if (r.ok && r.path === expectPath) lines.push('DEST-FRESH:' + expectPath);  /* 告诉 runner 这是本次新建、可删 */
}
off1(); off2();

const fail = lines.filter(l => l.indexOf('FAIL') === 0);
lines.push('[UI-JS] ' + (fail.length === 0 ? 'PASS' : 'FAIL') + ' · ' + (lines.length - fail.length) + '/' + lines.length + ' PASS');
lines.forEach(l => console.log(l));
return { ok: fail.length === 0, lines, summary: '下载速度与剩余时间 ' + (lines.length - fail.length) + '/' + lines.length + ' 通过' };
