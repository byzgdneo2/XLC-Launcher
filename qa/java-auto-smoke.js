/* 启动缺 Java 自动安装 —— 冒烟测试
 * 运行：node qa/java-auto-smoke.js
 *
 * 手法与 cf-smoke.js / all-src-smoke.js 一致：electron 打桩 + eval(main.js) + 直接调内部函数。
 * 额外做了两件事，保证「不碰用户任何真实数据」：
 *   ① 用 LMC_DATA_DIR 把数据目录（含 lmc.config.json）指向临时目录；
 *   ② 打桩 child_process.spawn —— 游戏进程不会被真的拉起来，只记录调用参数。
 *
 * 覆盖的核心回归点：**版本 json 没有 javaVersion / 官方运行时标注时，也必须自动装 Java**
 * （老实现在这条路径上只会报「请到设置中配置 Java 路径」）。 */
const Module = require('module');
const fs = require('fs'), path = require('path'), os = require('os'), EventEmitter = require('events');
const ROOT = path.join(__dirname, '..');

/* ---- 隔离：数据目录与游戏目录都放临时目录 ---- */
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'xlc-java-auto-'));
const DATA = path.join(TMP, 'data');
const GAME = path.join(TMP, 'game');
process.env.LMC_DATA_DIR = DATA;
fs.mkdirSync(DATA, { recursive: true });
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({ gameDir: GAME }));

/* ---- 假游戏进程（记录 spawn 调用，不真起 java）---- */
const spawned = [];
const realCP = require('child_process');
const cpStub = Object.create(realCP);
cpStub.spawn = (cmd, args, opts) => {
  spawned.push({ cmd, args: args || [], opts: opts || {} });
  const c = new EventEmitter();
  c.stdout = new EventEmitter(); c.stderr = new EventEmitter();
  c.pid = 4242; c.killed = false;
  c.kill = () => { c.killed = true; };
  return c;
};

/* ---- electron 打桩 ---- */
const handlers = {};
const electronStub = {
  app: {
    isPackaged: false, getPath: (k) => os.tmpdir(), whenReady: () => new Promise(() => {}),
    requestSingleInstanceLock: () => true, quit: () => {}, disableHardwareAcceleration: () => {},
    commandLine: { appendSwitch: () => {} }, on: () => {}
  },
  BrowserWindow: class {},
  ipcMain: { handle: (n, fn) => { handlers[n] = fn; }, on: () => {} },
  dialog: {}, shell: {}
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  if (request === 'child_process') return cpStub;
  if (request.startsWith('./') || request.startsWith('../')) return origLoad.call(this, path.join(ROOT, request));
  return origLoad.apply(this, arguments);
};
/* main.js 首行是 'use strict'，严格模式 eval 的声明不会外泄 ——
   所以在源码尾部追加一段导出，把被测函数挂到 globalThis 上（不改动 main.js 本体）。 */
const MAIN_SRC = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
eval(MAIN_SRC + `
globalThis.__XLC = {
  requiredJavaMajor, javaRequirementOf, pickJavaFor, resolveJavaFor, runLaunch, requireJavaAny,
  get config() { return config; },
  hooks: {
    setDetectJava(f) { detectJavaInner = f; },
    setEnsureJava(f) { ensureJavaRuntime = f; },
    muteLog() { logLine = function () {}; toast = function () {}; },
    setAccount(f) { resolveLaunchAccount = f; },
    setSkin(f) { ensureSkinLaunch = f; }
  }
};`);
const X = globalThis.__XLC;

/* ---- 沙箱内替换掉会联网 / 写用户盘的部分 ---- */
const { requiredJavaMajor, javaRequirementOf, pickJavaFor, runLaunch, requireJavaAny } = X;
X.hooks.muteLog();
X.hooks.setAccount(async () => null);   /* 离线：不做任何令牌续期请求 */
X.hooks.setSkin(async () => []);
let config = X.config;
config.gameDir = GAME;
const withLocalJava = (list) => X.hooks.setDetectJava(async () => list);
const withRuntime = (fn) => X.hooks.setEnsureJava(fn);
const FAKE_JAVA = path.join(TMP, 'installed-java', 'bin', 'javaw.exe');

/* 被测版本：**故意不带 javaVersion**（等同 PCL 导入的自包含实例 / 无官方标注的版本），
   把 clientVersion 标成 1.20.1 → 需求 Java 17，且 component 为空 */
function makeVersion(id, clientVersion) {
  const vd = path.join(GAME, 'versions', id);
  fs.mkdirSync(vd, { recursive: true });
  fs.writeFileSync(path.join(vd, id + '.jar'), '');
  fs.writeFileSync(path.join(vd, id + '.json'), JSON.stringify({
    id, clientVersion, type: 'release',
    mainClass: 'net.minecraft.client.main.Main', libraries: []
  }));
}
makeVersion('JAVAAUTO', '1.20.1');

/* 安装记录（每次 reset 后由 withRuntime / withFailRuntime 重新挂上） */
let installed = [];
const okRuntime = async (major, component) => {
  installed.push({ major, component });
  return { javaw: FAKE_JAVA, dir: path.dirname(path.dirname(FAKE_JAVA)) };
};
const failRuntime = async () => { throw new Error('模拟所有下载源均失败'); };
function reset() { installed = []; spawned.length = 0; withRuntime(okRuntime); }
withRuntime(okRuntime);

(async () => {
  let pass = 0, fail = 0;
  const ok = (cond, name, extra) => {
    if (cond) { pass++; console.log('PASS ' + name + (extra ? ' · ' + extra : '')); }
    else { fail++; console.log('FAIL ' + name + (extra ? ' · ' + extra : '')); }
  };

  /* ============ 一、需求推算（纯函数） ============ */
  const cases = [['1.12.2', 8], ['1.16.5', 8], ['1.17.1', 16], ['1.18.2', 17], ['1.20.1', 17], ['1.20.5', 21], ['1.21.1', 21], ['26.4-snapshot-2', 25]];
  const bad = cases.filter(([v, want]) => requiredJavaMajor(v) !== want);
  ok(bad.length === 0, 'J1 各版本 Java 需求推算正确', cases.map(([v]) => v + '→' + requiredJavaMajor(v)).join(' '));

  const withOfficial = javaRequirementOf({ javaVersion: { majorVersion: 17, component: 'java-runtime-gamma' } }, '1.20.1');
  ok(withOfficial.major === 17 && withOfficial.component === 'java-runtime-gamma',
    'J2 json 带官方标注时以官方为准', 'major=' + withOfficial.major + ' component=' + withOfficial.component);

  const noOfficial = javaRequirementOf({}, '1.20.1');
  ok(noOfficial.major === 17 && !noOfficial.component,
    'J3 json 无标注时按 MC 版本推算（component 为空，正是老实现不会自动装的那条路径）',
    'major=' + noOfficial.major + ' component=' + noOfficial.component);

  /* ============ 二、挑最合适的 Java ============ */
  const L = (m) => ({ path: 'C:\\j' + m + '\\javaw.exe', major: m });
  ok(pickJavaFor([L(8), L(17), L(21)], 17).major === 17, 'J4 有精确匹配时用精确版本（不是最高的 21）', '17');
  ok(pickJavaFor([L(8), L(21), L(25)], 17).major === 21, 'J5 无精确匹配时取「满足要求里最低的」（21，而不是 25）', '21');
  ok(pickJavaFor([L(8)], 17) === null, 'J6 只有更低版本时判定为「没有可用 Java」', '8 < 17 → null');
  ok(pickJavaFor([], 17) === null, 'J7 本机没有 Java 时返回 null', 'null');
  ok(pickJavaFor([null, {}, L(17)], 17).major === 17, 'J8 忽略脏数据项（null / 无 major）', 'ok');

  /* ============ 三、真实启动链路：缺什么装什么 ============ */
  reset(); withLocalJava([]);
  await runLaunch({ versionId: 'JAVAAUTO' });
  ok(installed.length === 1 && installed[0].major === 17,
    'S1 本机无 Java + 版本无官方标注 → 自动安装 Java 17',
    'installed=' + JSON.stringify(installed));
  ok(installed.length === 1 && installed[0].component === null,
    'S2 无官方组件标注时不强求 component（走自建运行时目录）', 'component=' + (installed[0] && installed[0].component));
  ok(spawned.length === 1 && spawned[0].cmd === FAKE_JAVA,
    'S3 装完后用新装的运行时真正拉起游戏', spawned.length ? path.basename(spawned[0].cmd) : '未调用 spawn');
  ok(spawned.length === 1 && spawned[0].args.join(' ').indexOf('JAVAAUTO.jar') >= 0,
    'S4 启动参数里带上了实例 jar（不是空启动）', spawned.length ? String(spawned[0].args.join(' ').slice(0, 60)) : '');

  reset(); withLocalJava([L(17)]);
  await runLaunch({ versionId: 'JAVAAUTO' });
  ok(installed.length === 0 && spawned.length === 1 && spawned[0].cmd === 'C:\\j17\\javaw.exe',
    'S5 本机已有 Java 17 → 直接用，不重复下载', 'installed=' + installed.length);

  reset(); withLocalJava([L(8)]);
  await runLaunch({ versionId: 'JAVAAUTO' });
  ok(installed.length === 1 && installed[0].major === 17,
    'S6 只有 Java 8 但版本要 17 → 自动安装 17（旧的不会将就着用）', 'installed=' + JSON.stringify(installed));

  reset(); withLocalJava([L(8), L(21)]);
  await runLaunch({ versionId: 'JAVAAUTO' });
  ok(installed.length === 0 && spawned[0].cmd === 'C:\\j21\\javaw.exe',
    'S7 只有 8 和 21 时用 21（满足要求的最低版本），不额外下载', spawned.length ? path.basename(spawned[0].cmd) : '');

  /* ============ 四、同一条链路也覆盖 Forge/NeoForge 安装器 ============ */
  reset(); withLocalJava([]);
  const jp = await requireJavaAny(21);
  ok(installed.length === 1 && installed[0].major === 21 && jp === FAKE_JAVA,
    'S8 Forge/NeoForge 安装器缺 Java 时同样自动安装', 'major=' + (installed[0] && installed[0].major));

  reset(); withLocalJava([L(8)]);
  const jp2 = await requireJavaAny(17);
  ok(installed.length === 1 && installed[0].major === 17 && jp2 === FAKE_JAVA,
    'S9 安装器场景下「版本不够」也会补装（8 不满足 17）', 'major=' + (installed[0] && installed[0].major));

  /* ============ 五、安装失败要给出可操作的报错，而不是静默失败 ============ */
  reset(); withLocalJava([]);
  withRuntime(failRuntime);
  let msg = '';
  try { await runLaunch({ versionId: 'JAVAAUTO' }); } catch (e) { msg = e.message; }
  ok(/Java 17/.test(msg) && /自动安装失败/.test(msg) && /设置/.test(msg),
    'S10 自动安装失败时，报错说清「缺哪个 Java + 去哪手动处理」', msg.slice(0, 80));

  /* 收尾 */
  Module._load = origLoad;
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {}
  console.log('----\nRESULT: ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
