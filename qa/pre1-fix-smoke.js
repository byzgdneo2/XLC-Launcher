/* 1.3-pre1 审计 W1~W3 + D1 修复冒烟（纯 node，不联网）
 * W1 世界下载装到全局 saves，隔离实例进游戏看不到 → savesDirFor(instance)
 * W2 世界下载没有进度 → cfDownload 回调接 install:progress + 解压阶段进度
 * W3 「默认皮肤（史蒂夫）」文案与实际不符、无皮肤时模型选择不生效
 * D1 update:run / update:reveal 接受任意路径 → 与 shell:open 同口径的根目录白名单
 * 运行：node qa/pre1-fix-smoke.js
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
const { buildZip } = require('../zipio');
const W = require('../src/world-core');

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  cond ? pass++ : fail++;
}
const ROOT = path.join(__dirname, '..');
const MAIN_SRC = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
const RENDER_SRC = fs.readFileSync(path.join(ROOT, 'src', 'renderer.js'), 'utf8');
const HTML_SRC = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');

const TMP = path.join(os.tmpdir(), 'xlc-pre1-' + Date.now());
fs.mkdirSync(TMP, { recursive: true });

(async () => {
  const scope = eval(MAIN_SRC + `
;({
  savesDirFor, instanceIsolated, safeInstanceDir, updatePkgAllowed,
  setCfg: (o) => Object.assign(config, o),
  getCfg: () => config
})`);

  /* ---------------- W1 世界装到哪 ---------------- */
  const gd = path.join(TMP, 'minecraft');
  fs.mkdirSync(gd, { recursive: true });
  scope.setCfg({ gameDir: gd });

  const isoId = '装了MOD的实例', plainId = '原版实例';
  fs.mkdirSync(path.join(gd, 'versions', isoId, 'mods'), { recursive: true });
  fs.mkdirSync(path.join(gd, 'versions', plainId), { recursive: true });
  /* 只有 saves/ 没有 mods/ 也算隔离（与启动判定一致） */
  const savesOnlyId = '只有存档的实例';
  fs.mkdirSync(path.join(gd, 'versions', savesOnlyId, 'saves'), { recursive: true });

  ok(scope.savesDirFor('') === path.join(gd, 'saves'), 'W1 不选实例 → 游戏共享的 saves');
  ok(scope.savesDirFor(isoId) === path.join(gd, 'versions', isoId, 'saves'),
    'W1 隔离实例（有 mods/）→ versions/<实例>/saves', scope.savesDirFor(isoId));
  ok(scope.savesDirFor(savesOnlyId) === path.join(gd, 'versions', savesOnlyId, 'saves'),
    'W1 有 saves/ 没 mods/ 也算隔离实例');
  ok(scope.savesDirFor(plainId) === path.join(gd, 'saves'),
    'W1 未隔离实例 → 退回游戏共享 saves（否则游戏根本读不到）', scope.savesDirFor(plainId));
  ok(scope.savesDirFor('../etc') === path.join(gd, 'saves'), 'W1 非法实例名不拼路径');
  ok(scope.instanceIsolated(null) === false, 'W1 空实例不算隔离');

  const td = await handlers['world:target-dir']({}, { instance: isoId });
  ok(td.ok === true && td.isolated === true && /versions/.test(td.dir), 'W1 世界页落点查询：隔离实例', td.dir);
  const td2 = await handlers['world:target-dir']({}, { instance: plainId });
  ok(td2.ok === true && td2.isolated === false && td2.dir === path.join(gd, 'saves'), 'W1 世界页落点查询：未隔离实例', td2.dir);
  const td3 = await handlers['world:target-dir']({}, { instance: '../x' });
  ok(td3.ok === false, 'W1 非法实例名被拒', td3.error);

  ok(/const savesBase = savesDirFor\(inst\)/.test(MAIN_SRC), 'W1 world:install 用 savesDirFor 决定落点');
  ok(/const inst = String\(p\.instance \|\| ''\)\.trim\(\)/.test(MAIN_SRC), 'W1 world:install 读 p.instance');
  ok(/instance: instW/.test(RENDER_SRC), 'W1 渲染层把目标实例传给 worldInstall');
  ok(/worldTargetDir: \(p\) => ipcRenderer\.invoke\('world:target-dir'/.test(fs.readFileSync(path.join(ROOT, 'preload.js'), 'utf8')),
    'W1 preload 暴露 worldTargetDir');
  ok(/id="wdTarget"/.test(HTML_SRC) && /id="wdHint"/.test(HTML_SRC), 'W1 世界页有目标版本下拉与落点提示');
  ok(/const wdPage = setupResPage\(\{ type: 'world'[^)]*targetSel: '#wdTarget'/.test(RENDER_SRC), 'W1 wdPage 绑定了目标下拉');
  ok(/updateWorldHint/.test(RENDER_SRC) && /wdHintSeq/.test(RENDER_SRC), 'W1 落点提示带竞态保护（回包乱序丢弃）');

  /* ---------------- W2 世界下载进度 ---------------- */
  const zipPath = path.join(TMP, 'w.zip');
  fs.writeFileSync(zipPath, buildZip([
    { name: 'World/level.dat', data: Buffer.from('LEVEL') },
    ...Array.from({ length: 12 }, (_, i) => ({ name: 'World/region/r.' + i + '.mca', data: Buffer.from('X'.repeat(64)) }))
  ]));
  const outDir = path.join(TMP, 'out');
  const events = [];
  const n = await W.extractZipStream(zipPath, outDir, 'World/', (done, total) => events.push([done, total]));
  ok(n === 13, 'W2 解压仍然完整（13 个文件）', n);
  ok(events.length >= 2, 'W2 解压过程有进度回调', events.length + ' 次');
  ok(events.every(([d, t]) => d > 0 && t === 13), 'W2 进度分母是「前缀过滤后的条目数」', JSON.stringify(events[0]));
  ok(events.every((e, i) => i === 0 || e[0] >= events[i - 1][0]), 'W2 进度单调不减');
  ok(events[events.length - 1][0] === 13, 'W2 最后一次回调是完成值', JSON.stringify(events[events.length - 1]));

  ok(/await cfDownload\(file, tmp, \(pct, got, total\) =>/.test(MAIN_SRC), 'W2 世界下载把回调接到进度');
  ok(/stage: 'world'/.test(MAIN_SRC) && /stage: 'world-extract'/.test(MAIN_SRC), 'W2 推送 install:progress（下载 / 解压两段）');
  ok(/phaseBegin\('world', Number\(file\.fileSize\) \|\| 0\)/.test(MAIN_SRC), 'W2 阶段字节数交给 phaseBegin（速度与剩余时间才对）');
  ok(/dlTaskFinish\(!!rr\.ok, rr\.error \|\| '', !!rr\.cancelled\)/.test(RENDER_SRC), 'W2 结束后收起「下载任务」浮窗（否则停在 88%）');

  /* ---------------- W3 默认皮肤文案 ---------------- */
  ok(!/默认皮肤（史蒂夫）/.test(RENDER_SRC), 'W3 不再写「默认皮肤（史蒂夫）」');
  ok(/默认皮肤（由游戏按 UUID 自动分配/.test(RENDER_SRC), 'W3 账户行说明默认皮肤由游戏分配');
  /* 账户设置弹窗里的说明（snapshot6 把预览搬走后文案改成了这句；别再按旧措辞断言） */
  ok(/游戏用的是它自己按 UUID 分配的默认皮肤/.test(RENDER_SRC), 'W3 账户设置里的皮肤说明同步');
  ok(/现在还没有自定义皮肤/.test(RENDER_SRC) && /不会改变游戏里的样子/.test(RENDER_SRC),
    'W3 无自定义皮肤时明确「模型选择暂不生效」');
  ok(!/移除后将使用游戏默认皮肤（史蒂夫）/.test(RENDER_SRC), 'W3 移除皮肤的确认文案同步');

  /* ---------------- D1 update:reveal / update:run 路径白名单 ---------------- */
  /* 注意：main.js 是被 eval 进来的，里面的 __dirname 指向本脚本所在目录（qa/），
     所以「程序目录」在这里就是 qa/ —— 别用项目根去断言，会假红。 */
  const okExe = path.join(__dirname, 'XLC-Launcher-1.3-pre1-portable.exe');
  const badExe = path.join('C:\\Windows\\System32', 'notepad.exe');
  ok(scope.updatePkgAllowed(okExe) === true, 'D1 程序目录下的 .exe 放行');
  ok(scope.updatePkgAllowed(path.join(os.tmpdir(), 'xlc-test.exe')) === true, 'D1 临时目录下的 .exe 放行（自更新脚本用）');
  ok(scope.updatePkgAllowed(badExe) === false, 'D1 系统目录里的 exe 被拒（不再能当「打开任意程序」跳板）', badExe);
  ok(scope.updatePkgAllowed(path.join(ROOT, 'main.js')) === false, 'D1 非 .exe 一律拒绝');
  ok(scope.updatePkgAllowed('') === false, 'D1 空路径拒绝');

  fs.writeFileSync(path.join(TMP, 'x.txt'), 'x');
  const rv1 = await handlers['update:reveal']({}, { path: path.join(TMP, 'x.txt') });
  ok(rv1.ok === false && /拒绝操作/.test(rv1.error || ''), 'D1 update:reveal 拒绝非更新包', rv1.error);
  fs.writeFileSync(path.join(TMP, 'fake.exe'), 'MZ');
  const rv2 = await handlers['update:reveal']({}, { path: path.join(TMP, 'fake.exe') });
  ok(rv2.ok === true, 'D1 update:reveal 对临时目录的 .exe 仍然可用', rv2.error);
  const rn = await handlers['update:run']({}, { path: path.join(TMP, 'x.txt') });
  ok(rn.ok === false && /拒绝操作/.test(rn.error || ''), 'D1 update:run 拒绝非更新包', rn.error);

  console.log('\n=== ' + pass + '/' + (pass + fail) + ' PASS ===');
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {}
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('冒烟脚本本身出错：', e); process.exit(2); });
