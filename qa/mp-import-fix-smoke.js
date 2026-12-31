/* 整合包导入测试报告（2026-11-08）修复冒烟 —— 纯 node，不联网（除本机回环 HTTP）
 *   P1-1 分段下载：本段收满立刻跳出读循环（不再等 FIN）+ 每段空闲超时
 *   P1-2 Fabric / Quilt 官方 maven 加镜像兜底
 *   P2-1 整合包声明的加载器版本真正传给安装器（上游下架时软回退并提示）
 *   P2-2 PCL「打包启动器」包装包（外层 zip 里套 .mrpack）
 *   P2-3 CurseForge 分支 overrides 落实例目录 + 传构建号
 *   P3-1 整合包文件按索引里的 sha1 校验
 *   P3-2 中文包名不再坍缩成下划线（目录 ASCII + 展示名 xlcTitle）
 *   P3-3 进度文案 / 返回值区分 mod 与资源包、光影
 * 运行：node qa/mp-import-fix-smoke.js
 */
const Module = require('module');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const TMP = path.join(os.tmpdir(), 'xlc-mpfix-' + Date.now());
const DATA = path.join(TMP, 'data');
const GAME = path.join(TMP, 'game');
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(GAME, { recursive: true });

/* 必须在 eval main.js 之前设：SMOKE_EARLY 才会读 XLC_DL_IDLE_MS（否则停滞检测要等 25 秒） */
process.env.LMC_DATA_DIR = DATA;
process.env.LMC_SMOKE_UI = '1';
process.env.XLC_DL_IDLE_MS = '800';

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  cond ? pass++ : fail++;
}
const sha1 = (b) => crypto.createHash('sha1').update(b).digest('hex');

/* ---------------- electron 打桩 ---------------- */
const handlers = {};
const openQueue = [];
const electronStub = {
  app: {
    isPackaged: false,
    getPath: () => TMP,
    setPath: () => {},
    whenReady: () => new Promise(() => {}),
    requestSingleInstanceLock: () => true,
    quit() {},
    exit() {},
    disableHardwareAcceleration() {},
    commandLine: { appendSwitch() {} },
    on() {},
    getVersion: () => '1.4'
  },
  BrowserWindow: class { static getAllWindows() { return []; } },
  ipcMain: { handle: (n, f) => { handlers[n] = f; }, on() {} },
  dialog: { showOpenDialog: async () => (openQueue.shift() || { canceled: true }) },
  shell: { openPath: async () => '', openExternal: async () => '', showItemInFolder() {}, trashItem: async () => {} },
  screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1920, height: 1080 } }) },
  nativeTheme: { shouldUseDarkColors: false, on() {} }
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  const p = String(request);
  if (p.startsWith('./')) return origLoad.call(this, path.join(ROOT, p), this);
  return origLoad.apply(this, arguments);
};

const MAIN_SRC = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
const RENDER_SRC = fs.readFileSync(path.join(ROOT, 'src', 'renderer.js'), 'utf8');
const { buildZip } = require(path.join(ROOT, 'zipio.js'));

const scope = eval(MAIN_SRC + `
;({
  packFileBreakdown, modpackLoaderOf, packTitleName, sanitizeVersionId,
  setInstanceTitle, unwrapMrpack, applyPackOverrides, mirrorAltUrl, mapUrl,
  mrDownload, downloadBig, installMcWithLoader, installModrinthIndex,
  setCfg: (o) => Object.assign(config, o),
  setInstallMc: (fn) => { installMcWithLoader = fn; },
  setFabricLike: (fn) => { installFabricLike = fn; },
  setFindInManifest: (fn) => { findInManifest = fn; },
  setDownloadBig: (fn) => { downloadBig = fn; }
})`);

scope.setCfg({ gameDir: GAME });

(async () => {
  /* ============ P1-1 分段下载：收满即走 + 空闲超时 ============ */
  /* 本地 HTTP 服务：按 Range 精确回 206，且**永不 end()**（模拟数据发完但连接一直挂着的 CDN 节点）。
     没修复时 reader.read() 永远等不到 done，Promise.all 不 resolve —— 进度条永久停在某个文件上。 */
  const TOTAL = 9 * 1024 * 1024 + 123;
  const BODY = crypto.randomBytes(TOTAL);
  const srv = http.createServer((req, res) => {
    req.on('error', () => {});
    res.on('error', () => {});
    const stall = req.url.indexOf('/stall') === 0;
    const rm = /bytes=(\d+)-(\d*)/.exec(String(req.headers.range || ''));
    if (rm) {
      const start = parseInt(rm[1], 10);
      const end = rm[2] ? Math.min(parseInt(rm[2], 10), TOTAL - 1) : TOTAL - 1;
      res.writeHead(206, {
        'Content-Range': 'bytes ' + start + '-' + end + '/' + TOTAL,
        'Content-Type': 'application/octet-stream'
      });
      /* 停滞路由要把响应头先刷出去：否则 fetch 连响应都拿不到，卡在更前面一层，
         测的就不是「body 不再来数据」而是「服务端不回响应」了 */
      res.flushHeaders();
      if (!stall) res.write(BODY.subarray(start, end + 1));
      return;             /* 故意不 res.end()：chunked 没有结束块，客户端只能靠「收满本段」自己走 */
    }
    res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
    res.flushHeaders();
    if (!stall) res.write(BODY);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const base = 'http://127.0.0.1:' + PORT;

  const dest1 = path.join(TMP, 'seg.bin');
  const raceTimeout = (p, ms, tag) => Promise.race([
    p,
    new Promise((_, rej) => setTimeout(() => rej(new Error('超过 ' + ms + 'ms 仍未返回（疑似挂死）: ' + tag)), ms))
  ]);

  {
    const t0 = Date.now();
    let got = 0, err = null;
    try { got = await raceTimeout(scope.downloadBig(base + '/file', dest1, null, null), 25000, 'downloadBig'); }
    catch (e) { err = e; }
    const ms = Date.now() - t0;
    ok(!err, 'P1-1 数据发完不关连接时仍能下完（不等 FIN）', err ? err.message : ms + 'ms');
    ok(!err && got === TOTAL, 'P1-1 下载字节数与文件一致', got + '/' + TOTAL);
    ok(fs.existsSync(dest1) && sha1(fs.readFileSync(dest1)) === sha1(BODY), 'P1-1 落盘内容完整（分段拼接没错位）');
    ok(!fs.existsSync(dest1 + '.xlc-tmp'), 'P1-1 完成后清掉 .xlc-tmp');
    ok(!err && ms < 15000, 'P1-1 收满即走、不必等到超时', ms + 'ms（空闲阈值 800ms）');
  }

  {
    const dest2 = path.join(TMP, 'stall.bin');
    const t0 = Date.now();
    let err = null;
    try { await raceTimeout(scope.downloadBig(base + '/stall', dest2, null, null), 30000, 'stall'); }
    catch (e) { err = e; }
    const ms = Date.now() - t0;
    ok(!!err, 'P1-1 真的停滞时会报错退出，不会永久吊住', err && err.message);
    ok(/停滞|stall|超过/.test(String(err && err.message)) && ms < 25000, 'P1-1 停滞在空闲阈值内被掐断',
      ms + 'ms · ' + (err && err.message));
    ok(!fs.existsSync(dest2) && !fs.existsSync(dest2 + '.xlc-tmp'), 'P1-1 失败不留半截文件');
  }

  /* ============ P1-2 加载器 maven 镜像 ============ */
  {
    const f = 'https://maven.fabricmc.net/net/fabricmc/fabric-loader/0.19.5/fabric-loader-0.19.5.jar';
    const q = 'https://maven.quiltmc.org/repository/release/org/quiltmc/quilt-loader/0.20.0/quilt-loader-0.20.0.jar';
    const mixin = 'https://maven.fabricmc.net/net/fabricmc/sponge-mixin/0.12.5/mixin.jar';
    ok(scope.mirrorAltUrl(f) === 'https://bmclapi2.bangbang93.com/maven/net/fabricmc/fabric-loader/0.19.5/fabric-loader-0.19.5.jar',
      'P1-2 兜底地址把 fabric maven 指到 BMCLAPI', scope.mirrorAltUrl(f));
    ok(scope.mirrorAltUrl(q) === 'https://bmclapi2.bangbang93.com/maven/org/quiltmc/quilt-loader/0.20.0/quilt-loader-0.20.0.jar',
      'P1-2 Quilt maven 同样有镜像', scope.mirrorAltUrl(q));
    ok(scope.mirrorAltUrl(mixin) === 'https://bmclapi2.bangbang93.com/maven/net/fabricmc/sponge-mixin/0.12.5/mixin.jar',
      'P1-2 加载器依赖（sponge-mixin / asm 一类）一起镜像', scope.mirrorAltUrl(mixin));
    ok(scope.mirrorAltUrl('https://piston-data.mojang.com/x') === 'https://bmclapi2.bangbang93.com/x',
      'P1-2 原有 Mojang 映射没被改坏');
    scope.setCfg({ source: 'bmclapi' });
    ok(scope.mapUrl(f) === 'https://bmclapi2.bangbang93.com/maven/net/fabricmc/fabric-loader/0.19.5/fabric-loader-0.19.5.jar',
      'P1-2 源选 BMCLAPI 时 mapUrl 也走镜像（以前只换 Mojang 域名）', scope.mapUrl(f));
    scope.setCfg({ source: 'official' });
    ok(scope.mapUrl(f) === f, 'P1-2 源选官方时保持原地址（不强行改源）');
  }

  /* ============ P2-1 加载器版本传递 + 软回退 ============ */
  {
    const deps = [
      [{ minecraft: '26.3', 'fabric-loader': '0.19.5' }, 'fabric', '0.19.5'],
      [{ minecraft: '26.3', 'quilt-loader': '0.20.0' }, 'quilt', '0.20.0'],
      [{ minecraft: '26.3', forge: '47.1.106' }, 'forge', '47.1.106'],
      [{ minecraft: '26.3', neoforge: '21.1.77' }, 'neoforge', '21.1.77'],
      [{ minecraft: '26.3' }, 'vanilla', '']
    ];
    let allOk = true, detail = [];
    for (const [d, wantL, wantB] of deps) {
      const r = scope.modpackLoaderOf(d);
      if (r.loader !== wantL || r.build !== wantB) { allOk = false; detail.push(JSON.stringify(d)); }
    }
    ok(allOk, 'P2-1 从索引 dependencies 读出加载器类型 + 版本', detail.join(' '));
    ok(scope.modpackLoaderOf(null).loader === 'vanilla', 'P2-1 dependencies 缺失时按原版处理');

    const calls = [];
    let mode = 'missing';
    scope.setFindInManifest(async () => ({ id: '26.3' }));
    scope.setFabricLike(async (mc, kind, name, opt) => {
      calls.push(Object.assign({}, opt));
      if (mode === 'missing' && opt && opt.build) {
        const e = new Error('Fabric 未找到加载器版本 ' + opt.build);
        e.buildMissing = true;
        throw e;
      }
      return 'VID-' + (opt && opt.build ? opt.build : 'latest');
    });

    let r1 = null, e1 = null;
    try { r1 = await scope.installMcWithLoader('26.3', 'fabric', 'PCLTest', { build: '0.19.5', buildSoft: true }); }
    catch (e) { e1 = e; }
    ok(!e1 && r1 === 'VID-latest', 'P2-1 声明版本上游已下架 → 软回退到最新并装成功', e1 ? e1.message : r1);
    ok(calls.length === 2 && calls[0].build === '0.19.5' && !calls[1].build,
      'P2-1 第一次按包内版本装、回退那次不带版本', JSON.stringify(calls));

    calls.length = 0;
    mode = 'ok';
    let r2 = null, e2 = null;
    try { r2 = await scope.installMcWithLoader('26.3', 'fabric', 'PCLTest', { build: '0.19.5', buildSoft: true }); }
    catch (e) { e2 = e; }
    ok(!e2 && r2 === 'VID-0.19.5', 'P2-1 版本存在时按包内版本装（不再一律最新）', e2 ? e2.message : r2);
    ok(calls.length === 1 && calls[0].build === '0.19.5', 'P2-1 只调用一次，不触发回退');

    calls.length = 0;
    mode = 'missing';
    let e3 = null;
    try { await scope.installMcWithLoader('26.3', 'fabric', 'PCLTest', { build: '0.19.5' }); }
    catch (e) { e3 = e; }
    ok(!!e3 && /0\.19\.5/.test(e3.message), 'P2-1 界面手选版本（buildSoft=false）装不上时直接报错，不静默换版本', e3 && e3.message);
    ok(calls.length === 1, 'P2-1 非软模式下不重试', 'calls=' + calls.length);

    ok(/installMcWithLoader\(mcVer, loader, name, \{ build: loaderBuild, buildSoft: true \}\)/.test(MAIN_SRC),
      'P2-1 installModrinthIndex 把版本传下去了');
    ok(/installMcWithLoader\(mcVer, loader, name2, \{ build, buildSoft: true \}\)/.test(MAIN_SRC),
      'P2-1 CurseForge 分支的 build 变量不再「算了不用」');
  }

  /* ============ P2-2 包装式导出包 + P2-3 CF overrides 落实例 ============ */
  const innerIndex = {
    formatVersion: 1, game: 'minecraft', versionId: '1.0', name: 'PCLPack',
    dependencies: { minecraft: '26.3', 'fabric-loader': '0.19.5' },
    files: []
  };
  const innerMrpack = buildZip([
    { name: 'modrinth.index.json', data: JSON.stringify(innerIndex) },
    { name: 'overrides/options.txt', data: 'lang:zh_cn\n' },
    { name: 'overrides/config/a.cfg', data: 'A=1\n' }
  ]);
  {
    const outer = buildZip([
      { name: 'modpack.mrpack', data: innerMrpack },
      { name: 'PCL/Setup.ini', data: '[Setup]\n' },
      { name: 'Plain Craft Launcher.exe', data: 'MZ' }
    ]);
    const w = scope.unwrapMrpack(outer);
    ok(!!w && w.entry === 'modpack.mrpack', 'P2-2 从外层包装包里取出内层 .mrpack', w && w.entry);
    ok(!!w && w.buf.length === innerMrpack.length, 'P2-2 取出的内层字节完整');
    let innerIdx = null;
    try { innerIdx = JSON.parse(require(path.join(ROOT, 'zipio.js')).zipReadEntry(w.buf, 'modrinth.index.json').toString('utf8')); }
    catch (_) {}
    ok(!!innerIdx && innerIdx.name === 'PCLPack', 'P2-2 取出的内层是完整可读的 mrpack（索引能解析）', innerIdx && innerIdx.name);
    const plain = buildZip([{ name: 'readme.txt', data: 'no pack' }]);
    ok(scope.unwrapMrpack(plain) === null, 'P2-2 普通压缩包不会被误认成包装包');
  }

  /* 安装器打桩：只建 versions/<id>/<id>.json，模拟「版本装好了」 */
  const makeVersionJson = (id) => {
    const d = path.join(GAME, 'versions', id);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, id + '.json'), JSON.stringify({ id, inheritsFrom: '26.3' }));
    return id;
  };
  let lastInstallArgs = null;

  {
    const packPath = path.join(TMP, 'PCLPack.zip');
    fs.writeFileSync(packPath, buildZip([
      { name: 'modpack.mrpack', data: innerMrpack },
      { name: 'PCL/Setup.ini', data: '[Setup]\n' },
      { name: 'Plain Craft Launcher.exe', data: 'MZ' }
    ]));
    scope.setInstallMc(async (mc, loader, name, opt) => { lastInstallArgs = { mc, loader, name, opt }; return makeVersionJson(name); });
    openQueue.push({ canceled: false, filePaths: [packPath] });
    const rr = await handlers['modpack:import']();
    ok(!!rr && rr.ok === true, 'P2-2 包装包能完整走通导入（以前直接报「无法识别」）', rr && (rr.error || rr.versionId));
    ok(!!rr && rr.wrapped === 'modpack.mrpack', 'P2-2 返回里标明用了内层包', rr && rr.wrapped);
    const inst = path.join(GAME, 'versions', String(rr && rr.versionId));
    ok(fs.existsSync(path.join(inst, 'options.txt')), 'P2-2 内层 overrides 落到实例目录', rr && rr.versionId);
    ok(fs.existsSync(path.join(inst, 'config', 'a.cfg')), 'P2-2 二级目录同样落地');
    ok(fs.existsSync(path.join(inst, 'mods')), 'P2-2 预建 mods/（隔离判定成立）');
    ok(!fs.existsSync(path.join(GAME, 'options.txt')), 'P2-2 不再污染游戏根目录');
    ok(!!lastInstallArgs && lastInstallArgs.opt && lastInstallArgs.opt.build === '0.19.5',
      'P2-1/P2-2 包装包内层声明的加载器版本也传到了安装器', JSON.stringify(lastInstallArgs && lastInstallArgs.opt));
  }

  {
    /* CurseForge：manifest 里声明 forge 构建号，overrides 必须落实例目录 */
    const cf = buildZip([
      {
        name: 'manifest.json',
        data: JSON.stringify({
          manifestType: 'minecraftModpack', manifestVersion: 1,
          name: 'CFPack', version: '1.0',
          minecraft: { version: '1.20.1', modloaders: [{ id: 'forge-47.1.106', primary: true }] },
          files: [{ projectID: 1, fileID: 2 }],
          overrides: 'overrides'
        })
      },
      { name: 'overrides/options.txt', data: 'cf:1\n' },
      { name: 'overrides/config/b.cfg', data: 'B=2\n' },
      { name: 'overrides/../evil.txt', data: 'nope' }
    ]);
    const cfPath = path.join(TMP, 'CFPack.zip');
    fs.writeFileSync(cfPath, cf);
    lastInstallArgs = null;
    openQueue.push({ canceled: false, filePaths: [cfPath] });
    const rr = await handlers['modpack:import']();
    ok(!!rr && rr.ok === true, 'P2-3 CurseForge 整合包导入成功', rr && (rr.error || rr.versionId));
    const vid = rr && rr.versionId;
    const inst = vid ? path.join(GAME, 'versions', vid) : '';
    ok(!!vid && fs.existsSync(path.join(inst, 'options.txt')), 'P2-3 overrides 落到实例目录（不再写游戏根目录）', vid);
    ok(!!vid && fs.existsSync(path.join(inst, 'mods')), 'P2-3 预建 mods/，实例才会被判为隔离');
    ok(!fs.existsSync(path.join(GAME, 'options.txt')), 'P2-3 游戏根目录保持干净');
    ok(!fs.existsSync(path.join(GAME, 'evil.txt')) && !fs.existsSync(path.join(TMP, 'evil.txt')),
      'P2-3 overrides 里的 .. 越界条目被丢弃');
    ok(!!lastInstallArgs && lastInstallArgs.opt && lastInstallArgs.opt.build === '47.1.106',
      'P2-3 forge 构建号传进安装器（以前算了不用）', JSON.stringify(lastInstallArgs && lastInstallArgs.opt));
    ok(/prepareInstallSlot\(config\.gameDir, name2\)/.test(MAIN_SRC), 'P2-3 CF 分支补上重名实例的友好提示');
  }

  /* ============ P3-1 整合包文件 sha1 校验 ============ */
  {
    const dest = path.join(TMP, 'mod.jar');
    const good = Buffer.from('real-mod-content');
    const badSha = sha1(Buffer.from('other'));
    scope.setDownloadBig(async (_u, d) => { fs.writeFileSync(d, good); return good.length; });
    let e1 = null;
    try { await scope.mrDownload('https://cdn.modrinth.com/data/x/versions/y/mod.jar', dest, null, null, badSha); }
    catch (e) { e1 = e; }
    ok(!!e1 && /SHA1 校验失败/.test(e1.message), 'P3-1 sha1 不符时明确报错', e1 && e1.message);
    ok(!fs.existsSync(dest), 'P3-1 校验失败的坏文件被删掉（不会静默落盘）');

    let e2 = null;
    try { await scope.mrDownload('https://cdn.modrinth.com/data/x/versions/y/mod.jar', dest, null, null, sha1(good)); }
    catch (e) { e2 = e; }
    ok(!e2 && fs.existsSync(dest) && fs.readFileSync(dest).equals(good), 'P3-1 sha1 相符时正常保留', e2 && e2.message);

    let e3 = null;
    try { await scope.mrDownload('https://cdn.modrinth.com/data/x/versions/y/mod2.jar', path.join(TMP, 'mod2.jar'), null, null, null); }
    catch (e) { e3 = e; }
    ok(!e3, 'P3-1 索引没给 sha1 时照常下载（不强制）', e3 && e3.message);
    ok(/\(f\.hashes && f\.hashes\.sha1\) \|\| null/.test(MAIN_SRC), 'P3-1 整合包下载把索引里的 sha1 传下去了');
  }

  /* ============ P3-2 中文包名：目录 ASCII + 展示名 ============ */
  {
    ok(scope.packTitleName('PCL导出包测试') === 'PCL导出包测试', 'P3-2 展示名保留中文', scope.packTitleName('PCL导出包测试'));
    const dirty = scope.packTitleName('a/b\\c:d*e?f"g<h>i|j');
    ok(!/[\\/:*?"<>|]/.test(dirty), 'P3-2 展示名去掉路径分隔符与通配符', dirty);
    ok(scope.sanitizeVersionId('PCL导出包测试') === 'PCL_', 'P3-2 目录名仍走 ASCII 清洗（避免编码问题）', scope.sanitizeVersionId('PCL导出包测试'));

    makeVersionJson('PCL_');
    await scope.setInstanceTitle('PCL_', 'PCL导出包测试');
    const j = JSON.parse(fs.readFileSync(path.join(GAME, 'versions', 'PCL_', 'PCL_.json'), 'utf8'));
    ok(j.xlcTitle === 'PCL导出包测试', 'P3-2 展示名写进版本 json 的 xlcTitle', j.xlcTitle);
    ok(/title: \(typeof json\.xlcTitle === 'string' \? json\.xlcTitle : ''\)/.test(MAIN_SRC),
      'P3-2 dir:scan 把 xlcTitle 带给界面');

    const m = RENDER_SRC.match(/function instName\(v\) \{[\s\S]*?\r?\n\}/);
    ok(!!m, 'P3-2 渲染层有统一的显示名函数 instName');
    if (m) {
      const f = eval('(function(S){' + m[0] + ';return instName;})')({ installed: [{ id: 'PCL_', title: 'PCL导出包测试' }] });
      ok(f({ id: 'PCL_', title: 'PCL导出包测试' }) === 'PCL导出包测试', 'P3-2 界面显示中文名');
      ok(f({ id: 'PCL_' }) === 'PCL_', 'P3-2 没有展示名时回退到目录名');
      ok(f('PCL_') === 'PCL导出包测试', 'P3-2 传字符串 id 也能查到展示名');
    }
    ok((RENDER_SRC.match(/esc\(instName\(/g) || []).length >= 3,
      'P3-2 版本下拉 / 版本行 / 实例页统一走显示名', (RENDER_SRC.match(/esc\(instName\(/g) || []).length + ' 处');
  }

  /* ============ P3-3 进度口径 ============ */
  {
    const files = []
      .concat(Array.from({ length: 65 }, (_, i) => ({ path: 'mods/m' + i + '.jar' })))
      .concat(Array.from({ length: 13 }, (_, i) => ({ path: 'resourcepacks/r' + i + '.zip' })))
      .concat(Array.from({ length: 2 }, (_, i) => ({ path: 'shaderpacks/s' + i + '.zip' })))
      .concat([{ path: 'options.txt' }]);
    const b = scope.packFileBreakdown(files);
    ok(b.mod === 65 && b.rp === 13 && b.sp === 2 && b.other === 1, 'P3-3 按目录分类统计',
      JSON.stringify({ mod: b.mod, rp: b.rp, sp: b.sp, other: b.other }));
    ok(b.label === 'mod 65 · 资源包 13 · 光影 2 · 其它 1', 'P3-3 进度文案带上构成', b.label);
    ok(scope.packFileBreakdown([]).label === '', 'P3-3 空列表不产生多余文案');
    ok(/mods: brk\.mod, files: files\.length/.test(MAIN_SRC), 'P3-3 返回值里 mods 只算 mods/ 下的文件（不再报 80 个 MOD）');
    ok(/'（' \+ brk\.label \+ '）'/.test(MAIN_SRC), 'P3-3 进度条文案复用同一份构成');
  }

  /* ============ 结构兜底 ============ */
  {
    ok(/if \(got >= need\) break;/.test(MAIN_SRC), 'P1-1 分段读循环内有「收满即走」');
    ok(/const need = end \+ 1 - start;/.test(MAIN_SRC), 'P1-1 分段长度按本段应有字节数判定');
    ok((MAIN_SRC.match(/DL_IDLE_MS/g) || []).length >= 4, 'P1-1 单流与分段都有空闲超时阈值');
    ok(/e\.stalled = true/.test(MAIN_SRC) && /\.stalled/.test(MAIN_SRC), 'P1-1 停滞与用户取消可区分');
    ok(/unwrapMrpack\(rawBuf\)/.test(MAIN_SRC), 'P2-2 导入链里接上了包装包解包');
  }

  console.log('\n=== ' + pass + '/' + (pass + fail) + ' PASS ===');
  try { srv.close(); } catch (_) {}
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {}
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.log('FAIL 未捕获异常 — ' + (e && e.stack || e));
  console.log('\n=== ' + pass + '/' + (pass + fail + 1) + ' PASS ===');
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {}
  process.exit(1);
});
