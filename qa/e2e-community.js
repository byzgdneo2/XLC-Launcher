/* 社区（论坛 + 问题反馈）端到端：node qa/e2e-community.js
 *
 * 用离屏窗口 + 本地桩跑真实渲染层（qa/cm-win.js）：
 * 首次进入必须注册（邮箱验证码）→ 论坛列表 / 问题反馈两个标签 → 帖子详情、点赞、回复。
 * 顺带守住「旧的反馈页与新功能投票页已删除」这条，不联网，几十秒内跑完。 */
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

const child = spawn(ELECTRON, [path.join(__dirname, 'cm-win.js')], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
let buf = '';
const onData = (d) => { const s = d.toString(); buf += s; process.stdout.write(s); };
child.stdout.on('data', onData);
child.stderr.on('data', onData);

const timer = setTimeout(() => {
  console.log('\n[FAIL] 测试超时（180 秒），强制结束');
  try { child.kill(); } catch (_) {}
  process.exit(3);
}, 180000);

child.on('close', (code) => {
  clearTimeout(timer);
  const rows = buf.split('\n').filter(l => /^(PASS|FAIL) /.test(l));
  const pass = /\[UI-JS\] PASS/.test(buf) && !/\[UI-JS\] FAIL/.test(buf);
  console.log('\n---- 断言明细 ----');
  rows.forEach(l => console.log('  ' + l));
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + '（' + rows.filter(l => /^PASS/.test(l)).length + '/' + rows.length + '，exit ' + code + '）====');
  process.exit(pass ? 0 : 1);
});
