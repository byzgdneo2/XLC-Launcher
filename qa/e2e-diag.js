/* 诊断链路端到端测试运行器
 * 运行：node qa/e2e-diag.js
 * 原理：先造一个夹具游戏目录 qa/fixture-diag（三份崩溃报告 + 日志，含一份 mtime 拨到 3 小时前的陈旧报告），
 *       再以 LMC_SMOKE_UI_JS 启动真实主进程，在真实窗口 + 真实 IPC 里跑 qa/diag-ui.js。
 *       额外核对：渲染错误上报后，临时 userData 的 diagnostics/ 里真的落了崩溃档（启动器崩溃捕获链路）。
 * 夹具只建在 qa/fixture-diag，跑完即删，不碰用户的真实游戏目录。 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const FX = path.join(__dirname, 'fixture-diag');

function rm(p) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) {} }
function w(p, body) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); }

console.log('[setup] 建立夹具游戏目录…');
rm(FX);
const now = new Date();
const pad = n => String(n).padStart(2, '0');
const stamp = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '_' + pad(d.getHours()) + '.' + pad(d.getMinutes()) + '.' + pad(d.getSeconds());

/* 根级崩溃报告：OOM + class file version 65 + 涉及 mod */
w(path.join(FX, 'crash-reports', 'crash-' + stamp(now) + '-server.txt'), [
  '---- Minecraft Crash Report ----',
  'Time: ' + now.toISOString(),
  'Description: Initializing game',
  'java.lang.OutOfMemoryError: Java heap space',
  'Caused by: java.lang.UnsupportedClassVersionError: Foo has been compiled by a more recent version of the Java Runtime (class file version 65.0), this version of the Java Runtime only recognizes class file versions up to 61.0',
  '\tat net.minecraft.client.main.Main.main(Main.java:123)',
  '\tat MC-BOOTSTRAP/fabric-loader: mods/sodium-extra-0.6.3.jar (mods/sodium-extra-0.6.3.jar)',
  ''
].join('\n'));
/* 全局游戏日志：新鲜 mtime */
w(path.join(FX, 'logs', 'latest.log'), '[main/INFO] Loading Minecraft 1.21\n[Render thread/ERROR] Game crashed\n');
/* 版本隔离实例崩溃：MOD 依赖缺失 */
w(path.join(FX, 'versions', 'QA-iso', 'crash-reports', 'crash-' + stamp(now) + '-client.txt'), [
  '---- Minecraft Crash Report ----',
  'Description: Mod loading error',
  'ModResolutionException: Missing or unsupported mandatory dependencies: Missing mods: [qa-missing-dep]',
  ''
].join('\n'));
/* 陈旧崩溃：Mixin 失败，mtime 拨到 3 小时前 */
const oldTxt = ['---- Minecraft Crash Report ----',
  'MixinApplyError: Critical injection failure: @Inject method qaOld failed',
  ''].join('\n');
const oldFile = path.join(FX, 'versions', 'QA-old', 'crash-reports', 'crash-' + stamp(new Date(now - 3 * 3600e3)) + '-client.txt');
w(oldFile, oldTxt);
const threeHoursAgo = new Date(Date.now() - 3 * 3600e3);
fs.utimesSync(oldFile, threeHoursAgo, threeHoursAgo);
/* 干净日志目录：无崩溃报告，latest.log 无错误行 → v2 引擎应判 clean=true */
w(path.join(FX, 'QA-cleanlog', 'logs', 'latest.log'),
  '[main/INFO] Loading Minecraft 1.21\n[main/INFO] Sound engine started\n[Render thread/INFO] Backend library: LWJGL\n');

/* 导出崩溃日志测试：让系统保存对话框桩直接落到这个路径，跑完校验 zip 内容 */
const EXPORT_ZIP = path.join(__dirname, 'out', 'diag-crash-export-test.zip');
try { fs.mkdirSync(path.dirname(EXPORT_ZIP), { recursive: true }); fs.rmSync(EXPORT_ZIP, { force: true }); } catch (_) {}

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'diag-ui.js'),
  LMC_SMOKE_TIMEOUT: '180',
  LMC_SMOKE_SAVE_MODE: 'path',
  LMC_SMOKE_SAVE_PATH: EXPORT_ZIP
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
const onData = (d) => { const s = d.toString(); buf += s; process.stdout.write(s); };
child.stdout.on('data', onData);
child.stderr.on('data', onData);

const timer = setTimeout(() => {
  console.log('\n[FAIL] 测试超时（200 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 200000);

let finished = false;
function finish(code) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  /* 结果以「本进程 pid 的那份落盘文件」为准（Windows 下主进程 stdout 会丢） */
  let res = buf;
  try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
  /* 只认主进程写的 [UI-JS] PASS 总标记：逐条 PASS 行不代表全部通过（曾有假通过） */
  const pass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);

  /* 额外核对：渲染错误留档（启动器崩溃捕获）写进了临时 diagnostics 目录 */
  let captureOk = false, captureDetail = '';
  try {
    const diagDir = path.join(os.tmpdir(), 'xlc-smoke-data-' + child.pid, 'diagnostics');
    const logs = fs.readdirSync(diagDir).filter(f => /^launcher-\d+\.log$/.test(f));
    for (const f of logs) {
      const body = fs.readFileSync(path.join(diagDir, f), 'utf8');
      if (body.includes('XLC-DIAG-E2E-MARKER') && /type:\s*renderer-error/.test(body)) { captureOk = true; captureDetail = f; break; }
    }
    if (!captureOk) captureDetail = logs.length + ' 个崩溃档里没找到标记';
  } catch (e) { captureDetail = '读临时 diagnostics 失败: ' + e.message; }

  /* 额外核对：导出的崩溃日志 zip 里确有 崩溃报告 / 日志 / 诊断摘要 */
  let exportOk = false, exportDetail = '';
  try {
    const { listZipNames } = require(path.join(ROOT, 'zipio'));
    const names = listZipNames(fs.readFileSync(EXPORT_ZIP));
    const hasReport = names.some(n => /^crash-reports\//.test(n));
    const hasLog = names.some(n => /^logs\//.test(n) && /\.log$/.test(n));
    const hasSummary = names.some(n => /诊断摘要/.test(n));
    exportOk = hasReport && hasLog && hasSummary;
    exportDetail = names.join(', ') || '（空包）';
  } catch (e) { exportDetail = '读导出 zip 失败: ' + e.message; }

  console.log('\n==== 结果: ' + (pass && captureOk && exportOk ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
  console.log('  启动器崩溃留档核对：' + (captureOk ? 'PASS（' + captureDetail + '）' : 'FAIL（' + captureDetail + '）'));
  console.log('  崩溃日志导出核对：' + (exportOk ? 'PASS（' + exportDetail + '）' : 'FAIL（' + exportDetail + '）'));
  console.log('[cleanup] 删除夹具目录…');
  rm(FX);
  process.exit(pass && captureOk && exportOk ? 0 : (code || 1));
}

child.on('exit', (code) => finish(code));
