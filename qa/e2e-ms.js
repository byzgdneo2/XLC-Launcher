/* 微软正版登录 端到端测试运行器
 * 运行：node qa/e2e-ms.js
 * 原理：以 LMC_SMOKE_UI_JS 启动真实主进程（无窗口），在真实窗口 + 真实 IPC 里跑 qa/ms-ui.js。
 *       同时跑主进程侧的离线自测（LMC_SMOKE_MS），覆盖 PKCE / 回调服务器 / state / 超时。
 * 隔离：冒烟进程的 DATA_DIR 自动指向 %TEMP%/xlc-smoke-data-<pid>，跑完本脚本负责清掉。 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'ms-ui.js'),
  LMC_SMOKE_TIMEOUT: '180'
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

/* 主进程侧离线自测（同一份 main.js，另起一个无窗口进程跑） */
function runSelfTest() {
  return new Promise((resolve) => {
    const log = path.join(ROOT, 'qa', 'out', 'ms-selftest.log');
    try { fs.unlinkSync(log); } catch (_) {}
    const e2 = Object.assign({}, process.env, { LMC_SMOKE_MS: '1' });
    delete e2.ELECTRON_RUN_AS_NODE;
    delete e2.NODE_OPTIONS;
    const c = spawn(ELECTRON, ['.'], { cwd: ROOT, env: e2, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    c.stdout.on('data', d => { out += d.toString(); });
    c.stderr.on('data', d => { out += d.toString(); });
    c.on('exit', () => {
      let text = '';
      try { text = fs.readFileSync(log, 'utf8'); } catch (_) { text = out; }
      resolve({ text: text || out, pid: c.pid });
    });
  });
}

function cleanupSmokeDirs() {
  const rm = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) {} };
  try {
    for (const d of fs.readdirSync(os.tmpdir())) {
      if (/^xlc-smoke(-\d+|$)/.test(d)) rm(path.join(os.tmpdir(), d));
    }
  } catch (_) {}
}

(async () => {
  console.log('[1/2] 主进程离线自测（PKCE / 回调服务器 / state / 超时）…');
  const st = await runSelfTest();
  const stRows = st.text.split('\n').filter(l => /^(PASS|FAIL) /.test(l));
  stRows.forEach(l => console.log('  ' + l));
  const stLine = (st.text.match(/\[MS-TEST\] \w+( \d+)? \/ \d+ 项/) || [''])[0] || (st.text.match(/\[MS-TEST\][^\n]*/) || [''])[0];
  console.log('  → ' + stLine);
  const stPass = /\[MS-TEST\] PASS/.test(st.text);

  console.log('\n[2/2] 真实窗口界面测试（qa/ms-ui.js）…');
  const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  require('./kill-tree')(child);
  let buf = '';
  child.stdout.on('data', d => { buf += d.toString(); });
  child.stderr.on('data', d => { buf += d.toString(); });

  let finished = false;
  const finish = (code) => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    /* 只认本进程 pid 的落盘文件：读固定名会读到并发实例的 PASS，形成假通过 */
    let res = buf;
    try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
    const uiPass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
    console.log('\n---- 界面断言明细 ----');
    res.split('\n').filter(l => /^(PASS|FAIL) /.test(l)).forEach(l => console.log('  ' + l));
    const summary = (res.match(/\[UI-JS\] \w+ · \d+\/\d+ PASS/) || [''])[0];
    cleanupSmokeDirs();
    const pass = uiPass && stPass;
    console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
    console.log('  主进程自测: ' + (stPass ? 'PASS' : 'FAIL') + '   ' + stLine);
    if (summary) console.log('  界面测试:   ' + summary);
    cleanupSmokeDirs();
    process.exit(pass ? 0 : (code || 1));
  };
  const timer = setTimeout(() => {
    console.log('\n[FAIL] 测试超时（200 秒），强制结束');
    try { child.kill(); } catch (_) {}
    finish(3);
  }, 200000);
  child.on('exit', (code) => finish(code));
})();
