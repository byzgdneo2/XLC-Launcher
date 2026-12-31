/* 测试运行器公用：保证「父进程无论怎么结束，electron 子进程都被收干净」。
 *
 * 背景（真实踩坑）：运行器只在「测试超时」时调用 child.kill()，
 * 但运行器自己被外部中断（后台任务被终止 / 终端被关 / Ctrl-C）时那一行根本不会执行，
 * electron 就变成孤儿进程 —— 桌面上留下一排没人关的启动器窗口，用户回来一脸问号。
 *
 * 用法：const child = spawn(...); require('./kill-tree')(child);
 */
const { execSync } = require('child_process');

module.exports = function attachKillTree(child) {
  if (!child) return () => {};
  let done = false;
  const alive = () => child.exitCode === null && child.signalCode === null;
  const kill = () => {
    if (done) return;
    done = true;
    if (!alive()) return;
    try { child.kill(); } catch (_) {}
    /* Windows：kill 只杀直接子进程，Electron 的 GPU/渲染进程会存活 → 用 /T 连子孙一起收 */
    try { execSync('taskkill /PID ' + child.pid + ' /T /F', { stdio: 'ignore' }); } catch (_) {}
  };
  process.on('exit', kill);
  process.on('SIGINT', () => { kill(); process.exit(130); });
  process.on('SIGTERM', () => { kill(); process.exit(143); });
  process.on('SIGHUP', () => { kill(); process.exit(129); });
  process.on('uncaughtException', (e) => {
    console.error('[runner] 未捕获异常: ' + ((e && e.stack) || e));
    kill();
    process.exit(1);
  });
  return kill;
};
