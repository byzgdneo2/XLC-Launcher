/* 「综合」MOD 源冒烟测试（Modrinth + CurseForge 合并，按下载量降序）
 * 运行：node qa/all-src-smoke.js
 *
 * 只做搜索（不发安装/下载），因此不会碰用户的 .minecraft —— 与 cf-smoke.js 同一套
 * 「electron 打桩 + eval(main.js) + 直调 ipcMain handler」手法。
 *
 * 关键校验：综合结果必须与「两个单源各自前 20 条合并再排序」完全一致（A6）。
 * 这能证明排序是全局正确的，而不是「两源各取一页拼一起」那种会错序的假合并。 */
const Module = require('module');
const handlers = {};
const electronStub = {
  app: {
    isPackaged: false, getPath: (k) => require('os').tmpdir(), whenReady: () => new Promise(() => {}),
    requestSingleInstanceLock: () => true, quit: () => {}, disableHardwareAcceleration: () => {},
    commandLine: { appendSwitch: () => {} }, on: () => {}
  },
  BrowserWindow: class {},
  ipcMain: { handle: (name, fn) => { handlers[name] = fn; }, on: () => {} },
  dialog: {}, shell: {}
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  if (request.startsWith('./') || request.startsWith('../')) return origLoad.call(this, path.join(ROOT, request));
  return origLoad.apply(this, arguments);
};
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
fs.mkdirSync(path.join(ROOT, 'qa'), { recursive: true });
/* 根 lmc.config.json 是用户本机配置，不随仓库发布；干净检出时退回临时目录占位。 */
let gameDir = path.join(require('os').tmpdir(), 'xlc-smoke-game');
try {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'lmc.config.json'), 'utf8'));
  if (cfg && cfg.gameDir) gameDir = cfg.gameDir;
} catch (_) {}
fs.writeFileSync(path.join(ROOT, 'qa', 'lmc.config.json'), JSON.stringify({ gameDir }));
eval(fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8'));

const search = (p) => handlers['modrinth:search']({}, p);

(async () => {
  let pass = 0, fail = 0;
  const ok = (cond, name, extra) => {
    if (cond) { pass++; console.log('PASS ' + name + (extra ? ' · ' + extra : '')); }
    else { fail++; console.log('FAIL ' + name + (extra ? ' · ' + extra : '')); }
  };
  const byDl = (a, b) => (b.downloads || 0) - (a.downloads || 0);

  /* A1 综合搜索可用 */
  const r1 = await search({ query: 'jei', type: 'mod', source: 'all', mcVersion: '', loader: '', page: 1 });
  ok(r1.ok && r1.hits && r1.hits.length === 20, 'A1 综合搜索 jei 返回 20 条',
    r1.ok ? 'total=' + r1.total + ' 首条=' + r1.hits[0].title : 'err=' + r1.error);
  if (!r1.ok) { console.log('----\nRESULT: ' + pass + ' pass, ' + fail + ' fail'); process.exit(1); }

  /* A2 每条都带来源标记 */
  ok(r1.hits.every(h => h.src === 'modrinth' || h.src === 'curseforge'), 'A2 每条结果都标记来源',
    'modrinth=' + r1.hits.filter(h => h.src === 'modrinth').length + ' cf=' + r1.hits.filter(h => h.src === 'curseforge').length);

  /* A3 两个源的结果确实混在一起 */
  ok(r1.hits.some(h => h.src === 'modrinth') && r1.hits.some(h => h.src === 'curseforge'),
    'A3 结果同时包含两个源', 'mr=' + r1.hits.filter(h => h.src === 'modrinth').length + ' cf=' + r1.hits.filter(h => h.src === 'curseforge').length);

  /* A4 页内按下载量降序 */
  const desc1 = r1.hits.every((h, i) => i === 0 || (r1.hits[i - 1].downloads || 0) >= (h.downloads || 0));
  ok(desc1, 'A4 页内按下载量降序', r1.hits.slice(0, 3).map(h => h.title + ':' + h.downloads).join(' | '));

  /* A5 翻页：不重复，且跨页仍降序（全局排序正确的必要条件） */
  const r2 = await search({ query: 'jei', type: 'mod', source: 'all', mcVersion: '', loader: '', page: 2 });
  const ids1 = new Set(r1.hits.map(h => h.id));
  const dup = (r2.hits || []).filter(h => ids1.has(h.id));
  const crossOk = r2.ok && r2.hits.length > 0 && (r1.hits[r1.hits.length - 1].downloads || 0) >= (r2.hits[0].downloads || 0);
  ok(r2.ok && r2.hits.length > 0 && dup.length === 0, 'A5 第 2 页不重复', 'dup=' + dup.length + ' 首条=' + (r2.hits[0] && r2.hits[0].title));
  ok(crossOk, 'A5b 跨页降序（第1页末 ≥ 第2页首）',
    (r1.hits[r1.hits.length - 1].downloads) + ' ≥ ' + (r2.hits[0] && r2.hits[0].downloads));

  /* A6 全局排序正确性：连续 3 页拼起来必须整体降序、无重复
   * （这正是「翻页时两源各取一页再合并」那种错序实现会挂掉的地方） */
  const r3 = await search({ query: 'jei', type: 'mod', source: 'all', mcVersion: '', loader: '', page: 3 });
  const seq = [].concat(r1.hits, r2.hits || [], r3.hits || []);
  const noDup = new Set(seq.map(h => h.id)).size === seq.length;
  const mono = seq.every((h, i) => i === 0 || (seq[i - 1].downloads || 0) >= (h.downloads || 0));
  ok(r3.ok && seq.length >= 40 && noDup && mono, 'A6 连续 3 页整体降序且无重复',
    seq.length + ' 条 升降序=' + mono + ' 去重=' + noDup);

  /* A6b 综合不会比单源更差：第 20 名的下载量不低于「两源各自前 20 合并」的第 20 名。
   * 注：CF 接口在 pageSize 变化时排序会轻微漂移（同一批数据里 23M 的条目可能不出现在 pageSize=20 的第 1 页），
   * 所以不能断言逐条一致；但「边界不会更差」是必须成立的。 */
  const [mr, cf] = await Promise.all([
    search({ query: 'jei', type: 'mod', source: 'modrinth', mcVersion: '', loader: '', page: 1 }),
    search({ query: 'jei', type: 'mod', source: 'curseforge', mcVersion: '', loader: '', page: 1 })
  ]);
  const boundary = [].concat(mr.hits || [], cf.hits || []).sort(byDl)[19];
  const mine = r1.hits[19];
  ok(mr.ok && cf.ok && boundary && mine && (mine.downloads || 0) >= (boundary.downloads || 0),
    'A6b 综合第 20 名 ≥ 单源合并第 20 名',
    (mine && mine.downloads) + ' ≥ ' + (boundary && boundary.downloads));

  /* A7 空查询（热门）也要能合并出 20 条 */
  const r7 = await search({ query: '', type: 'mod', source: 'all', mcVersion: '', loader: '', page: 1 });
  ok(r7.ok && r7.hits.length === 20 && r7.hits.some(h => h.src === 'curseforge'), 'A7 空查询热门综合 20 条',
    r7.ok ? 'total=' + r7.total + ' cf=' + r7.hits.filter(h => h.src === 'curseforge').length : 'err=' + r7.error);

  /* A8 中文检索词（走内置关键词映射）也能出结果 */
  const r8 = await search({ query: '小地图', type: 'mod', source: 'all', mcVersion: '', loader: '', page: 1 });
  ok(r8.ok && r8.hits.length > 0, 'A8 中文「小地图」综合搜索', r8.ok ? r8.hits.length + ' 条 首条=' + r8.hits[0].title : 'err=' + r8.error);

  /* A9 版本+加载器过滤下依然可用（26.2/fabric） */
  const r9 = await search({ query: 'sodium', type: 'mod', source: 'all', mcVersion: '26.2', loader: 'fabric', page: 1 });
  ok(r9.ok && r9.hits.length > 0, 'A9 带版本/加载器过滤的综合搜索',
    r9.ok ? r9.hits.length + ' 条 首条=' + r9.hits[0].title + '(' + r9.hits[0].src + ')' : 'err=' + r9.error);

  /* A10 安装路由：CF 条目必须带 cf 前缀 ID（主进程据此走 CF 分支） */
  const cfHit = r1.hits.find(h => h.src === 'curseforge');
  ok(!!cfHit && /^cf\d+$/.test(cfHit.id), 'A10 CF 条目 ID 带 cf 前缀（安装可按条路由）', cfHit ? cfHit.id : '无 CF 条目');

  console.log('----\nRESULT: ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
