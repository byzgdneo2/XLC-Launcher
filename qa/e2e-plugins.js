/* 插件功能端到端测试运行器
 * 运行：node qa/e2e-plugins.js
 * 原理：以 LMC_SMOKE_UI_JS 启动真实主进程（electron .），
 *       在真实窗口 + 真实 IPC 环境里执行 qa/plugins-ui.js 并回传结果。
 *
 * 社区插件（拓展插件）也在这里测：运行器先在一个**隔离的数据目录**里放好
 *   <DATA_DIR>/plugins/qa-demo/（一个带面板的假插件）与 qa-tmp-del/（无面板，专门给删除测试用），
 *   外加 lmc.config.json（qa-demo 只授权 storage）。
 * 面板是**独立窗口里的顶层文档**：UI 测试点「打开」→ 主进程建窗 → 面板加载后经 preload 桥
 * （window.xlcPlugin.call）向主进程要 storage —— 它自己写不了任何文件。
 *   · storage.set 成功 → 数据落盘（证明「面板 → 桥 → 主进程」整条路通了）
 *   · 接着再写第二个键（只有拿到回执才会执行 → 证明回执真的回到了面板）
 *   · 调用没授权的 launcher.info → 把拒绝原因写进第三个键（证明权限闸门在这条路上也生效）
 * 这三个键由**运行器在测试结束后直接读插件目录里的 .xlc-data.json** 校验 ——
 * 跨进程落盘核对，比在渲染层自证硬；面板窗口里的事渲染层本来就看不到。
 * 隔离数据目录是硬要求：测试要往 plugins/ 里塞文件、要写授权配置。 */
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron')); // electron 可执行文件路径

/* ---- 造一个隔离数据目录 + 两个假社区插件 ---- */
const DATA_DIR = path.join(os.tmpdir(), 'xlc-pluginui-' + process.pid);
try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}
const PLUGIN_DIR = path.join(DATA_DIR, 'plugins', 'qa-demo');
const STORE_FILE = path.join(PLUGIN_DIR, '.xlc-data.json');
fs.mkdirSync(PLUGIN_DIR, { recursive: true });
fs.writeFileSync(path.join(DATA_DIR, 'lmc.config.json'), JSON.stringify({
  /* 只授权 storage：launcher 故意不勾，用来验证「未授权接口被拒」这条链路。
     qa-tmp-del 那条授权是给删除测试用的：删完必须连它一起消失。 */
  pluginPerms: { 'qa-demo': ['storage'], 'qa-tmp-del': ['notify'] }
}, null, 2));
fs.writeFileSync(path.join(PLUGIN_DIR, 'plugin.json'), JSON.stringify({
  id: 'qa-demo', name: 'QA 社区插件', version: '0.1.0', author: 'QA',
  description: '端到端测试用的社区插件', entry: 'panel.html', icon: 'icon.png',
  permissions: ['notify', 'storage', 'launcher']
}, null, 2));
/* 1x1 透明 PNG：当插件卡片图标用（顺带验证启动器页面 CSP 的 img-src file: 没被写掉） */
fs.writeFileSync(path.join(PLUGIN_DIR, 'icon.png'), Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64'));
/* 假插件面板：跟真实社区插件一样，只认挂在自己窗口上的那把桥（window.xlcPlugin）。
   注意这里**不用**写 CSP —— 安装/加载这层由主进程负责，作者不用操心。 */
fs.writeFileSync(path.join(PLUGIN_DIR, 'panel.html'), `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><title>QA</title></head>
<body><h3>QA 社区插件面板</h3>
<script>
(async function () {
  const api = window.xlcPlugin;
  if (!api || typeof api.call !== 'function') { document.title = 'NO-BRIDGE'; return; }
  const call = (m, p) => api.call(m, p).catch(() => ({ ok: false, error: 'call-failed' }));
  try { const i = await api.info(); window.__handshake = (i && i.id) || ''; } catch (_) {}
  const r1 = await call('storage.set', { key: 'panel', value: 'pong-from-panel' });
  /* 拿到回执（r1.ok）才会走到这一句 —— 用来证明「主进程 → 面板」的回执也通 */
  if (r1 && r1.ok) await call('storage.set', { key: 'roundtrip', value: 'reply-received' });
  const r2 = await call('launcher.info');
  if (!r2 || !r2.ok) await call('storage.set', { key: 'denied', value: String((r2 && r2.error) || 'ALLOWED') });
})();
<\/script></body></html>`);

/* ---- 第二个插件：专门用来验证「删除」链路 ----
 * UI 测试会**真的把它删掉**，所以它必须与 qa-demo 分开：qa-demo 的 .xlc-data.json
 * 要留到测试结束后给运行器跨进程核对，不能被一起删了。它没有面板（entry 缺省），
 * 正好也覆盖「无面板插件」这条路。 */
const TMP_PLUGIN_DIR = path.join(DATA_DIR, 'plugins', 'qa-tmp-del');
fs.mkdirSync(TMP_PLUGIN_DIR, { recursive: true });
fs.writeFileSync(path.join(TMP_PLUGIN_DIR, 'plugin.json'), JSON.stringify({
  id: 'qa-tmp-del', name: 'QA 待删插件', version: '0.0.1', author: 'QA',
  description: '用来验证删除链路的插件（测试跑完时它应该已经被删掉）',
  permissions: ['notify']
}, null, 2));

function cleanup() { try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {} }
/* 面板窗口里经桥写下的三个键：跨进程核对（渲染层看不到面板窗口，只能这样验） */
function readStoreCheck() {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')) || {}; } catch (_) { s = {}; }
  const st = {
    panel: s.panel, roundtrip: s.roundtrip, denied: s.denied,
    ok: s.panel === 'pong-from-panel' && s.roundtrip === 'reply-received' && /未授权/.test(String(s.denied || ''))
  };
  console.log('---- 面板经桥写入的落盘数据（' + STORE_FILE + '）----');
  console.log('     panel     = ' + JSON.stringify(s.panel));
  console.log('     roundtrip = ' + JSON.stringify(s.roundtrip));
  console.log('     denied    = ' + JSON.stringify(s.denied));
  console.log('     [' + (st.ok ? 'PASS' : 'FAIL') + '] 面板 → 桥 → 主进程 整条路 + 权限闸门（跨进程核对）');
  return st;
}

/* 删除链路的跨进程核对：渲染层点了「删除插件」并确认之后，直接看磁盘 ——
   待删插件的目录没了、配置里的授权记录也没了，同时另一个插件的落盘数据必须完好（没被误伤）。
   渲染层那侧只能证明「卡片消失、主进程清单里也没了」，文件是不是真删干净得从磁盘看。 */
function readRemovalCheck() {
  const dirGone = !fs.existsSync(TMP_PLUGIN_DIR);
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'lmc.config.json'), 'utf8')) || {}; } catch (_) {}
  const permGone = !(cfg.pluginPerms && Object.prototype.hasOwnProperty.call(cfg.pluginPerms, 'qa-tmp-del'));
  const keptOther = fs.existsSync(STORE_FILE) && fs.existsSync(PLUGIN_DIR);
  const ok = dirGone && permGone && keptOther;
  console.log('---- 删除链路核对（' + DATA_DIR + '）----');
  console.log('     待删插件目录已消失   = ' + dirGone + '  （' + TMP_PLUGIN_DIR + '）');
  console.log('     配置里的授权已清掉   = ' + permGone);
  console.log('     另一个插件未被误伤   = ' + keptOther);
  console.log('     [' + (ok ? 'PASS' : 'FAIL') + '] 删除插件：目录与授权一起清掉，且没动别的插件（跨进程核对）');
  return ok;
}

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'plugins-ui.js'),
  LMC_SMOKE_DATA_DIR: DATA_DIR
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child); /* 运行器被中断时也要把 electron 收掉，否则桌面留窗口 */
let buf = '';
const onData = (d) => {
  const s = d.toString();
  buf += s;
  process.stdout.write(s);
};
child.stdout.on('data', onData);
child.stderr.on('data', onData);

const timer = setTimeout(() => {
  console.error('\n[FAIL] 测试超时（180 秒），强制结束');
  try { child.kill(); } catch (_) {}
  cleanup();
  process.exit(3);
}, 180000);

child.on('exit', (code) => {
  clearTimeout(timer);
  const storeStat = readStoreCheck();
  const removalOk = readRemovalCheck();
  cleanup();
  const pass = /\[UI-JS\] PASS/.test(buf) && storeStat.ok && removalOk;
  if (!storeStat.ok) console.log('[FAIL] 面板写入的数据不符合预期（见上面一段）');
  if (!removalOk) console.log('[FAIL] 删除插件后磁盘状态不对（见上面一段）');
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
  process.exit(pass ? 0 : (code || 1));
});
