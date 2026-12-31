/* CSS 变量契约 · 真浏览器验证（由 qa/e2e-cssvar.js 以 LMC_SMOKE_UI_JS 方式在真实窗口里执行）
 *
 * 为什么静态扫描不够：
 *   这类 bug 的本质是「浏览器悄悄把整条声明丢掉」——CSS 规范里 var() 拿不到值时
 *   声明在 computed-value time 失效，颜色退回继承色，控制台一句报错都没有。
 *   所以必须让 Chromium 真的算一遍颜色，看它算出来是不是我们写的那一档。
 *
 * 覆盖：
 *   V1 --tx1 在深色主题下真的被解析出来（不是空串）
 *   V2 皮肤来源按钮标题 / 皮肤卡名 的计算色 == --tx1（证明声明生效，不是继承来的）
 *   V3 --tx1 与 --tx2 必须是两个不同的颜色（层次真的分开了）
 *   V4 改名输入框 / 版本对比旧版本标签 的背景不再是 transparent
 *   V5 浅色主题（body.light-bg + 浅色 --bg0/--bg1）下同样成立，且换成深色那一档
 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, x) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined ? ' [' + x + ']' : ''));

await sleep(700);

/* 把 hex 归一成 rgb()，和 getComputedStyle 的输出对齐 */
function rgbOf(v) {
  const s = String(v == null ? '' : v).trim();
  const m = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return s;
  let h = m[1];
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  return 'rgb(' + [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).join(', ') + ')';
}
/* 读「当前生效」的自定义属性值 */
const varOf = (name) => getComputedStyle(document.body).getPropertyValue(name).trim();

/* 探针：这几个类名在真实页面里可能不存在（皮肤区要联网才有内容），
   所以自己塞一份最小结构，只借样式、不借业务。 */
const probe = document.createElement('div');
probe.id = 'qa-cssvar-probe';
probe.style.cssText = 'position:absolute;left:0;top:0;width:320px;opacity:0;pointer-events:none;z-index:-1';
probe.innerHTML =
  '<div class="skin-src-btn"><b>标题</b><span>副标题</span></div>' +
  '<div class="skin-cell-lg"><div class="skin-cell-lg-n">皮肤名</div></div>' +
  '<input class="rn-input">' +
  '<div class="mrow"><div class="mrow-compare"><span class="pold">旧版</span></div></div>';
document.body.appendChild(probe);

const q = (sel) => probe.querySelector(sel);
const cs = (sel) => getComputedStyle(q(sel));

/* ---------- 深色主题 ---------- */
const tx1 = varOf('--tx1');
const tx2 = varOf('--tx2');
ok(!!tx1, 'V1 深色主题下 --tx1 被解析出来（非空）', tx1 || '(空)');
ok(!!tx2, 'V1b --tx2 也在（对照用）', tx2 || '(空)');
ok(rgbOf(tx1) !== rgbOf(tx2) && !!tx1 && !!tx2,
  'V3 --tx1 与 --tx2 是两个不同的颜色（层次真的分开了）', tx1 + ' vs ' + tx2);

const cBtn = cs('.skin-src-btn b').color;
const cName = cs('.skin-cell-lg-n').color;
ok(cBtn === rgbOf(tx1), 'V2 皮肤来源按钮标题的计算色 == --tx1（声明生效，不是继承色）',
  cBtn + ' vs ' + rgbOf(tx1));
ok(cName === rgbOf(tx1), 'V2b 皮肤卡名的计算色 == --tx1', cName + ' vs ' + rgbOf(tx1));

const bgInput = cs('.rn-input').backgroundColor;
const bgPold = cs('.pold').backgroundColor;
ok(bgInput !== 'rgba(0, 0, 0, 0)' && bgInput !== 'transparent',
  'V4 改名输入框的背景不再是 transparent', bgInput);
ok(bgPold !== 'rgba(0, 0, 0, 0)' && bgPold !== 'transparent',
  'V4b 版本对比旧版本标签的背景不再是 transparent', bgPold);

/* ---------- 浅色主题（照 renderer.js 的做法：内联浅色 --bg0/--bg1 + body.light-bg） ---------- */
const root = document.documentElement;
const savedBg0 = root.style.getPropertyValue('--bg0');
const savedBg1 = root.style.getPropertyValue('--bg1');
root.style.setProperty('--bg0', '#ffffff');
root.style.setProperty('--bg1', '#f4f6f9');
document.body.classList.add('light-bg');
await sleep(120);

const ltx1 = varOf('--tx1');
const ltx2 = varOf('--tx2');
ok(!!ltx1 && ltx1 !== tx1, 'V5 浅色主题下 --tx1 换成另一档（不是沿用深色那档）',
  ltx1 + ' (深色档 ' + tx1 + ')');
ok(rgbOf(ltx1) !== rgbOf(ltx2), 'V5b 浅色主题下 --tx1 与 --tx2 仍是两档',
  ltx1 + ' vs ' + ltx2);
const lBtn = cs('.skin-src-btn b').color;
const lName = cs('.skin-cell-lg-n').color;
ok(lBtn === rgbOf(ltx1), 'V5c 浅色主题下按钮标题计算色 == 浅色档 --tx1',
  lBtn + ' vs ' + rgbOf(ltx1));
ok(lName === rgbOf(ltx1), 'V5d 浅色主题下皮肤卡名计算色 == 浅色档 --tx1',
  lName + ' vs ' + rgbOf(ltx1));

/* 浅色底上的文字不能是浅色（不然白底白字） */
const lLum = (c) => {
  const m = String(c).match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (!m) return 999;
  return 0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3];
};
ok(lLum(lBtn) < 140, 'V5e 浅色主题下标题是深色字（不是白底白字）', lBtn);

/* 还原 */
root.style.setProperty('--bg0', savedBg0);
root.style.setProperty('--bg1', savedBg1);
document.body.classList.remove('light-bg');
probe.remove();

return { ok: !lines.some(l => l.startsWith('FAIL')), summary: 'CSS 变量契约 · 真浏览器验证 ' + lines.length + '/' + lines.length, lines };
