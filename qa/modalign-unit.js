'use strict';
/* 模组清单对齐纯逻辑单测（离线）：node qa/modalign-unit.js
 * 守的是「差异算得对」：少一个模组和版本不同必须分开说 ——
 * 前者要去下载，后者只要换文件；混在一起用户就不知道该干嘛了。 */
const M = require('../src/modalign-core');
const ok = (c, m, extra) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m + (extra !== undefined ? ' [' + extra + ']' : ''));
  if (!c) process.exitCode = 1;
};

const sha = (s) => require('crypto').createHash('sha1').update(s).digest('hex');

/* ---------- M1~M4 清单生成 ---------- */
const mine = [
  { name: 'sodium-fabric-0.6.9.jar', size: 1234, sha1: sha('sodium') },
  { name: 'notes.txt', size: 10, sha1: sha('notes') },          /* 非模组，必须被过滤 */
  { name: 'JEI-1.20.1.jar', size: 999, sha1: sha('jei') }
];
const txt = M.buildManifest(mine);
const lines = txt.split('\n');
ok(lines[0] === 'XLC-MODS/1', 'M1 清单带版本头', lines[0]);
ok(lines.length === 3 && /^[0-9a-f]{12} 999 JEI-1\.20\.1\.jar$/.test(lines[1]), 'M2 按名字排序 + 12 位 sha1 + 体积 + 文件名', lines[1]);
ok(!/notes\.txt/.test(txt), 'M3 非模组文件不进清单');
ok(M.isModFile('a.JAR') && M.isModFile('b.zip') && M.isModFile('c.litemod') && !M.isModFile('d.txt'), 'M4 模组后缀识别（大小写不敏感）');

/* ---------- M5~M9 清单解析 ---------- */
const p = M.parseManifest(txt);
ok(p.ok && p.mods.length === 2 && p.mods[0].name === 'JEI-1.20.1.jar' && p.mods[0].sha1.length === 12, 'M5 自己生成的清单能读回来', p.mods.length + ' 项');
ok(M.parseManifest('XLC-MODS/1\nfoo.jar\nbar-1.0.zip').mods.length === 2, 'M6 只有文件名的清单也能读（宽松）');
ok(M.parseManifest(sha('x') + ' 42 weird-name.jar').mods[0].sha1 === sha('x'), 'M7 40 位完整 sha1 也认');
ok(M.parseManifest('# 注释\n\nXLC-MODS/1\nA.jar').mods.length === 1, 'M8 注释 / 空行 / 头都被跳过');
ok(M.parseManifest('') .ok === false && M.parseManifest('随便写点东西').ok === false, 'M9 空清单 / 没有模组 → 明确报错', M.parseManifest('随便写点东西').error);

/* ---------- M10~M14 差异 ---------- */
const theirs = [
  { name: 'sodium-fabric-0.6.9.jar', size: 1234, sha1: sha('sodium') },
  { name: 'lithium-fabric-0.12.jar', size: 800, sha1: sha('lithium') },
  { name: 'JEI-1.20.1.jar', size: 1000, sha1: sha('jei-new') }
];
const d = M.diffManifests(txt, M.buildManifest(theirs));
ok(d.ok && d.same === 1, 'M10 完全相同的算 same', d.same);
ok(d.missing.length === 1 && d.missing[0].name === 'lithium-fabric-0.12.jar', 'M11 对方有我没有 → missing（要去下载）', d.missing.map(x => x.name).join(','));
ok(d.extra.length === 0, 'M12 我没有多出来的');
ok(d.differ.length === 1 && d.differ[0].name === 'JEI-1.20.1.jar', 'M13 同名但 sha 不同 → differ（要换文件）', d.differ.map(x => x.name).join(','));

const bare = M.diffManifests('A.jar\nB.jar', 'B.jar\nC.jar');
ok(bare.ok && bare.missing.length === 1 && bare.extra.length === 1 && bare.differ.length === 0, 'M14 没有哈希的清单只判有无，不误报版本不同');

/* ---------- M15~M17 汇总与容错 ---------- */
ok(M.diffSummary(d) === '少 1 个 · 版本不同 1 个', 'M15 结论文案', M.diffSummary(d));
ok(M.diffSummary(M.diffManifests(txt, txt)) === '完全一致（2 个模组）', 'M16 一致时的文案', M.diffSummary(M.diffManifests(txt, txt)));
const bad = M.diffManifests('', '');
ok(bad.ok === false && /你的清单/.test(bad.error || '') && M.diffSummary(bad) === bad.error, 'M17 空清单 → 明确的错误文案', bad.error);

/* ---------- M18 大小写 / 空格容错 ---------- */
const fuzzy = M.diffManifests('XLC-MODS/1\nabc123 10  Sodium.JAR', 'sodium.jar');
ok(fuzzy.ok && fuzzy.differ.length === 0 && fuzzy.same === 1, 'M18 文件名比对不分大小写、忽略首尾空格');
