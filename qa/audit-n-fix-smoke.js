/* 1006 项审计 N1~N5 修复冒烟
 * N1 翻译器「开始翻译」按钮选过已全汉化的 jar 后永久禁用
 * N2 saves:preview 未校验存档路径（可探测 / 读取任意目录的 .mca）
 * N3 translator:inspect 的 readFileSync 在 try 之外
 * N4 7 处下载按钮缺 try/finally（reject 后按钮卡在「下载中…」）
 * N5 renderLicMd 的局部 esc 不转引号，链接 href 未转义
 * 运行：node qa/audit-n-fix-smoke.js
 */
const Module = require('module');
const handlers = {};
const electronStub = {
  app: {
    isPackaged: false, getPath: () => require('os').tmpdir(), whenReady: () => new Promise(() => {}),
    requestSingleInstanceLock: () => true, quit() {}, disableHardwareAcceleration() {},
    commandLine: { appendSwitch() {} }, on() {}, getVersion: () => '1.3'
  },
  BrowserWindow: class {},
  ipcMain: { handle: (n, f) => { handlers[n] = f; }, on() {} },
  dialog: { showOpenDialog: async () => ({ canceled: true }) },
  shell: { openPath: async () => '', openExternal: async () => '', showItemInFolder() {}, trashItem: async () => {} }
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  const p = String(request);
  if (p.startsWith('./')) return origLoad.call(this, require('path').join(__dirname, '..', p), this);
  return origLoad.apply(this, arguments);
};
const fs = require('fs'), path = require('path'), os = require('os');
const { makeWorld } = require(path.join(__dirname, 'lib-saves-fixture.js'));

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  cond ? pass++ : fail++;
}
const ROOT = path.join(__dirname, '..');
const MAIN_SRC = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
const RENDER_SRC = fs.readFileSync(path.join(ROOT, 'src', 'renderer.js'), 'utf8');

const scope = eval(MAIN_SRC + `
;({
  setCfg: (o) => Object.assign(config, o),
  getCfg: () => config
})`);

const TMP = path.join(os.tmpdir(), 'xlc-auditn-' + Date.now());
fs.mkdirSync(path.join(TMP, 'saves'), { recursive: true });

(async () => {

/* ---------------- N1 翻译器按钮死锁 ---------------- */
{
  const m = RENDER_SRC.match(/function trResetView\(\) \{[\s\S]*?\n\}/);
  ok(!!m, 'N1 找到 trResetView');
  ok(m && /btnTrRun/.test(m[0]), 'N1 trResetView 里解除「开始翻译」的禁用（重入路径统一复位）');

  /* 行为验证：把真实函数体拿出来，用假 DOM 跑一遍 */
  const btnRun = { disabled: true };
  const fake$ = (sel) => (sel === '#btnTrRun' ? btnRun : null);
  const TRP = { running: false, info: {}, path: 'x' };
  const fn = new Function('$', 'TRP', 'trBar', m[0] + '\nreturn trResetView;')(fake$, TRP, () => {});
  fn();
  ok(btnRun.disabled === false, 'N1 复位后被禁用的按钮恢复可点（原先死锁到重启）');
  ok(TRP.info === null && TRP.path === '', 'N1 复位同时清掉已选 jar 的状态');

  /* 运行中不该被复位逻辑放开 */
  const btnRun2 = { disabled: true };
  const TRP2 = { running: true };
  const fn2 = new Function('$', 'TRP', 'trBar', m[0] + '\nreturn trResetView;')((s) => (s === '#btnTrRun' ? btnRun2 : null), TRP2, () => {});
  fn2();
  ok(btnRun2.disabled === true, 'N1 翻译进行中不会被复位逻辑误放开');
}

/* ---------------- N2 saves:preview 路径校验 ---------------- */
{
  scope.setCfg({ gameDir: TMP });
  const outside = path.join(os.tmpdir(), 'xlc-outside-' + Date.now());
  fs.mkdirSync(outside, { recursive: true });
  const r1 = await handlers['saves:preview']({}, { path: outside });
  ok(r1.ok === false && /拒绝预览/.test(r1.error || ''), 'N2 游戏目录之外一律拒绝', r1.error);

  const modsDir = path.join(TMP, 'versions', 'v1', 'mods');
  fs.mkdirSync(modsDir, { recursive: true });
  const r2 = await handlers['saves:preview']({}, { path: modsDir });
  ok(r2.ok === false && /拒绝预览/.test(r2.error || ''), 'N2 游戏目录内但父目录不是 saves 也拒绝', r2.error);

  const r3 = await handlers['saves:preview']({}, { path: path.join(TMP, 'saves', '..', '..', 'Windows') });
  ok(r3.ok === false && /拒绝预览/.test(r3.error || ''), 'N2 .. 穿越路径被拒（resolve 之后再比对）', r3.error);

  const r4 = await handlers['saves:preview']({}, { path: '' });
  ok(r4.ok === false && /拒绝预览/.test(r4.error || ''), 'N2 空路径被拒', r4.error);

  /* 校验通过后才轮到「是不是存档」：证明限制没有把正常路径一起挡掉 */
  const emptyWorld = path.join(TMP, 'saves', '空目录');
  fs.mkdirSync(emptyWorld, { recursive: true });
  const r5 = await handlers['saves:preview']({}, { path: emptyWorld });
  ok(r5.ok === false && /不是有效的存档目录/.test(r5.error || ''), 'N2 合法位置的空目录给出「不是存档」而不是「拒绝」', r5.error);

  const world = makeWorld(path.join(TMP, 'saves'), '正常世界');
  const r6 = await handlers['saves:preview']({}, { path: world });
  ok(r6.ok === true && r6.w > 0, 'N2 正常存档预览仍然成功（没有被校验误伤）', r6.ok ? r6.w + '×' + r6.h : r6.error);

  const instSaves = path.join(TMP, 'versions', 'fabric1', 'saves');
  fs.mkdirSync(instSaves, { recursive: true });
  const inst = makeWorld(instSaves, '实例世界');
  const r7 = await handlers['saves:preview']({}, { path: inst });
  ok(r7.ok === true, 'N2 隔离实例里的存档（versions/<id>/saves）照样能预览', r7.ok ? 'ok' : r7.error);
}

/* ---------------- N3 translator:inspect 读文件的异常兜底 ---------------- */
{
  const jar = path.join(TMP, 'demo.jar');
  fs.writeFileSync(jar, Buffer.from('PK\u0003\u0004 fake'));
  const origRead = fs.readFileSync;
  let hit = 0;
  fs.readFileSync = function (p, ...rest) {
    if (String(p) === jar) { hit++; const e = new Error('EBUSY: resource busy or locked, open ' + p); e.code = 'EBUSY'; throw e; }
    return origRead.call(fs, p, ...rest);
  };
  let r = null, threw = null;
  try { r = await handlers['translator:inspect']({}, jar); } catch (e) { threw = e; }
  fs.readFileSync = origRead;
  ok(hit > 0, 'N3 用例确实打到了 readFileSync');
  ok(!threw, 'N3 文件被占用时不再把异常抛给渲染层（rejected promise）', threw && threw.message);
  ok(r && r.ok === false && /无法读取该文件/.test(r.error || ''), 'N3 返回可读的提示而不是 EACCES/EBUSY 原文', r && r.error);
}

/* ---------------- N4 下载按钮的 try/finally ---------------- */
{
  const armSrc = RENDER_SRC.match(/function armDlStop\(btn, jobKey\) \{[\s\S]*?\n\}/);
  const guardSrc = RENDER_SRC.match(/async function dlGuarded\([\s\S]*?\n\}/);
  ok(!!armSrc && !!guardSrc, 'N4 找到 armDlStop / dlGuarded');
  const begins = [];   /* dlGuarded 每次进任务都要先 dlTaskBegin（见渲染层注释） */
  const sandbox = new Function('window', 'dlTaskBegin', armSrc[0] + guardSrc[0] + '\nreturn { armDlStop, dlGuarded };')(
    { lmc: { downloadCancel: () => {} } }, () => { begins.push(1); });
  const mkBtn = () => {
    const listeners = [];
    return {
      dataset: {}, disabled: false, textContent: '', innerHTML: '', listeners,
      classList: { add() {}, remove() {} },
      addEventListener: (t, f) => listeners.push(f),
      removeEventListener: (t, f) => { const i = listeners.indexOf(f); if (i >= 0) listeners.splice(i, 1); }
    };
  };

  const b1 = mkBtn();
  const r1 = await sandbox.dlGuarded(b1, 'k1', '下载中…', '安装', () => Promise.reject(new Error('boom')));
  ok(r1.ok === false && r1.error === 'boom', 'N4 invoke reject 折成 { ok:false, error }', r1.error);
  ok(b1.disabled === false, 'N4 reject 后按钮恢复可点（不再永久禁用）');
  ok(!b1.dataset.busy, 'N4 reject 后忙标记已清（不会挡住下一次点击）');
  ok(b1.listeners.length === 0, 'N4 reject 后「停止」监听已摘', b1.listeners.length + ' 个残留');
  ok(b1.innerHTML === '安装', 'N4 reject 后按钮文案复原', b1.innerHTML);

  const b2 = mkBtn();
  const r2 = await sandbox.dlGuarded(b2, 'k2', '下载中…', '安装', async () => ({ ok: true, file: 'a.jar' }));
  ok(r2.ok === true && b2.disabled === false && b2.innerHTML === '安装', 'N4 正常返回同样收尾');

  const b3 = mkBtn();
  const r3 = await sandbox.dlGuarded(b3, 'k3', '下载中…', '安装', async () => undefined);
  ok(r3.ok === false && /没有收到/.test(r3.error || ''), 'N4 通道没返回对象时也不炸', r3.error);
  ok(begins.length === 3, 'N4 每次下载任务都先 dlTaskBegin（清掉上一次浮窗的标题 / 类型）', begins.length + ' 次');

  /* 静态：渲染层不再有裸 armDlStop 调用（全部改走 dlGuarded） */
  const bare = (RENDER_SRC.match(/armDlStop\(/g) || []).length;
  ok(bare === 2, 'N4 armDlStop 只在定义处 + dlGuarded 内部使用', bare + ' 处');
  /* 别写死次数：每加一个下载按钮（世界 / 数据包 / 详情页扩展）这个数就会变，
     写死成固定值只会变成「加功能就红一次」的永久假红（审计报告建议 1）。
     真正要守的是「每次安装调用都被 dlGuarded 包着」：调用次数 + 定义 1 次 = 全文出现次数。 */
  const gCalls = (RENDER_SRC.match(/await dlGuarded\(/g) || []).length;
  const gAll = (RENDER_SRC.match(/\bdlGuarded\(/g) || []).length;
  ok(gAll === gCalls + 1, 'N4 每个下载按钮都走 dlGuarded 收尾（无裸写）', gCalls + ' 处调用 / 全文 ' + gAll + ' 次');
  ok(gCalls >= 7, 'N4 覆盖到全部下载入口（含世界下载）', gCalls + ' 处');
  ok(!/const disarmMp|const disarmRp|const disarmSh|const disarmDp|const disarmP =/.test(RENDER_SRC), 'N4 旧的手工 disarm 写法已清干净');
}

/* ---------------- N5 renderLicMd 的 href 转义 ---------------- */
{
  const m = RENDER_SRC.match(/function renderLicMd\(src\) \{[\s\S]*?\n\}/);
  ok(!!m, 'N5 找到 renderLicMd');
  ok(!/const esc = \(t\)/.test(m[0]), 'N5 函数内不再自带不转引号的局部 esc');
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fn = new Function('esc', m[0] + '\nreturn renderLicMd;')(esc);
  const out = fn('[点我](https://a.example/" onmouseover="alert(1))');
  ok(!/onmouseover="/.test(out), 'N5 链接地址里的引号被转义（不能截断属性）', out);
  ok(/&quot;/.test(out), 'N5 输出里引号是实体形式');
  const out2 = fn('# 标题\n- 列表项 **粗体** `code`');
  ok(/<h2>标题<\/h2>/.test(out2) && /<b>粗体<\/b>/.test(out2) && /<code>code<\/code>/.test(out2), 'N5 普通 markdown 渲染没被影响', out2);
}

/* ---------------- 附带：实例数据搬迁不再「没复制就删源」 ---------------- */
{
  const m = MAIN_SRC.match(/async function moveInstanceData\(srcDir, dstDir\) \{[\s\S]*?\n\}/);
  ok(!!m, 'X1 找到 moveInstanceData');
  const src = path.join(TMP, 'old', 'mods');
  fs.mkdirSync(src, { recursive: true });
  fs.writeFileSync(path.join(src, 'a.jar'), 'x');
  const dstRoot = path.join(TMP, 'new');
  fs.mkdirSync(dstRoot, { recursive: true });
  const removed = [];
  const fsStub = {
    existsSync: (p) => fs.existsSync(p),
    cpSync: () => {},                        /* 模拟「返回成功但什么也没复制」 */
    rmSync: (p) => removed.push(p)
  };
  const fspStub = { rename: async () => { throw Object.assign(new Error('EXDEV'), { code: 'EXDEV' }); } };
  const fn = new Function('fs', 'fsp', 'path', 'INST_DATA_DIRS', 'logLine', m[0] + '\nreturn moveInstanceData;')(
    fsStub, fspStub, path, ['mods'], () => {});
  await fn(path.join(TMP, 'old'), dstRoot);
  ok(fs.existsSync(path.join(src, 'a.jar')), 'X1 复制没落地时源目录被保留（不删用户数据）');
  ok(removed.length === 0, 'X1 未确认复制成功就绝不 rmSync', removed.join(','));
}

console.log('\n=== ' + pass + '/' + (pass + fail) + ' PASS ===');
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {}
process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('冒烟脚本本身出错：', e); process.exit(2); });
