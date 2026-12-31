'use strict';
/* 种子手册纯逻辑单测：node qa/seedbook-unit.js
 * 守三条：备注 key 不串台、空种子有话说、损坏 JSON 不崩。 */
const K = require('../src/seedbook-core');
const ok = (c, m, x) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined && x !== '' ? '  [' + x + ']' : ''));
  if (!c) process.exitCode = 1;
};

/* ---- key：全局 vs 隔离实例同名存档不串台 ---- */
const kGlobal = K.noteKey('', 'D://mc//saves//主世界');
const kInstA = K.noteKey('26.1-Fabric', 'D://mc//versions//26.1-Fabric//saves//主世界');
const kInstB = K.noteKey('1.21.4-Forge', 'D://mc//versions//1.21.4-Forge//saves//主世界');
ok(kGlobal !== kInstA && kInstA !== kInstB, 'S1 全局 / 两个隔离实例的同名存档 key 各不相同',
  [kGlobal, kInstA, kInstB].join(' | '));
ok(K.noteKey('', '/home/mc/saves/World') === '|World', 'S2 正斜杠路径也能取 basename',
  K.noteKey('', '/home/mc/saves/World'));
ok(K.noteKey('inst', 'D://saves//Foo//') === 'inst|Foo', 'S3 尾部斜杠不干扰 basename');

/* ---- 损坏 JSON 兜底 ---- */
ok(Object.keys(K.parseNotes('{not json')).length === 0, 'S4 损坏 JSON 返回空表不抛');
ok(Object.keys(K.parseNotes('[1,2,3]')).length === 0, 'S5 数组不当备注表');
ok(Object.keys(K.parseNotes(null)).length === 0 && Object.keys(K.parseNotes('')).length === 0, 'S6 空值兜底');
const clean = K.parseNotes(JSON.stringify({
  good: { note: 'hello', tags: ['a', ' ', 'b'], updatedAt: 123 },
  bad: 'string',
  weird: { note: 42, tags: 'nope', updatedAt: 'x' }
}));
ok(clean.good && clean.good.note === 'hello' && clean.good.tags.join(',') === 'a,b', 'S7 合法条目保留、空白 tag 去掉');
ok(!clean.bad && clean.weird && clean.weird.note === '' && clean.weird.tags.length === 0 && clean.weird.updatedAt === 0,
  'S8 非法条目剔除 / 字段类型归位');

/* ---- 合并备注 ---- */
const saves = [
  { name: 'A', path: 'D://saves//A', instance: '' },
  { name: 'B', path: 'D://saves//B', instance: 'inst-x' },
  { name: 'C', path: 'D://saves//C', instance: '' }
];
const notes = { '|A': { note: 'alpha', tags: ['tag1'], updatedAt: 9 }, 'inst-x|B': { note: 'beta', tags: [], updatedAt: 8 } };
const merged = K.mergeNotes(saves, notes);
ok(merged[0].seedNote === 'alpha' && merged[1].seedNote === 'beta' && merged[2].seedNote === '', 'S9 备注按 key 合并到对应存档');
ok(merged.every(m => m !== saves[0] && m !== saves[1]), 'S10 合并不改原对象');
ok(saves[0].seedNote === undefined, 'S11 原存档数组没被污染');

/* ---- 空种子 / 截短 ---- */
ok(K.seedEmptyText('') === '这个存档没解析到种子（新格式存档可能缺字段）' && K.seedEmptyText(null) !== '' &&
   K.seedEmptyText('12345') === '', 'S12 空种子给人话提示，有种子不给提示');
ok(K.seedShort('12345678901234567890') === '1234567890123456' && K.seedShort(null) === '—', 'S13 种子列表截前 16 位，空值显示破折号');

/* ---- 搜索筛选（纯前端，不打 IPC） ---- */
const list = K.mergeNotes(saves, notes).map(s => Object.assign({}, s, { seed: 'SEED-' + s.name, mcVersion: '1.21.4', levelName: s.name, lastPlayed: 1 }));
ok(K.filterSaves(list, 'alpha', 'all').length === 1, 'S14 备注参与搜索');
ok(K.filterSaves(list, 'SEED-B', 'all').length === 1, 'S15 种子参与搜索（大小写不敏感）');
ok(K.filterSaves(list, '', 'noted').length === 2, 'S16 「有备注」筛选只留有备注的');
ok(K.filterSaves(list, '', 'instance').length === 1, 'S17 「仅本实例」筛选只留隔离实例');
ok(K.filterSaves(list, 'NOPE', 'all').length === 0, 'S18 搜不到返回空');
console.log('seedbook-unit DONE');
