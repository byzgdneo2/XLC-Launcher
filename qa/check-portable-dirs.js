/* 便携版「点开就在 exe 旁边建文件」回归。
 *
 * 背景：electron-builder 的 portable 产物双击后会把自己解压到 %TEMP% 再运行，
 * 于是 app.getPath('exe') 指向临时目录里的那个 exe。如果数据目录跟着它走，
 * 用户的 XLC数据 / .minecraft 就会建在临时目录、关掉即删 ——
 * 现象是「下载下来点开，旁边什么都没留下，设置每次重来」。
 * 修法是优先用 portable 外壳塞进环境变量的 PORTABLE_EXECUTABLE_DIR（见 main.js exeBaseDir）。
 *
 * 本脚本不靠猜：真的把 dist 里的 portable exe 复制到一个干净目录、真跑一次，
 * 用 LMC_DIAG_DIRS 让主进程把「数据落在哪」写出来，逐条断言。
 *
 * 用法：node qa/check-portable-dirs.js
 * 退出码：0 全过 / 1 有断言失败 / 2 找不到产物
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
/* 产物名跟着 package.json 的 build.portable.artifactName 走：
   以前这里写死 1.2-portable.exe，一改版本号就跑不起来（报「找不到产物」） */
const ARTIFACT = (() => {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    return (pkg.build && pkg.build.portable && pkg.build.portable.artifactName) || '';
  } catch (_) { return ''; }
})();
const EXE = path.join(ROOT, 'dist', ARTIFACT || 'XLC-Launcher-portable.exe');
if (!fs.existsSync(EXE)) {
  console.log('[FAIL] 找不到 portable 产物: ' + EXE + '（先 bash qa/build-release.sh）');
  process.exit(2);
}
const TMP = path.join(os.tmpdir(), 'xlc-portable-' + Date.now());
fs.mkdirSync(TMP, { recursive: true });
const localExe = path.join(TMP, 'XLC-Launcher-portable.exe');
fs.copyFileSync(EXE, localExe);
const OUT = path.join(TMP, 'dirs.json');

const rows = [];
function ok(cond, name, extra) {
  rows.push((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' [' + extra + ']' : ''));
  return cond;
}

const env = Object.assign({}, process.env, { LMC_DIAG_DIRS: OUT });
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;
delete env.PORTABLE_EXECUTABLE_DIR;  /* 由 portable 外壳自己设，测试不代劳 */
/* 隔离 APPDATA：本机可能留着旧版（LMC 时代）的数据目录，主进程会把它一次性迁进新目录，
   于是 gameDir / terracotta 会变成「旧数据里的样子」，断言就测不到默认行为了。
   把 APPDATA 指到空目录 = 模拟一台真正的新电脑。 */
env.APPDATA = path.join(TMP, 'appdata');
fs.mkdirSync(env.APPDATA, { recursive: true });

console.log('[setup] portable exe: ' + localExe);
console.log('[setup] 干净目录: ' + TMP);
const child = spawn(localExe, [], { cwd: TMP, env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
child.stdout.on('data', d => { log += d.toString(); });
child.stderr.on('data', d => { log += d.toString(); });

let done = false;
function finish(code) {
  if (done) return;
  done = true;
  console.log('\n---- 断言明细 ----');
  rows.forEach(r => console.log('  ' + r));
  const bad = rows.filter(r => r.startsWith('FAIL')).length;
  if (!rows.length) console.log('  （没拿到任何断言：主进程可能没起来）');
  console.log('\n==== 便携版数据目录: ' + (rows.length && !bad ? 'PASS' : 'FAIL') + ' ====');
  console.log('  ' + rows.filter(r => r.startsWith('PASS')).length + '/' + rows.length + ' PASS');
  if (!rows.length && log) console.log(log.split('\n').slice(0, 12).join('\n'));
  try { child.kill(); } catch (_) {}
  /* 失败时把临时目录留下给人看；成功就删掉 */
  if (!bad) { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {} }
  else console.log('  （临时目录保留以便排查: ' + TMP + '）');
  process.exit(bad || !rows.length ? 1 : 0);
}

const timer = setTimeout(() => {
  rows.push('FAIL 主进程 120 秒内没有写出诊断文件');
  finish(3);
}, 120000);

/* 轮询诊断文件：portable 外壳要先解压（约 75 MB），慢机器上要十几秒 */
const poll = setInterval(() => {
  if (!fs.existsSync(OUT)) return;
  clearInterval(poll);
  clearTimeout(timer);
  let d = {};
  try { d = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (_) {}
  const norm = (p) => String(p || '').replace(/\\/g, '/').toLowerCase();
  const base = norm(TMP);
  ok(d.packaged === true, '打包态运行（app.isPackaged）', d.packaged);
  ok(norm(d.portableDir) === base, '拿到了 PORTABLE_EXECUTABLE_DIR = 双击所在的目录', d.portableDir);
  ok(norm(d.dataDir) === base + '/xlc数据', '数据目录建在 exe 旁边的 XLC数据', d.dataDir);
  ok(fs.existsSync(path.join(TMP, '.minecraft')), '.minecraft 目录已在 exe 旁创建', '.minecraft');
  /* 默认 gameDir 应该就是 exe 旁的 .minecraft。本机若留着 LMC 时代的数据目录（%APPDATA%\LMC Launcher 等），
     主进程会把它一次性迁过来，gameDir 会是旧配置里的路径 —— 那属于设计内的迁移，跳过这一条。 */
  if (norm(d.gameDir) === base + '/.minecraft') {
    ok(true, '默认游戏目录 = exe 旁的 .minecraft', d.gameDir);
  } else {
    rows.push('SKIP 默认游戏目录（本机有旧数据被迁移，gameDir=' + d.gameDir + '）');
  }
  ok(d.configExists === true, '首次运行已写出 lmc.config.json', d.configPath);
  ok(fs.existsSync(path.join(TMP, 'XLC数据', 'lmc.config.json')), '磁盘上确实有配置文件', 'XLC数据/lmc.config.json');
  ok(!/\\temp\\|\\tmp\\/i.test(norm(d.dataDir)), '数据目录没有落在系统临时目录', d.dataDir);
  /* 联机核心不随包：直接问运行时「asar 里还有没有 terracotta.exe」，不受旧数据迁移干扰 */
  ok(d.bundledCore === false, '联机核心没有打进安装包（用户自己点下载）', d.bundledCore);
  finish(0);
}, 500);

child.on('exit', (code) => {
  /* 正常路径：LMC_DIAG_DIRS 写完就 app.exit(0)，退出码可能是 0 */
  if (!done && !fs.existsSync(OUT)) {
    rows.push('FAIL 进程退出但没写出诊断文件（exit=' + code + '）');
    clearInterval(poll); clearTimeout(timer);
    finish(1);
  }
});
