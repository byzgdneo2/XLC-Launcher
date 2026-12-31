/* 插件页面（page.html）端到端测试运行器
 * 运行：node qa/e2e-plugin-page.js
 * 原理：以 LMC_SMOKE_UI_JS 启动真实主进程（electron .），在真实窗口里执行
 *       qa/plugin-page-ui.js；跨进程核对读插件目录的 .xlc-data.json。
 *
 * 预置插件 qa-page：无面板（entry 缺省）但带 page.html + Images/Logo.png ——
 * 专门覆盖「不带面板、只带页面」的插件：侧栏应多一项（pageTitle + Logo 图标），
 * 点开在主窗口内容区切换（不开新窗口），webview 里的 page.js 经桥把
 * storage.set('page','alive') 写进插件私有存储 —— 运行器直接读磁盘核对。
 * 隔离数据目录是硬要求：要往 plugins/ 里塞文件、要写授权配置。 */
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const DATA_DIR = path.join(os.tmpdir(), 'xlc-plgpage-' + process.pid);
try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}
const PLUGIN_DIR = path.join(DATA_DIR, 'plugins', 'qa-page');
const STORE_FILE = path.join(PLUGIN_DIR, '.xlc-data.json');
fs.mkdirSync(path.join(PLUGIN_DIR, 'Images'), { recursive: true });
fs.writeFileSync(path.join(DATA_DIR, 'lmc.config.json'), JSON.stringify({
  pluginPerms: { 'qa-page': ['storage'] }
}, null, 2));
fs.writeFileSync(path.join(PLUGIN_DIR, 'plugin.json'), JSON.stringify({
  id: 'qa-page', name: 'QA 页面插件', version: '0.1.0', author: 'QA',
  description: '端到端测试用的带页面插件（无面板）', pageTitle: '测试页面',
  permissions: ['storage']
}, null, 2));
/* 1x1 透明 PNG：当侧栏入口图标（Images/Logo.png） */
fs.writeFileSync(path.join(PLUGIN_DIR, 'Images', 'Logo.png'), Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64'));
/* 插件页面：跟真实插件一样只认挂在窗口上的桥（window.xlcPlugin），不写 CSP（安装层负责） */
fs.writeFileSync(path.join(PLUGIN_DIR, 'page.html'), `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><title>QA 页面</title></head>
<body><h3>QA 插件页面</h3>
<script>
(async function () {
  const api = window.xlcPlugin;
  if (!api || typeof api.call !== 'function') { document.title = 'NO-BRIDGE'; return; }
  const i = await api.info();
  await api.call('storage.set', { key: 'page', value: (i && i.ok) ? 'alive:' + i.id : 'info-failed' });
})();
<\/script></body></html>`);

function cleanup() { try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {} }
/* 跨进程核对：guest 页面经桥写下的键（渲染层看不到 webview 内部，只能这样验） */
function readStoreCheck() {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')) || {}; } catch (_) { s = {}; }
  const ok = /^alive:qa-page$/.test(String(s.page || ''));
  console.log('---- 插件页面经桥写入的落盘数据（' + STORE_FILE + '）----');
  console.log('     page = ' + JSON.stringify(s.page));
  console.log('     [' + (ok ? 'PASS' : 'FAIL') + '] 插件页面 → 桥 → 主进程 整条路（跨进程核对）');
  return ok;
}

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'plugin-page-ui.js'),
  LMC_SMOKE_DATA_DIR: DATA_DIR
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
child.stdout.on('data', (d) => { buf += d.toString(); process.stdout.write(d); });
child.stderr.on('data', (d) => { buf += d.toString(); process.stdout.write(d); });

const timer = setTimeout(() => {
  console.error('\n[FAIL] 测试超时（180 秒），强制结束');
  try { child.kill(); } catch (_) {}
  cleanup();
  process.exit(3);
}, 180000);

child.on('exit', (code) => {
  clearTimeout(timer);
  const storeOk = readStoreCheck();
  cleanup();
  const pass = /\[UI-JS\] PASS/.test(buf) && storeOk;
  if (!storeOk) console.log('[FAIL] 页面写入的数据不符合预期（见上面一段）');
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
  process.exit(pass ? 0 : (code || 1));
});
