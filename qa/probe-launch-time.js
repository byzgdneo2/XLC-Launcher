/* 启动准备耗时探针（优化启动速度时的对照尺子）
 * 运行：node qa/probe-launch-time.js [版本名] [--n 2] [--data <数据目录>]
 *
 * 做法：把启动器以「启动耗时自测」模式拉起来（LMC_SMOKE_LAUNCH），它会走完整条启动准备链路
 * —— 版本链 / 账户 / Java 解析 / 内存 / classpath / natives / 启动参数 / 皮肤注入 ——
 * 但在 spawn 游戏进程之前停下（**不会真的开游戏**），把分段耗时打到 stdout。
 *
 * 第 1 遍 = 冷（Java 探测缓存为空，等价于「刚打开启动器就点启动」）；
 * 第 2 遍起 = 热（等价于「游戏关掉再开一次」）。
 *
 * 默认用**真实数据目录**（未打包时 = 项目根目录，即用户真实配置与真实 .minecraft），
 * 这样量到的就是用户真实实例的数字；只读游戏文件（natives 解压会写实例的 natives/，
 * 与正常启动一模一样），不下载、不启动游戏、不动存档。
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const argv = process.argv.slice(2);
const argOf = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : ''; };
let ver = '';
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--n' || a === '--data') { i++; continue; }
  if (a.startsWith('--')) continue;
  ver = a;
  break;
}
const n = argOf('--n') || '2';
const dataDir = argOf('--data') || ROOT;   /* 默认真实数据目录（未打包时 DATA_DIR = 项目根） */

if (!fs.existsSync(path.join(dataDir, 'lmc.config.json'))) {
  console.error('[FAIL] ' + dataDir + ' 下没有 lmc.config.json —— 用 --data 指到启动器的数据目录');
  process.exit(2);
}

const env = Object.assign({}, process.env, {
  LMC_SMOKE_LAUNCH: ver || '1',
  LMC_SMOKE_LAUNCH_N: String(n),
  LMC_DATA_DIR: dataDir
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

console.log('[probe] 实例=' + (ver || '(自动挑)') + ' · 遍数=' + n + ' · 数据目录=' + dataDir);
const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);

let buf = '';
const onData = (d) => { buf += d.toString(); };
child.stdout.on('data', onData);
child.stderr.on('data', onData);

const timer = setTimeout(() => {
  console.log('\n[FAIL] 超时（180 秒）');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 180000);

let done = false;
function finish() {
  if (done) return;
  done = true;
  clearTimeout(timer);
  const lines = buf.split(/\r?\n/).filter(l => l.includes('[LAUNCH-TIME]'));
  console.log('\n---- 分段耗时 ----');
  if (!lines.length) {
    console.log('（没拿到结果，原始输出尾部）');
    console.log(buf.split(/\r?\n/).slice(-25).join('\n'));
    process.exit(1);
  }
  lines.forEach(l => console.log('  ' + l.replace(/^.*\[LAUNCH-TIME\]\s*/, '')));
  const last = lines.filter(l => /准备耗时/.test(l)).pop() || '';
  const ms = (last.match(/准备耗时 (\d+)ms/) || [])[1];
  console.log('\n== 最后一次准备耗时: ' + (ms ? ms + ' ms' : '未知') + ' ==');
  process.exit(0);
}

child.on('exit', finish);
