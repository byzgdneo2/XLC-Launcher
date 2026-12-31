/* CurseForge 源冒烟测试：electron 打桩 + 捕获 ipcMain handler 直调（只读搜索 + 真实下载到临时实例）
 * 注意：eval(main.js) 因其 'use strict' 头部形成独立作用域，本脚本只通过 handlers 副作用交互，
 *      不引用 eval 内部变量（config 等），gameDir 直接读 lmc.config.json */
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
  /* eval 场景下 main.js 的相对 require（如 ./zipio）会按本文件目录解析，重定向到项目根 */
  if (request.startsWith('./') || request.startsWith('../')) return origLoad.call(this, path.join(ROOT, request));
  return origLoad.apply(this, arguments);
};
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
/* eval 环境的 DATA_DIR = qa/，先写入真实 gameDir 供 loadConfig 读取 */
const gameDir = JSON.parse(fs.readFileSync(path.join(ROOT, 'lmc.config.json'), 'utf8')).gameDir;
fs.mkdirSync(ROOT + '/qa', { recursive: true });
fs.writeFileSync(path.join(ROOT, 'qa', 'lmc.config.json'), JSON.stringify({ gameDir }));
eval(fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8'));

(async () => {
  let pass = 0, fail = 0;
  const ok = (cond, name, extra) => {
    if (cond) { pass++; console.log('PASS ' + name + (extra ? ' · ' + extra : '')); }
    else { fail++; console.log('FAIL ' + name + (extra ? ' · ' + extra : '')); }
  };
  /* T1 CF 搜索（带版本+加载器过滤） */
  const r1 = await handlers['modrinth:search']({}, { query: 'jei', type: 'mod', source: 'curseforge', mcVersion: '1.20.1', loader: 'fabric', page: 1 });
  ok(r1.ok && r1.hits.length > 0, 'T1 CF搜索 jei/fabric/1.20.1', 'total=' + r1.total + ' 首条=' + (r1.hits[0] && r1.hits[0].title));
  ok(r1.ok && r1.hits.every(h => /^cf\d+$/.test(h.id)), 'T1b ID 带 cf 前缀');
  ok(r1.ok && r1.hits.some(h => h.icon.startsWith('data:')), 'T1c 图标转 base64');

  /* T2 翻页 */
  const r2 = await handlers['modrinth:search']({}, { query: 'jei', type: 'mod', source: 'curseforge', mcVersion: '', loader: '', page: 2 });
  ok(r2.ok && r2.hits.length > 0 && r2.hits[0].id !== r1.hits[0].id, 'T2 翻页内容不同', 'page2首条=' + (r2.hits[0] && r2.hits[0].title));

  /* T3 空查询热门 */
  const r3 = await handlers['modrinth:search']({}, { query: '', type: 'mod', source: 'curseforge', mcVersion: '', loader: '', page: 1 });
  ok(r3.ok && r3.hits && r3.hits.length === 20, 'T3 空查询热门 20 条', r3.ok ? 'total=' + r3.total : 'err=' + r3.error);

  /* T4 CF 安装（真实下载到临时实例目录，下载后清理） */
  const rS = await handlers['modrinth:search']({}, { query: '', type: 'mod', source: 'curseforge', mcVersion: '26.2', loader: 'fabric', page: 1 });
  ok(rS.ok && rS.hits && rS.hits.length > 0, 'T4a 26.2/fabric 有适配结果', rS.ok ? 'total=' + rS.total + ' 首条=' + rS.hits[0].title : 'err=' + rS.error);
  const inst = '__cf_smoke__';
  const dest = path.join(gameDir, 'versions', inst, 'mods');
  /* 先清理上一轮残留（T8 下载的文件在轮末没清理），再安装 */
  try { fs.rmSync(path.join(gameDir, 'versions', inst), { recursive: true, force: true }); } catch (_) {}
  if (!(rS.ok && rS.hits && rS.hits.length)) { console.log('SKIP T4（搜索失败）'); }
  else {
  const r4 = await handlers['modrinth:install-mod']({}, { source: 'curseforge', projectId: rS.hits[0].id, versionId: '26.2-Fabric 0.19.5', instance: inst });
  const got = fs.existsSync(dest) ? fs.readdirSync(dest).filter(f => f.endsWith('.jar')) : [];
  console.log('  T4 调试: ok=' + r4.ok + ' file=' + r4.file + ' err=' + (r4.error || '') + ' dir=[' + got.join(', ') + ']');
  ok(r4.ok && got.length === 1 && fs.statSync(path.join(dest, got[0])).size > 100000, 'T4 CF安装真实下载', (r4.ok ? r4.file : r4.error) + ' size=' + (got[0] ? fs.statSync(path.join(dest, got[0])).size : 0));
  try { fs.rmSync(path.join(gameDir, 'versions', inst), { recursive: true, force: true }); console.log('CLEANUP 已删除临时实例'); } catch (_) {}
  }

  /* T5 Modrinth 原路径回归 */
  const r5 = await handlers['modrinth:search']({}, { query: 'sodium', type: 'mod', mcVersion: '', loader: '', page: 1 });
  ok(r5.ok && r5.hits.length > 0 && !/^cf/.test(r5.hits[0].id), 'T5 Modrinth 回归', r5.ok ? r5.hits[0].title : r5.error);

  /* T6 Modrinth 详情（简介 HTML / 外链 / 适配文件列表） */
  const d1 = await handlers['modrinth:detail']({}, { source: 'modrinth', projectId: r5.hits[0].id, versionId: '26.2-Fabric 0.19.5' });
  ok(d1.ok && d1.descHtml && d1.descHtml.length > 200 && !/<script/i.test(d1.descHtml), 'T6 Modrinth 详情简介', 'len=' + (d1.descHtml || '').length + ' url=' + d1.pageUrl);
  ok(d1.ok && d1.pageUrl.startsWith('https://modrinth.com/mod/'), 'T6b Modrinth 外链', d1.pageUrl);
  ok(d1.ok && d1.files.length > 0 && d1.files.every(f => f.ref && f.name), 'T6c 文件列表 ' + (d1.files || []).length + ' 条', d1.files[0] && d1.files[0].name);

  /* T7 CurseForge 详情（简介=summary；完整描述走二阶段 cf-desc） */
  const d2 = await handlers['modrinth:detail']({}, { source: 'curseforge', projectId: r1.hits[0].id, versionId: '26.2-Fabric 0.19.5' });
  ok(d2.ok && d2.descHtml.length > 0 && d2.pageUrl.includes('curseforge.com'), 'T7 CF 详情', 'len=' + (d2.descHtml || '').length + ' url=' + d2.pageUrl + ' slug=' + d2.slug);
  ok(d2.ok && d2.files.length > 0, 'T7b CF 文件列表 ' + (d2.files || []).length + ' 条', d2.files[0] && d2.files[0].name);
  ok(d2.ok && d2.gallery && d2.gallery.length > 0, 'T7c CF 截图 ' + (d2.gallery || []).length + ' 张');
  const cd = await handlers['modrinth:cf-desc']({}, { slug: d2.slug });
  ok(cd.ok && cd.descHtml.length > 100 && !/<script/i.test(cd.descHtml), 'T7d CF 完整描述二阶段', 'len=' + ((cd.descHtml || '') + '').length + (cd.ok ? '' : ' err=' + cd.error));

  /* T8 fileRef 指定文件安装（取文件列表第 2 个，验证非最新文件也能精确安装） */
  const ref = d2.files[1] && d2.files[1].ref;
  if (ref) {
    const r8 = await handlers['modrinth:install-mod']({}, { source: 'curseforge', projectId: r1.hits[0].id, versionId: '26.2-Fabric 0.19.5', instance: inst, fileRef: ref });
    const got8 = fs.existsSync(dest) ? fs.readdirSync(dest).filter(f => f.endsWith('.jar')) : [];
    ok(r8.ok && got8.some(f => f === r8.file) && r8.file !== d2.files[0].name, 'T8 fileRef 精确安装', (r8.ok ? r8.file : r8.error));
  } else ok(false, 'T8 fileRef 精确安装', '文件列表不足 2 条');

  /* 轮末清理 T8 产物 */
  try { fs.rmSync(path.join(gameDir, 'versions', inst), { recursive: true, force: true }); } catch (_) {}

  /* T9 描述翻译（MyMemory 二阶段，整体 40s 超时；片段/整体缓存） */
  const zhCnt = (s) => ((s || '').match(/[\u4e00-\u9fff]/g) || []).length;
  const t9 = await handlers['modrinth:translate']({}, { projectId: r5.hits[0].id });
  ok(t9.ok && zhCnt(t9.descHtml) > 50, 'T9 Modrinth 描述翻译', 'len=' + (t9.descHtml || '').length + ' 中文字数=' + zhCnt(t9.descHtml) + (t9.ok ? '' : ' err=' + t9.error));
  const t9c = await handlers['modrinth:translate']({}, { projectId: r5.hits[0].id });
  ok(t9c.ok && t9c.cached, 'T9b 翻译整体缓存二次命中', 'cached=' + !!t9c.cached);
  ok(d2.ok && d2.tags && d2.tags.some(t => /[\u4e00-\u9fff]/.test(t)), 'T9c CF 分类中文', (d2.tags || []).join('/'));
  const t9d = await handlers['modrinth:translate']({}, { projectId: r1.hits[0].id });
  ok(t9d.ok && zhCnt(t9d.descHtml) > 50, 'T9d CF 完整描述翻译', 'len=' + (t9d.descHtml || '').length + ' 中文字数=' + zhCnt(t9d.descHtml) + (t9d.ok ? '' : ' err=' + t9d.error));

  console.log('----\nRESULT: ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
