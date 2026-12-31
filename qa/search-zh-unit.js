'use strict';
/* 中文搜索词清洗单测（离线、不联网）：node qa/search-zh-unit.js
 * 守的是「中文查询能不能真的搜到东西」这条链路：
 * 词库里没有的中文词要靠在线翻译救，译文是垃圾（生僻字、单个部首）时必须判 null，
 * 否则会把垃圾串发给搜索接口 —— 用户看到的就是「搜了跟没搜一样」。 */
const Z = require('../src/search-zh');
const ok = (c, m, extra) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m + (extra !== undefined ? ' [' + extra + ']' : ''));
  if (!c) process.exitCode = 1;
};

/* ---------- Z1~Z4 hasCJK ---------- */
ok(Z.hasCJK('钅') && Z.hasCJK('小地图') && Z.hasCJK('通用机械') && Z.hasCJK('Sodium 钠'),
  'Z1 汉字（含简繁与扩展 A 区）能识别');
ok(!Z.hasCJK('sodium') && !Z.hasCJK('') && !Z.hasCJK(null) && !Z.hasCJK(undefined),
  'Z2 英文 / 空值不算中文');
ok(!Z.hasCJK('１２３０') && !Z.hasCJK('！？。，'), 'Z3 全角数字与中文标点不算汉字');
ok(Z.hasCJK('𠀀'), 'Z4 扩展 B 区（代理对）不崩', Z.hasCJK('𠀀'));

/* ---------- Z5~Z9 正常译文（真实接口实测值） ---------- */
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
ok(eq(Z.enKeywordsFromTranslation('钠', 'Sodium'), ['sodium']), 'Z5 「钠」→ sodium');
ok(eq(Z.enKeywordsFromTranslation('小地图', 'mini map'), ['mini', 'map']), 'Z6 「小地图」→ mini map（分词）');
ok(eq(Z.enKeywordsFromTranslation('通用机械', 'General Machinery'), ['general', 'machinery']),
  'Z7 「通用机械」→ general machinery');
ok(eq(Z.enKeywordsFromTranslation('JEI 物品管理器', 'JEI item manager'), ['jei', 'item', 'manager']),
  'Z8 中英混排保留数字/缩写词');
ok(eq(Z.enKeywordsFromTranslation('钠', 'Sodium, Sodium Extra'), ['sodium', 'extra']),
  'Z9 重复词去重（Sodium 只留一次）');

/* ---------- Z10~Z16 垃圾译文必须判 null ---------- */
ok(Z.enKeywordsFromTranslation('钅', 'ư') === null, 'Z10 生僻字译文是单个非 ASCII 字符 → null',
  Z.enKeywordsFromTranslation('钅', 'ư'));
ok(Z.enKeywordsFromTranslation('钅', '钅') === null, 'Z11 译文与原文相同 → null');
ok(Z.enKeywordsFromTranslation('剑', '剑') === null, 'Z12 原样返回中文 → null');
ok(Z.enKeywordsFromTranslation('钠', 'Sodium 钠') === null, 'Z13 译文夹中文 → null');
ok(Z.enKeywordsFromTranslation('的', 'the') === null, 'Z14 只剩虚词 → null');
ok(Z.enKeywordsFromTranslation('钠', 'a b c') === null, 'Z15 只剩单字母 → null');
ok(Z.enKeywordsFromTranslation('钠', '!!! ...') === null, 'Z16 只剩标点 → null');

/* ---------- Z17~Z20 边界 ---------- */
ok(Z.enKeywordsFromTranslation('', 'Sodium') === null && Z.enKeywordsFromTranslation('钠', '') === null &&
  Z.enKeywordsFromTranslation(null, null) === null, 'Z17 空入参 → null（不抛异常）');
ok(eq(Z.enKeywordsFromTranslation('钠', '  SODIUM  '), ['sodium']), 'Z18 大小写与首尾空格归一化');
ok(eq(Z.enKeywordsFromTranslation('钠', "sodium's extra-sodium"), ['sodium', 'extra-sodium']),
  'Z19 保留连字符词（extra-sodium 不应拆开）');
ok(Z.enKeywordsFromTranslation('a b c d e f', 'one two three four five six seven eight').length === 3,
  'Z20 关键词最多 3 个（与 mrSearchByKeywords 的上限一致）');

/* ---------- Z21 幂等 / 无副作用 ---------- */
const A1 = Z.enKeywordsFromTranslation('小地图', 'mini map');
const A2 = Z.enKeywordsFromTranslation('小地图', 'mini map');
ok(eq(A1, A2) && A1 !== A2, 'Z21 每次返回新数组（调用方改它不影响缓存）');
