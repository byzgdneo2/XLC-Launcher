/* 服务端 mod 同步 端到端测试运行器
 * 运行：node qa/e2e-mods.js
 * 原理：先造两个夹具服务器（Fabric 服 mods 为空 / Paper 服），
 *       再以 LMC_SMOKE_UI_JS 启动真实主进程，在真实窗口 + 真实 IPC 里跑 qa/mod-sync-ui.js。
 *       夹具只建在 dataRoot/servers 下、名字带 QA-ModSync- 前缀，跑完即删，不碰用户自己的服务器。 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
/* 主进程在冒烟模式下没有显式 LMC_SMOKE_DATA_DIR 时会自己建一个临时数据目录，
   夹具必须建在**同一个** dataRoot 里 —— 以前建在项目根 servers/，server:list 扫不到，
   M2 起就全是「服务器不存在或信息缺失」。这里显式指定，两边共用。 */
const DATA_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'xlc-modsync-'));
const SERVERS = path.join(DATA_ROOT, 'servers');
fs.mkdirSync(SERVERS, { recursive: true });
/* 客户端 mods 目录也要造一个空的（sync 从「当前实例 / gameDir 的 mods」取文件）：
   绝不能指向项目根的真实 .minecraft，否则同步会往用户自己的 mods 里拷 jar。 */
const GAME_DIR = path.join(DATA_ROOT, 'game');
fs.mkdirSync(path.join(GAME_DIR, 'mods'), { recursive: true });

const FAB = 'QA-ModSync-Fabric';
const PAPER = 'QA-ModSync-Paper';

function rm(p) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) {} }
function fixture(name, core) {
  const d = path.join(SERVERS, name);
  rm(d);
  fs.mkdirSync(path.join(d, 'mods'), { recursive: true });
  fs.writeFileSync(path.join(d, 'xlc-server.json'), JSON.stringify({
    core, ver: '26.3', jarFile: core === 'fabric' ? 'fabric-server-launch.jar' : 'server.jar',
    memMB: 2048, port: 25565, motd: name, onlineMode: false, createdAt: Date.now()
  }, null, 2));
  fs.writeFileSync(path.join(d, 'eula.txt'), 'eula=true\n');
  fs.writeFileSync(path.join(d, 'server.properties'), 'server-port=25565\nmotd=' + name + '\nonline-mode=false\n');
  return d;
}

console.log('[setup] 建立夹具服务器…');
rm(path.join(SERVERS, FAB));
rm(path.join(SERVERS, PAPER));
const fabDir = fixture(FAB, 'fabric');
const paperDir = fixture(PAPER, 'paper');

/* 客户端实例里放两个假 mod：一个「两端都要装」（会被拷进服务端）、一个纯客户端（应被跳过）。
   元数据字段与主进程 jarEnvOf 读的完全一致，不依赖真实下载。 */
const ZIPW = require(path.join(ROOT, 'src', 'zip-write'));
function makeJar(dest, id, env) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xlc-fakejar-'));
  fs.writeFileSync(path.join(tmp, 'fabric.mod.json'),
    JSON.stringify({ schemaVersion: 1, id, version: '1.0.0', environment: env }));
  ZIPW.zipDirToFile(tmp, dest);
  rm(tmp);
}
makeJar(path.join(GAME_DIR, 'mods', 'fabric-api-0.161.0+26.3.jar'), 'fabric-api', '*');
makeJar(path.join(GAME_DIR, 'mods', 'sodium-0.6.9.jar'), 'sodium', 'client');

/* 拷入的 mod 总量（用于跑完后的独立核对） */
function countJars(d) { try { return fs.readdirSync(d).filter(f => /\.jar$/i.test(f)).length; } catch (_) { return -1; } }

const env = Object.assign({}, process.env, {
  LMC_SMOKE_DATA_DIR: DATA_ROOT,          /* 与夹具同一个 dataRoot，否则扫不到服务器 */
  LMC_SMOKE_GAME_DIR: GAME_DIR,           /* 客户端 mods 用临时目录，别碰真实 .minecraft */
  LMC_SMOKE_UI_JS: path.join(__dirname, 'mod-sync-ui.js'),
  LMC_SMOKE_TIMEOUT: '180'
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
const onData = (d) => { const s = d.toString(); buf += s; process.stdout.write(s); };
child.stdout.on('data', onData);
child.stderr.on('data', onData);

const timer = setTimeout(() => {
  console.log('\n[FAIL] 测试超时（200 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 200000);

let finished = false;
function finish(code) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  /* 结果以「本进程 pid 的那份落盘文件」为准（Windows 下主进程 stdout 会丢） */
  let res = buf;
  try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
  /* 只认主进程写的 [UI-JS] PASS 总标记：逐条 PASS 行不代表全部通过（曾有假通过） */
  const pass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
  const landed = countJars(path.join(fabDir, 'mods'));
  const paperLanded = countJars(path.join(paperDir, 'mods'));
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
  console.log('  落盘核对：Fabric 服 mods 里 ' + landed + ' 个 jar；Paper 服 mods 里 ' + paperLanded + ' 个 jar（应 0）');
  console.log('[cleanup] 删除夹具服务器…');
  rm(path.join(SERVERS, FAB));
  rm(path.join(SERVERS, PAPER));
  rm(DATA_ROOT);
  process.exit(pass && paperLanded === 0 ? 0 : (code || 1));
}

child.on('exit', (code) => finish(code));
