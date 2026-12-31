/* 存档区块预览（形状 / 裁剪）端到端运行器
 * 运行：node qa/e2e-mappreview.js
 *
 * 用四个夹具把「预览永远是个方块」这件事钉死：
 *   ① 长条世界     1 区块宽 × 40 区块高（跨两个 region 文件）
 *   ② 超长条世界   60 × 3 区块 —— 超出单边上限，必须按比例缩窗口而不是取正方形
 *   ③ 边缘破损世界 最左一列只剩表头、指向文件外的扇区（数据解不出来）→ 该列要被裁掉
 *   ④ 小方块世界   规规矩矩 2×2，回归用
 * 断言写在 qa/mappreview-ui.js，跑在真实主进程 + 真实 preload 下（saves:preview 无缓存）。
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const { buildRegion, chunkNbt, flatChunks, oldLevelDat } = require('./lib-saves-fixture.js');

const DATA = path.join(__dirname, 'fixture-mappreview-data');
const GAME = path.join(__dirname, 'fixture-mappreview-game');
const SAVES = path.join(GAME, 'saves');

const appVersion = (() => {
  try {
    const mm = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return mm ? mm[1] : '';
  } catch (_) { return ''; }
})();

/* 造一个存档：chunks 允许跨 region —— 按 r.<rx>.<rz>.mca 分组写 */
function writeWorld(name, chunks, opt) {
  opt = opt || {};
  const dir = path.join(SAVES, name);
  fs.mkdirSync(path.join(dir, 'region'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'level.dat'), oldLevelDat(Object.assign({ levelName: name }, opt)));
  const groups = new Map();
  for (const c of chunks) {
    const rx = Math.floor(c.cx / 32), rz = Math.floor(c.cz / 32);
    const k = rx + ',' + rz;
    if (!groups.has(k)) groups.set(k, { rx, rz, list: [] });
    groups.get(k).list.push(c);
  }
  for (const g of groups.values()) {
    fs.writeFileSync(path.join(dir, 'region', 'r.' + g.rx + '.' + g.rz + '.mca'), buildRegion(g.list));
  }
  return dir;
}

/* ---- 重建夹具 ---- */
fs.rmSync(GAME, { recursive: true, force: true });
fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(SAVES, { recursive: true });
fs.mkdirSync(DATA, { recursive: true });

/* ① 长条：cx=0，cz 0..39 */
{
  const cs = [];
  for (let cz = 0; cz < 40; cz++) cs.push({ cx: 0, cz, data: chunkNbt(0, cz) });
  writeWorld('长条世界', cs);
}
/* ② 超长条：cx 0..59 × cz 0..2 */
{
  const cs = [];
  for (let cz = 0; cz < 3; cz++) for (let cx = 0; cx < 60; cx++) cs.push({ cx, cz, data: chunkNbt(cx, cz) });
  writeWorld('超长条世界', cs);
}
/* ③ 边缘破损：数据在 cx 1..3，再把 cx=0 的表头指到文件外的扇区 */
{
  const cs = [];
  for (let cz = 0; cz < 2; cz++) for (let cx = 1; cx <= 3; cx++) cs.push({ cx, cz, data: chunkNbt(cx, cz) });
  const dir = writeWorld('边缘破损世界', cs);
  const f = path.join(dir, 'region', 'r.0.0.mca');
  const buf = fs.readFileSync(f);
  buf.writeUIntBE((900 << 8) | 1, 0, 4);   /* lx=0,lz=0 → 扇区 900（远超文件长度） */
  fs.writeFileSync(f, buf);
}
/* ④ 小方块：2×2 */
writeWorld('小方块世界', flatChunks(2));

fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: 'QAMap',
  activeAccount: 'QAMap',
  gameDir: GAME,
  seenVersion: appVersion
}, null, 2), 'utf8');
console.log('[setup] 夹具已重建：' + GAME + '（长条 / 超长条 / 边缘破损 / 小方块）');

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: process.env.LMC_QA_UI || path.join(__dirname, 'mappreview-ui.js'),
  LMC_SMOKE_TIMEOUT: '180',
  LMC_SMOKE_DATA_DIR: DATA
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

console.log('[setup] 启动真实窗口（无窗口模式）执行 mappreview-ui.js …');
const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
child.stdout.on('data', d => { buf += d.toString(); });
child.stderr.on('data', d => { buf += d.toString(); });

const timer = setTimeout(() => {
  console.log('\n[FAIL] 测试超时（180 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 180000);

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
  if (!pass && !rows.length) console.log(buf.slice(-3000));
  process.exit(pass ? 0 : (code || 1));
}
child.on('exit', code => finish(code));
