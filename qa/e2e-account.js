/* 账户设置弹窗 端到端测试运行器
 * 运行：node qa/e2e-account.js
 * 原理：以 LMC_SMOKE_UI_JS 启动真实主进程（无窗口），在真实窗口 + 真实 IPC 里跑 qa/account-ui.js。
 * 走隔离数据目录 qa/fixture-account-data（每次运行重写夹具，不碰真实配置）：
 *   两个离线账户（其中一个带自定义皮肤 PNG）+ 当前账户，够测「改皮肤 / 切模型 / 改名」的真实落盘。 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
/* 当前版本号从 main.js 读，避免每次改版本都要回来改这里 */
const appVersion = (() => {
  try {
    const mm = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return mm ? mm[1] : '';
  } catch (_) { return ''; }
})();
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const DATA = path.join(__dirname, 'fixture-account-data');

/* ---- 造一张合法 PNG（64x64，纯洋红）：主进程的皮肤校验只看「PNG 签名 + 尺寸」，
   渲染层要能真的解码出颜色（预览画布的断言靠它）。实现同 qa/skin-blockhelm-smoke.js ---- */
let CRC_T = null;
function crc32(buf) {
  if (!CRC_T) { CRC_T = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (const b of buf) c = CRC_T[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function makePng(w, h, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const row = Buffer.alloc(1 + w * 4);                       /* 每行前面 1 字节 filter=0 */
  for (let x = 0; x < w; x++) { row[1 + x * 4] = rgba[0]; row[2 + x * 4] = rgba[1]; row[3 + x * 4] = rgba[2]; row[4 + x * 4] = rgba[3]; }
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/* ---- 夹具（每次运行前重写：测试会真的改名 / 移除皮肤，不能留着上一次的状态） ---- */
fs.mkdirSync(path.join(DATA, 'skins'), { recursive: true });
fs.writeFileSync(path.join(DATA, 'skins', 'skin_qa.png'), makePng(64, 64, [255, 0, 255, 255]));
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: 'QA_Skin',
  activeAccount: 'QA_Skin',
  gameDir: path.join(__dirname, 'fixture-lcgame'),
  seenVersion: appVersion,        /* 写成当前版本：开机公告弹窗不挡界面（这测的是账户页） */
  accounts: [
    /* 账户名必须符合主进程的 NAME_RE（字母 / 数字 / 下划线，2-16 位）——夹具直接写配置绕过了校验，
       但测试里的改名要过校验，所以这里不能用带 '-' 的名字 */
    { name: 'QA_Skin', type: 'offline', uuid: '0000000000000000000000000000000a', skin: 'skin_qa.png', model: 'classic' },
    { name: 'QA_P2', type: 'offline', uuid: '0000000000000000000000000000000b', model: 'classic' }
  ]
}, null, 2), 'utf8');
console.log('[setup] 夹具已重置：2 个离线账户 + 1 张 64x64 皮肤');

const env = Object.assign({}, process.env, {
  /* LMC_QA_UI 可临时换成别的脚本（排查用），默认跑正式的 account-ui.js */
  LMC_SMOKE_UI_JS: process.env.LMC_QA_UI || path.join(__dirname, 'account-ui.js'),
  LMC_SMOKE_TIMEOUT: '240',
  LMC_SMOKE_DATA_DIR: DATA
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

console.log('[setup] 启动真实窗口（无窗口模式）执行 account-ui.js …');
const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
const onData = (d) => { buf += d.toString(); };
child.stdout.on('data', onData);
child.stderr.on('data', onData);

const timer = setTimeout(() => {
  console.log('\n[FAIL] 测试超时（260 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 260000);

let finished = false;
function finish(code) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  let res = buf;
  try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
  const pass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
  const rows = res.split('\n').filter(l => /^(PASS|FAIL|DBG) /.test(l));
  console.log('\n---- 断言明细 ----');
  rows.forEach(l => console.log('  ' + l));
  const summary = (res.match(/\[UI-JS\] \w+ · \d+\/\d+ PASS/) || [''])[0];
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
  if (summary) console.log('  ' + summary);
  process.exit(pass ? 0 : (code || 1));
}

child.on('exit', (code) => finish(code));
