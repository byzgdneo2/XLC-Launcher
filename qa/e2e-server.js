/* 一键开服插件真实链路测试运行器（会真实下载 Paper 服务端 + 启动 + 停止 + 删除）
 * 运行：node qa/e2e-server.js
 * 注意：首次运行需下载约 50MB 服务端 + 首次启动再下依赖库，可能耗时数分钟 */
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

/* 兼容 electron 包导出路径可能不是字符串 */
const bin = typeof ELECTRON === 'string' ? ELECTRON : require('electron');

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'server-e2e-ui.js')
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

if (typeof bin !== 'string' || !fs.existsSync(bin)) {
  console.error('[FAIL] 找不到 electron 可执行文件:', bin);
  process.exit(2);
}

const child = spawn(bin, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child); /* 运行器被中断时也要把 electron 收掉，否则桌面留窗口 */
let buf = '';
const onData = (d) => { const s = d.toString(); buf += s; process.stdout.write(s); };
child.stdout.on('data', onData);
child.stderr.on('data', onData);

const timer = setTimeout(() => {
  console.error('\n[FAIL] 测试超时（900 秒），强制结束');
  try { child.kill(); } catch (_) {}
  process.exit(3);
}, 900000);

child.on('exit', (code) => {
  clearTimeout(timer);
  /* Windows 上 Electron 主进程 stdout 常被吞掉 → 同时读主进程落盘的测试结果
     （优先读本进程那份，避免与并行的其他测试互相覆盖），
     否则会出现「测试其实跑完了，但终端只看到 GPU 警告」的假失败 */
  /* 只认本进程那份落盘结果：固定名文件可能被并行的其他测试覆盖，
     读到别人的 PASS 就会变成「假通过」（踩过一次） */
  let disk = '';
  for (const f of [
    path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'),
    path.join(os.tmpdir(), 'xlc-ui-js-result-' + child.pid + '.log')
  ]) {
    try { disk += fs.readFileSync(f, 'utf8'); } catch (_) {}
  }
  const pass = /\[UI-JS\] PASS/.test(buf) || /\[UI-JS\] PASS/.test(disk);
  if (!pass && disk) {
    console.log('\n---- 测试明细（主进程落盘）----');
    console.log(disk.split('\n').slice(-30).join('\n'));
  }
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
  process.exit(pass ? 0 : (code || 1));
});
