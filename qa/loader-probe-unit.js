/* NeoForge 版本前缀 / 构建挑选 —— 离线确定性单测
 * 运行：node qa/loader-probe-unit.js
 *
 * 为什么要单独做一份「不联网」的测试：
 *   qa/loadercompat-ui.js 的 C9/C28/C29 要真的去 maven.neoforged.net 取版本表，而那个源
 *   在国内会被重置/回 502、镜像 BMCLAPI 的延迟又在 1s~15s 之间乱跳 —— 网络一抖测试就红，
 *   分不清「上游慢」还是「逻辑错」。这里用**合成的版本表**把纯逻辑钉死，网络那层交给
 *   e2e-loadercompat 去覆盖，两边互不干扰。
 *
 * 手法与 qa/java-auto-smoke.js 一致：electron 打桩 + eval(main.js) + 尾部挂 globalThis.__XLC
 * （main.js 首行是 'use strict'，严格模式 eval 的声明不外泄，所以必须从尾部导出）。
 * 数据目录用 LMC_DATA_DIR 指向临时目录，不碰用户任何真实数据；全程不联网。
 *
 * 覆盖的历史缺陷（都不是理论问题，是真实抓到的）：
 *   - MC 1.20.1 的 NeoForge 走旧坐标 net.neoforged:forge，条目形如 "1.20.1-47.1.106"，
 *     而 neoforgePrefixOf('1.20.1') 算出的是 "20.1." → 命中 0 → 62 个构建被报成「不兼容」。
 *   - 26.3 上游只发布了 "26.3.0.x-beta"：探针把 beta 也算「有构建」（否则界面说不支持），
 *     安装侧却把所有带 "-" 的一律排除 → 「界面 ✓ 兼容，点安装报没有正式构建」自相矛盾。
 *   - installNeoForge 原来用 /^1\.(\d+)\.(\d+)/ 解析版本号，遇到 26.3 这种新编号直接抛
 *     「无法解析版本号」。
 */
const Module = require('module');
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');

/* ---- 隔离：数据目录放临时目录，绝不碰用户真实配置 / 存档 ---- */
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'xlc-nf-unit-'));
const DATA = path.join(TMP, 'data');
const GAME = path.join(TMP, 'game');
process.env.LMC_DATA_DIR = DATA;
fs.mkdirSync(DATA, { recursive: true });
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({ gameDir: GAME }));

/* ---- electron 打桩（只需要让 main.js 能加载完，不需要窗口） ---- */
const electronStub = {
  app: {
    isPackaged: false, getPath: () => os.tmpdir(), whenReady: () => new Promise(() => {}),
    requestSingleInstanceLock: () => true, quit: () => {}, disableHardwareAcceleration: () => {},
    commandLine: { appendSwitch: () => {} }, on: () => {}
  },
  BrowserWindow: class {},
  ipcMain: { handle: () => {}, on: () => {} },
  dialog: {}, shell: {}, Menu: { buildFromTemplate: () => ({}), setApplicationMenu: () => {} }
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  if (request.startsWith('./') || request.startsWith('../')) return origLoad.call(this, path.join(ROOT, request));
  return origLoad.apply(this, arguments);
};

const MAIN_SRC = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
eval(MAIN_SRC + `
globalThis.__XLC = { neoforgePrefixOf, neoforgeBuildPrefix, neoforgeBuildsOf, neoforgeInstallCandidates };`);
const X = globalThis.__XLC;
const { neoforgePrefixOf, neoforgeBuildPrefix, neoforgeBuildsOf, neoforgeInstallCandidates } = X;

/* ---- 合成版本表：形状与上游真实数据一致 ---- */
/* neoforge 坐标：新版编号，26.1 有正式版也有 snapshot/alpha，26.3 只有 -beta */
const LIST_NEW = [
  '26.1.0.0-alpha.1+snapshot-1', '26.1.0.0-alpha.10+snapshot-6',
  '26.1.2.112', '26.1.2.113', '26.1.2.114',
  '26.2.0.86', '26.2.0.87', '26.2.0.88',
  '26.3.0.49-beta', '26.3.0.50-beta', '26.3.0.51-beta',
  '21.1.255', '21.1.256',
  '21.4.157', '21.4.158'
];
/* forge 旧坐标：条目形如 1.20.1-47.1.x（实测 63 条，这里取 5 条代表） */
const LIST_LEGACY = ['1.20.1-47.1.7', '1.20.1-47.1.9', '1.20.1-47.1.11', '1.20.1-47.1.105', '1.20.1-47.1.106'];

let pass = 0, fail = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('PASS ' + name + (extra ? ' · ' + extra : '')); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' · ' + extra : '')); }
};

try {
  /* ============ 一、前缀推导（纯函数） ============ */
  const pre = [
    ['1.21.4', '21.4.'], ['1.21.1', '21.1.'], ['1.20.4', '20.4.'], ['1.20.5', '20.5.'],
    ['26.1', '26.1.'], ['26.2', '26.2.'], ['26.3', '26.3.'], ['26.4-snapshot-2', '26.4.']
  ];
  const preBad = pre.filter(([v, want]) => neoforgePrefixOf(v) !== want);
  ok(preBad.length === 0, 'N1 前缀推导：老式 1.x.y 丢首段、新式 26.x 取前两段',
    pre.map(([v]) => v + '→' + neoforgePrefixOf(v)).join(' '));

  ok(neoforgePrefixOf('1.20.1') === '20.1.', 'N2 老坐标必须绕开 neoforgePrefixOf（它会得出 20.1.，与实际条目对不上）',
    'neoforgePrefixOf(1.20.1)=' + neoforgePrefixOf('1.20.1'));
  ok(neoforgeBuildPrefix('1.20.1', 'forge') === '1.20.1-', 'N3 老坐标（artifact=forge）前缀是 "<mcVer>-"',
    neoforgeBuildPrefix('1.20.1', 'forge'));
  ok(neoforgeBuildPrefix('26.3', 'neoforge') === '26.3.', 'N4 新坐标前缀仍走 neoforgePrefixOf',
    neoforgeBuildPrefix('26.3', 'neoforge'));

  /* ============ 二、探针判定（有没有构建） ============ */
  const b261 = neoforgeBuildsOf(LIST_NEW, '26.1', 'neoforge');
  ok(b261.ok && b261.builds === 5, 'N5 26.1：命中 5 条（含 alpha/snapshot），判「有构建」',
    'ok=' + b261.ok + ' builds=' + b261.builds);
  ok(b261.loaderVer === '26.1.2.114', 'N6 26.1：优先挑正式版，不取 alpha/snapshot',
    'loaderVer=' + b261.loaderVer);

  const b263 = neoforgeBuildsOf(LIST_NEW, '26.3', 'neoforge');
  ok(b263.ok && b263.builds === 3, 'N7 26.3：上游只有 -beta 也算「有构建」（否则界面会说成不支持）',
    'ok=' + b263.ok + ' builds=' + b263.builds);
  ok(b263.loaderVer === '26.3.0.51-beta', 'N8 26.3：没有正式版时退回最后一个预发布版',
    'loaderVer=' + b263.loaderVer);

  const b264 = neoforgeBuildsOf(LIST_NEW, '26.4-snapshot-2', 'neoforge');
  ok(b264.ok === false && /尚未提供/.test(b264.why || ''), 'N9 26.4：确实没有构建 → 明确报「尚未提供」',
    'why=' + b264.why);
  ok(!b264.unknown, 'N10 「确实没有构建」不带 unknown —— 与「查询失败」（unknown=true）语义必须分开',
    'unknown=' + !!b264.unknown);

  const bad = neoforgeBuildsOf(LIST_NEW, 'not-a-version', 'neoforge');
  ok(bad.ok === false && /无法解析版本号/.test(bad.why || ''), 'N11 无法解析的版本号给出明确原因',
    'why=' + bad.why);

  /* 老坐标回归：这条断言就是「1.20.1 明明有构建却报不兼容」的守门人 */
  const bLegacy = neoforgeBuildsOf(LIST_LEGACY, '1.20.1', 'forge');
  ok(bLegacy.ok && bLegacy.builds === 5, 'N12 1.20.1（旧坐标）：正确判「有构建」——回归守门（曾经命中 0）',
    'ok=' + bLegacy.ok + ' builds=' + bLegacy.builds + ' why=' + (bLegacy.why || ''));
  ok(bLegacy.loaderVer === '1.20.1-47.1.106', 'N13 1.20.1：取最后一条构建',
    'loaderVer=' + bLegacy.loaderVer);
  const legacyWithWrongPrefix = LIST_LEGACY.filter(x => x.startsWith(neoforgePrefixOf('1.20.1')));
  ok(legacyWithWrongPrefix.length === 0,
    'N14 反证：若误用 neoforgePrefixOf 的前缀（20.1.），老坐标命中数必为 0',
    '命中=' + legacyWithWrongPrefix.length);

  /* ============ 三、安装候选策略（正式版优先，全预发布时回退） ============ */
  const c261 = neoforgeInstallCandidates(LIST_NEW, '26.1', 'neoforge');
  ok(c261.length === 3 && c261.every(x => !/-/.test(x)), 'N15 26.1：有正式版时只返回正式版（不把 alpha 装给用户）',
    c261.join(' / '));
  ok(c261[c261.length - 1] === '26.1.2.114', 'N16 26.1：取最新正式版', c261[c261.length - 1]);

  const c263 = neoforgeInstallCandidates(LIST_NEW, '26.3', 'neoforge');
  ok(c263.length === 3 && c263[c263.length - 1] === '26.3.0.51-beta',
    'N17 26.3：一个正式版都没有 → 回退最新预发布版（不再「界面说兼容、安装说没有」）',
    c263.join(' / '));

  ok(neoforgeInstallCandidates(LIST_NEW, '26.4-snapshot-2', 'neoforge').length === 0,
    'N18 26.4：确实没有 → 候选为空（调用方据此报「尚未提供」）');

  const cLegacy = neoforgeInstallCandidates(LIST_LEGACY, '1.20.1', 'forge');
  ok(cLegacy.length === 5 && cLegacy[cLegacy.length - 1] === '1.20.1-47.1.106',
    'N19 1.20.1：旧坐标也能挑出候选（回归守门）', cLegacy.join(' / '));

  /* ============ 四、探针与安装的结论必须一致 ============ */
  const consistent = ['26.1', '26.2', '26.3', '21.1', '21.4'].every(v => {
    const probe = neoforgeBuildsOf(LIST_NEW, v, 'neoforge');
    const cand = neoforgeInstallCandidates(LIST_NEW, v, 'neoforge');
    return probe.ok === (cand.length > 0);   /* 探针说「有」 ⇔ 安装挑得出东西 */
  });
  ok(consistent, 'N20 探针结论与安装候选一致：不会出现「检测说兼容、点安装却无构建」的自相矛盾');
} catch (e) {
  fail++;
  console.log('FAIL 用例执行期抛错: ' + ((e && e.stack) || e));
}

Module._load = origLoad;
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {}
console.log('----\nRESULT: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
