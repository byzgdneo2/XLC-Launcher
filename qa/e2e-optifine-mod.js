/* 验证：OptiFine 以「mod 丢进 mods/」方式真实安装 端到端测试运行器
 * 运行：node qa/e2e-optifine-mod.js
 *
 * 隔离方式（2026-10-04 修复）：不再改写 qa/lmc.config.json（那条路根本无效 ——
 * 主进程读的是 DATA_DIR 下的配置）。改用两个环境变量：
 *   LMC_SMOKE_DATA_DIR → 配置 / 实例 / mods 全关进临时目录
 *   LMC_SMOKE_GAME_DIR → 游戏目录指向本次夹具
 * 这样测试绝无可能碰到用户的真实 .minecraft。
 *
 * 2026-10-06 补：加「下载速率预检」。见下方 speedProbe 注释（曾经一次白等 15 分钟）。
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const fixture = path.join(__dirname, 'fixture-optifine-mod');
const dataDir = path.join(__dirname, 'fixture-optifine-mod-data');

/* ---- 预检：原版 jar 的实际下载速率 ----
 * 本测试要真实装 Forge（先下原版 1.20.1 客户端 ≈25MB，再下依赖库）。
 * BMCLAPI 的下载会 302 到第三方 CDN，偶发只有几 KB/s（2026-10-06 实测 7~20KB/s，
 * 且该 CDN 不支持 Range → 启动器只能单流下载，25MB 要 20 分钟以上）。
 * 一旦如此，装 Forge 必然撞上 900 秒看门狗：表现是「零断言 + 挂 15 分钟」，
 * 完全看不出原因（这个坑一次浪费 15 分钟）。所以先花 ≤20 秒量一下实际速率，
 * 太慢就直接快速失败并写清原因 —— 这是网络问题，不是启动器功能回归。 */
const MIN_BPS = 150 * 1024;
async function speedProbe(url, capMs) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), capMs + 5000);
  const t0 = Date.now();
  let got = 0;
  try {
    const res = await fetch(url, { redirect: 'follow', signal: ctrl.signal, headers: { 'User-Agent': 'XLC-QA/1.0' } });
    if (!res.ok) return { ok: false, why: 'HTTP ' + res.status };
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      if (Date.now() - t0 > capMs) break;
    }
    try { await reader.cancel(); } catch (_) {}
  } catch (e) {
    /* fetch 只给一句 "fetch failed"，真正的原因在 e.cause 里（连接超时 / DNS / TLS 等）。
       不带上它会变成「失败但不知道为什么」—— 带上错误码才有排查价值。 */
    const cause = (e && e.cause) ? (e.cause.code || e.cause.message || e.cause) : '';
    if (!got) return { ok: false, why: String((e && e.message) || e) + (cause ? '（' + cause + '）' : '') };
  } finally { clearTimeout(t); }
  const secs = Math.max(0.2, (Date.now() - t0) / 1000);
  return { ok: true, bps: Math.round(got / secs), got: got };
}

function cleanFixtures() {
  try { fs.rmSync(fixture, { recursive: true, force: true }); } catch (_) {}
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (_) {}
}

(async () => {
  fs.rmSync(fixture, { recursive: true, force: true });
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.mkdirSync(fixture, { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });

  const env = Object.assign({}, process.env, {
    LMC_SMOKE_UI_JS: path.join(__dirname, 'optifine-mod-ui.js'),
    LMC_SMOKE_TIMEOUT: '900',
    LMC_SMOKE_DATA_DIR: dataDir,
    LMC_SMOKE_GAME_DIR: fixture
  });
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;

  console.log('[setup] 隔离 gameDir=' + fixture);
  console.log('[setup] 隔离 dataDir=' + dataDir);

  const sp = await speedProbe('https://bmclapi2.bangbang93.com/version/1.20.1/client', 20000);
  if (!sp.ok || sp.bps < MIN_BPS) {
    console.log('[预检] 原版 1.20.1 客户端下载速率：' +
      (sp.ok ? (sp.bps / 1024).toFixed(1) + ' KB/s（20 秒只拿到 ' + sp.got + ' 字节）' : '取不到 —— ' + sp.why));
    console.log('[FAIL] ' + (sp.ok
      ? '上游镜像过慢（低于 ' + (MIN_BPS / 1024) + ' KB/s）'
      : '上游镜像取不到原版 jar') + '，Forge 安装不可能在测试时限内完成，' +
      '已跳过真实安装以避免白等 15 分钟。\n' +
      '       这是网络 / CDN 问题，不是启动器功能回归；网络恢复后重跑本项即可。\n' +
      '       自查命令：curl -sL -o /dev/null -w "%{speed_download} B/s\\n" --max-time 20 \\\n' +
      '                   https://bmclapi2.bangbang93.com/version/1.20.1/client');
    cleanFixtures();
    process.exit(1);
  }
  console.log('[预检] 原版 1.20.1 客户端下载速率 ' + (sp.bps / 1024).toFixed(1) + ' KB/s（≥ ' +
    (MIN_BPS / 1024) + ' KB/s，继续真实安装）');

  console.log('[setup] 启动真实窗口（无窗口模式）执行 optifine-mod-ui.js …');
  const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  require('./kill-tree')(child);
  let buf = '';
  const onData = (d) => { buf += d.toString(); };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);

  const timer = setTimeout(() => {
    console.log('\n[FAIL] 测试超时（960 秒），强制结束');
    try { child.kill(); } catch (_) {}
    finish(3);
  }, 960000);

  let finished = false;
  function finish(code) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    /* 清掉隔离目录（可能装了几百 MB） */
    cleanFixtures();
    let res = buf;
    try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
    /* UI 脚本只有在「全部跑完」时才写结果文件。中途挂起 / 撞看门狗时结果文件不存在，
       此时 res 就是子进程的原始输出 —— 必须打出来，否则只剩一句 FAIL，看不出挂在哪。 */
    const hadResultFile = /\[UI-JS\] (PASS|FAIL)/.test(res);
    const rows = res.split('\n').filter(l => /^(PASS|FAIL) /.test(l));
    console.log('\n---- 断言明细 ----');
    rows.forEach(l => console.log('  ' + l));
    if (!rows.length) {
      const tail = res.split('\n').filter(l => l.trim()).slice(-15);
      console.log('  （没有断言输出 —— 脚本未跑完。子进程最后几行原样贴出，用于定位卡点：）');
      tail.forEach(l => console.log('  | ' + l));
    }
    const pass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
    const summary = (res.match(/\[UI-JS\] \w+ · \d+\/\d+ PASS/) || [''])[0];
    console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
    if (summary) console.log('  ' + summary);
    if (!hadResultFile) console.log('  ⚠ 未生成结果文件（脚本被超时打断 / 中途异常）');
    console.log('[cleanup] 已删除隔离的 gameDir / dataDir');
    process.exit(pass ? 0 : (code || 1));
  }

  child.on('exit', (code) => finish(code));
})();
