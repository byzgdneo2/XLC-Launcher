'use strict';
/* 模组版本列表「加载器分类」单测（离线，不联网）：node qa/modver-unit.js
 *
 * 守的是版本选择页的筛选按钮：Modrinth 的 loaders（小写数组）与 CurseForge 的
 * gameVersions（'NeoForge' 混在版本号里）都要归一成同一个显示名，分类计数、筛选、
 * 默认选中项都得对，且**绝不按游戏版本筛**。 */
const M = require('../src/modver-core');
const ok = (c, m, extra) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m + (extra !== undefined ? ' [' + extra + ']' : ''));
  if (!c) process.exitCode = 1;
};

/* ---------- M1~M4 归一化 ---------- */
ok(M.normLoader('fabric') === 'Fabric' && M.normLoader('NeoForge') === 'NeoForge' &&
   M.normLoader('neo_forge') === 'NeoForge' && M.normLoader('FORGE') === 'Forge',
  'M1 大小写/下划线/连字符都能认出加载器',
  ['fabric', 'NeoForge', 'neo_forge', 'FORGE'].map(M.normLoader).join(','));
ok(M.normLoader('quilt') === 'Quilt' && M.normLoader('liteloader') === 'LiteLoader',
  'M2 Quilt / LiteLoader 也能识别');
ok(M.normLoader('1.20.1') === '' && M.normLoader('Client') === '' && M.normLoader('') === '' &&
   M.normLoader(null) === '',
  'M3 版本号 / Client / 空值不算加载器（不按游戏版本分类）');
ok(M.normLoader('1.21') === '', 'M3b 纯游戏版本号绝不产生分类按钮', M.normLoader('1.21'));

/* ---------- M5~M6 单个版本取加载器 ---------- */
ok(M.loadersOf({ loaders: ['fabric'] }).join() === 'Fabric', 'M4 Modrinth 版本（小写数组）');
ok(M.loadersOf({ gameVersions: ['Client', 'NeoForge', 'Server', '26.3'] }).join() === 'NeoForge',
  'M5 CurseForge 文件（加载器混在 gameVersions 里）');
ok(M.loadersOf({ loaders: ['quilt', 'fabric'] }).join() === 'Fabric,Quilt',
  'M6 多加载器按常用顺序输出', M.loadersOf({ loaders: ['quilt', 'fabric'] }).join());

/* ---------- M7~M9 分类按钮 ---------- */
const list = [
  { ref: '1', name: 'v1', loaders: ['Fabric'] },
  { ref: '2', name: 'v2', loaders: ['Fabric'] },
  { ref: '3', name: 'v3', loaders: ['NeoForge'] },
  { ref: '4', name: 'v4', loaders: ['Forge'] },
  { ref: '5', name: 'v5', loaders: [] }
];
const chips = M.collectLoaders(list);
ok(chips.map(c => c.name).join('|') === 'Fabric|NeoForge|Forge',
  'M7 分类按钮按常用顺序（Fabric → NeoForge → Forge）', chips.map(c => c.name + c.count).join(' '));
ok(chips.find(c => c.name === 'Fabric').count === 2 && chips.find(c => c.name === 'Forge').count === 1,
  'M8 每个分类的版本数正确', chips.map(c => c.count).join(','));

/* ---------- M10~M12 筛选 ---------- */
ok(M.filterByLoader(list, '__all__').length === 5, 'M9 「全部」不筛，一条不少');
ok(M.filterByLoader(list, 'Fabric').map(v => v.ref).join() === '1,2',
  'M10 选 Fabric 只留 Fabric 版本', M.filterByLoader(list, 'Fabric').map(v => v.name).join(','));
ok(M.filterByLoader(list, 'Quilt').length === 0, 'M11 没有该加载器时返回空（界面给引导文案）');
ok(M.filterByLoader(list, 'Fabric') !== list, 'M12 返回新数组，不改入参');

/* ---------- M13~M14 默认选中 ---------- */
ok(M.defaultLoader(list, 'Fabric') === 'Fabric', 'M13 目标实例是 Fabric → 默认选中 Fabric');
ok(M.defaultLoader(list, 'Quilt') === '__all__' && M.defaultLoader(list, '') === '__all__',
  'M14 实例加载器不在列表里 / 没选实例 → 默认「全部」');

/* ---------- M15 游戏版本绝不参与分类 ---------- */
ok(M.collectLoaders([{ gameVersions: ['Client', 'Server', '1.20.1', '1.21'] }]).length === 0,
  'M15 只有游戏版本号的文件不产生任何分类按钮（不按游戏版本分类）');

console.log('\n' + (process.exitCode ? 'FAIL' : 'PASS') + ' · modver-unit');

/* ---------- G1~G7 模组详情页（PCL 式）的纯函数 ---------- */
/* 游戏版本条：'26.3' 比 '1.21.11' 新，别按字符串排（字符串排会把 1.9 排到 1.10 后面） */
ok(['1.21.1', '26.3', '1.21.11', '1.20.1'].sort(M.cmpMc).join() === '26.3,1.21.11,1.21.1,1.20.1',
  'G1 游戏版本按数值排序（26.3 → 1.21.11 → 1.21.1 → 1.20.1）',
  ['1.21.1', '26.3', '1.21.11', '1.20.1'].sort(M.cmpMc).join(' '));
ok(M.cmpMc('1.21', '1.21.0') === 0, 'G2 缺的段按 0 补（1.21 与 1.21.0 等价）');
ok(M.cmpMc('1.20.1', '24w14a') < 0 && M.cmpMc('24w14a', '1.20.1') > 0,
  'G3 快照串（24w14a）排在正式版本号后面');

const gvList = [
  { ref: '1', gv: ['1.21.1', '1.21'], loaders: ['Fabric'], deps: [] },
  { ref: '2', gv: ['1.21.1'], loaders: ['Fabric'], deps: [{ pid: 'A', type: 'required' }] },
  { ref: '3', gv: ['1.20.1'], loaders: ['Forge'], deps: [] }
];
const gvTabs = M.collectGameVersions(gvList);
ok(gvTabs.map(t => t.name + ':' + t.count).join() === '1.21.1:2,1.21:1,1.20.1:1',
  'G4 游戏版本条：去重 + 计数 + 新的在前', gvTabs.map(t => t.name + ':' + t.count).join(' '));
ok(M.filterByGame(gvList, '1.21.1').map(v => v.ref).join() === '1,2',
  'G5 按游戏版本筛只留支持它的文件');
ok(M.filterByGame(gvList, '__all__').length === 3 && M.filterByGame(gvList, '__all__') !== gvList,
  'G6 「全部」不筛、仍返回新数组');

const depVer = {
  deps: [
    { pid: 'A', type: 'required' }, { pid: 'A', type: 'required' },
    { pid: 'B', type: 'optional' }, { pid: '', type: 'required' },
    { pid: 'C', type: 'embedded' }, { pid: 'D' }
  ]
};
ok(M.depsOf(depVer).join() === 'A,D', 'G7 只算必需前置（去重、跳过空 id，可选项不算）',
  M.depsOf(depVer).join(','));
ok(M.needCount(depVer) === 2 && M.needCount({ deps: [] }) === 0,
  'G8 版本行「N 项前置」的 N');
ok(M.depsOf({ dependencies: [{ project_id: 'X', dependency_type: 'required' }] }).join() === 'X',
  'G9 也认 Modrinth 原始字段名（project_id / dependency_type）');

const groups = M.groupByLoader([
  { ref: '1', loaders: ['Forge'] },
  { ref: '2', loaders: ['Fabric'] },
  { ref: '3', loaders: [] },
  { ref: '4', loaders: ['Fabric', 'Quilt'] }
]);
ok(groups.map(g => g.loader + ':' + g.versions.length).join() === 'Fabric:2,Forge:1,Quilt:1,其他:1',
  'G10 按加载器分组（常用顺序在前，没标加载器的归「其他」）',
  groups.map(g => g.loader + ':' + g.versions.length).join(' '));

ok(M.collectGameVersions([{ gv: ['26.3', '26.3-rc-2', '24w14a'] }]).map(t => t.name).join() === '26.3',
  'G13 标签条只收正式版本号（rc / 快照串不单独占一个标签）',
  M.collectGameVersions([{ gv: ['26.3', '26.3-rc-2', '24w14a'] }]).map(t => t.name).join(','));
ok(M.catLabel('optimization') === '优化' && M.catLabel('game-mechanics') === '游戏机制',
  'G11 分类 slug 翻成中文');
ok(M.catLabel('Shaders') === 'Shaders' || M.catLabel('shaders') === 'Shaders',
  'G12 认不出的分类原样显示（首字母大写），不丢信息', M.catLabel('shaders'));

/* ---- 下载页版本行的「详情」按钮：中文 Minecraft Wiki 地址 ---- */
ok(M.mcWikiUrl({ id: '26.3', type: 'release' }) === 'https://zh.minecraft.wiki/w/Java%E7%89%8826.3',
  'G14 正式版 → Java版<版本号>（和浏览器地址栏里的一模一样）', M.mcWikiUrl({ id: '26.3', type: 'release' }));
ok(M.mcWikiUrl({ id: '24w14a', type: 'snapshot' }) === 'https://zh.minecraft.wiki/w/Java%E7%89%8824w14a',
  'G14b 快照同样走 Java版<id>');
ok(M.mcWikiUrl({ id: '26.3-rc-1', type: 'release' }) === 'https://zh.minecraft.wiki/w/Java%E7%89%8826.3-rc-1',
  'G14c 候选版 / 预发布也走 Java版<id>');
/* 远古版本在维基上不叫 Java版a1.2.6（实测 404），要换成维基自己的标题 */
ok(M.mcWikiUrl({ id: 'a1.2.6', type: 'old_alpha' }) === 'https://zh.minecraft.wiki/w/Alpha_1.2.6',
  'G14d 远古 Alpha → Alpha <id>', M.mcWikiUrl({ id: 'a1.2.6', type: 'old_alpha' }));
ok(M.mcWikiUrl({ id: 'b1.7.3', type: 'old_beta' }) === 'https://zh.minecraft.wiki/w/Beta_1.7.3',
  'G14e 远古 Beta → Beta <id>', M.mcWikiUrl({ id: 'b1.7.3', type: 'old_beta' }));
ok(M.mcWikiUrl({ id: '', type: 'release' }) === '', 'G14f 空版本号不生成地址');

/* ---- 版本页「按游戏版本折叠」：整合包 / 资源包 / 光影 / 数据包用这一套 ---- */
const byGame = M.groupByGame([
  { ref: 'a', gv: ['26.3', '26.2'] },
  { ref: 'b', gv: ['26.3'] },
  { ref: 'c', gv: ['1.21.1'] },
  { ref: 'd', gv: ['24w14a'] }
]);
ok(byGame.map(g => g.gv).join() === '26.3,26.2,1.21.1,其他',
  'G15 按游戏版本分组：新的在前，快照串并进「其他」', byGame.map(g => g.gv).join(','));
ok(byGame[0].versions.length === 2 && byGame[1].versions.length === 1,
  'G16 一个文件声明多个 MC 版本 → 每组里都出现一份',
  byGame.map(g => g.versions.length).join('/'));
ok(byGame[3].versions[0].ref === 'd', 'G17 非正式版本号（24w14a）落进「其他」');
ok(M.groupByGame([]).length === 0 && M.groupByGame(null).length === 0,
  'G18 空列表 / null 不炸');
ok(M.groupByGame([{ ref: 'x', gv: [] }]).map(g => g.gv).join() === '其他',
  'G19 没声明 MC 版本的也归「其他」，不会整条丢掉');
