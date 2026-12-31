/* 导入整合包 → 右下角浮窗进度（UI 断言）
 * 由 qa/e2e-import-pill.js 以 LMC_SMOKE_UI_JS 方式在真实窗口里执行，别单独跑。
 * 背景（用户报）：点「导入整合包」后右下角浮窗不显示进度 —— 要么压根不出现，
 *   要么一直停在 100%「安装完成」不动，而磁盘还在写文件；GB 级的包能干等好几分钟。
 * 归因：① 还原包内文件时整包一次性同步解压，主进程被占住，install:progress 全堵在队列里；
 *       ② 进度分三段各自 0→100（装游戏 / 下包内文件 / 还原文件），后段一开始就掉回个位数。
 * 守的是：浮窗必须出现、标题是「导入整合包」、还原阶段有逐文件进度、百分比只前进、
 *        还原途中不许出现 100%、结束文案是「✓ 导入完成」。
 * 第二轮（用户报「导入完成后浮窗不关 / 停止下载却说导入失败」）补四条：
 *        P8 收尾后迟到的进度事件不许把浮窗复活；P8b 六秒内必须自己消失；
 *        P9 新任务入口必须清掉上一次的标题 / 类型；
 *        P10 导入之后再「下载游戏 → 中途停止」，浮窗文案必须是下载，绝不能带「导入」。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
await sleep(2000);
const pill = () => document.querySelector('#dlTaskPill');
const pillTxt = () => {
  const el = pill();
  if (!el) return '';
  const ttl = (el.querySelector('#dlPillTitle') || {}).textContent || '';
  const sum = (el.querySelector('#dlPillSum') || {}).textContent || '';
  const txt = (el.querySelector('#dlPillTxt') || {}).textContent || '';
  return (ttl + ' / ' + sum + ' | ' + txt).trim();
};
const btn = document.querySelector('#btnImportModpack');
ok(!!btn, 'P1 导入页的「选择整合包文件」按钮在');
if (!btn) { const s = lines.join('\n'); console.log(s); console.log('[UI-JS] FAIL · 浮窗'); return { ok: false, lines }; }

/* ---- 点真按钮，全程采样浮窗 ---- */
const titles = new Set();
const percents = [];        /* 时间序百分比 */
const restoreIdx = new Set(); /* 「还原包内文件 x/N」里的 x */
const restorePcts = [];     /* 还原阶段时浮窗显示的百分比 */
let doneText = '';
let lateBefore = '', lateAfter = '', lateInjected = false;
btn.click();
const t0 = Date.now();
let finished = false;
while (Date.now() - t0 < 60000) {
  await sleep(50);
  const el = pill();
  if (!el) {
    if (percents.length && Date.now() - t0 > 1500) break;   /* 浮窗已被移除：结束 */
    continue;
  }
  const titleEl = el.querySelector('#dlPillTitle');
  if (titleEl) titles.add((titleEl.textContent || '').trim());
  const sum = (el.querySelector('#dlPillSum') || {}).textContent || '';
  const txt = (el.querySelector('#dlPillTxt') || {}).textContent || '';
  const mPct = /^(\d+)%/.exec(sum.trim());
  if (mPct) percents.push(+mPct[1]);
  const mRe = /还原包内文件 (\d+)\/(\d+)/.exec(txt);
  if (mRe) {
    restoreIdx.add(+mRe[1]);
    if (mPct) restorePcts.push(+mPct[1]);
  }
  if (/[✓✗]/.test(txt)) {
    doneText = txt; finished = true;
    /* P8 的注入必须赶在 4 秒收尾窗口内（done 还是 true 的时候），
       所以就在看到 ✓ 的这一拍插进去，别等循环结束 —— 慢机器上会错过窗口。 */
    if (!lateInjected) {
      lateInjected = true;
      lateBefore = pillTxt();
      window.dlTaskShow({ stage: 'import-files', percent: 100, kind: 'import', title: '导入整合包', text: '还原包内文件 800/800' });
      await sleep(250);
      lateAfter = pillTxt();
    }
  }
  if (finished && Date.now() - t0 > 1200) break;
}

ok(percents.length > 0, 'P2 导入期间右下角浮窗出现了（以前要么不出现、要么一出来就 100%）', '采样 ' + percents.length + ' 次');

ok(titles.has('导入整合包'), 'P3 浮窗标题是「导入整合包」而不是「下载任务」', '标题=' + JSON.stringify([...titles]));
ok(!titles.has('下载任务'), 'P3b 途中不会变回「下载任务」');

ok(restoreIdx.size >= 3, 'P4 还原包内文件阶段有逐文件进度（不是停在 100% 干等）',
  '进度点数=' + restoreIdx.size + ' 最大=' + Math.max(0, ...restoreIdx));

let back = 0;
for (let i = 1; i < percents.length; i++) if (percents[i] < percents[i - 1]) back++;
ok(back === 0, 'P5 百分比只前进不回退（三段子流程不再各自归零）',
  '回退=' + back + ' 序列=' + percents.filter((v, i, a) => i === 0 || v !== a[i - 1]).slice(0, 14).join('→'));

const maxRestorePct = restorePcts.length ? Math.max(...restorePcts) : -1;
ok(maxRestorePct < 100, 'P6 还原文件途中不会显示 100%（以前装完游戏就 100% 卡住）', '还原阶段最高=' + maxRestorePct + '%');

ok(/✓ 导入完成/.test(doneText), 'P7 结束文案是「✓ 导入完成」', doneText.slice(0, 44));

/* ---- P8 收尾之后不许被「迟到的进度事件」复活 ----
   线上就是这条把浮窗重新建出来、然后再没人结束它，于是永远关不掉。
   （注入点在采样循环里看到 ✓ 的那一拍，见 lateInjected） */
ok(lateInjected && lateAfter === lateBefore, 'P8 收尾后迟到的进度不会把浮窗内容改回去（不再被复活）',
  '前=' + lateBefore.slice(0, 28) + ' 后=' + lateAfter.slice(0, 28));

/* ---- P8b 完成之后必须真的关掉（用户报的「不会关掉」） ---- */
const t8 = Date.now();
while (Date.now() - t8 < 6000) await sleep(100);
ok(pill() === null, 'P8b 导入完成 6 秒内浮窗自己消失（不留永远关不掉的窗）', '剩余=' + pillTxt().slice(0, 40));

/* ---- P9 新任务入口清掉上一次的标题 / 类型 ----
   这就是「停止下载显示已取消导入」的根：kind='import' 漂到了下一次任务上。 */
window.dlTaskShow({ percent: 42, kind: 'import', title: '导入整合包', text: '还原包内文件 1/2' });
const staleShown = !!pill();
window.dlTaskFinish(true, '', false, '导入');
window.dlTaskBegin();
ok(staleShown && pill() === null && !dlTask.kind && !dlTask.title && dlTask.p === 0,
  'P9 新任务入口会清掉上一次浮窗的标题 / 类型 / 百分比',
  'after=' + JSON.stringify({ kind: dlTask.kind, title: dlTask.title, p: dlTask.p, shown: dlTask.shown }));

/* ---- P10 导入之后再「下载游戏 → 中途停止」：文案不许带「导入」 ---- */
const st = await window.lmc.install({ id: '1.20.2', loader: 'Vanilla' });
ok(!!st && st.started === true, 'P10 慢速版本 1.20.2 下载已启动', JSON.stringify(st));
await sleep(2500);
const midTxt = pillTxt();
ok(/下载任务/.test(midTxt), 'P10b 下载期间浮窗标题是「下载任务」', midTxt.slice(0, 34));
const c = await window.lmc.installCancel({ id: '1.20.2', loader: 'Vanilla' });
ok(!!c && c.ok === true, 'P10c 停止请求被接受', JSON.stringify(c));
await sleep(1200);
const stopTxt = pillTxt();
ok(/已取消下载|✗ 下载失败/.test(stopTxt) && !/导入/.test(stopTxt),
  'P10d 停止下载的浮窗文案说的是下载，不是「导入失败」', stopTxt.slice(0, 46));

const pass = lines.filter(l => l.startsWith('PASS')).length;
const fail = lines.filter(l => l.startsWith('FAIL')).length;
lines.forEach(l => console.log(l));
console.log('[UI-JS] ' + (fail ? 'FAIL' : 'PASS') + ' · ' + pass + '/' + (pass + fail) + ' PASS · 导入浮窗进度');
return { ok: fail === 0, lines, summary: pass + '/' + (pass + fail) };
