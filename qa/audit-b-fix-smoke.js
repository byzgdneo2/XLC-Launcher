/* 100 项审计报告 B1~B7 修复冒烟
 * B1 重复 id（设置页「打开」失灵）      B2 存档预览异常路径句柄泄漏
 * B3 老格式兜底 --gameDir 用错目录      B4 自替换更新（路径字符 / sha256 / 固定脚本）
 * B5 好友心跳定时器不清理               B6 配置死键 liquidGlass/lgStrength
 * B7 net:ping 任意 URL
 * 运行：node qa/audit-b-fix-smoke.js
 */
const Module = require('module');
const handlers = {};
const spawned = [];
const electronStub = {
  app: {
    isPackaged: false, getPath: () => require('os').tmpdir(), whenReady: () => new Promise(() => {}),
    requestSingleInstanceLock: () => true, quit() {}, disableHardwareAcceleration() {},
    commandLine: { appendSwitch() {} }, on() {}, getVersion: () => '1.2'
  },
  BrowserWindow: class {},
  ipcMain: { handle: (n, f) => { handlers[n] = f; }, on() {} },
  dialog: { showOpenDialog: async () => ({ canceled: true }) },
  shell: { openPath: async () => '', openExternal: async () => '', showItemInFolder() {}, trashItem: async () => {} }
};
/* child_process 打桩：self-replace 会真的起 cmd 批处理（会把测试进程的 exe 覆盖掉），
   测试里只记录参数、不执行 */
const cpStub = {
  spawn: (cmd, args, opt) => { spawned.push({ cmd, args, env: (opt && opt.env) || {} }); return { unref() {}, on() {} }; },
  execFile: () => {}, spawnSync: () => ({ status: 0 })
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  if (request === 'child_process') return cpStub;
  const p = String(request);
  if (p.startsWith('./')) return origLoad.call(this, require('path').join(__dirname, '..', p), this);
  return origLoad.apply(this, arguments);
};
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  cond ? pass++ : fail++;
}

const ROOT = path.join(__dirname, '..');
const MAIN_SRC = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
const RENDER_SRC = fs.readFileSync(path.join(ROOT, 'src', 'renderer.js'), 'utf8');
const HTML_SRC = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');

const scope = eval(MAIN_SRC + `
;({
  unsafeCmdPath, sha256OfFile, looksLikeExe, presenceStop, presenceStart, PRESENCE, pingHostAllowed,
  setCfg: (o) => Object.assign(config, o),
  getReadLevelMeta: () => readLevelMeta,
  setReadLevelMeta: (f) => { readLevelMeta = f; }
})`);

const TMP = path.join(os.tmpdir(), 'xlc-auditb-' + Date.now());
fs.mkdirSync(TMP, { recursive: true });
const { makeWorld } = require(path.join(__dirname, 'lib-saves-fixture.js'));

function writeExe(p, sizeMB) {
  const size = Math.round((sizeMB || 1.5) * 1024 * 1024);
  const b = Buffer.alloc(size, 0);
  b[0] = 0x4d; b[1] = 0x5a; /* MZ */
  fs.writeFileSync(p, b);
  return p;
}

(async () => {
  /* ================= B1 重复 id ================= */
  {
    const ids = [...HTML_SRC.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
    const dup = ids.filter((v, i) => ids.indexOf(v) !== i);
    ok(dup.length === 0, 'B1 index.html 没有重复 id', dup.length ? '重复: ' + [...new Set(dup)].join(', ') : ids.length + ' 个 id 唯一');
    ok(/id="btnOpenGameDir"/.test(HTML_SRC), 'B1 设置页「打开」按钮改用独立 id btnOpenGameDir');
    ok((RENDER_SRC.match(/\$\('#btnOpenDir'\)/g) || []).length === 1, 'B1 诊断页 btnOpenDir 仍只有一处绑定');
    ok(/\$\('#btnOpenGameDir'\)\.addEventListener/.test(RENDER_SRC), 'B1 设置页绑定已同步到新 id（按钮不再失灵）');
  }

  /* ================= B2 存档预览句柄 ================= */
  {
    /* 审计 N2 之后 saves:preview 只认「游戏目录内、父目录叫 saves」的路径 —— 夹具要按这个形状摆 */
    const gd = TMP;
    const savesDir = path.join(gd, 'saves');
    fs.mkdirSync(savesDir, { recursive: true });
    scope.setCfg({ gameDir: gd });
    const world = makeWorld(savesDir, '有区块的世界');
    const fsp = fs.promises;
    const opened = [];
    const origOpen = fsp.open;
    fsp.open = async function (...a) {
      const fh = await origOpen.apply(this, a);
      const rec = { file: String(a[0]), closed: false };
      const oc = fh.close.bind(fh);
      fh.close = async function () { try { return await oc(); } finally { rec.closed = true; } };
      opened.push(rec);
      return fh;
    };

    const r1 = await handlers['saves:preview']({}, { path: world });
    ok(r1.ok === true, 'B2 正常预览仍然成功（夹具存档）', r1.ok ? 'w=' + r1.w + ' h=' + r1.h : r1.error);
    ok(opened.length > 0, 'B2 预览确实打开了 region 文件句柄', opened.length + ' 个');
    ok(opened.every(x => x.closed), 'B2 正常路径句柄全部关闭', opened.filter(x => !x.closed).length + ' 个未关');

    /* 在句柄打开之后、返回之前注入异常（readLevelMeta 抛错）→ 走异常路径 */
    const origMeta = scope.getReadLevelMeta();
    scope.setReadLevelMeta(() => { throw new Error('QA 人为注入异常'); });
    opened.length = 0;
    const r2 = await handlers['saves:preview']({}, { path: world });
    scope.setReadLevelMeta(origMeta);
    ok(r2.ok === false && /QA 人为注入异常/.test(r2.error || ''), 'B2 异常路径按预期返回错误', r2.error);
    ok(opened.length > 0, 'B2 异常发生在句柄已打开之后（用例有效）', opened.length + ' 个');
    ok(opened.every(x => x.closed), 'B2 异常路径句柄也全部关闭（不再泄漏）', opened.filter(x => !x.closed).length + ' 个未关');
    fsp.open = origOpen;
  }

  /* ================= B3 兜底 --gameDir ================= */
  {
    ok(!/'--gameDir',\s*gd\b/.test(MAIN_SRC), 'B3 兜底分支不再传根目录 gd');
    const m = MAIN_SRC.match(/--username[\s\S]{0,200}?--assetsDir/);
    ok(!!m && /'--gameDir',\s*launchDir/.test(m[0]), 'B3 兜底分支 --gameDir 改用 launchDir（与 values.game_directory 同源）',
      m ? m[0].replace(/\s+/g, ' ').slice(0, 90) : '未匹配到分支');
  }

  /* ================= B4 自替换更新 ================= */
  {
    ok(scope.unsafeCmdPath('C:\\a%b\\XLC.exe') === true, 'B4 % 被视为批处理危险字符');
    ok(scope.unsafeCmdPath('C:\\a"b\\XLC.exe') === true, 'B4 引号被视为危险字符');
    ok(scope.unsafeCmdPath('C:\\a\nb\\XLC.exe') === true, 'B4 换行被视为危险字符');
    ok(scope.unsafeCmdPath('C:\\Program Files\\XLC\\XLC-Launcher.exe') === false, 'B4 正常路径（含空格）放行');

    const known = Buffer.from('xlc-sha256-probe');
    const kp = path.join(TMP, 'hash-probe.bin');
    fs.writeFileSync(kp, known);
    const expect = crypto.createHash('sha256').update(known).digest('hex');
    ok(await scope.sha256OfFile(kp) === expect, 'B4 sha256OfFile 计算正确');

    const goodExe = writeExe(path.join(TMP, 'XLC-Launcher-good.exe'), 1.5);
    const badExe = path.join(TMP, 'small.exe');
    fs.writeFileSync(badExe, Buffer.from('MZ small'));
    ok(scope.looksLikeExe(goodExe) === true, 'B4 完整 PE 通过 looksLikeExe');
    ok(scope.looksLikeExe(badExe) === false, 'B4 截断/过小文件被 looksLikeExe 拒绝');

    const targetExe = writeExe(path.join(TMP, 'target-app.exe'), 1.2);
    const oldEnv = process.env.PORTABLE_EXECUTABLE_FILE;
    process.env.PORTABLE_EXECUTABLE_FILE = targetExe;

    const rUnsafe = await handlers['update:self-replace']({}, { path: writeExe(path.join(TMP, 'bad%name.exe'), 1.5) });
    ok(rUnsafe.ok === false && /字符/.test(rUnsafe.error || ''), 'B4 含 % 的路径被拒绝替换', rUnsafe.error);

    const rHash = await handlers['update:self-replace']({}, { path: goodExe, sha256: 'a'.repeat(64) });
    ok(rHash.ok === false && /校验/.test(rHash.error || ''), 'B4 sha256 不匹配被拒绝', rHash.error);

    const rNotExe = await handlers['update:self-replace']({}, { path: badExe });
    ok(rNotExe.ok === false && /完整/.test(rNotExe.error || ''), 'B4 无哈希时非完整 PE 被拒绝', rNotExe.error);

    const goodHash = await scope.sha256OfFile(goodExe);
    spawned.length = 0;
    const rOk = await handlers['update:self-replace']({}, { path: goodExe, sha256: goodHash });
    ok(rOk.ok === true, 'B4 哈希匹配时允许替换', rOk.error || rOk.target);
    const bat = rOk.bat && fs.existsSync(rOk.bat) ? fs.readFileSync(rOk.bat, 'utf8') : '';
    /* 2.0-snapshot2 起脚本先 set "SRC=%XLC_UPD_SRC%" 中转再 copy（全 ASCII 化时一起改的），
       两种写法都算「路径走环境变量」；关键是脚本里不能写死实际路径（下一条断言）。 */
    ok(/copy \/y "%XLC_UPD_SRC%" "%XLC_UPD_DST%"/.test(bat) ||
       (/set "SRC=%XLC_UPD_SRC%"/.test(bat) && /set "DST=%XLC_UPD_DST%"/.test(bat) && /copy \/y "%SRC%" "%DST%"/.test(bat)),
       'B4 批处理用环境变量传路径（不做字符串插值）');
    ok(bat.indexOf(goodExe) < 0 && bat.indexOf(targetExe) < 0, 'B4 批处理内容里不出现实际路径');
    const sp = spawned[0] || { env: {} };
    ok(sp.env.XLC_UPD_SRC === goodExe && sp.env.XLC_UPD_DST === targetExe, 'B4 路径经环境变量正确传给批处理');
    if (rOk.bat) { try { fs.unlinkSync(rOk.bat); } catch (_) {} }

    if (oldEnv === undefined) delete process.env.PORTABLE_EXECUTABLE_FILE;
    else process.env.PORTABLE_EXECUTABLE_FILE = oldEnv;

    ok(/sha256:\s*d\.sha256 \|\| ''/.test(RENDER_SRC), 'B4 渲染层把下载结果的 sha256 传给替换接口');
    ok(/data-sha256/.test(MAIN_SRC) && /sha256: \/\^\[a-f0-9\]\{64\}\$\/\.test\(sha\)/.test(MAIN_SRC), 'B4 更新页解析支持 sha256（JSON 字段 / data-sha256 属性）');
  }

  /* ================= B5 心跳定时器 ================= */
  {
    const P = scope.PRESENCE;
    let destroyed = false;
    P.hbTimer = setInterval(() => {}, 1000);
    P.retryTimer = setTimeout(() => {}, 1000);
    P.connected = true;
    P.sock = { destroy() { destroyed = true; } };
    P.topics.add('x');
    scope.presenceStop();
    ok(P.hbTimer === null, 'B5 presenceStop 清掉心跳定时器');
    ok(P.retryTimer === null, 'B5 presenceStop 清掉重连定时器');
    ok(destroyed === true && P.sock === null && P.connected === false, 'B5 presenceStop 断开 socket 并复位状态');
    ok(/will-quit[\s\S]{0,300}presenceStop\(\)/.test(MAIN_SRC), 'B5 退出流程（will-quit）调用 presenceStop');
  }

  /* ================= B6 配置死键 ================= */
  {
    const cfgPath = path.join(ROOT, 'lmc.config.json');
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    ok(!('liquidGlass' in cfg), 'B6 lmc.config.json 已无 liquidGlass 死键');
    ok(!('lgStrength' in cfg), 'B6 lmc.config.json 已无 lgStrength 死键');
    ok(!/liquidGlass|lgStrength/.test(MAIN_SRC + RENDER_SRC + HTML_SRC), 'B6 代码里也不存在 liquidGlass 相关引用');
  }

  /* ================= B7 net:ping ================= */
  {
    const U = s => new URL(s);
    ok(scope.pingHostAllowed(U('https://launchermeta.mojang.com/mc/game/version_manifest_v2.json')) === true, 'B7 官方源主机放行');
    ok(scope.pingHostAllowed(U('https://bmclapi2.bangbang93.com/mc/game/version_manifest_v2.json')) === true, 'B7 BMCLAPI 主机放行');
    ok(scope.pingHostAllowed(U('https://evil.example.com/x')) === false, 'B7 任意外网主机被拒');
    ok(scope.pingHostAllowed(U('http://127.0.0.1:8080/')) === false, 'B7 本机回环被拒（不可探测内网）');
    ok(scope.pingHostAllowed(U('http://192.168.1.1/')) === false, 'B7 内网地址被拒');
    ok(scope.pingHostAllowed(U('http://169.254.169.254/latest/meta-data')) === false, 'B7 云元数据地址被拒');

    scope.setCfg({ customSource: 'https://mirror.example.com/base' });
    ok(scope.pingHostAllowed(U('https://mirror.example.com/x')) === true, 'B7 自定义下载源主机放行');
    scope.setCfg({ customSource: '' });

    const r1 = await handlers['net:ping']({}, 'file:///C:/Windows/System32/drivers/etc/hosts');
    ok(r1.ok === false, 'B7 file:// 协议被拒', r1.error);
    const r2 = await handlers['net:ping']({}, 'http://127.0.0.1:9/');
    ok(r2.ok === false, 'B7 白名单外地址在发起请求前就被拒', r2.error);
    const r3 = await handlers['net:ping']({}, 'not a url');
    ok(r3.ok === false, 'B7 非法 URL 被拒', r3.error);
  }

  console.log('\n=== ' + pass + '/' + (pass + fail) + ' PASS ===');
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {}
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('SMOKE CRASH:', e); process.exit(1); });
