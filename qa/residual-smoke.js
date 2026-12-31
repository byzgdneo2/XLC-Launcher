/* 残留实例目录修复冒烟（对应"说已下载但主页没有这个版本"）
 * 场景：versions/26.3 目录存在但没有 26.3.json（安装中断/其它启动器残留）
 * 旧行为：主页列表看不到它，安装又被"版本名已存在"拦住 → 用户永远修不好
 * 新行为：扫描标记为残留（可删除）；安装时自动归档残留并继续；真已安装给可操作提示
 * 运行：node qa/residual-smoke.js
 */
const Module = require('module');
const handlers = {};
const electronStub = {
  app: { isPackaged: false, getPath: () => require('os').tmpdir(), whenReady: () => new Promise(() => {}), requestSingleInstanceLock: () => true, quit() {}, disableHardwareAcceleration() {}, commandLine: { appendSwitch() {} }, on() {} },
  BrowserWindow: class {},
  ipcMain: { handle: (n, f) => { handlers[n] = f; }, on() {} },
  dialog: {}, shell: {}
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  const p = String(request);
  if (p.startsWith('./')) return origLoad.call(this, require('path').join(__dirname, '..', p), this);
  return origLoad.apply(this, arguments);
};
const fs = require('fs'), path = require('path'), os = require('os');

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  cond ? pass++ : fail++;
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const scope = eval(fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8') +
  '\n;({ instanceStateOf, prepareInstallSlot, setGameDir: (d) => { config.gameDir = d; } })');

const GD = path.join(os.tmpdir(), 'xlc-residual-test-' + Date.now());
const V = path.join(GD, 'versions');
fs.mkdirSync(V, { recursive: true });

(async () => {
  scope.setGameDir(GD);

  /* 1. 残留态：目录有 jar、无 json */
  fs.mkdirSync(path.join(V, '26.3'), { recursive: true });
  fs.writeFileSync(path.join(V, '26.3', '26.3.jar'), 'PARTIAL-JAR');
  ok(scope.instanceStateOf(GD, '26.3').state === 'partial', 'T1 目录有 jar 无 json → 判定为残留', scope.instanceStateOf(GD, '26.3').reason);

  /* 2. dir:scan 必须把它列进 broken 而不是 versions（这正是"主页看不到"的根源） */
  const scan1 = await handlers['dir:scan']({}, {});
  ok(!scan1.versions.some(v => v.id === '26.3'), 'T2 残留目录不出现在已安装列表');
  ok(scan1.broken.some(b => b.folder === '26.3'), 'T3 残留目录出现在 broken 列表（界面可删）', JSON.stringify(scan1.broken[0] || {}));

  /* 3. 安装占位清理：残留自动归档（不删用户文件），随后可正常安装 */
  const before = fs.readdirSync(V).filter(d => d.startsWith('26.3')).length;
  scope.prepareInstallSlot(GD, '26.3', false);
  const after = fs.readdirSync(V);
  const archived = after.find(d => d.startsWith('26.3.__broken-'));
  ok(!!archived, 'T4 残留目录被自动归档（改名保留，未删除）', archived);
  ok(after.includes('26.3') === false, 'T5 原路径已让出，安装不再被拦');
  ok(fs.existsSync(path.join(V, archived, '26.3.jar')), 'T6 归档目录内容保留（没丢用户文件）');

  /* 4. 安装后再扫：归档目录也作为残留列出，可被清理 */
  const scan2 = await handlers['dir:scan']({}, {});
  ok(scan2.broken.some(b => b.folder === archived), 'T7 归档目录同样出现在 broken 列表');

  /* 5. 真正已安装（json 可解析）→ 拒绝覆盖并给可操作提示 */
  fs.mkdirSync(path.join(V, '26.4'), { recursive: true });
  fs.writeFileSync(path.join(V, '26.4', '26.4.json'), JSON.stringify({ id: '26.4', libraries: [], mainClass: 'net.minecraft.client.main.Main' }));
  ok(scope.instanceStateOf(GD, '26.4').state === 'ok', 'T8 目录+可用 json → 判定为已安装');
  let msg = '';
  try { scope.prepareInstallSlot(GD, '26.4', false); } catch (e) { msg = e.message; }
  ok(/已经安装过了/.test(msg) && /再装一份/.test(msg), 'T9 已安装时给出可操作提示（不再生硬报"版本名已存在"）', msg.slice(0, 60) + '…');

  /* 6. 「再装一份」= force：允许覆盖，用于重装修复 */
  let threw = false;
  try { scope.prepareInstallSlot(GD, '26.4', true); } catch (_) { threw = true; }
  ok(!threw, 'T10 「再装一份」允许覆盖安装（修复损坏实例）');

  /* 7. 已安装实例仍正常出现在列表中（回归：不能误判成残留） */
  const scan3 = await handlers['dir:scan']({}, {});
  ok(scan3.versions.some(v => v.id === '26.4'), 'T11 正常实例照常出现在已安装列表');
  ok(!scan3.broken.some(b => b.folder === '26.4'), 'T12 正常实例不被误判为残留');

  /* 8. 目录名无效（路径穿越）不能借残留逻辑越界 */
  const bad = scope.instanceStateOf(GD, '../evil');
  ok(bad.state === 'none', 'T13 越界名称不误判', bad.state);

  /* 清理测试目录 */
  await sleep(50);
  try { fs.rmSync(GD, { recursive: true, force: true }); } catch (_) {}

  console.log('\nRESULT: ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('SMOKE ERROR', e); process.exit(1); });
