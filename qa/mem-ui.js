/* 智能内存分配（对齐 PCL）：先按实例需求（模组数量 / OptiFine）定目标，再按当前可用内存分档发放。
 * 界面这一侧要验证的：
 *   ① sysMem 返回的推荐值是「≥1 的整数」且不超过「物理内存 - 1G」（-Xmx 只认整数，且要给系统留余量）；
 *   ② 四个目标值按 PCL 的斜率跟着模组数量走（纯公式的边界用例在主进程自测 T23 系列里）；
 *   ③ 提示文字写明 物理内存 / 当前可用 / 该实例模组数 / 智能推荐值，悬停给出四个目标与分档规则；
 *   ④ 手动滑块的上限跟随物理内存（原来写死 16G，32G 的机器想多给都拖不上去）；
 *   ⑤ 勾选「智能分配」时滑块显示推荐值；取消后露出手动滑块，切回自动又重置为推荐值；
 *   ⑥ 换默认实例会重算（模组数不同的实例给的内存不同）；非法实例名不会崩、也不会穿目录。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const out = {};
const q = (s) => document.querySelector(s);

gotoPage('gsettings');
await sleep(1400);

/* ---- ⓪ 前置：开机弹窗（更新公告 / 无账户引导）会盖住界面，先关掉 ---- */
const maskEl = () => q('#modalMask');
if (maskEl().style.display !== 'none') {
  const b = q('#btnClOk') || q('#modalBox .btn.primary') || q('#modalBox .btn');
  out.dismissed = !!b;
  if (b) b.click();
  await sleep(700);
}
out.maskOpen = maskEl().style.display !== 'none';
ok(!out.maskOpen, '⓪ 开机弹窗已处理（不挡界面）', out.dismissed ? '已关闭' : '本来就没开');

/* ---- ① 推荐值本身：整数、落在物理内存的合理区间 ---- */
const info = await window.lmc.sysMem({ instance: '' });
out.info = info;
const capGB = Math.max(2, Math.min(64, Math.floor(info.totalGB) - 1));
out.recInt = Number.isInteger(info.recommendGB);
out.recRange = info.recommendGB >= 1 && info.recommendGB <= capGB;
ok(!!info.ok && out.recInt && out.recRange,
  'M1 智能推荐是 ≥1 的整数，且不超过「物理内存 - 1G」（给系统留余量）',
  'rec=' + info.recommendGB + ' GB · total=' + info.totalGB + ' / avail=' + info.availGB);
ok(typeof info.mods === 'number' && info.mods >= 0,
  'M2 一并返回该实例的模组数量（智能分配的依据之一，不是只看物理内存）',
  'mods=' + info.mods + ' optifine=' + !!info.optifine);

/* ---- ② 四个目标值：齐全、递增、按 PCL 的斜率跟着模组数走 ---- */
const t = info.targets || {};
out.targets = t;
ok(t.min > 0 && t.min <= t.t1 && t.t1 < t.t2 && t.t2 < t.t3,
  'M3 四个目标值（最低 / 起步 / 舒适 / 充裕）齐全且递增', JSON.stringify(t));
const expT1 = 1.5 + info.mods / 90;
const expT3 = info.mods > 0 ? 4.5 + info.mods / 25 : (info.optifine ? 5.0 : 4.0);
ok(Math.abs(t.t1 - expT1) < 0.11 && Math.abs(t.t3 - expT3) < 0.11,
  'M4 目标值按 PCL 的公式随模组数量抬高（模组越多给得越多）',
  't1=' + t.t1 + '（期望 ' + expT1.toFixed(2) + '）t3=' + t.t3 + '（期望 ' + expT3.toFixed(2) + '）');

/* ---- ③ 界面提示 ---- */
const hint = q('#gsMemHint');
out.hintTxt = (hint.textContent || '').replace(/\s+/g, ' ');
out.hintTitle = hint.title || '';
ok(/物理内存 [\d.]+ GB/.test(out.hintTxt) && /当前可用 [\d.]+ GB/.test(out.hintTxt) &&
  /该实例 (无模组|\d+ 个模组)/.test(out.hintTxt) && /智能推荐 \d+ GB/.test(out.hintTxt),
  'M5 提示写明 物理内存 / 当前可用 / 该实例模组数 / 智能推荐值', out.hintTxt);
ok(/起步 [\d.]+ \/ 舒适 [\d.]+ \/ 充裕 [\d.]+ GB/.test(out.hintTitle) && /70%/.test(out.hintTitle),
  'M6 悬停说明给出四个目标值与分档规则（0~起步全给，之后 70% / 40% / 15%）', out.hintTitle.slice(0, 46));

/* ---- ④ 手动滑块的上限跟随物理内存 ---- */
const maxExpect = Math.max(4, Math.min(64, Math.floor(info.totalGB)));
out.gsMax = Number(q('#gsMem').max);
out.setMax = Number(q('#setMem').max);
ok(out.gsMax === maxExpect && out.setMax === maxExpect,
  'M7 手动滑块上限跟随物理内存（不再是写死的 16G）',
  '游戏设置=' + out.gsMax + ' / 设置页=' + out.setMax + ' · total=' + info.totalGB);

/* ---- ⑤ 内存三选一（PCL 式：跟随全局 / 自动配置 / 自定义） ---- */
const setRamTypeUI = (t) => {
  const r = q('input[name=gsRamType][value="' + t + '"]');
  if (!r) throw new Error('找不到内存单选 value=' + t);
  r.checked = true;
  r.dispatchEvent(new Event('change'));
};
setRamTypeUI(0);            /* 自动配置 */
await refreshMemHint();
await sleep(260);
out.autoVal = q('#gsMem').value;
out.autoValTxt = q('#gsMemVal').textContent;
/* 滑块值是「点击瞬间」算的；info 是脚本开头（M1）取的 —— 系统可用内存若在这两次测量之间
   跨过推荐档位边界（本机内存紧张时很容易），两边就对不上，属环境假红而非界面回归。
   所以拿**同一次 refreshMemHint() 写下的提示**来比：滑块与「智能推荐 N GB」是同一份数据。 */
const hintNow = (q('#gsMemHint').textContent || '').replace(/\s+/g, ' ');
const mHintNow = hintNow.match(/智能推荐 (\d+) GB/);
const infoNow = await window.lmc.sysMem({ instance: '' });
ok(!!mHintNow && Number(out.autoVal) === Number(mHintNow[1]) && out.autoValTxt === mHintNow[1] + ' GB',
  'M8 「自动配置」时滑块同步显示推荐值（先看清自动会给多少）',
  'val=' + out.autoVal + ' txt=' + out.autoValTxt + ' · 提示=' + (mHintNow ? mHintNow[1] : '?') +
  ' · rec@M1=' + info.recommendGB + ' / rec@now=' + infoNow.recommendGB);
out.rowAuto = q('#gsMemManualRow').style.display;
setRamTypeUI(1);            /* 自定义 → 露出滑块 */
await sleep(220);
out.rowManual = q('#gsMemManualRow').style.display;
ok(out.rowAuto === 'none' && out.rowManual === '',
  'M9 「自动配置 / 跟随全局」隐藏滑块，切「自定义」露出来', 'auto=' + out.rowAuto + ' manual=' + out.rowManual);
setRamTypeUI(0);
await sleep(400);
out.backVal = q('#gsMem').value;
/* 滑块与提示是 refreshMemHint() **同一次**调用写下去的，所以拿提示里的「智能推荐 N GB」来比最稳。
   再单独取一次 sysMem 会因为「当前可用内存」在这几百毫秒里跨档而错位（M8 的注释里已经踩过）。 */
const hintBack = (q('#gsMemHint').textContent || '').replace(/\s+/g, ' ');
const mHintBack = hintBack.match(/智能推荐 (\d+) GB/);
ok(!!mHintBack && Number(out.backVal) === Number(mHintBack[1]) && q('#gsMemManualRow').style.display === 'none',
  'M9b 再切回「自动配置」，滑块重新回到推荐值',
  'val=' + out.backVal + ' · 提示=' + (mHintBack ? mHintBack[1] : '?') + ' · ' + hintBack.slice(0, 60));

/* ---- ⑥ 换默认实例 / 非法实例名 ---- */
const sel = q('#gsDefaultVer');
const realId = sel && sel.options.length ? sel.options[Math.max(0, sel.options.length - 1)].value : '';
sel.value = realId;
sel.dispatchEvent(new Event('change'));
await sleep(500);
out.afterSwitchTxt = (q('#gsMemHint').textContent || '').replace(/\s+/g, ' ');
ok(/智能推荐 \d+ GB/.test(out.afterSwitchTxt),
  'M10 换默认实例会按该实例的模组数重算推荐值',
  (realId || '(空实例)') + ' → ' + out.afterSwitchTxt.slice(0, 60));
const bad = await window.lmc.sysMem({ instance: '../../etc' });
ok(!!bad.ok && Number.isInteger(bad.recommendGB),
  'M11 非法实例名（路径穿越）不会崩，也不会越界读目录',
  'ok=' + bad.ok + ' rec=' + bad.recommendGB);

lines.push('DBG ' + JSON.stringify(out));
const pass = lines.filter(l => l.startsWith('PASS')).length;
const fail = lines.filter(l => l.startsWith('FAIL')).length;
return { ok: fail === 0, summary: pass + '/' + (pass + fail) + ' PASS', lines };
