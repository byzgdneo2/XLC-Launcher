/* 启动诊断：用真实配置启动 26.1-Fabric，捕获进程日志与退出码，落盘分析。
 * 运行：node qa/probe-launch-261.js [versionId]
 * 走真实 gameDir / 账户 / Java（不设 LMC_SMOKE_DATA_DIR），但开 HEADLESS 避免弹窗干扰。 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const VERSION = process.argv[2] || '26.1-Fabric';
const RESULT = path.join(__dirname, 'out', 'probe-launch-261.json');
const GAMEOUT = path.join(__dirname, 'out', 'probe-launch-261-game.log');
try { fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true }); } catch (_) {}

/* 只保留必要环境变量：当前 shell 里 CODEBUDDY_MCP_CONFIG 等超大变量会让 Electron 的
   spawn 报 Argument list too long（Windows 命令行长度限制）。 */
const env = {};
for (const k of Object.keys(process.env)) {
  if (/^CODEBUDDY_/.test(k) || /^WORKBUDDY_/.test(k) || k === 'CODEBUDDY_MCP_CONFIG') continue;
  env[k] = process.env[k];
}
Object.assign(env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'probe-launch-261-ui.js'),
  LMC_SMOKE_TIMEOUT: '120',
  /* 用真实配置（gameDir / 账户 / Java），否则 SMOKE 会落到临时目录、不是用户遇到问题的环境 */
  LMC_DATA_DIR: path.join(ROOT)
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

console.log('[probe] 启动版本:', VERSION);
const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
let buf = '';
const onData = (d) => { const s = d.toString(); buf += s; process.stdout.write(s); };
child.stdout.on('data', onData);
child.stderr.on('data', onData);
require('./kill-tree')(child);

const timer = setTimeout(() => {
  console.log('\n[probe] 超时 150s，强制结束');
  try { child.kill(); } catch (_) {}
  /* 不覆盖已有结果（UI 脚本可能已经 return 了，只是 runner 还没解析） */
  if (!fs.existsSync(RESULT)) {
    try { fs.writeFileSync(RESULT, JSON.stringify({ timeout: true, version: VERSION }, null, 2)); } catch (_) {}
  }
  finish();
}, 150000);

function finish() {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  /* 从 stdout 的 [PROBE-RESULT] 行解析（Windows 下主进程 stdout 可能丢，但落盘的 ui-js-result 里有） */
  let data = null;
  for (const line of buf.split('\n')) {
    const i = line.indexOf('[PROBE-RESULT] ');
    if (i >= 0) { try { data = JSON.parse(line.slice(i + '[PROBE-RESULT] '.length).trim()); } catch (_) {} }
  }
  if (!data) {
    /* 兜底：读落盘文件 */
    try {
      const files = fs.readdirSync(path.join(__dirname, 'out')).filter(f => /^ui-js-result.*\.log$/.test(f));
      for (const f of files) {
        const t = fs.readFileSync(path.join(__dirname, 'out', f), 'utf8');
        const i = t.indexOf('[PROBE-RESULT] ');
        if (i >= 0) { data = JSON.parse(t.slice(i + '[PROBE-RESULT] '.length).split('\n')[0].trim()); break; }
      }
    } catch (_) {}
  }
  if (data) {
    try { fs.writeFileSync(RESULT, JSON.stringify(data, null, 2)); } catch (_) {}
    console.log('\n==== 启动诊断结果 ====');
    console.log(JSON.stringify(data, null, 2));
  } else {
    console.log('\n[probe] 未捕获到结果，原始输出尾部：\n' + buf.slice(-2000));
  }
  process.exit(0);
}
let finished = false;
child.on('exit', () => finish());
