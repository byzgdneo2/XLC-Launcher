/* 真机端到端验证：Fabric / Quilt 安装（元数据组装链路，不走 java 安装器）
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS node qa/e2e-fabric.js */
const Module = require('module');
const electronStub = {
  app: { isPackaged: false, getPath: () => require('os').tmpdir(), whenReady: () => new Promise(() => {}), requestSingleInstanceLock: () => true, quit() {}, disableHardwareAcceleration() {}, commandLine: { appendSwitch() {} }, on() {} },
  BrowserWindow: class {},
  ipcMain: { handle() {}, on() {} },
  dialog: {}, shell: {}
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  const p = String(request);
  if (p.startsWith('./')) return origLoad.call(this, require('path').join(__dirname, '..', p), this);
  return origLoad.apply(this, arguments);
};
const fs = require('fs'), path = require('path');

/* 隔离：本脚本直接 eval main.js，必须用 LMC_DATA_DIR 指定数据目录（旧写法改 qa/lmc.config.json 无效） */
const fixture = path.join(__dirname, 'fixture-e2e-fab');
const dataDir = path.join(__dirname, 'fixture-e2e-fab-data');
fs.rmSync(fixture, { recursive: true, force: true });
fs.rmSync(dataDir, { recursive: true, force: true });
fs.mkdirSync(fixture, { recursive: true });
fs.mkdirSync(dataDir, { recursive: true });
process.env.LMC_DATA_DIR = dataDir;
fs.writeFileSync(path.join(dataDir, 'lmc.config.json'), JSON.stringify({ gameDir: fixture, username: 'E2ETest' }));
function restore() { try { fs.rmSync(fixture, { recursive: true, force: true }); } catch (_) {} try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (_) {} }

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  cond ? pass++ : fail++;
}

const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8') +
  '\n;globalThis.__X = { installFabricLike, detectLoaderOf, loadVersionChain };';
eval(mainSrc);
const { installFabricLike, detectLoaderOf, loadVersionChain } = globalThis.__X;

(async () => {
  try {
    /* T1: Fabric 1.20.1 真实安装 */
    const f = await installFabricLike('1.20.1', 'fabric', '');
    const fDir = path.join(fixture, 'versions', f);
    ok(f && fs.existsSync(fDir), 'E2E Fabric 1.20.1 安装成功', 'versionId=' + f);
    if (fs.existsSync(path.join(fDir, f + '.json'))) {
      const j = JSON.parse(fs.readFileSync(path.join(fDir, f + '.json'), 'utf8'));
      ok(j.mainClass && /knot/i.test(j.mainClass), 'E2E Fabric mainClass 正确(Knot)', j.mainClass);
      ok((j.libraries || []).length > 0, 'E2E Fabric libraries 齐全', 'libs=' + (j.libraries || []).length);
      /* 依赖库确实落到本地 */
      const libSample = j.libraries.find(l => l.downloads && l.downloads.artifact);
      ok(libSample && fs.existsSync(path.join(fixture, 'libraries', libSample.downloads.artifact.path)), 'E2E Fabric 依赖库已落盘');
      /* 加载器检测链路 */
      const chain = await loadVersionChain(f, fixture, 0);
      const d = detectLoaderOf(chain.json);
      ok(d === 'Fabric', 'E2E Fabric detectLoaderOf', JSON.stringify({ got: d }));
    }
    /* 父版本 client jar 存在（installVanillaFiles 已预热） */
    ok(fs.existsSync(path.join(fixture, 'versions', '1.20.1', '1.20.1.jar')), 'E2E 父版本 client jar 已就位');

    /* T2: Quilt 1.20.1 真实安装 */
    const q = await installFabricLike('1.20.1', 'quilt', '');
    const qDir = path.join(fixture, 'versions', q);
    ok(q && fs.existsSync(qDir), 'E2E Quilt 1.20.1 安装成功', 'versionId=' + q);
  } finally {
    restore();
  }
  console.log('----\nRESULT: ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})().catch(e => {
  restore();
  console.error('FATAL', e);
  process.exit(1);
});
