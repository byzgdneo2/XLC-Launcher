/* 世界页签（实例存档 + BlueMap 预览入口）端到端运行器
 * 运行：node qa/e2e-worlds.js
 *
 * 夹具：一个隔离实例（versions/1.20.1-fixture/saves 下两个世界），
 * 用 XLC_BM_FAKE=1 让主进程跳过真实渲染（不下载 7MB 渲染器、不装 Java），
 * 只验证「页签 → 卡片 → 灰显文案 → 点卡片 → 进度事件 → 收尾」这条链路。
 * 真实 BlueMap 渲染另有 qa/e2e-world3d.js（需要本机有 Java 25 + 真存档）。
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const { buildRegion, chunkNbt, flatChunks, oldLevelDat } = require('./lib-saves-fixture.js');

const DATA = path.join(__dirname, 'fixture-worlds-data');
const GAME = path.join(__dirname, 'fixture-worlds-game');
const INST = '1.20.1-fixture';
const SAVES = path.join(GAME, 'versions', INST, 'saves');

const appVersion = (() => {
  try {
    const mm = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return mm ? mm[1] : '';
  } catch (_) { return ''; }
})();

function writeWorld(name, chunks, opt) {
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

fs.rmSync(GAME, { recursive: true, force: true });
fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(SAVES, { recursive: true });
fs.mkdirSync(DATA, { recursive: true });

/* 实例本身（版本扫描只认 versions/<id>/<id>.json） */
const vDir = path.join(GAME, 'versions', INST);
fs.writeFileSync(path.join(vDir, INST + '.json'), JSON.stringify({
  id: INST, type: 'release', mainClass: 'net.minecraft.client.main.Main',
  libraries: [], arguments: { game: [], jvm: [] }, releaseTime: '2024-01-01T00:00:00+00:00'
}, null, 2), 'utf8');

/* 两个世界：小方块（4 区块）/ 长条（1×8 区块） */
writeWorld('测试世界A', flatChunks(2));
{
  const cs = [];
  for (let cz = 0; cz < 8; cz++) cs.push({ cx: 0, cz, data: chunkNbt(0, cz) });
  writeWorld('测试世界B', cs);
}

fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: 'QAWorld', activeAccount: 'QAWorld',
  gameDir: GAME, lastVersion: INST, seenVersion: appVersion
}, null, 2), 'utf8');
console.log('[setup] 夹具已重建：' + GAME + '（测试世界A / 测试世界B）');

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: process.env.LMC_QA_UI || path.join(__dirname, 'worlds-ui.js'),
  LMC_SMOKE_TIMEOUT: '150',
  LMC_SMOKE_DATA_DIR: DATA,
  XLC_BM_FAKE: '1'
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

console.log('[setup] 启动真实窗口（无窗口模式）执行 worlds-ui.js …');
const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
child.stdout.on('data', d => { buf += d.toString(); });
child.stderr.on('data', d => { buf += d.toString(); });

const timer = setTimeout(() => {
  console.log('\n[FAIL] 测试超时（150 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 150000);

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
