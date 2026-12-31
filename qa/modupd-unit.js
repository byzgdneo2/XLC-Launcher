'use strict';
/* MOD 更新纯逻辑单测（离线，不联网）：node qa/modupd-unit.js
 * muMurmur2 的期望值来自独立写的 Python 参照实现（同一条 CF 口径公式，见 qa 注释与 src/modupd-core.js），
 * 两边对不上就说明转译错了 —— 指纹错一个字节都匹配不到 CF 的 mod，必须死守。 */
const C = require('../src/modupd-core');
const ok = (c, m, extra) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m + (extra !== undefined ? ' [' + extra + ']' : ''));
  if (!c) process.exitCode = 1;
};

/* ---------- 1. muMurmur2：交叉向量 + 性质 ---------- */
const V = (s) => Buffer.from(s, 'binary');
ok(C.muMurmur2(Buffer.alloc(0)) === 1540447798, 'M1 空输入', C.muMurmur2(Buffer.alloc(0)));
ok(C.muMurmur2(V('a')) === 626045324, 'M2 1 字节（尾数 1 分支）', C.muMurmur2(V('a')));
ok(C.muMurmur2(V('ab')) === 1692487918, 'M3 2 字节（尾数 2 分支）', C.muMurmur2(V('ab')));
ok(C.muMurmur2(V('abc')) === 1621425345, 'M4 3 字节（尾数 3 分支）', C.muMurmur2(V('abc')));
ok(C.muMurmur2(V('hello world')) === 2824650221, 'M5 11 字节（主循环+尾数 3）', C.muMurmur2(V('hello world')));
ok(C.muMurmur2(V(' \t\n\r')) === 1540447798, 'M6 全空白 = 空输入（空白字节全部跳过）', C.muMurmur2(V(' \t\n\r')));
ok(C.muMurmur2(V('ja r\x00b\x09ite\n')) === 310216883, 'M7 混合空白与 \\0', C.muMurmur2(V('ja r\x00b\x09ite\n')));
ok(C.muMurmur2(V('ja r\x00b ite')) === C.muMurmur2(V('ja r\x00bite')), 'M8 去掉空白后哈希一致');
ok(C.muMurmur2(Buffer.from([165, 77, 202, 24, 37, 48, 187, 29, 109, 19, 44, 222, 214, 35, 123, 46, 217, 30, 63, 114, 31, 203, 25, 113, 23, 68, 148, 214, 73, 60, 157, 92, 52, 96, 190, 49, 32, 30])) === 572749221, 'M9 38 字节随机向量', '');
ok(C.muMurmur2(Buffer.from([105, 254, 218, 160, 238, 232, 185, 153, 127, 92, 124, 41, 153, 253, 175, 229, 147, 37, 60, 214, 84, 175, 77, 250, 215, 20, 39, 160, 174, 179, 254, 233, 35, 47, 138])) === 760528109, 'M9b 35 字节随机向量（尾数 3）', '');
ok(C.muMurmur2(Buffer.from([0xfe])) === C.muMurmur2(Buffer.from([0xfe])), 'M10 确定性', '');
ok(C.muMurmur2(Buffer.from([0xfe, 0x00, 0x01])) !== C.muMurmur2(Buffer.from([0xfe, 0x00, 0x02])), 'M11 单字节差 → 哈希不同', '');

/* ---------- 2. muPickLatest：PCL 口径（先过滤后取最新） ---------- */
const mk = (id, gv, ld, date) => ({ id, game_versions: gv, loaders: ld, date_published: date });
const VS = [
  mk('v-old', ['1.21.1'], ['fabric'], '2025-01-01T00:00:00Z'),
  mk('v-new', ['1.21.1'], ['fabric'], '2026-03-05T00:00:00Z'),
  mk('v-newer-but-2.20', ['1.20.4'], ['fabric'], '2026-09-01T00:00:00Z'),
  mk('v-neo', ['1.21.1'], ['neoforge'], '2026-10-01T00:00:00Z'),
  mk('v-nodate', ['1.21.1'], ['fabric'], '')
];
ok((C.muPickLatest(VS, '1.21.1', 'fabric') || {}).id === 'v-new', 'P1 按 MC 版本+加载器过滤后取最新（不算别的 MC 版本的）', '');
ok((C.muPickLatest(VS, '1.20.4', 'fabric') || {}).id === 'v-newer-but-2.20', 'P2 换 MC 版本后取那个版本线的最新', '');
ok(C.muPickLatest(VS, '1.99', 'fabric') === null, 'P3 没有适配版本 → null（不算更新）', '');
ok((C.muPickLatest(VS, '1.21.1', 'quilt') || {}).id === 'v-new', 'P4 加载器筛空 → 退回只按 MC 版本', '');
ok((C.muPickLatest(VS, '1.21.1', '') || {}).id === 'v-neo', 'P5 不限加载器 → 只按 MC 版本取最新', '');
ok(C.muPickLatest([], '1.21.1', 'fabric') === null, 'P6 空列表 → null', '');
ok((C.muPickLatest([mk('a', ['1.21.1'], ['fabric'], ''), mk('b', ['1.21.1'], ['fabric'], '2026-01-01T00:00:00Z')], '1.21.1', 'fabric') || {}).id === 'b', 'P7 缺日期的排后面', '');

console.log('RESULT: ' + (process.exitCode ? 'FAIL' : 'PASS'));
