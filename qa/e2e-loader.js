/* 真机端到端验证：真实网络 + 真实 java 安装器跑 Forge 1.20.1 与 NeoForge 1.20.1 安装
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS node qa/e2e-loader.js
 * 说明：临时替换 qa/lmc.config.json 的 gameDir 为临时目录，结束后恢复 */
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

/* 隔离：本脚本直接 eval main.js（不走 Electron），必须用 LMC_DATA_DIR 指定数据目录。
   旧写法「改写 qa/lmc.config.json」无效 —— 主进程读的是 <DATA_DIR>/lmc.config.json，
   结果会装进用户的真实 .minecraft。 */
const fixture = path.join(__dirname, 'fixture-e2e');
const dataDir = path.join(__dirname, 'fixture-e2e-data');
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
  '\n;globalThis.__X = { installForge, installNeoForge };';
eval(mainSrc);
const { installForge, installNeoForge } = globalThis.__X;

(async () => {
  try {
    /* T1: Forge 1.20.1 真实安装（发布版在此崩溃：best.branch null deref） */
    const f = await installForge('1.20.1', '');
    const fDir = path.join(fixture, 'versions', f);
    const fJson = path.join(fDir, f + '.json');
    ok(f && fs.existsSync(fDir) && fs.existsSync(fJson), 'E2E Forge 1.20.1 安装成功', 'versionId=' + f);
    if (fs.existsSync(fJson)) {
      const j = JSON.parse(fs.readFileSync(fJson, 'utf8'));
      ok(/forge/i.test(j.id) && (j.libraries || []).length > 0, 'E2E Forge 版本 JSON 有效', 'libs=' + (j.libraries || []).length);
    }

    /* T2: NeoForge 1.20.1 真实安装（旧坐标 net.neoforged:forge 链路） */
    const n = await installNeoForge('1.20.1', '');
    const nDir = path.join(fixture, 'versions', n);
    ok(n && fs.existsSync(nDir) && fs.existsSync(path.join(nDir, n + '.json')), 'E2E NeoForge 1.20.1 安装成功', 'versionId=' + n);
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
