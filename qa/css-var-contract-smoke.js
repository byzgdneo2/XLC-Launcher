'use strict';
/* CSS 变量契约守卫（离线，纯 node）：node qa/css-var-contract-smoke.js
 *
 * 守的是什么：
 *   CSS 里 `var(--x)` 引用的变量如果「没定义 / 自身没写 fallback / 也不是 JS 注入」，
 *   整条声明会在 computed-value time 失效 —— 背景退回 transparent、文字退回继承色，
 *   控制台不报错、代码里也看不出来，肉眼只觉得"这块颜色怪怪的"。
 *
 *   审计报告 2026-12-14 的 T1 就是这个：--tx1 从没定义过，
 *   皮肤来源按钮的标题（.skin-src-btn b）和皮肤卡名（.skin-cell-lg-n）一起静默退化。
 *   同一天还顺手挖出 --bg2 的两处裸引用（.rn-input / .mrow-compare .pold）——
 *   报告把 --bg2 判成"有 fallback ✓"是错的，4 处引用里只有 2 处带 fallback。
 *
 * 四道关：
 *   C1 每处 var() 引用都要有出處：CSS 定义（全局或同规则）/ 自身 fallback /
 *      JS setProperty 注入 / 元素行内 style 声明 —— 四者皆无 = FAIL
 *   C2 文字层次四级 --tx / --tx1 / --tx2 / --tx3 在 :root 和 body.light-bg 两处都得有
 *      （加主题覆盖时漏掉某一级，就会重演 T1）
 *   C3 两套主题的亮度顺序要对：深色主题 tx→tx1→tx2→tx3 递减，浅色主题反向递增
 *   C4 --tx1 与所在面板底色的对比度 ≥ 4.5:1（WCAG AA 正文）
 *
 * 已知盲区（不算漏）：变量在 A 选择器定义、只在 B 选择器使用，且 B 不是 A 的后代 ——
 * 本守卫按"全局定义 + 同规则定义"判定，这种跨作用域的错配需要人读 CSS 才看得出来。 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const ok = (c, m, extra) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m + (extra !== undefined ? ' [' + extra + ']' : ''));
  if (!c) process.exitCode = 1;
};
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/* ---------- CSS 解析：按规则块切开 ---------- */
function parseBlocks(css, prefix) {
  const out = [];
  let buf = '', i = 0;
  while (i < css.length) {
    const ch = css[i];
    if (ch === '{') {
      const sel = (prefix ? prefix + ' ' : '') + buf.trim();
      let depth = 1, j = i + 1;
      while (j < css.length && depth > 0) {
        if (css[j] === '{') depth++;
        else if (css[j] === '}') depth--;
        j++;
      }
      const body = css.slice(i + 1, j - 1);
      out.push({ sel, body, at: sel.startsWith('@') });
      if (sel.startsWith('@')) out.push(...parseBlocks(body, sel));   /* @media 内部再拆一层 */
      buf = ''; i = j; continue;
    }
    if (ch === '}') { buf = ''; i++; continue; }
    buf += ch; i++;
  }
  return out;
}
const declVars = (body) => {
  const s = new Set();
  for (const m of body.matchAll(/(--[a-zA-Z][\w-]*)\s*:/g)) s.add(m[1]);
  return s;
};

const CSS_FILES = ['src/styles.css', 'src/boot.css'];
const cssRaw = CSS_FILES.map(read).join('\n');
const css = stripComments(cssRaw);
const blocks = parseBlocks(css, '');

/* 全局定义（:root / body / html 这类「一直生效」的继承型作用域） */
const GLOBAL_SEL = /^(?::root|html|body)$/;
const baseVars = new Set();     /* 一直生效的定义 */
const lightVars = new Set();    /* 只在 body.light-bg 下生效的定义 */
const rootVars = new Set();
for (const b of blocks) {
  if (b.at) continue;
  const vs = declVars(b.body);
  const isLight = b.sel.includes('light-bg');
  if (GLOBAL_SEL.test(b.sel.trim())) { for (const v of vs) { baseVars.add(v); rootVars.add(v); } }
  if (isLight) { for (const v of vs) { lightVars.add(v); rootVars.add(v); } }
}
/* 任何规则里定义过的变量（含局部定义，用于 C1 的"同规则可见"判定） */
const anyVars = new Set();
const baseAny = new Set();       /* 在「非浅色专属」的规则里定义过 */
for (const b of blocks) {
  if (b.at) continue;
  const light = b.sel.includes('light-bg');
  for (const v of declVars(b.body)) {
    anyVars.add(v);
    if (!light) baseAny.add(v);
  }
}

/* ---------- JS / 行内注入的变量 ---------- */
const jsFiles = ['main.js', 'preload.js', 'plugin-preload.js'];
try { for (const f of fs.readdirSync(path.join(ROOT, 'src'))) if (f.endsWith('.js')) jsFiles.push('src/' + f); } catch (_) {}
const injected = new Set();
for (const f of jsFiles) {
  let t = ''; try { t = read(f); } catch (_) { continue; }
  for (const m of t.matchAll(/setProperty\(\s*['"](--[\w-]+)['"]/g)) injected.add(m[1]);
}
const htmlFiles = ['src/index.html'];
try { for (const f of fs.readdirSync(path.join(ROOT, 'src'))) if (f.endsWith('.html')) htmlFiles.push('src/' + f); } catch (_) {}
for (const f of htmlFiles) {
  let t = ''; try { t = read(f); } catch (_) { continue; }
  for (const m of t.matchAll(/style\s*=\s*"[^"]*?(--[\w-]+)\s*:/g)) injected.add(m[1]);
}

/* ---------- C1：每处 var() 引用都要有出處 ---------- */
/* 关键区分：只在 body.light-bg 里定义的变量，对深色主题是不存在的 ——
   这种「只补了浅色那一半」的漏配正是 T1 的形状（--tx1 只在 light-bg 里定义过一次）。 */
const bad = [];
let usedCount = 0;
for (const b of blocks) {
  if (b.at) continue;
  const own = declVars(b.body);
  const lightScope = b.sel.includes('light-bg');
  for (const m of b.body.matchAll(/var\(\s*(--[a-zA-Z][\w-]*)\s*([,)])/g)) {
    const v = m[1];
    const hasFallback = m[2] === ',';
    usedCount++;
    if (hasFallback) continue;                       /* 自身带 fallback —— 永远合法 */
    if (own.has(v)) continue;                        /* 同规则内定义 —— 合法 */
    if (baseVars.has(v)) continue;                   /* :root/html/body 定义，两套主题都在 */
    if (lightScope && lightVars.has(v)) continue;     /* 本来就在浅色作用域里 —— 合法 */
    if (baseAny.has(v)) continue;                    /* 别的非浅色专属规则定义过（作用域错配由人读 CSS 复核） */
    if (injected.has(v)) continue;                   /* JS setProperty / 行内 style 注入 */
    bad.push(v + ' @' + b.sel);
  }
}
ok(bad.length === 0, 'C1 每处 var() 引用都有出處（CSS 定义 / fallback / JS 注入 / 行内 style）',
  bad.length ? bad.slice(0, 10).join(' | ') : usedCount + ' 处引用全部有出處');

/* ---------- C2：文字层次四级两套主题都要定义 ---------- */
const LEVELS = ['--tx', '--tx1', '--tx2', '--tx3'];
const missRoot = LEVELS.filter(v => !rootVars.has(v));
const missLight = LEVELS.filter(v => !lightVars.has(v));
ok(missRoot.length === 0, 'C2a :root 定义了文字层次四级 --tx/--tx1/--tx2/--tx3', missRoot.join(',') || '齐全');
ok(missLight.length === 0, 'C2b body.light-bg 也定义了同一组四级（加主题覆盖时别漏）', missLight.join(',') || '齐全');

/* ---------- 颜色工具 ---------- */
function hex2rgb(h) {
  h = String(h).trim().replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function lum(hex) {
  const [r, g, b] = hex2rgb(hex).map(v => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const la = lum(a), lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
const pickVar = (scopeVars, name) => {
  for (const b of blocks) {
    if (b.at) continue;
    const want = scopeVars === 'root' ? GLOBAL_SEL.test(b.sel.trim())
      : b.sel.includes('light-bg');
    if (!want) continue;
    const m = b.body.match(new RegExp(name + '\\s*:\\s*(#[0-9a-fA-F]{3,8})'));
    if (m) return m[1];
  }
  return null;
};

/* ---------- C3：两套主题的亮度顺序 ---------- */
const darkOrder = LEVELS.map(v => pickVar('root', v));
const lightOrder = LEVELS.map(v => pickVar('light', v));
ok(darkOrder.every(Boolean) && lightOrder.every(Boolean), 'C3a 四级都能解析出具体色值',
  'dark=' + darkOrder.join(',') + ' light=' + lightOrder.join(','));
const darkLum = darkOrder.map(lum), lightLum = lightOrder.map(lum);
const darkOK = darkLum.every((v, i) => i === 0 || v < darkLum[i - 1]);
const lightOK = lightLum.every((v, i) => i === 0 || v > lightLum[i - 1]);
ok(darkOK, 'C3b 深色主题层次递减（--tx 最亮 → --tx3 最弱）', darkOrder.join(' '));
ok(lightOK, 'C3c 浅色主题层次递增（--tx 最深 → --tx3 最弱，浅底要深字）', lightOrder.join(' '));

/* ---------- C4：--tx1 与所在面板底色的对比度 ---------- */
/* 深色主题：皮肤来源按钮 / 皮肤卡底色是 --bg1（浅色主题下也是浅色，见 renderer.js 的 shade(+0.14)）。 */
const bg1Dark = pickVar('root', '--bg1');
const cDark = bg1Dark ? contrast(darkOrder[1], bg1Dark) : 0;
ok(cDark >= 4.5, 'C4a 深色主题 --tx1 与 --bg1 面板对比度 ≥ 4.5:1',
  bg1Dark ? darkOrder[1] + ' on ' + bg1Dark + ' = ' + cDark.toFixed(2) + ':1' : '取不到 --bg1');
/* 浅色主题：--bg0/--bg1 由用户选的浅背景色内联生成，最坏情况按纯白算 */
const cLight = contrast(lightOrder[1], '#ffffff');
ok(cLight >= 4.5, 'C4b 浅色主题 --tx1 与最坏情况底色（纯白）对比度 ≥ 4.5:1',
  lightOrder[1] + ' on #ffffff = ' + cLight.toFixed(2) + ':1');

/* ---------- C5：T1 回归本体 —— 那两处不许再出现悬空变量 ---------- */
const t1 = [
  { sel: '.skin-src-btn b', v: '--tx1' },
  { sel: '.skin-cell-lg-n', v: '--tx1' },
  { sel: '.rn-input', v: '--bg2' },
  { sel: '.mrow-compare .pold', v: '--bg2' }
];
const t1bad = [];
for (const t of t1) {
  const blk = blocks.find(b => !b.at && b.sel.trim() === t.sel);
  if (!blk) { t1bad.push(t.sel + '(规则没找到)'); continue; }
  for (const m of blk.body.matchAll(/var\(\s*(--[\w-]+)\s*([,)])/g)) {
    const v = m[1];
    if (v !== t.v) continue;
    if (m[2] === ',') continue;                      /* 自身带 fallback —— 合法 */
    if (baseVars.has(v) || injected.has(v)) continue; /* 有全局定义 / 运行时注入 —— 合法 */
    t1bad.push(t.sel + ' → ' + v + ' 悬空');
  }
}
ok(t1bad.length === 0, 'C5 T1 回归本体：两处 --tx1 + 两处 --bg2 都不再悬空', t1bad.join(' | ') || '全部有定义');

console.log(process.exitCode ? '==== 有 FAIL ====' : '==== 全部 PASS ====');
