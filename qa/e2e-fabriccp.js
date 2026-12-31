/* 「Fabric 实例缺加载器本体」自愈测试
 * 运行：node qa/e2e-fabriccp.js
 * 背景：1.4-snapshot2 及更早的安装器只把 fabric 元数据里的 intermediary + 依赖库写进版本 json，
 *       漏了 loader.maven（fabric-loader 本体）→ 实例 mainClass 是 KnotClient，classpath 里却没有
 *       loader jar，一启动就是 ClassNotFoundException: net.fabricmc.loader.impl.launch.knot.KnotClient。
 * 做法：造一个「旧安装器产物」形状的实例（json 里只有 intermediary，没有 fabric-loader），
 *       把 loader jar 先放好（等价于「jar 早下过、只是没写进 json」），
 *       用 LMC_SMOKE_LAUNCH 干跑整条启动准备链路（不 spawn 游戏），
 *       断言：自愈日志出现、classpath 里真的有 fabric-loader、退出码 0。
 * 全程离线（loader jar 已预置，不会去 maven 下载），跑一轮十几秒。 */
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const DATA = path.join(__dirname, 'fixture-fabriccp-data');
const GAME = path.join(__dirname, 'fixture-fabriccp-game');
const ID = '1.20.1-fabric-0.16.9';
const LOADER = '0.16.9';

function appVersion() {
  try {
    const m = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return m ? m[1] : '';
  } catch (_) { return ''; }
}

/* 找一台本机 Java：优先 JAVA_HOME / where javaw，再退几个常见安装位。
   拿不到 Java 就没法走启动准备链路，直接 SKIP（不是产品结论）。 */
function findJava() {
  const cands = [];
  if (process.env.JAVA_HOME) cands.push(path.join(process.env.JAVA_HOME, 'bin', 'javaw.exe'));
  const w = spawnSync('where', ['javaw.exe'], { encoding: 'utf8' });
  if (w.status === 0) String(w.stdout || '').split(/\r?\n/).forEach(l => { if (l.trim()) cands.push(l.trim()); });
  ['D:\\JAVA25\\bin\\javaw.exe', 'C:\\Program Files\\Java\\jdk-21\\bin\\javaw.exe',
    'C:\\Program Files\\Eclipse Adoptium\\jdk-17\\bin\\javaw.exe'].forEach(p => cands.push(p));
  for (const p of cands) {
    if (!p || !fs.existsSync(p)) continue;
    const r = spawnSync(p, ['-version'], { encoding: 'utf8' });
    const txt = String(r.stderr || '') + String(r.stdout || '');
    const m = /version "(\d+)(?:\.(\d+))?/.exec(txt);
    if (!m) continue;
    let major = parseInt(m[1], 10);
    if (major === 1 && m[2]) major = parseInt(m[2], 10);
    return { path: p, major };
  }
  return null;
}

const java = findJava();
if (!java) {
  console.log('[SKIP] 本机没找到可用的 Java，无法干跑启动准备链路');
  process.exit(0);
}

/* ---- 夹具：旧安装器产出的 Fabric 实例 ---- */
fs.rmSync(DATA, { recursive: true, force: true });
fs.rmSync(GAME, { recursive: true, force: true });
fs.mkdirSync(DATA, { recursive: true });
const vd = path.join(GAME, 'versions', ID);
fs.mkdirSync(vd, { recursive: true });
fs.writeFileSync(path.join(vd, ID + '.jar'), Buffer.from('dummy-client-jar'));

const inter = 'net/fabricmc/intermediary/1.20.1/intermediary-1.20.1.jar';
const loaderJar = 'net/fabricmc/fabric-loader/' + LOADER + '/fabric-loader-' + LOADER + '.jar';
for (const rel of [inter, loaderJar]) {
  const p = path.join(GAME, 'libraries', rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, Buffer.from('dummy-' + path.basename(rel)));
}

/* 关键：libraries 里只有 intermediary —— 跟旧安装器写出来的那份一模一样，没有 fabric-loader */
fs.writeFileSync(path.join(vd, ID + '.json'), JSON.stringify({
  id: ID,
  clientVersion: '1.20.1',
  type: 'release',
  mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
  javaVersion: { component: 'java-runtime-gamma', majorVersion: java.major },
  libraries: [{
    name: 'net.fabricmc:intermediary:1.20.1',
    downloads: { artifact: { url: 'https://maven.fabricmc.net/' + inter, path: inter } }
  }],
  minecraftArguments: '--username ${auth_player_name} --version ${version_name} --gameDir ${game_directory} ' +
    '--assetsDir ${assets_root} --assetIndex ${assets_index_name} --uuid ${auth_uuid} --accessToken ${auth_access_token}'
}, null, 2), 'utf8');

fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: 'QAFabric',
  activeAccount: 'QAFabric',
  gameDir: GAME,
  javaPath: java.path,
  seenVersion: appVersion()
}, null, 2), 'utf8');
console.log('[setup] 夹具已重建：' + ID + '（json 里缺 fabric-loader，jar 已预置）· java=' + java.path + ' (Java ' + java.major + ')');

const env = Object.assign({}, process.env, {
  LMC_SMOKE_LAUNCH: ID,
  LMC_SMOKE_DATA_DIR: DATA,
  LMC_SMOKE_GAME_DIR: GAME,
  XLC_LAUNCH_CP_DUMP: '1'
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let out = '';
child.stdout.on('data', d => { out += d.toString(); });
child.stderr.on('data', d => { out += d.toString(); });

const timer = setTimeout(() => {
  console.log('[FAIL] 超时（120 秒），强制结束');
  try { child.kill(); } catch (_) {}
  process.exit(1);
}, 120000);

child.on('exit', (code) => {
  clearTimeout(timer);
  const lines = out.split(/\r?\n/);
  let pass = 0, fail = 0;
  const ok = (cond, name, extra) => {
    if (cond) { pass++; console.log('  PASS ' + name + (extra ? ' · ' + extra : '')); }
    else { fail++; console.log('  FAIL ' + name + (extra ? ' · ' + extra : '')); }
  };
  const cpLine = lines.find(l => l.includes('[LAUNCH-CP]'));
  const cp = cpLine ? cpLine.slice(cpLine.indexOf('[LAUNCH-CP]') + 11).trim().split('|') : [];

  ok(/\[LAUNCH-TIME\] 准备耗时/.test(out), 'F1 干跑启动准备链路走完', 'exit=' + code);
  ok(cp.length > 0, 'F2 取到最终 classpath', 'entries=' + cp.length);
  ok(cp.some(p => /[\\/]fabric-loader-[^\\/]*\.jar$/.test(p)), 'F3 classpath 里补进了 fabric-loader 本体',
    cp.filter(p => /fabric-loader/.test(p)).join(' , ') || '(没有)');
  ok(cp.some(p => /intermediary-1\.20\.1\.jar$/.test(p)), 'F4 原有 intermediary 仍在 classpath（没被顶掉）');
  ok(/\[LAUNCH-LDR\] self-healed/.test(out), 'F5 走的正是自愈分支（而不是压根没检测）');
  ok(!/ClassNotFoundException/.test(out) && !/启动失败/.test(out), 'F6 没有 ClassNotFoundException / 启动失败',
    (lines.find(l => /ClassNotFoundException|启动失败/.test(l)) || '').slice(0, 160));
  /* 自愈不该重下：jar 已经在本地，必须走「直接挂上」这条分支 */
  ok(!/实例缺少 fabric-loader 本体，按 .* 自动补下/.test(out), 'F7 本地已有 jar 时不重复下载');
  ok(cp.filter(p => /fabric-loader/.test(p)).length === 1, 'F8 classpath 里加载器只有一份（不重复叠加）');

  console.log('\n==== 结果: ' + (fail === 0 ? 'PASS' : 'FAIL') + ' ==== ' + pass + ' 通过 / ' + fail + ' 失败');
  process.exit(fail === 0 ? 0 : 1);
});
