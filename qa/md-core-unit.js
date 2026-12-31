'use strict';
/* MOD 详情描述的 Markdown → HTML 纯函数单测（离线）：node qa/md-core-unit.js
 * 起因：Modrinth 项目描述（body）是 Markdown，以前只做危险标签过滤就塞进 .md-html，
 * 于是详情弹窗里满屏 ![img1](https://cdn.modrinth.com/...) / **粗体** / 空链接 [] 原样显示。
 * 这里的断言用的就是用户截图里的真实文本形态。 */
const M = require('../src/md-core');
const ok = (c, m, extra) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m + (extra !== undefined ? ' [' + String(extra).slice(0, 160) + ']' : ''));
  if (!c) process.exitCode = 1;
};

/* ---------- 1. 图片（截图里的元凶） ---------- */
const S1 = 'Special thanks to Law4x !![img1](https://cdn.modrinth.com/data/cached_images/a7c51107ad1a65643d42b607eb9.png)';
const H1 = M.mdToHtml(S1);
ok(/<img src="https:\/\/cdn\.modrinth\.com\/data\/cached_images\/a7c51107ad1a65643d42b607eb9\.png" alt="img1"/.test(H1),
  'K1 Markdown 图片转成真 <img>（详情页不再显示 ![img1](...) 源码）', H1);
ok(!/!\[/.test(H1) && !/\]\(https?:/.test(H1), 'K2 结果里不残留 ![](...) / [](... 语法', H1);
ok(/<img src="[^"]+" alt="" loading="lazy">/.test(M.mdToHtml('![](https://cdn.modrinth.com/x.png)')),
  'K3 空 alt 的图片同样渲染');
ok(M.mdToHtml('前一行文字\n![img2](https://cdn.modrinth.com/y.png)')
  .indexOf('<p>前一行文字<br><img src="https://cdn.modrinth.com/y.png"') === 0,
  'K4 图片与文字在同一段里（换行用 <br> 连接，不拆散）');

/* ---------- 2. 链接 ---------- */
const H2 = M.mdToHtml('### 中文说明\n见 [官方 Wiki](https://example.com/wiki) 与 [](https://example.com/empty)');
ok(/<h3>中文说明<\/h3>/.test(H2), 'K5 标题转成 <h3>', H2);
ok(/<a href="https:\/\/example\.com\/wiki" target="_blank" rel="noreferrer">官方 Wiki<\/a>/.test(H2),
  'K6 普通链接转 <a> 且带 target/rel');
ok(/<a href="https:\/\/example\.com\/empty"[^>]*>https:\/\/example\.com\/empty<\/a>/.test(H2),
  'K7 文字为空的链接显示 URL（截图里那种空 [] 不再留空方块）', H2);
ok(!/<a /.test(M.mdToHtml('[点我](javascript:alert(1))')), 'K8 javascript: 链接不生成 <a>（原文保留，交上层清洗）',
  M.mdToHtml('[点我](javascript:alert(1))'));

/* ---------- 3. 行内强调 / 代码 ---------- */
const H3 = M.mdInline('**加粗** 与 *斜体* 与 ~~删除~~ 以及 `a*b*c` 代码');
ok(/<b>加粗<\/b>/.test(H3), 'K9 粗体', H3);
ok(/<i>斜体<\/i>/.test(H3), 'K10 斜体');
ok(/<del>删除<\/del>/.test(H3), 'K11 删除线');
ok(/<code>a\*b\*c<\/code>/.test(H3) && !/<i>b<\/i>/.test(H3), 'K12 行内代码里的 * 不被当成斜体', H3);

/* ---------- 4. 块级：列表 / 代码块 / 表格 / 引用 ---------- */
const H4 = M.mdToHtml('- 支持 Fabric\n- 支持 Forge\n\n1. 第一步\n2. 第二步');
ok(/<ul>\s*<li>支持 Fabric<\/li>\s*<li>支持 Forge<\/li>\s*<\/ul>/.test(H4), 'K13 无序列表', H4);
ok(/<ol>\s*<li>第一步<\/li>\s*<li>第二步<\/li>\s*<\/ol>/.test(H4), 'K14 有序列表');
const H5 = M.mdToHtml('```json\n{"a": "![not-img](x)"}\n```');
ok(/<pre><code>\{"a": "!\[not-img\]\(x\)"\}<\/code><\/pre>/.test(H5), 'K15 代码块内容原样保留（不做行内替换）', H5);
const H6 = M.mdToHtml('| 版本 | 支持 |\n|---|---|\n| 1.21 | ✓ |\n| 1.20 | ✓ |');
ok(/<table class="md-table"><thead><tr><th>版本<\/th><th>支持<\/th><\/tr><\/thead>/.test(H6), 'K16 表格渲染', H6);
ok(/<tbody><tr><td>1\.21<\/td><td>✓<\/td><\/tr>/.test(H6), 'K17 表格数据行');
ok(/<blockquote>引用一句<\/blockquote>/.test(M.mdToHtml('> 引用一句')), 'K18 引用块');
ok(/<hr>/.test(M.mdToHtml('---')), 'K19 分割线');

/* ---------- 5. 边界 ---------- */
ok(M.mdToHtml('') === '' && M.mdToHtml(null) === '', 'K20 空输入返回空串');
ok(M.mdToHtml('纯文本一行') === '<p>纯文本一行</p>', 'K21 纯文本包成段落', M.mdToHtml('纯文本一行'));
ok(/<p>a<br>b<\/p>/.test(M.mdToHtml('a\nb')), 'K22 段内换行转 <br>');
ok(M.mdToHtml('<div align="center"><img src="https://x/y.png"></div>').indexOf('<div align="center">') === 0,
  'K23 原有合法 HTML 原样直通（详情里常用 <div align> / <img>）');
/* K25 作者把 <img> 拆成多行写：
     <img / width="100%" / src="…" / alt="features" / />
   以前只把第一行当 HTML 直通、其余行当正文转义 → 详情里满屏 width=/src= 源码 */
const H8 = M.mdToHtml('<img\nwidth="100%"\nsrc="https://cdn.modrinth.com/data/cached_images/x.png"\nalt="features"\n/>\n正文一段');
ok(H8.indexOf('<p>width=') < 0 && H8.indexOf('<p>src=') < 0,
  'K25 多行 <img> 不再退化成正文源码', H8);
ok(H8.indexOf('<img width="100%"') === 0 && H8.indexOf('alt="features" />') > 0 && H8.indexOf('正文一段') > 0,
  'K25b 多行 <img> 合并成完整标签', H8);
const H7 = M.mdToHtml('**未闭合 与 ![坏图](');
ok(H7.indexOf('未闭合') >= 0 && /坏图/.test(H7), 'K24 未闭合语法不崩、内容不丢', H7);
