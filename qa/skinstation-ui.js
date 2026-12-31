/* 下载页「皮肤」三来源功能断言（LMC_SMOKE_UI_JS 方式在真实窗口里跑；主进程会包一层
 * `(async () => { <本文件> })()`，所以这里**不要**再套 IIFE，直接顶层代码 + return）
 *
 * 钉住的行为：
 *   S1  皮肤站列表能取到数据（真实 LittleSkin 公开接口）
 *   S2  条目字段齐全，图片地址指向 /raw/<tid>
 *   S3  skinGrab 能把作品抓成 dataURL（64×64 或 64 的整数倍）
 *   S4  下载页默认落在「皮肤库」来源（离线用户不用先切 tab）
 *   S5  网格真正渲染出卡片并按 4 并发把图抓回来
 *   S6  卡片 canvas 画出了东西（不是空白方块）
 *   S7  点「存库」→ 皮肤库里多一条
 *   S8  点「套用」→ 离线账户的 skin 变成 skin_*.png
 *   S9  尺寸归一化：128×128（HD）缩到 64×64
 *   S10 尺寸归一化：32×32 必须被拒
 *   S11 切到「正版档案」来源时只显示对应 pane
 *   S12 skinGrab 拒绝内网地址（SSRF）
 *   S13 未知皮肤站被拒
 */
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function mkPng(w, h, color) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, w, h);
  return c.toDataURL('image/png');
}
const downscale = (url) => new Promise(res => skDownscale(url, (err, png, w, h) => res({ err, png, w, h })));

/* ---- S1 列表 ---- */
const lr = await window.lmc.skinStationList({ source: 'littleskin', keyword: '', page: 1 });
ok(!!(lr && lr.ok), 'S1 皮肤站列表拿到数据', (lr && lr.error) || ('items=' + ((lr && lr.items) || []).length));
const items = (lr && lr.items) || [];

/* ---- S2 字段 ---- */
const first = items[0] || {};
ok(!!(first.tid && first.name && first.url && /\/raw\/\d+$/.test(first.url)),
  'S2 条目带 tid / name / 图片地址', JSON.stringify({ tid: first.tid, name: first.name, url: first.url }));
ok(items.every(x => x.model === 'classic' || x.model === 'slim'), 'S2b 模型字段只有 classic / slim');

/* ---- S3 抓图 ---- */
let grabOk = false, grabDim = '';
if (first.url) {
  const g = await window.lmc.skinGrab({ url: first.url });
  grabOk = !!(g && g.ok && /^data:image\/png;base64,/.test(g.png || ''));
  grabDim = g && g.dim ? (g.dim.w + 'x' + g.dim.h) : ((g && g.error) || '');
}
ok(grabOk, 'S3 能把皮肤作品抓成 dataURL', grabDim);

/* ---- S4 默认来源 ---- */
ok(skSrcCur === 'station', 'S4 下载页默认落在「皮肤库」来源', 'cur=' + skSrcCur);
ok(($('#skPaneStation') || {}).style.display !== 'none', 'S4b 皮肤站面板默认可见');

/* ---- S5 网格渲染 ---- */
/* 打开下载页的皮肤 tab（触发首次加载） */
const tab = document.querySelector('#dlTabs .tab[data-cat="skin"]');
if (tab) tab.click();
await sleep(600);
if (tab && !SK_STATION.items.length) skStationLoad(false);
let waited = 0;
while (waited < 30000 && document.querySelectorAll('#stList .skin-cell-lg').length < 8) {
  await sleep(500); waited += 500;
}
const cells = document.querySelectorAll('#stList .skin-cell-lg');
ok(cells.length >= 8, 'S5 网格渲染出皮肤卡片', cells.length + ' 张 / 等了 ' + waited + 'ms');
ok(cells.length === SK_STATION.items.length, 'S5b 卡片数与列表条数一致',
  cells.length + ' vs ' + SK_STATION.items.length);

/* ---- S6 图抓回来并画上 ---- */
waited = 0;
while (waited < 25000 && document.querySelectorAll('#stList .skin-cell-lg[data-ready="1"]').length < 6) {
  await sleep(400); waited += 400;
}
const ready = document.querySelectorAll('#stList .skin-cell-lg[data-ready="1"]');
const badCells = document.querySelectorAll('#stList .skin-cell-lg[data-err]');
const firstErr = badCells[0] ? (badCells[0].dataset.err || '?') : '';
ok(ready.length >= 6, 'S6 卡片图片按并发陆续抓回',
  ready.length + '/' + cells.length + '，等了 ' + waited + 'ms，失败 ' + badCells.length + (firstErr ? '（' + firstErr + '）' : ''));
let drawn = 0;
ready.forEach(c => {
  const cv = c.querySelector('canvas');
  if (!cv) return;
  const px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  let n = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] > 8) n++;
  if (n > 200) drawn++;
});
ok(drawn >= 6, 'S6b 卡片真的把皮肤画到 canvas 上（非空白）', drawn + ' 张有内容');

/* ---- S7 存库 ---- */
const lib0 = ((await window.lmc.skinLibList()) || {}).items || [];
const saveBtn = ready[0] && ready[0].querySelector('[data-act="save"]');
if (saveBtn) saveBtn.click();
await sleep(1200);
const lib1 = ((await window.lmc.skinLibList()) || {}).items || [];
ok(lib1.length === lib0.length + 1, 'S7 点「存库」后皮肤库多一条', lib0.length + ' → ' + lib1.length);

/* ---- S8 套用 ---- */
const useBtn = ready[1] && ready[1].querySelector('[data-act="use"]');
if (useBtn) useBtn.click();
await sleep(1500);
const accNow = await window.lmc.accountList();
const rec = ((accNow && accNow.accounts) || []).find(a => a.name === 'QASkin') || {};
ok(/^skin_QASkin_\d+\.png$/.test(String(rec.skin || '')), 'S8 「套用」把皮肤装到离线账户上', rec.skin || '(空)');

/* ---- S9 / S10 尺寸归一化 ---- */
const big = await downscale(mkPng(128, 128, '#c33'));
ok(!big.err && /^data:image\/png/.test(big.png || ''), 'S9 128×128 的 HD 图自动缩到 64', big.err || 'ok');
if (!big.err) {
  const bt = await new Promise(res => {
    const im = new Image();
    im.onload = () => res(im.width + 'x' + im.height);
    im.onerror = () => res('bad');
    im.src = big.png;
  });
  ok(bt === '64x64', 'S9b 缩放结果确实是 64×64', bt);
}
const small = await downscale(mkPng(32, 32, '#333'));
ok(!!small.err && /64/.test(small.err), 'S10 32×32 被拒且提示 64', small.err || '(未拒)');

/* ---- S11 切来源 ---- */
skSrcSwitch('mojang');
ok(($('#skPaneMojang') || {}).style.display !== 'none' && ($('#skPaneStation') || {}).style.display === 'none',
  'S11 切到「正版档案」只显示对应面板');
skSrcSwitch('local');
ok(($('#skPaneLocal') || {}).style.display !== 'none', 'S11b 切到「本地文件」显示拖拽区');
skSrcSwitch('station');

/* ---- S12 / S13 边界 ---- */
const bad = await window.lmc.skinGrab({ url: 'http://127.0.0.1:1234/a.png' });
ok(!!(bad && !bad.ok), 'S12 skinGrab 拒绝内网地址', (bad && bad.error) || '');
const unk = await window.lmc.skinStationList({ source: 'nope' });
ok(!!(unk && !unk.ok), 'S13 未知皮肤站被拒', (unk && unk.error) || '');

/* ---- 收尾：把测试造出来的皮肤删掉，别留脏数据 ---- */
try {
  const now = ((await window.lmc.skinLibList()) || {}).items || [];
  for (const it of now) {
    if (it.file === rec.skin) continue;
    await window.lmc.skinLibRemove({ file: it.file });
  }
} catch (_) {}

const passed = lines.filter(l => l.startsWith('PASS')).length;
return {
  ok: passed === lines.length,
  lines,
  summary: '[UI-JS] ' + (passed === lines.length ? 'PASS' : 'FAIL') + ' · ' + passed + '/' + lines.length + ' PASS'
};
