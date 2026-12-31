/* 存档预览 UI 测试（由 qa/e2e-saves-ui.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-saves-ui.js
 *
 * 覆盖用户要求：「每次存档预览都自动检测区块文件，不用存缓存」——
 *   ① 列表快照说某个存档「没有区块」时，点开预览仍然现场扫盘并把地图渲染出来（不再拿缓存提前 return）；
 *   ② 列表缩略图同理：重建卡片时也不再看那份 hasRegion 快照；
 *   ③ 说明栏里的「重新检测」按钮真的能再扫一遍；
 *   ④ 真没有区块的存档走主进程的 noRegion 分支，提示语照旧。
 * 之所以要「手动把 hasRegion 改成 false」，是因为列表扫描与预览在同一个进程里跑、
 * 磁盘状态不会中途变 —— 直接改那份内存快照就是「陈旧扫描结果」最可控的复现方式；
 * 主进程一侧的「每次都真扫盘」由 qa/saves-smoke.js 的 T6 用真实写文件覆盖。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const q = (s) => document.querySelector(s);
const qa = (s, root) => Array.prototype.slice.call((root || document).querySelectorAll(s));
const txt = (el) => String((el && el.textContent) || '').replace(/\s+/g, ' ').trim();
async function until(fn, tries, gap) {
  for (let i = 0; i < (tries || 40); i++) {
    let v = null;
    try { v = fn(); } catch (_) {}
    if (v) return v;
    await sleep(gap || 250);
  }
  return null;
}

const W_HAS = '有区块的世界', W_EMPTY = '空世界';
const cardOf = (n) => qa('#savesList .save-card').find(c => txt(c.querySelector('.sc-main b')) === n) || null;
const hubOf = (n) => (SAVE_HUB.list || []).find(s => (s.levelName || s.name) === n) || null;
const mapImg = () => { const i = q('#saveMapBox img'); return (i && /^data:image\/png/.test(i.src)) ? i : null; };
const mapHint = () => txt(q('#saveMapBox'));

async function run() {
  /* 启动遮罩 / 开机公告弹窗：夹具的 seenVersion 写成当前版本，正常不弹，这里兜底 */
  for (let i = 0; i < 60; i++) { const m = q('#bootMask'); if (!m || m.classList.contains('hide')) break; await sleep(150); }
  if (q('#modalMask') && q('#modalMask').style.display !== 'none') {
    const b = q('#btnClOk') || q('#modalBox .btn');
    if (b) b.click();
    await sleep(400);
  }

  ok(typeof window.lmc.savesPreview === 'function' && typeof window.lmc.savesList === 'function',
    'S0 preload 暴露 savesList / savesPreview（界面拿预览的唯一通道）');

  gotoPage('saves');
  const cards = await until(() => (qa('#savesList .save-card').length >= 2 ? qa('#savesList .save-card') : null), 80, 250);
  ok(!!cards, 'S1 存档卡片渲染完成', 'cards=' + (cards ? cards.length : 0));
  if (!cards) return;
  ok(!!cardOf(W_HAS) && !!cardOf(W_EMPTY), 'S1b 两个夹具存档都在列表里');

  const wHas = hubOf(W_HAS), wEmpty = hubOf(W_EMPTY);
  ok(!!wHas && !!wEmpty, 'S1c 能取到列表里的存档对象（SAVE_HUB）');
  ok(!!wEmpty && !wEmpty.hasRegion, 'S2 前置：列表快照里「空世界」没有区块', 'hasRegion=' + (wEmpty && wEmpty.hasRegion));
  ok(!!wHas && wHas.hasRegion === true, 'S2b 前置：列表快照里「有区块的世界」有区块');

  /* ---- S3：点卡片 → 详情地图渲染（走界面路径） ---- */
  const c0 = cardOf(W_HAS);
  const mapBtn = c0.querySelector('[data-act=preview]');
  ok(!!mapBtn, 'S3 卡片上有「地图预览」按钮');
  if (mapBtn) mapBtn.click();
  const img0 = await until(mapImg, 60, 250);
  ok(!!img0, 'S3b 点预览后渲染出地图（PNG data URI 落到 <img>）');
  ok(!!img0 && img0.naturalWidth > 0, 'S3c 图片真的解码成功（不是空图 / 坏 data URI）', img0 ? img0.naturalWidth + 'x' + img0.naturalHeight : '');

  /* ---- S4：说明栏的「重新检测」按钮 ---- */
  const re = q('#saveMapBox .map-cap .btn.recheck');
  ok(!!re && /重新检测/.test(txt(re)), 'S4 地图说明栏有「重新检测」按钮');
  ok(!!re && /不使用缓存|检测/.test(re.title || ''), 'S4b 按钮提示里说明了它是现场检测', (re && re.title) || '');
  if (re) re.click();
  const imgR = await until(mapImg, 60, 250);
  ok(!!imgR, 'S4c 点「重新检测」后地图照旧渲染');

  /* ---- S5：核心 —— 列表快照说「没区块」，预览仍要现场检测并渲染 ----
     直接把内存里的 hasRegion 改成 false（模拟启动时扫过、之后才进世界），
     老实现会在这里提前 return 出「还没有已加载的区块」，新实现必须照渲染。 */
  if (wHas) { wHas.hasRegion = false; wHas.regions = 0; wHas.dims = []; wHas._map = null; }
  await showSaveDetail(wHas);
  const imgStale = await until(mapImg, 60, 250);
  ok(!!imgStale, 'S5 陈旧 hasRegion=false 的存档照样能预览（不再按缓存提前返回）');
  ok(!!wHas && wHas.hasRegion === true, 'S5b 预览成功后会回写 hasRegion（卡片状态跟着刷新）', 'hasRegion=' + (wHas && wHas.hasRegion));

  /* ---- S6：缩略图那条链路同样不吃缓存 ---- */
  if (wHas) { wHas.hasRegion = false; }              /* 再弄成陈旧态，然后重建卡片 */
  await renderSavesPage();                           /* 不带 force：复用同一份被改过的列表快照 */
  const thumb = await until(() => { const c = cardOf(W_HAS); return c && c.querySelector('.save-thumb img'); }, 60, 250);
  ok(!!thumb, 'S6 快照说「没区块」时缩略图依然现场生成（懒加载不再被 hasRegion 挡住）');

  /* ---- S7：真没区块的存档：走主进程 noRegion 分支，提示语照旧 ---- */
  await showSaveDetail(wEmpty);
  const hint = await until(() => (/还没有已加载的区块/.test(mapHint()) ? mapHint() : null), 60, 250);
  ok(!!hint, 'S7 真没有区块时给出「尚未进入过世界」提示', (hint || '').slice(0, 40));
  ok(!mapImg(), 'S7b 没有区块时不会画空地图');
  ok(!!wEmpty && wEmpty.hasRegion === false, 'S7c noRegion 之后 hasRegion 保持 false');

  /* ---- S8：回到有区块的存档，走完整的界面路径再验一次 ---- */
  const c1 = cardOf(W_HAS);
  if (c1) c1.click();                                /* 点卡片本体（不是按钮）→ select() */
  const imgBack = await until(mapImg, 60, 250);
  ok(!!imgBack, 'S8 再次点卡片仍能渲染（详情面板可反复打开）');
  const dimSel = q('#saveMapBox .dim-sel');
  ok(!dimSel, 'S8b 只有一个维度时不显示维度下拉');
}

try {
  await run();
} catch (e) {
  lines.push('FAIL 脚本异常: ' + ((e && e.message) || e));
}
lines.push('DBG ' + JSON.stringify({ cards: qa('#savesList .save-card').length, hub: (SAVE_HUB.list || []).length }));
const pass = lines.filter(l => l.startsWith('PASS')).length;
const fail = lines.filter(l => l.startsWith('FAIL')).length;
return { ok: fail === 0, summary: pass + '/' + (pass + fail) + ' PASS', lines };
