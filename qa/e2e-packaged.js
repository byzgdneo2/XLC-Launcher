/* 打包产物实测：直接启动 dist/win-unpacked 里打包好的 exe，在真实 asar 环境里验证
 * ① 内置中文数据库能被读到（截图/渲染无异常）② 中文搜索能出结果 ③ 无皮肤显示史蒂夫头像
 * 用法：node qa/e2e-packaged.js
 * 说明：luncher 启动后由本脚本驱动 UI —— 复用的仍是真实窗口 + LMC_SMOKE_UI_JS 机制，
 *       但 cwd 指向 dist/win-unpacked，确保加载的是打包后的 asar。 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
/* win-unpacked 由 electron-builder 生成在构建目录（与项目源码 md5 一致）。
   优先级：XLC_BUILD_DIR 指定目录 → 源码同级 lmc-build（本机布局）→ 源码自己的 dist。 */
const CANDIDATES = [
  process.env.XLC_BUILD_DIR && path.join(process.env.XLC_BUILD_DIR, 'dist', 'win-unpacked'),
  path.join(ROOT, '..', 'lmc-build', 'dist', 'win-unpacked'),
  path.join(ROOT, 'dist', 'win-unpacked')
].filter(Boolean);
/* 按前缀找主程序 exe —— 不写死版本号，发版（productName 带版本）后不用改测试。
   win-unpacked 里的主程序名 = productName + '.exe'，如 "Xero Lite Craft Launcher 1.0.exe"。 */
const findExe = (dir) => {
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return null; }
  const hit = names.find(n => /^Xero Lite Craft Launcher.*\.exe$/i.test(n) && !/uninstall/i.test(n));
  return hit ? path.join(dir, hit) : null;
};
const APP_DIR = CANDIDATES.find(d => findExe(d));
if (!APP_DIR) {
  console.log('[FAIL] 找不到打包后的 win-unpacked，试过：');
  CANDIDATES.forEach(c => console.log('        ' + c));
  process.exit(2);
}
const EXE = findExe(APP_DIR);
console.log('[setup] 主程序: ' + path.basename(EXE));

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'packaged-ui.js'),
  LMC_SMOKE_TIMEOUT: '240'
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

console.log('[setup] 启动打包后的 exe（无窗口自测模式）…');
console.log('        ' + EXE);
const child = spawn(EXE, [], { cwd: APP_DIR, env, stdio: ['ignore', 'pipe', 'pipe'] });
let buf = '';
child.stdout.on('data', d => { buf += d.toString(); });
child.stderr.on('data', d => { buf += d.toString(); });

const timer = setTimeout(() => {
  console.log('\n[FAIL] 超时（260 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 260000);

let finished = false;
function finish(code) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  /* 打包后的 exe 写盘目录是 exe 旁的 XLC数据 或 userData；这里优先读 stdout 里的标记 */
  const pass = /\[UI-JS\] PASS/.test(buf) && !/\[UI-JS\] FAIL/.test(buf);
  const rows = buf.split('\n').filter(l => /^(PASS|FAIL) /.test(l));
  console.log('\n---- 断言明细 ----');
  rows.forEach(l => console.log('  ' + l));
  const summary = (buf.match(/\[UI-JS\] \w+ · \d+\/\d+ PASS/) || [''])[0];
  console.log('\n==== 打包产物实测: ' + (pass ? 'PASS' : 'FAIL') + ' ====');
  if (summary) console.log('  ' + summary);
  if (!rows.length) {
    console.log('  （未捕获到断言输出，原始输出片段如下）');
    console.log(buf.split('\n').filter(l => /UI-JS|Error|error/.test(l)).slice(0, 15).join('\n'));
  }
  process.exit(pass ? 0 : (code || 1));
}

child.on('exit', code => finish(code));
