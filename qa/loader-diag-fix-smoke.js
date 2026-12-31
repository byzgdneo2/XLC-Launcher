/* 审计报告（1988 项 / 2026-12-02）T2 + T3 修复冒烟 —— 离线跑，不联网
 *
 * T2（中）Quilt 加载器自愈下载路径 404：
 *   loaderJarFor() 里 Quilt 的仓库路径拼成了 net/quiltmc/quilt-loader/...，
 *   而 Quilt 的 maven 坐标是 org.quiltmc:quilt-loader（net/quiltmc 在 maven 上 404）。
 *   → 自愈下载必然失败，Quilt 实例起不来；兜底③「本地下过哪个版本就用哪个」
 *     也扫 libraries/net/quiltmc/，永远扫不到真实位置 libraries/org/quiltmc/。
 *
 * T3（低-中）诊断卡仍全文读取崩溃报告：
 *   diagnoseGameCrash() 用 readFileSync 全文读，几百 MB 的报告会撑爆内存
 *   （导出功能早已改成 readFileHead，只读开头 256KB，诊断卡却没跟上）。
 *
 * 运行：node qa/loader-diag-fix-smoke.js
 */
const Module = require('module');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');

/* ---------- electron 桩：只求 main.js 能被 eval 出来，不启窗口 ---------- */
const handlers = {};
const electronStub = {
  app: {
    isPackaged: false,
    getPath: () => os.tmpdir(),
    setPath: () => {},
    whenReady: () => new Promise(() => {}),
    requestSingleInstanceLock: () => true,
    quit() {}, exit() {}, disableHardwareAcceleration() {},
    commandLine: { appendSwitch() {} }, on() {}, getVersion: () => '1.5',
    getName: () => 'XLC', isHidden: () => false, focus() {}
  },
  BrowserWindow: class { static getAllWindows() { return []; } },
  BrowserView: class {},
  ipcMain: { handle: (n, f) => { handlers[n] = f; }, on() {}, removeHandler() {} },
  dialog: { showOpenDialog: async () => ({ canceled: true }), showMessageBox: async () => ({ response: 0 }) },
  shell: { openPath: async () => '', openExternal: async () => '', showItemInFolder() {}, trashItem: async () => {} },
  Menu: { buildFromTemplate: () => ({ popup() {} }), setApplicationMenu() {} },
  Tray: class {}, nativeImage: { createFromPath: () => ({}) },
  protocol: { registerSchemesAsPrivileged() {}, handle() {} },
  screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1920, height: 1080 } }) },
  session: { defaultSession: { setProxy() {}, webRequest: { onBeforeSendHeaders() {} } } }
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  const p = String(request);
  if (p.startsWith('./')) return origLoad.call(this, require('path').join(__dirname, '..', p), this);
  return origLoad.apply(this, arguments);
};

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + detail : ''));
  cond ? pass++ : fail++;
}

const ROOT = path.join(__dirname, '..');
const MAIN_SRC = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');

/* ---------- 本地假 meta / maven：loaderJarFor 的联网分支必须能离线打桩 ---------- */
const FAKE_QV = '0.30.2';
const FAKE_FV = '0.16.9';
let httpSrv = null, fakeBase = '';
function startFake() {
  return new Promise((resolve) => {
    httpSrv = http.createServer((req, res) => {
      const u = req.url || '';
      const send = (code, body, type) => {
        res.writeHead(code, { 'Content-Type': type || 'application/json' });
        res.end(body);
      };
      /* 加载器元数据：/v2/versions/loader/... 与 /v3/versions/loader/... */
      if (/\/versions\/loader\//.test(u)) {
        const q = /\/v3\//.test(u) ? FAKE_QV : FAKE_FV;
        return send(200, JSON.stringify([{ loader: { version: q } }]));
      }
      /* maven 仓库：只认 org/quiltmc 与 net/fabricmc 两条正确路径 */
      if (/\/maven\//.test(u) || /repository\/release\//.test(u)) {
        const p = u.replace(/^.*\/maven\//, '');
        if (/^org\/quiltmc\/quilt-loader\//.test(p) || /^net\/fabricmc\/fabric-loader\//.test(p)) {
          return send(200, 'JAR-BYTES', 'application/octet-stream');
        }
        return send(404, 'not found', 'text/plain');
      }
      send(404, 'not found', 'text/plain');
    });
    httpSrv.listen(0, '127.0.0.1', () => {
      fakeBase = 'http://127.0.0.1:' + httpSrv.address().port;
      resolve(fakeBase);
    });
  });
}

(async () => {
  const base = await startFake();
  /* 打桩开关：--lmc-smoke 让 SMOKE_EARLY 为真，XLC_SMOKE_LOADER_META / XLC_SMOKE_MAVEN 改写基址 */
  process.argv.push('--lmc-smoke');
  process.env.XLC_SMOKE_LOADER_META = base + '/v2';
  process.env.XLC_SMOKE_MAVEN = base + '/maven';

  const DATA = path.join(os.tmpdir(), 'xlc-loaderdiag-data-' + Date.now());
  const GAME = path.join(os.tmpdir(), 'xlc-loaderdiag-game-' + Date.now());
  fs.mkdirSync(DATA, { recursive: true });
  fs.mkdirSync(GAME, { recursive: true });
  process.env.LMC_DATA_DIR = DATA;

  const scope = eval(MAIN_SRC + `
;({ loaderJarFor, diagnoseGameCrash, readFileHead, QUILT_META_BASE, MAVEN_QUILT, FABRIC_META_BASE, MAVEN_FABRIC })`);

  /* ================= T2 Quilt 加载器自愈路径 ================= */
  const QCLS = 'net.quiltmc.loader.impl.launch.knot.KnotClient';
  const FCLS = 'net.fabricmc.loader.impl.launch.knot.KnotClient';

  /* ① 版本名里带加载器版本（安装器生成的实例都是这个形状）→ 不联网，直接看拼装结果 */
  {
    const r = await scope.loaderJarFor(GAME, { mainClass: QCLS }, 'mc-1.20.1-quilt-' + FAKE_QV, '1.20.1');
    ok(r && r.rel === 'org/quiltmc/quilt-loader/' + FAKE_QV + '/quilt-loader-' + FAKE_QV + '.jar',
      'T2a Quilt 自愈走 org/quiltmc 坐标（不是 net/quiltmc）', r && r.rel);
    ok(r && r.dest === path.join(GAME, 'libraries', 'org', 'quiltmc', 'quilt-loader', FAKE_QV, 'quilt-loader-' + FAKE_QV + '.jar'),
      'T2b Quilt 落到 libraries/org/quiltmc/quilt-loader/ 下', r && r.dest);
    ok(r && r.name === 'org.quiltmc:quilt-loader:' + FAKE_QV,
      'T2c Quilt maven 坐标正确', r && r.name);
    ok(r && r.base.replace(/\/+$/, '') === base + '/maven',
      'T2d Quilt maven 基址正确', r && r.base);
  }
  {
    const r = await scope.loaderJarFor(GAME, { mainClass: FCLS }, 'mc-1.20.1-fabric-' + FAKE_FV, '1.20.1');
    ok(r && r.rel === 'net/fabricmc/fabric-loader/' + FAKE_FV + '/fabric-loader-' + FAKE_FV + '.jar',
      'T2e Fabric 分支不受影响', r && r.rel);
    ok(r && r.name === 'net.fabricmc:fabric-loader:' + FAKE_FV, 'T2f Fabric 坐标正确', r && r.name);
  }

  /* ② 版本名不含加载器版本（用户改过名 / 导入整合包）→ 问 meta 定版本，
        再退到「本地下过哪个版本就用哪个」 */
  {
    const r = await scope.loaderJarFor(GAME, { mainClass: QCLS }, 'my-modpack', '1.20.1');
    ok(r && r.lv === FAKE_QV, 'T2g 联网问 meta 能定到 Quilt 加载器版本', r && r.lv);
    ok(r && r.rel.indexOf('org/quiltmc/') === 0, 'T2h meta 定的版本也走 org/quiltmc 路径', r && r.rel);
  }

  /* ③ meta 拿不到 → 退到扫本地：真实 jar 在 libraries/org/quiltmc/…，
        修复前扫的是 libraries/net/quiltmc/… → 永远扫不到。
        注意要让 ② 真的失败，只能把假 meta 服务器关掉 ——
        给 scope 上的常量赋值改不动函数闭包里的 const。 */
  {
    const GD = path.join(GAME, 'local-scan');
    const realDir = path.join(GD, 'libraries', 'org', 'quiltmc', 'quilt-loader', FAKE_QV);
    fs.mkdirSync(realDir, { recursive: true });
    fs.writeFileSync(path.join(realDir, 'quilt-loader-' + FAKE_QV + '.jar'), 'x');
    /* 关掉假 meta → ② 联网必然失败 → 落到 ③ 扫本地 */
    await new Promise(r => httpSrv.close(r));
    httpSrv = null;
    let r = null, err = null;
    try { r = await scope.loaderJarFor(GD, { mainClass: QCLS }, 'my-modpack', '1.20.1'); }
    catch (e) { err = e; }
    ok(!err && r && r.lv === FAKE_QV,
      'T2i meta 失效时能扫到本地已下好的 quilt-loader（修复前扫错目录必然扫不到）',
      err ? ('抛错: ' + err.message) : (r && r.lv));
    ok(!err && r && r.dest === path.join(GD, 'libraries', 'org', 'quiltmc', 'quilt-loader', FAKE_QV, 'quilt-loader-' + FAKE_QV + '.jar'),
      'T2j 扫到的本地 jar 路径正确', r && r.dest);
    /* 重新开回来，后面的用例还要用 */
    await startFake();
  }

  /* ================= T3 诊断卡只读开头 256KB ================= */
  {
    const GD = path.join(GAME, 'diag');
    fs.mkdirSync(path.join(GD, 'crash-reports'), { recursive: true });
    const rp = path.join(GD, 'crash-reports', 'crash-2026-12-05-1.txt');
    const head = [
      '----- Minecraft Crash Report ----',
      '// Time: 2026-12-05T00:00:00',
      'Description: java.lang.NullPointerException: 诊断卡测试用的崩溃',
      'java.lang.NullPointerException: 诊断卡测试用的崩溃',
      '\tat com.example.QA.run(QA.java:1)',
      ''
    ].join('\n');
    const filler = ('x'.repeat(99) + '\n').repeat(6000);   /* ~600KB */
    fs.writeFileSync(rp, head + filler + 'FILLER_AT_END_MARKER\n');
    const size = fs.statSync(rp).size;
    ok(size > 300000, 'T3a 造了个 >300KB 的超大崩溃报告', size + ' B');

    const d = await scope.diagnoseGameCrash(GD, '', '', false);
    ok(d && d.found === true, 'T3b 诊断卡能分析这份报告', d && d.found);
    ok(d && d.headline && /NullPointerException/.test(d.headline),
      'T3c 开头读到了，异常标题仍能解析出来', d && d.headline);
    ok(d && String(d.excerpt || '').indexOf('FILLER_AT_END_MARKER') < 0,
      'T3d 没有把整份报告读进来（末尾标记不在结果里）',
      d && String(d.excerpt || '').length + ' 字符');
  }

  /* readFileHead 本身：超限要截断并注明 */
  {
    const p = path.join(GAME, 'big.txt');
    fs.writeFileSync(p, 'HEADMARK\n' + 'y'.repeat(400000));
    const t = await scope.readFileHead(p, 1000);
    ok(t.indexOf('HEADMARK') === 0, 'T3e readFileHead 保留开头', t.slice(0, 12));
    ok(/已截断/.test(t), 'T3f 超限时注明已截断');
  }

/* ================= T4 Fabric 两源判定：一个源 404 + 另一个源超时 ≠ 「不支持」 =================
 * 原来的实现是「竞速 + 优先抛 404」：两个源里只要有一个明确 404、另一个是网络超时，
 * 就会把「查不到」说成「不支持」→ 界面上显示「✗ Fabric 与该版本不兼容」，
 * 用户以为装不了（真实事故：查 Fabric 26.3 得到 builds=0，而上游明明有 255 条）。
 * 现在改成两个源并行全问、取并集：
 *   ① 有任一源返回非空列表 → 有构建（哪怕另一个源空/超时）
 *   ② 两个源都明确回答「没有」→ 尚未提供
 *   ③ 有源是超时/网络错误 → 查不到（unknown），界面显示「未能确认 + 重新检测」 */
{
  const GD = path.join(GAME, 'fabric-probe');
  fs.mkdirSync(GD, { recursive: true });
  /* 假服务器按路径分流：/v2/versions/loader/… 与 /fabric-meta/v2/versions/loader/… */
  const MODE = { v: 'both404' };
  const srv = http.createServer((req, res) => {
    const u = req.url || '';
    /* 镜像路径是 <base>/v2/fabric-meta/v2/versions/loader/… —— 它**也**含 '/v2/versions/loader/'，
       所以必须先判镜像，否则会被主源分支抢走。 */
    const isMirror = /\/fabric-meta\/v2\/versions\/loader\//.test(u);
    const isMain = !isMirror && /\/v2\/versions\/loader\//.test(u);
    const j = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(body); };
    if (MODE.v === 'both404') { res.writeHead(404); res.end('nope'); return; }
    if (MODE.v === 'main404_mirrortimeout') {
      if (isMain) { res.writeHead(404); res.end('nope'); return; }
      if (isMirror) return;          /* 故意不回应 → 客户端超时 */
    }
    if (MODE.v === 'main404_mirrorok') {
      if (isMain) { res.writeHead(404); res.end('nope'); return; }
      if (isMirror) return j(200, JSON.stringify([{ loader: { version: '0.16.9' } }]));
    }
    if (MODE.v === 'mainok_mirrorempty') {
      if (isMain) return j(200, JSON.stringify([{ loader: { version: '0.16.9' } }]));
      if (isMirror) return j(200, JSON.stringify([]));
    }
    res.writeHead(404); res.end('nope');
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const pb = 'http://127.0.0.1:' + srv.address().port;

  /* 重新 eval 一份 main.js，把 Fabric 的两个源指到这台假服务器 */
  process.env.XLC_SMOKE_LOADER_META = pb + '/v2';
  const scope2 = eval(MAIN_SRC + ';({ probeLoaderBuilds })');

  /* ① 两个源都明确 404 → 确实不支持 */
  MODE.v = 'both404';
  let r = await scope2.probeLoaderBuilds('Fabric', '26.3');
  ok(r && !r.ok && !r.unknown && /尚未提供/.test(r.why || ''),
    'T4a 两个源都明确说没有 → 判「尚未提供」', r && (r.why || ('ok=' + r.ok)));

  /* ② 一个源 404 + 另一个源超时 → 查不到，不能说「不支持」 */
  MODE.v = 'main404_mirrortimeout';
  r = await scope2.probeLoaderBuilds('Fabric', '26.3');
  ok(r && !r.ok && r.unknown === true,
    'T4b 一个源 404 + 另一个源超时 → 判「查不到」（unknown），不谎报不支持',
    r && ('unknown=' + r.unknown + ' why=' + (r.why || '')));

  /* ③ 一个源 404 + 另一个源有数据 → 有构建 */
  MODE.v = 'main404_mirrorok';
  r = await scope2.probeLoaderBuilds('Fabric', '26.3');
  ok(r && r.ok === true && r.builds === 1,
    'T4c 一个源 404 + 另一个源有数据 → 判「有构建」', r && ('ok=' + r.ok + ' builds=' + (r.builds || 0)));

  /* ④ 一个源有数据 + 另一个源空数组 → 有构建（不能被镜像的空列表带偏） */
  MODE.v = 'mainok_mirrorempty';
  r = await scope2.probeLoaderBuilds('Fabric', '26.3');
  ok(r && r.ok === true && r.builds === 1,
    'T4d 一个源有数据 + 另一个源空列表 → 判「有构建」（不被空列表带偏）',
    r && ('ok=' + r.ok + ' builds=' + (r.builds || 0)));

  await new Promise(r2 => srv.close(r2));
}

  try { httpSrv && httpSrv.close(); } catch (_) {}
  try { fs.rmSync(DATA, { recursive: true, force: true }); } catch (_) {}
  try { fs.rmSync(GAME, { recursive: true, force: true }); } catch (_) {}

  console.log('\n==== ' + (fail ? ('有 ' + fail + ' 条 FAIL') : '全部 PASS') + '（' + pass + ' 项）====');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('冒烟脚本自身异常:', e); process.exit(2); });
