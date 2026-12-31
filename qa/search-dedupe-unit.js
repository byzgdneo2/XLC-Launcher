'use strict';
/* 综合源跨源去重单测（离线，不联网）：node qa/search-dedupe-unit.js
 *
 * 守的是「同一个 MOD 不出现两条」：Modrinth 和 CurseForge 都收录的项目（Sodium / JEI）
 * 合并后只能留一条，且要留 Modrinth 的；CF 独有的项目一条都不能误删。 */
const D = require('../src/search-dedupe-core');
const ok = (c, m, extra) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m + (extra !== undefined ? ' [' + extra + ']' : ''));
  if (!c) process.exitCode = 1;
};
const mr = (id, slug, title, dl) => ({ id, slug, title, downloads: dl || 1000, src: 'modrinth' });
const cf = (id, slug, title, dl) => ({ id: 'cf' + id, slug, title, downloads: dl || 1000, src: 'curseforge' });

/* ---------- D1~D3 基本去重 ---------- */
let r = D.dedupeAcrossSources([mr('a', 'sodium', 'Sodium')], [cf(1, 'sodium', 'Sodium')]);
ok(r.pool.length === 1 && r.pool[0].src === 'modrinth' && r.dropped === 1,
  'D1 slug 相同的跨源项目只留一条（留 Modrinth）', r.pool.length + ' 条 / dropped=' + r.dropped);

r = D.dedupeAcrossSources([mr('a', 'iris', 'Iris Shaders')], [cf(2, 'iris-shaders', 'Iris Shaders')]);
ok(r.pool.length === 1 && r.dropped === 1, 'D2 slug 不同但标题相同 → 按标题兜底合并', r.pool.length + ' 条');

r = D.dedupeAcrossSources([mr('a', 'sodium', 'Sodium')], [cf(3, 'jei', 'Just Enough Items')]);
ok(r.pool.length === 2 && r.dropped === 0, 'D3 两个不同的项目都保留（不能过度合并）', r.pool.length + ' 条');

/* ---------- D4~D5 归一化 ---------- */
r = D.dedupeAcrossSources([mr('a', 'sodium', 'Sodium')], [cf(4, 'SODIUM', 'SODIUM')]);
ok(r.pool.length === 1, 'D4 大小写不同也算同一个', r.pool.length + ' 条');
r = D.dedupeAcrossSources([mr('a', 'appleskin', 'AppleSkin')], [cf(5, 'apple-skin', 'Apple Skin')]);
ok(r.pool.length === 1, 'D5 空格 / 连字符 / 标点归一后相同即合并', r.pool.length + ' 条');

/* ---------- D6~D8 只跨源判重 ---------- */
r = D.dedupeAcrossSources([], [cf(6, 'a', 'Same'), cf(7, 'b', 'Same')]);
ok(r.pool.length === 2, 'D6 同一源里的重名项目不去重（不同作者的两回事）', r.pool.length + ' 条');
r = D.dedupeAcrossSources([mr('a', 'sodium', 'Sodium'), mr('a', 'sodium', 'Sodium')], []);
ok(r.pool.length === 1, 'D7 同源同 id 重复仍然去掉（原有行为不丢）', r.pool.length + ' 条');
r = D.dedupeAcrossSources([mr('a', 'sodium', 'Sodium')], [cf(8, 'sodiumx', 'Sodium X')]);
ok(r.pool.length === 2, 'D8 名字只是像、不是同一个（sodium vs sodiumx）不合并', r.pool.length + ' 条');

/* ---------- D9~D11 顺序与输入安全 ---------- */
r = D.dedupeAcrossSources([mr('a', 'sodium', 'Sodium')], [cf(9, 'sodium', 'Sodium'), cf(10, 'jei', 'JEI')]);
ok(r.pool.length === 2 && r.pool[0].src === 'modrinth', 'D9 一个重复 + 一个独有 → 各留一条，重复的留 MR',
  r.pool.map(x => x.src + ':' + x.id).join(' '));
r = D.dedupeAcrossSources(null, undefined);
ok(r.pool.length === 0 && r.dropped === 0, 'D10 空输入不炸（某一源超时返回 null）');
const mrIn = [mr('a', 'sodium', 'Sodium')], cfIn = [cf(11, 'sodium', 'Sodium')];
D.dedupeAcrossSources(mrIn, cfIn);
ok(mrIn.length === 1 && cfIn.length === 1, 'D11 不修改入参数组（缓存对象要复用）');

/* ---------- D12 归一化函数本身 ---------- */
ok(D.normKey('  Sod-ium! ') === 'sodium' && D.normKey(null) === '' && D.normKey(undefined) === '',
  'D12 normKey 去掉标点空格、大小写，null/undefined 安全');

/* ---------- D13~D15 保留位置靠前的那条（「列表被整体换掉」的回归） ----------
 * 固定留 Modrinth 会出事：CF 的下载量普遍比 MR 高，重复项目的 CF 条目常排在很前面，
 * 删掉它之后该项目整体后移，MR 的长尾条目被顶上来 —— 用户看到的就是「整个列表都变了」。 */
r = D.dedupeAcrossSources([mr('a', 'sodium', 'Sodium', 100)], [cf(20, 'sodium', 'Sodium', 9000)]);
ok(r.pool.length === 1 && r.pool[0].src === 'curseforge',
  'D13 重复项保留下载量更高（排得更前）的那条，不硬留 Modrinth',
  r.pool.length + ' 条 / 留下 ' + (r.pool[0] || {}).src);

r = D.dedupeAcrossSources(
  [mr('a', 'sodium', 'Sodium', 500), mr('b', 'jei', 'JEI', 300)],
  [cf(21, 'sodium', 'Sodium', 9000), cf(22, 'curseforge-only', 'CF Only', 700)]);
ok(r.pool.map(h => h.downloads).join(',') === '9000,700,300',
  'D14 返回结果已按下载量降序（调用方不用再排一次）',
  r.pool.map(h => h.downloads).join(','));

/* 去掉重复项之后，其余项目的相对顺序必须和「不去重」时一模一样（只删行，不重排） */
const mrList = [mr('a', 'aaa', 'AAA', 900), mr('b', 'sodium', 'Sodium', 400), mr('c', 'ccc', 'CCC', 100)];
const cfList = [cf(30, 'sodium', 'Sodium', 800), cf(31, 'bbb', 'BBB', 600)];
const beforeOrder = mrList.concat(cfList).sort((x, y) => y.downloads - x.downloads)
  .map(h => h.src + ':' + h.title);
const afterOrder = D.dedupeAcrossSources(mrList, cfList).pool.map(h => h.src + ':' + h.title);
const expect = beforeOrder.filter(x => x !== 'modrinth:Sodium');   /* 被合并掉的是排在后面的 MR 那条 */
ok(afterOrder.join('|') === expect.join('|'),
  'D15 去重后其余项目顺序不变（只少重复行，不整体重排）',
  afterOrder.join(' → '));
