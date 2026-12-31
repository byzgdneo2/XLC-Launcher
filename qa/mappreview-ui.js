/* 存档区块预览：形状 / 裁剪 断言（以 LMC_SMOKE_UI_JS 方式在真实窗口里跑；主进程会用
 * `(async () => { <本文件> })()` 包一层，所以这里**不要**再套 IIFE，直接写顶层代码 + return）
 *
 * 要证明的三件事：
 *   M1/M2  探索范围是长条时，预览**不能**被强行画成正方形（旧实现固定 32×32 窗口）
 *   M3     边缘有「只剩表头、数据解不出来」的区块时，图要裁到真实数据范围（trimmed）
 *   M4     规规矩矩的小世界仍按原样 32×32 出图（不要为了修长条把老行为改坏）
 *   M5     png 实际像素尺寸与返回的 w/h 一致
 *   M6     裁剪后左上角不再是「未加载」底色（也就是真的没有黑边了）
 */
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const IMG_BG = [18, 20, 26];   /* 主进程里未加载列的底色 #12141a */

const r = await window.lmc.savesList();
const byName = {};
(r.saves || []).forEach(s => { byName[s.name] = s; });
const need = ['长条世界', '超长条世界', '边缘破损世界', '小方块世界'];
const missing = need.filter(n => !byName[n]);
if (missing.length) {
  lines.push('FAIL M0 夹具缺失: ' + missing.join(',') + '（实际: ' + Object.keys(byName).join(',') + '）');
  const p0 = lines.filter(l => l.startsWith('PASS')).length;
  const f0 = lines.filter(l => l.startsWith('FAIL')).length;
  return { ok: false, summary: p0 + '/' + (p0 + f0) + ' PASS', lines };
}
ok(true, 'M0 四个夹具存档都扫到了');

const pv = async (name) => window.lmc.savesPreview({ path: byName[name].path });

/* 把 png 画到 canvas 上取真实像素尺寸 / 指定点颜色 */
async function pixels(dataUrl) {
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = dataUrl; });
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const ctx = cv.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const at = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data).slice(0, 3);
  return { w: img.width, h: img.height, at };
}

/* ---- M1 长条（1 区块宽 × 40 区块高） ---- */
{
  const p = await pv('长条世界');
  ok(p.ok, 'M1 长条世界预览成功', p.error || '');
  if (p.ok) {
    ok(p.w === 16 && p.h === 640, 'M1b 长条世界按真实比例出图（16×640，不是 512×512 方图）', p.w + '×' + p.h);
    const px = await pixels(p.png);
    ok(px.w === p.w && px.h === p.h, 'M5 png 像素尺寸与返回的 w/h 一致', px.w + '×' + px.h);
  }
}

/* ---- M2 超长条（60×3 区块，超出单边上限 → 必须按比例缩窗口） ---- */
{
  const p = await pv('超长条世界');
  ok(p.ok, 'M2 超长条世界预览成功', p.error || '');
  if (p.ok) {
    ok(!!p.window && p.window.w > p.window.h * 10,
      'M2b 窗口按包围盒长宽比缩放（横向窗口，不是正方形）',
      JSON.stringify(p.window));
    ok(p.h < p.w / 5, 'M2c 出图明显是横的（h < w/5）', p.w + '×' + p.h);
    ok(p.window.w <= 48 && p.window.h <= 48, 'M2d 单边不超过 48 区块上限', JSON.stringify(p.window));
  }
}

/* ---- M3 边缘破损（左列只剩表头） → 裁掉 ---- */
{
  const p = await pv('边缘破损世界');
  ok(p.ok, 'M3 边缘破损世界预览成功', p.error || '');
  if (p.ok) {
    ok(p.trimmed === true, 'M3b 边缘空白被紧裁剪（trimmed=true）', 'trimmed=' + p.trimmed);
    ok(p.w === 48, 'M3c 裁掉左侧 1 个区块列（64 → 48 px）', p.w + '×' + p.h);
    const px = await pixels(p.png);
    const corner = px.at(0, 0);
    ok(corner.join(',') !== IMG_BG.join(','), 'M6 裁剪后左上角不再是未加载底色（没有黑边）', corner.join(','));
  }
}

/* ---- M4 小世界回归（2×2 区块） ---- */
{
  const p = await pv('小方块世界');
  ok(p.ok && p.w === 32 && p.h === 32, 'M4 规整小世界仍是 32×32（老行为没被改坏）',
    p.ok ? p.w + '×' + p.h : p.error);
  ok(p.ok && p.trimmed !== true, 'M4b 小世界本来就没有空白边，不该标成已裁剪', 'trimmed=' + p.trimmed);
}

await sleep(10);
const pass = lines.filter(l => l.startsWith('PASS')).length;
const fail = lines.filter(l => l.startsWith('FAIL')).length;
return { ok: fail === 0, summary: pass + '/' + (pass + fail) + ' PASS', lines };
