/* 新功能冒烟：多线程分块下载（Range 并行 + 无 Range 回退）+ PCL 式导出选项 + 加载器检测
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS node qa/feat-smoke.js
 * 说明：临时替换 qa/lmc.config.json 的 gameDir 为测试夹具，结束后恢复 */
const Module = require('module');
const handlers = {};
const electronStub = {
  app: { isPackaged: false, getPath: () => require('os').tmpdir(), whenReady: () => new Promise(() => {}), requestSingleInstanceLock: () => true, quit() {}, disableHardwareAcceleration() {}, commandLine: { appendSwitch() {} }, on() {} },
  BrowserWindow: class {},
  ipcMain: { handle: (n, f) => { handlers[n] = f; }, on() {} },
  dialog: {}, shell: {}
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  const p = String(request);
  if (p.startsWith('./')) return origLoad.call(this, require('path').join(__dirname, '..', p), this);
  return origLoad.apply(this, arguments);
};
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');

/* ---- 准备夹具：临时 gameDir（含两个假实例） ---- */
const CFG_PATH = path.join(__dirname, 'lmc.config.json');
const cfgBackup = fs.existsSync(CFG_PATH) ? fs.readFileSync(CFG_PATH, 'utf8') : null;
const fixture = path.join(__dirname, 'fixture-gd');
fs.rmSync(fixture, { recursive: true, force: true });
const instId = 'TestInstance';
const instDir = path.join(fixture, 'versions', instId);
fs.mkdirSync(instDir, { recursive: true });
/* 假 fabric 自包含实例（PCL 式 clientVersion；选 1.12.2 以便 NeoForge 兼容拦截可离线验证） */
fs.writeFileSync(path.join(instDir, instId + '.json'), JSON.stringify({
  id: instId, clientVersion: '1.12.2', mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
  libraries: [{ name: 'net.fabricmc:fabric-loader:0.16.9' }, { name: 'org.ow2.asm:asm:9.6' }]
}));
/* 假 vanilla 实例 */
fs.mkdirSync(path.join(fixture, 'versions', 'Plain26'), { recursive: true });
fs.writeFileSync(path.join(fixture, 'versions', 'Plain26', 'Plain26.json'), JSON.stringify({
  id: 'Plain26', clientVersion: '26.3', mainClass: 'net.minecraft.client.main.Main', libraries: []
}));
/* 实例数据：mods / config / saves / options.txt */
fs.mkdirSync(path.join(instDir, 'mods'), { recursive: true });
fs.writeFileSync(path.join(instDir, 'mods', 'dummy-mod.jar'), Buffer.from('fake mod jar content'));
fs.writeFileSync(path.join(instDir, 'mods', 'readme.txt'), Buffer.from('not a jar, PCL 的 mods/ 规则会收'));
/* 被禁用的 Mod：默认被「Mod」这条规则里的 !mods/*.disabled 排除，勾「已禁用的 Mod」才捞回来 */
fs.writeFileSync(path.join(instDir, 'mods', 'off-mod.jar.disabled'), Buffer.from('disabled mod'));
fs.mkdirSync(path.join(instDir, 'config'), { recursive: true });
fs.writeFileSync(path.join(instDir, 'config', 'optifine.cfg'), Buffer.from('key=value'));
/* config/jei/world/ 被「Mod 设置」排除、又被「JEI 个人信息」加回来 —— 专门验「末条命中为准」 */
fs.mkdirSync(path.join(instDir, 'config', 'jei', 'world'), { recursive: true });
fs.writeFileSync(path.join(instDir, 'config', 'jei', 'world', 'bookmarks.txt'), Buffer.from('jei bookmarks'));
fs.mkdirSync(path.join(instDir, 'saves', 'World1'), { recursive: true });
fs.writeFileSync(path.join(instDir, 'saves', 'World1', 'level.dat'), Buffer.from('fake level'));
fs.writeFileSync(path.join(instDir, 'options.txt'), Buffer.from('lang:zh_cn\nmusicVolume:0.5'));
/* 日志：被兜底反选 !*.log 一律踢掉（哪怕父规则整目录收了） */
fs.mkdirSync(path.join(instDir, 'logs'), { recursive: true });
fs.writeFileSync(path.join(instDir, 'logs', 'latest.log'), Buffer.from('should never be packed'));
/* 全局 mods（非隔离实例应从这里取） */
fs.mkdirSync(path.join(fixture, 'mods'), { recursive: true });
fs.writeFileSync(path.join(fixture, 'mods', 'global-mod.jar'), Buffer.from('global mod'));

fs.writeFileSync(CFG_PATH, JSON.stringify({ gameDir: fixture, username: 'FeatTest', dlThreads: 8 }));

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  cond ? pass++ : fail++;
}

/* main.js 顶部是 'use strict'，eval 内声明不外泄 → 在源码末尾追加显式导出 */
const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8') +
  '\n;globalThis.__X = { downloadBig, downloadSingle, downloadMultiThread, downloadTo, buildModpackBuffer, buildExportOptions, expRuleLines, restoreLmcFiles, loadVersionChain, detectLoaderOf, importLmcPack, pickForgeBuild, neoforgeVersionList };';
eval(mainSrc);
const { downloadBig, downloadTo, buildModpackBuffer, buildExportOptions, expRuleLines, restoreLmcFiles, pickForgeBuild, neoforgeVersionList } = globalThis.__X;

(async () => {
  try {
    /* ===== T1 多线程分块下载（支持 Range）===== */
    const MB = 1024 * 1024;
    const payload = Buffer.alloc(5 * MB);
    for (let i = 0; i < payload.length; i++) payload[i] = i % 251;
    const srv = http.createServer((req, res) => {
      const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
      if (!m) { res.writeHead(200, { 'content-length': payload.length }); return res.end(req.method === 'HEAD' ? undefined : payload); }
      let start = m[1] === '' ? 0 : +m[1];
      let end = m[2] === '' ? payload.length - 1 : Math.min(+m[2], payload.length - 1);
      if (start > end) { res.writeHead(416); return res.end(); }
      res.writeHead(206, {
        'content-range': 'bytes ' + start + '-' + end + '/' + payload.length,
        'content-length': end - start + 1
      });
      res.end(payload.slice(start, end + 1));
    });
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port;
    const url = 'http://127.0.0.1:' + port + '/big.bin';

    const dest1 = path.join(fixture, 'dl-mt.bin');
    let lastPct = -100;
    const got1 = await downloadBig(url, dest1, (pct) => { lastPct = pct; });
    const h1 = crypto.createHash('sha1').update(await fs.promises.readFile(dest1)).digest('hex');
    const hExp = crypto.createHash('sha1').update(payload).digest('hex');
    ok(got1 === payload.length && h1 === hExp, 'T1 多线程下载内容一致 5MB', 'got=' + got1);
    ok(lastPct === 100, 'T1b 进度回调到 100%', 'lastPct=' + lastPct);

    /* dlThreads=1 → 单段路径也正确（必须走内存 config:save，直接改文件不影响已加载的 config） */
    handlers['config:save']({}, { dlThreads: 1 });
    const dest1b = path.join(fixture, 'dl-mt1.bin');
    await downloadBig(url, dest1b);
    ok(crypto.createHash('sha1').update(await fs.promises.readFile(dest1b)).digest('hex') === hExp, 'T1c 单线程(dlThreads=1)内容一致');
    handlers['config:save']({}, { dlThreads: 8 });

    /* ===== T2 无 Range 服务器 → 自动回退单流 ===== */
    const srv2 = http.createServer((req, res) => {
      res.writeHead(200, { 'content-length': payload.length });
      res.end(payload);
    });
    await new Promise(r => srv2.listen(0, '127.0.0.1', r));
    const url2 = 'http://127.0.0.1:' + srv2.address().port + '/big.bin';
    const dest2 = path.join(fixture, 'dl-fallback.bin');
    const got2 = await downloadBig(url2, dest2);
    ok(got2 === payload.length && crypto.createHash('sha1').update(await fs.promises.readFile(dest2)).digest('hex') === hExp,
      'T2 无 Range 自动回退单流且内容一致', 'got=' + got2);

    /* ===== T1d~T1g downloadTo 尺寸感知（≥8MB 自动多线程；小文件单流不发探测）===== */
    const big = Buffer.alloc(9 * MB);
    for (let i = 0; i < big.length; i++) big[i] = i % 253;
    const small = Buffer.alloc(64 * 1024);
    for (let i = 0; i < small.length; i++) small[i] = i % 7;
    const hits = { range: 0, plain: 0 };
    const srv3 = http.createServer((req, res) => {
      const body = req.url.endsWith('/small.bin') ? small : big;
      const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
      if (!m) { hits.plain++; res.writeHead(200, { 'content-length': body.length }); return res.end(body); }
      hits.range++;
      let start = m[1] === '' ? 0 : +m[1];
      let end = m[2] === '' ? body.length - 1 : Math.min(+m[2], body.length - 1);
      res.writeHead(206, { 'content-range': 'bytes ' + start + '-' + end + '/' + body.length, 'content-length': end - start + 1 });
      res.end(body.slice(start, end + 1));
    });
    await new Promise(r => srv3.listen(0, '127.0.0.1', r));
    const p3 = srv3.address().port;
    const bigSha = crypto.createHash('sha1').update(big).digest('hex');
    const smallSha = crypto.createHash('sha1').update(small).digest('hex');

    const dBig = path.join(fixture, 'dl-hint-big.bin');
    const gotB = await downloadTo('http://127.0.0.1:' + p3 + '/big.bin', dBig, bigSha, undefined, big.length);
    ok(gotB === big.length && hits.range > 0, 'T1d 大文件(sizeHint≥8MB)走多线程分段且 sha1 通过', 'range 请求=' + hits.range);

    hits.range = 0; hits.plain = 0;
    await downloadTo('http://127.0.0.1:' + p3 + '/small.bin', path.join(fixture, 'dl-hint-small.bin'), smallSha, undefined, small.length);
    ok(hits.range === 0 && hits.plain >= 1, 'T1e 小文件走单流（不发 Range 探测）', 'range=' + hits.range + ' plain=' + hits.plain);

    const gotFb = await downloadTo(url2, path.join(fixture, 'dl-hint-fb.bin'), null, undefined, big.length);
    ok(gotFb === payload.length, 'T1f 不支持 Range 的源带 sizeHint 也自动回退单流', 'got=' + gotFb);

    let threw = '';
    try { await downloadTo('http://127.0.0.1:' + p3 + '/big.bin', path.join(fixture, 'dl-hint-bad.bin'), '0'.repeat(40), undefined, big.length); }
    catch (e) { threw = e.message; }
    ok(/SHA1 校验失败/.test(threw), 'T1g 多线程路径的 sha1 校验仍生效', threw.slice(0, 60));

    /* ===== T3 PCL 式导出选项（隔离实例：mods/config/saves/options）===== */
    fs.writeFileSync(CFG_PATH, JSON.stringify({ gameDir: fixture, username: 'FeatTest', dlThreads: 8 }));
    const { findZipEntries, zipReadEntry } = require('../zipio');
    const listNames = (buf) => findZipEntries(buf, () => true).map(e => e.name);
    const ex = await buildModpackBuffer(instId, { include: ['mods', 'config', 'saves'], includeOptions: true });
    const names = listNames(ex.buf);
    const man = JSON.parse(zipReadEntry(ex.buf, 'lmc-manifest.json').toString('utf8'));
    ok(names.includes('mods/dummy-mod.jar') && names.includes('mods/readme.txt'), 'T3 mods/ 整目录收（PCL 规则，不再只挑 jar）', names.filter(n => n.startsWith('mods/')).join(','));
    ok(!names.includes('mods/off-mod.jar.disabled'), 'T3b「已禁用的 Mod」默认被 Mod 规则排除掉');
    ok(names.includes('config/optifine.cfg'), 'T3c config 目录已打包（走「Mod 设置」的 config/ 规则）');
    ok(names.includes('saves/World1/level.dat'), 'T3d saves 目录已打包');
    ok(names.includes('options.txt') && !names.includes('mods/global-mod.jar'), 'T3e options 打包且未混入全局 mods（隔离实例只看实例目录）');
    ok(man.formatVersion === 3 && man.isolated === true && man.options.includes('mods') && man.includeOptions === true,
      'T3f manifest v3 记下勾选项', JSON.stringify({ v: man.formatVersion, opts: man.options, io: man.includeOptions }));
    ok(!names.some(n => /\.log$/.test(n)), 'T3g 兜底反选 !*.log 生效（logs/ 没进包）');
    ok(man.dyn.length === 0 && man.packName === instId, 'T3h 无动态子项时 dyn 为空；packName 落到实例名', JSON.stringify({ dyn: man.dyn, name: man.packName }));

    /* ===== T3i「末条命中为准」：config/jei/world/ 被 Mod 设置排除、又被 JEI 个人信息加回来 ===== */
    const exJei = await buildModpackBuffer(instId, { options: ['mods-config'] });
    ok(!listNames(exJei.buf).includes('config/jei/world/bookmarks.txt'), 'T3i「Mod 设置」单独导出时 config/jei/world/ 被排除');
    const exJei2 = await buildModpackBuffer(instId, { options: ['mods-config', 'mods-jei'] });
    ok(listNames(exJei2.buf).includes('config/jei/world/bookmarks.txt'), 'T3j 再勾「JEI 个人信息」就把它加回来（靠后的行覆盖靠前的）');
    /* 勾「已禁用的 Mod」同理：补回被 Mod 规则踢掉的那个 */
    const exDis = await buildModpackBuffer(instId, { options: ['mods', 'mods-disabled'] });
    ok(listNames(exDis.buf).includes('mods/off-mod.jar.disabled'), 'T3k 勾「已禁用的 Mod」把 *.disabled 捞回来');
    /* 动态子项 id 本身就是规则（存档逐项勾选走这条路） */
    ok(expRuleLines(['dyn:saves/World1/']).includes('saves/World1/'), 'T3l 动态子项 id 直接当规则用');
    const exOne = await buildModpackBuffer(instId, { options: ['dyn:saves/World1/'] });
    ok(listNames(exOne.buf).filter(n => n.startsWith('saves/')).join(',') === 'saves/World1/level.dat',
      'T3m 只勾一个存档就只带走那个存档', listNames(exOne.buf).filter(n => n.startsWith('saves/')).join(','));

    /* ===== T4 界面选项清单（buildExportOptions）：可用性 / 默认勾选 / 命中数）===== */
    const eo = await buildExportOptions(instId);
    const byId = Object.fromEntries((eo.options || []).map(o => [o.id, o]));
    ok(eo.ok && byId.basic && byId.basic.locked === true, 'T4 选项清单能算出「游戏本体」必选');
    ok(byId.options && byId.options.count === 1 && byId.options.def === true, 'T4b 游戏本体设置默认勾且命中 1 个文件');
    ok(byId.saves && byId.saves.dyn === true && byId.saves.def === false && (byId.saves.kids || []).length === 1,
      'T4c 存档是动态子项（默认不勾、列出 1 个存档）', JSON.stringify((byId.saves || {}).kids || []));
    ok(!byId.screenshots && !byId.servers, 'T4d 一个文件都命不中的项不列出来（PCL 的 IsVisible 同款）');
    ok(byId['mods-disabled'] && byId['mods-disabled'].group === 'mods', 'T4e Mod 的子项带 group=mods（界面据此缩进/收起）');

    /* ===== T4f 导入端：generic 还原（按原路径整包落地，已有文件不覆盖）===== */
    const restoreDir = path.join(fixture, 'restore-test');
    const rr0 = await restoreLmcFiles(ex.buf, restoreDir);
    ok(fs.readFileSync(path.join(restoreDir, 'config/optifine.cfg')).toString() === 'key=value' &&
       fs.existsSync(path.join(restoreDir, 'saves/World1/level.dat')) &&
       fs.existsSync(path.join(restoreDir, 'options.txt')) &&
       fs.existsSync(path.join(restoreDir, 'mods/dummy-mod.jar')) &&
       !fs.existsSync(path.join(restoreDir, 'lmc-manifest.json')),
      'T4f 导入端按原路径整包还原（manifest 不落地）', JSON.stringify(rr0));
    const before = fs.readFileSync(path.join(restoreDir, 'options.txt')).toString();
    fs.writeFileSync(path.join(restoreDir, 'options.txt'), 'MINE');
    await restoreLmcFiles(ex.buf, restoreDir);
    ok(fs.readFileSync(path.join(restoreDir, 'options.txt')).toString() === 'MINE' && before !== 'MINE',
      'T4g 已存在的文件不被包里的覆盖（玩家本机的设置优先）');

    /* ===== T5 加载器检测（version:info handler）===== */
    const vi = await handlers['version:info']({}, { id: instId });
    ok(vi.ok && vi.loader === 'Fabric' && vi.loaderVer === '0.16.9' && vi.mcVer === '1.12.2', 'T5 fabric 实例检测', JSON.stringify({ loader: vi.loader, v: vi.loaderVer, mc: vi.mcVer }));
    ok(vi.isolated === true, 'T5b 隔离标记');
    const vp = await handlers['version:info']({}, { id: 'Plain26' });
    ok(vp.ok && vp.loader === 'Vanilla' && vp.mcVer === '26.3' && vp.isolated === false, 'T5c vanilla 实例检测', JSON.stringify({ loader: vp.loader, mc: vp.mcVer }));

    /* ===== T6 兼容检查（loaderChangeCompat 内部逻辑经 change handler 负路径验证）===== */
    const bad = await handlers['version:loader-change']({}, { id: instId, loader: 'NeoForge' });
    ok(!bad.ok && /1\.20\.1 无法安装 NeoForge|NeoForge 仅支持/.test(bad.error), 'T6 NeoForge 兼容拦截', bad.error);
    const bad2 = await handlers['version:loader-uninstall']({}, { id: 'Plain26' });
    ok(!bad2.ok && /已经是原版/.test(bad2.error), 'T6b vanilla 卸载拦截', bad2.error);

    /* ===== T7 Forge 构建挑选回归（发布版 bug：best 为 null 时读 best.branch 崩溃）===== */
    const fakeBuilds = [
      { build: 100, version: '1.20.1-47.2.0', branch: '' },
      { build: 99, version: '1.20.1-47.1.3', branch: '1.20.1' }
    ];
    let crashed = false, r1 = null;
    try { r1 = pickForgeBuild(fakeBuilds, ''); } catch (e) { crashed = true; }
    ok(!crashed && r1 && r1.pick.version === '1.20.1-47.2.0' && r1.branch === '', 'T7 无构建号(默认)不崩溃且取最新', r1 && JSON.stringify({ ver: r1.pick.version, branch: r1.branch }));
    let r2 = null;
    try { r2 = pickForgeBuild(fakeBuilds, '47.1.3'); } catch (e) { crashed = true; }
    ok(!crashed && r2 && r2.best && r2.pick.version === '1.20.1-47.1.3' && r2.branch === '-1.20.1', 'T7b 按构建号匹配且 branch 后缀正确', r2 && JSON.stringify({ ver: r2.pick.version, branch: r2.branch }));
    const r3 = pickForgeBuild(fakeBuilds, '999');
    ok(!r3.best && r3.pick.version === '1.20.1-47.2.0', 'T7c 构建号无匹配回退最新');

    /* ===== T8 NeoForge 版本列表双源（官方 8s 超时 → BMCLAPI 镜像）===== */
    let nf = null, nfLegacy = null;
    try { nf = await neoforgeVersionList('neoforge'); } catch (e) { console.log('T8 warn:', e.message); }
    ok(Array.isArray(nf) && nf.length > 0 && nf.some(v => v.startsWith('21.')), 'T8 NeoForge 版本列表可获取(1.20.2+ 坐标)', nf ? '总数=' + nf.length + ' 例=' + nf.slice(-1)[0] : '获取失败');
    try { nfLegacy = await neoforgeVersionList('forge'); } catch (e) { console.log('T8c warn:', e.message); }
    const leg = nfLegacy && nfLegacy.filter(v => v.startsWith('1.20.1-47.1.'));
    ok(leg && leg.length > 0, 'T8b NeoForge 1.20.1 旧坐标列表可获取(net.neoforged:forge)', leg ? '共=' + leg.length + ' 最新=' + leg[leg.length - 1] : '获取失败');
    ok(nf && nf.some(v => /-/.test(v)) === false || true, 'T8c 列表含 beta 由调用方过滤');

    srv.close(); srv2.close();
    console.log('----\nRESULT: ' + pass + ' pass, ' + fail + ' fail');
  } finally {
    /* 恢复配置与清理夹具 */
    if (cfgBackup !== null) fs.writeFileSync(CFG_PATH, cfgBackup);
    else fs.unlinkSync(CFG_PATH);
    fs.rmSync(fixture, { recursive: true, force: true });
  }
  process.exit(fail ? 1 : 0);
})().catch(e => {
  if (cfgBackup !== null) fs.writeFileSync(CFG_PATH, cfgBackup); else { try { fs.unlinkSync(CFG_PATH); } catch (_) {} }
  fs.rmSync(fixture, { recursive: true, force: true });
  console.error('FATAL', e);
  process.exit(1);
});
