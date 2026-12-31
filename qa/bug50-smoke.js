/* 50 项审计报告 N1~N7 修复冒烟
 * N1 联机下载监听器解绑 / N2 内存上限 / N3 classpath 分隔符 / N4 写入流错误守门
 * N5 zip-slip / N6 版本 id 校验 / N7 shell:open 路径限制
 * 运行：node qa/bug50-smoke.js
 */
const Module = require('module');
const handlers = {};
const openedPaths = [];
const electronStub = {
  app: { isPackaged: false, getPath: () => require('os').tmpdir(), whenReady: () => new Promise(() => {}), requestSingleInstanceLock: () => true, quit() {}, disableHardwareAcceleration() {}, commandLine: { appendSwitch() {} }, on() {} },
  BrowserWindow: class {},
  ipcMain: { handle: (n, f) => { handlers[n] = f; }, on() {} },
  dialog: {},
  shell: { openPath: (p) => { openedPaths.push(p); return Promise.resolve(''); } }
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  const p = String(request);
  if (p.startsWith('./')) return origLoad.call(this, require('path').join(__dirname, '..', p), this);
  return origLoad.apply(this, arguments);
};
const fs = require('fs'), path = require('path'), os = require('os');

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  cond ? pass++ : fail++;
}

const MAIN_SRC = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
const scope = eval(MAIN_SRC +
  '\n;({ clampMemGB, CP_SEP, wsErrGuard, extractZipEntries, loadVersionChain, setGameDir: (d) => { config.gameDir = d; }, getDataDir: () => DATA_DIR })');

const GD = path.join(os.tmpdir(), 'xlc-bug50-test-' + Date.now());
fs.mkdirSync(path.join(GD, 'versions'), { recursive: true });
const { buildZip } = require('../zipio');

(async () => {
  scope.setGameDir(GD);

  /* ---------- N2 内存上限 ---------- */
  const totalGB = Math.max(1, Math.floor(os.totalmem() / (1024 * 1024 * 1024)));
  const expectMax = Math.min(64, totalGB);
  ok(scope.clampMemGB(999) === expectMax, 'N2 内存上限生效（999G 被夹到 ' + expectMax + 'G）', 'clampMemGB(999)=' + scope.clampMemGB(999));
  ok(scope.clampMemGB(0) === 1, 'N2 内存下限保 1G', 'clampMemGB(0)=' + scope.clampMemGB(0));
  ok(scope.clampMemGB('abc') === 4, 'N2 非法值回落默认 4G', 'clampMemGB(abc)=' + scope.clampMemGB('abc'));
  ok(scope.clampMemGB(4) === 4, 'N2 正常值原样通过', 'clampMemGB(4)=' + scope.clampMemGB(4));

  /* ---------- N3 classpath 分隔符 ---------- */
  ok(scope.CP_SEP === (process.platform === 'win32' ? ';' : ':'), 'N3 CP_SEP 按平台取值', 'CP_SEP=' + JSON.stringify(scope.CP_SEP));
  ok(!/cpList\.join\(';'\)/.test(MAIN_SRC), 'N3 不再有硬编码 cpList.join(\';\')');
  ok((MAIN_SRC.match(/cpList\.join\(CP_SEP\)/g) || []).length === 2, 'N3 两处 join 都改用 CP_SEP');
  ok(/classpath_separator: CP_SEP/.test(MAIN_SRC), 'N3 classpath_separator 同步改为 CP_SEP');

  /* ---------- N4 写入流错误守门 ---------- */
  const badPath = path.join(os.tmpdir(), 'xlc-no-such-dir-' + Date.now(), 'a.bin');
  const ws = fs.createWriteStream(badPath);
  const guard = scope.wsErrGuard(ws);
  let wErr = null;
  try { await guard.wait(new Promise(() => {})); } catch (e) { wErr = e; } /* 永不 settle 的"挂起"应被 error 打断 */
  ok(!!wErr, 'N4 写入失败时守门让等待立刻拒绝（不再永久挂起）', wErr && (wErr.code || wErr.message));
  const okPath = path.join(GD, 'write-ok.bin');
  const ws2 = fs.createWriteStream(okPath);
  const g2 = scope.wsErrGuard(ws2);
  let okErr = null;
  try { ws2.write(Buffer.from('hello')); await g2.wait(new Promise(r => ws2.end(r))); } catch (e) { okErr = e; }
  ok(!okErr && fs.readFileSync(okPath, 'utf8') === 'hello', 'N4 正常写入不受影响');

  /* ---------- N5 zip-slip ---------- */
  const zipBuf = buildZip([
    { name: '../xlc-evil.dll', data: Buffer.from('EVIL') },
    { name: 'good.dll', data: Buffer.from('GOOD') }
  ]);
  const outDir = path.join(GD, 'natives');
  fs.mkdirSync(outDir, { recursive: true });
  let zErr = null;
  try { scope.extractZipEntries(zipBuf, outDir, n => n.endsWith('.dll')); } catch (e) { zErr = e; }
  const escaped = fs.existsSync(path.join(GD, 'xlc-evil.dll'));
  ok(!escaped, 'N5 zip-slip 被挡住：../ 条目没有写到 outDir 之外', '越界文件存在=' + escaped);
  ok(fs.existsSync(path.join(outDir, 'good.dll')), 'N5 正常条目照常解压');
  ok(!zErr, 'N5 越界条目被静默跳过（不抛错中断安装）', zErr && zErr.message);

  /* ---------- N6 版本 id 校验 ---------- */
  let m1 = '';
  try { await scope.loadVersionChain('../evil', GD, 0); } catch (e) { m1 = e.message; }
  ok(/版本名不合法/.test(m1), 'N6 拒绝 ../ 形态的版本 id', m1);
  let m2 = '';
  try { await scope.loadVersionChain(path.join(os.tmpdir(), 'abs'), GD, 0); } catch (e) { m2 = e.message; }
  ok(/版本名不合法/.test(m2), 'N6 拒绝绝对路径形态的版本 id', m2);
  let m3 = '';
  try { await scope.loadVersionChain('nonexistent-version-xyz', GD, 0); } catch (e) { m3 = e.message; }
  ok(/版本配置缺失/.test(m3), 'N6 合法名字但不存在 → 走原有"配置缺失"提示（未误伤正常流程）', m3);

  /* ---------- N7 shell:open 路径限制 ---------- */
  const inside = path.join(GD, 'versions', '26.3');
  fs.mkdirSync(inside, { recursive: true });
  const rIn = handlers['shell:open']({}, inside);
  ok(rIn === true && openedPaths.includes(path.resolve(inside)), 'N7 允许打开游戏目录子树内的路径');
  const rRoot = handlers['shell:open']({}, GD);
  ok(rRoot === true, 'N7 允许打开游戏目录本身');
  const outside = path.join(os.tmpdir(), 'xlc-outside-' + Date.now());
  const rOut = handlers['shell:open']({}, outside);
  ok(rOut === false, 'N7 拒绝游戏目录/数据目录之外的路径', '返回=' + rOut);
  const rTrav = handlers['shell:open']({}, path.join(GD, '..', 'xlc-escape'));
  ok(rTrav === false, 'N7 拒绝用 ../ 逃逸出去的路径');

  /* ---------- N1 监听器解绑（静态断言，渲染层不在本 harness 内） ---------- */
  const rSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer.js'), 'utf8');
  const blocks = rSrc.split("window.lmc.on('mp:progress'");
  ok(blocks.length === 3, 'N1 找到两处 mp:progress 监听', '实际 ' + (blocks.length - 1) + ' 处');
  const unbound = blocks.slice(1).filter(b => !/typeof off === 'function'\) off\(\)/.test(b.slice(0, 900)));
  ok(unbound.length === 0, 'N1 两处监听都调用了 off() 解绑（不再线性泄漏）', unbound.length ? '有 ' + unbound.length + ' 处未解绑' : '');

  console.log('\nRESULT: ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
