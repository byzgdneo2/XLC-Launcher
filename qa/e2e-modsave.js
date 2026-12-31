/* 「安装 MOD 先选模组版本」端到端测试
 * 运行：node qa/e2e-modsave.js   （A/B 轮真实联网：Modrinth 版本列表 + 真实下载一个 jar）
 * 三轮，都在真窗口 + 真 IPC 下跑：
 *   A 直调轮（modsave-ui.js）      → mod-versions 两源列表、pickPath+fileRef 真实落盘、Vanilla 拦截
 *   B 界面轮（modsave-click-ui.js）→ 搜索 → 点安装 → 弹版本选择 → 选版本 → 另存为真实下载 → toast
 *   C 取消轮（modsave-cancel-ui.js）→ 系统对话框取消 = canceled:true，零网络
 * 流程史：snapshot1「全部 → 另存为」→ snapshot3 一度改成「必须先选游戏版本」→
 *   现在的形态「先选模组版本，再按目标版本决定装入实例还是另存为」。 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const appVersion = (() => {
  try {
    const mm = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return mm ? mm[1] : '';
  } catch (_) { return ''; }
})();
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const DATA = path.join(__dirname, 'fixture-ms-data');
const GAME = path.join(__dirname, 'fixture-ms-game');
const OUT = path.join(__dirname, 'out');
const SAVE_A = path.join(os.tmpdir(), 'qa-modsave-a-' + Date.now() + '.jar');
const SAVE_B = path.join(os.tmpdir(), 'qa-modsave-b-' + Date.now() + '.jar');

fs.rmSync(DATA, { recursive: true, force: true });
fs.rmSync(GAME, { recursive: true, force: true });
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(path.join(GAME, 'mods'), { recursive: true });
/* Vanilla 夹具实例：自包含 json（clientVersion 提供真实 MC 版本，无任何加载器痕迹）。
   A7 用它验证「选了实例后请求进入版本校验路径并被 Vanilla 拦截」，全程零网络。 */
const VAN = 'QA-Vanilla';
fs.mkdirSync(path.join(GAME, 'versions', VAN), { recursive: true });
fs.writeFileSync(path.join(GAME, 'versions', VAN, VAN + '.json'), JSON.stringify({
  id: VAN, clientVersion: '1.20.1', type: 'release',
  mainClass: 'net.minecraft.client.main.Main',
  releaseTime: '2023-06-12', time: '2023-06-12T00:00:00+00:00',
  libraries: [], arguments: { game: [], jvm: [] }
}, null, 2), 'utf8');
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  username: 'QAModSave',
  activeAccount: 'QAModSave',
  gameDir: GAME,
  seenVersion: appVersion
}, null, 2), 'utf8');
console.log('[setup] 夹具已重建：' + GAME + '（含 Vanilla 实例 ' + VAN + '）');

function runRound(uiFile, expectName, extraEnv) {
  return new Promise((resolve) => {
    const env = Object.assign({}, process.env, {
      LMC_SMOKE_UI_JS: path.join(__dirname, uiFile),
      LMC_SMOKE_TIMEOUT: '150',
      LMC_SMOKE_DATA_DIR: DATA,
      LMC_SMOKE_GAME_DIR: GAME
    }, extraEnv || {});
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.NODE_OPTIONS;
    console.log('\n[round] ' + expectName + '（' + uiFile + '）');
    const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
    require('./kill-tree')(child);
    let buf = '';
    child.stdout.on('data', d => { buf += d.toString(); });
    child.stderr.on('data', d => { buf += d.toString(); });
    let done = false;
    let timer = null;
    const finish = (code) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      let res = buf;
      try { res = fs.readFileSync(path.join(OUT, 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
      const rows = res.split('\n').filter(l => /^(PASS|FAIL|DBG) /.test(l));
      rows.forEach(l => console.log('  ' + l));
      const pass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
      /* 只看落盘日志判定：冒烟进程自己 hardExit 的退出码不可靠（跟 dlstop 一样口径） */
      resolve({ pass, code, res, pid: child.pid });
    };
    timer = setTimeout(() => {
      console.log('[FAIL] ' + expectName + ' 超时，强制结束');
      try { child.kill(); } catch (_) {}
      finish(3);
    }, 200000);
    child.on('exit', (code) => finish(code === null ? 1 : code));
  });
}

function checkSaved(label, p, minSize) {
  let size = 0, head = '';
  try { const b = fs.readFileSync(p); size = b.length; head = b.slice(0, 2).toString('latin1'); } catch (_) {}
  const good = size > minSize && head === 'PK';
  console.log('  ' + (good ? 'PASS' : 'FAIL') + ' ' + label + '（' + size + 'B head=' + head + '）');
  return good;
}

(async () => {
  let bad = 0;

  /* ---- A：直调轮（真实拉版本列表 + 真实下载） ---- */
  const a = await runRound('modsave-ui.js', 'A 直调轮', {
    LMC_SMOKE_SAVE_MODE: 'path', LMC_SMOKE_SAVE_PATH: SAVE_A
  });
  if (!a.pass) { console.log('[FAIL] A 直调轮 UI 断言未全过'); bad++; }
  if (!checkSaved('A8 直调下载的 jar 落盘有效', SAVE_A, 100000)) bad++;

  /* ---- B：界面轮（真实搜索 + 版本选择弹窗 + 真实下载） ---- */
  const b = await runRound('modsave-click-ui.js', 'B 界面轮', {
    LMC_SMOKE_SAVE_MODE: 'path', LMC_SMOKE_SAVE_PATH: SAVE_B
  });
  if (!b.pass) { console.log('[FAIL] B 界面轮 UI 断言未全过'); bad++; }
  if (!checkSaved('B9 界面轮下载的 jar 落盘有效', SAVE_B, 100000)) bad++;

  /* ---- C：取消轮（零网络） ---- */
  const c = await runRound('modsave-cancel-ui.js', 'C 取消轮', { LMC_SMOKE_SAVE_MODE: 'cancel' });
  if (!c.pass) { console.log('[FAIL] C 取消轮 UI 断言未全过'); bad++; }

  /* ---- 全程实例 mods 目录必须还是空的（另存为路径绝不偷塞实例） ---- */
  const mods = fs.existsSync(path.join(GAME, 'mods')) ? fs.readdirSync(path.join(GAME, 'mods')) : [];
  const vanillaMods = fs.existsSync(path.join(GAME, 'versions', VAN, 'mods'))
    ? fs.readdirSync(path.join(GAME, 'versions', VAN, 'mods')) : [];
  console.log('  ' + (mods.length === 0 ? 'PASS' : 'FAIL') + ' D1 全程没有文件落进全局 mods 目录');
  console.log('  ' + (vanillaMods.length === 0 ? 'PASS' : 'FAIL') + ' D2 没有文件落进 Vanilla 实例 mods 目录');
  if (mods.length) bad++;
  if (vanillaMods.length) bad++;

  [SAVE_A, SAVE_B].forEach(p => { try { fs.unlinkSync(p); } catch (_) {} });
  console.log('\n==== 结果: ' + (bad === 0 ? 'PASS' : 'FAIL') + ' ====');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('[FAIL] ' + (e && e.message)); process.exit(1); });
