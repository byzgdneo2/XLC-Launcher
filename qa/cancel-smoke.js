/* 安装取消（弹窗「停止安装」）冒烟
 * 覆盖：chkCancel 抛出 cancelled / runPool 立即中止 / install:cancel IPC /
 *       AbortController 打断进行中的下载（2026-10-24 修复：原缺陷=检查点只在阶段边界生效，
 *       大文件下载中点「停止安装」要等文件下完才停）/ 取消后不落盘版本 JSON
 * 运行：node qa/cancel-smoke.js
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
  '\n;({ chkCancel, installCancelReq, installing, runPool, installVanillaFiles, INSTALL_ACS, downloadTo, setGameDir: (d) => { config.gameDir = d; } })');

const GD = path.join(os.tmpdir(), 'xlc-cancel-test-' + Date.now());
fs.mkdirSync(path.join(GD, 'versions'), { recursive: true });

(async () => {
  scope.setGameDir(GD);

  /* 1. chkCancel：未请求取消 → 通过 */
  let threw = null;
  try { scope.chkCancel('a|Vanilla'); } catch (e) { threw = e; }
  ok(!threw, 'T1 未请求取消时 chkCancel 直接放行');

  /* 2. 请求取消后 chkCancel 抛出带 cancelled 标记的错误 */
  scope.installCancelReq.add('a|Vanilla');
  let cancelledFlag = false;
  try { scope.chkCancel('a|Vanilla'); } catch (e) { cancelledFlag = !!e.cancelled; }
  ok(cancelledFlag, 'T2 请求取消后 chkCancel 抛出 e.cancelled=true');
  scope.installCancelReq.delete('a|Vanilla');

  /* 3. runPool：worker 抛 cancelled → 整池立即中止（不再吞进 failed） */
  let ran = 0;
  let poolErr = null;
  try {
    await scope.runPool(new Array(200).fill(0), 4, async () => {
      ran++;
      const e = new Error('安装已被用户取消');
      e.cancelled = true;
      throw e;
    });
  } catch (e) { poolErr = e; }
  ok(poolErr && poolErr.cancelled, 'T3 runPool 把 cancelled 错误向外抛（不当作单个失败）');
  ok(ran <= 8, 'T4 runPool 立即中止：200 项只跑了极少数（并发上限内）', '实际 ran=' + ran);

  /* 4. install:cancel IPC：任务不在进行中 → 拒绝；在进行中 → 记入取消集 */
  const r1 = await handlers['install:cancel']({}, { id: 'X', loader: 'Vanilla' });
  ok(r1.ok === false, 'T5 install:cancel 对不存在的任务返回 ok:false', r1.error);
  scope.installing.add('X|Vanilla');
  const r2 = await handlers['install:cancel']({}, { id: 'X', loader: 'Vanilla' });
  ok(r2.ok === true && scope.installCancelReq.has('X|Vanilla'), 'T6 install:cancel 对进行中任务登记取消请求');

  /* 5. 取消中的安装：chkCancel 在写任何文件前就抛出 → 不留半截版本目录 */
  threw = null;
  try {
    await scope.installVanillaFiles(
      { url: 'https://example.invalid/none.json' }, 'CX-1', {}, 'X|Vanilla');
  } catch (e) { threw = e; }
  ok(threw && threw.cancelled, 'T7 安装函数尊重取消请求（立即中止）');
  ok(!fs.existsSync(path.join(GD, 'versions', 'CX-1', 'CX-1.json')), 'T8 取消后版本 JSON 未落盘（不会出现假已安装）');

  /* 6. 任务收尾：installing/cancelReq 双清理后 chkCancel 恢复放行（模拟 finally） */
  scope.installing.delete('X|Vanilla');
  scope.installCancelReq.delete('X|Vanilla');
  threw = null;
  try { scope.chkCancel('X|Vanilla'); } catch (e) { threw = e; }
  ok(!threw, 'T9 任务结束后取消请求被清理，同 key 可再次安装');

  /* 7. 静态断言：版本 JSON 的落盘必须在 natives 之后（"全部下载完才写 json"） */
  const src = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const jsonLast = src.indexOf('全部就绪后才落盘版本 JSON');
  const natives = src.indexOf('解压本地库 natives');
  ok(jsonLast > natives && jsonLast > 0, 'T10 版本 JSON 在所有下载完成后才写盘（静态断言）');

  /* ---------- 8. AbortController：取消必须能打断「正在进行中」的单个下载 ----------
     原缺陷：检查点只在阶段/worker 边界生效，client.jar 这类大文件下载中点「停止安装」
     要等文件下完才停。现在 install:cancel 会 abort 任务的 AbortController，
     downloadTo 把 abort 引发的错误改标 cancelled，runPool/调度层立即终止。 */
  const realFetch = globalThis.fetch;
  let fetchAbortedSeen = false;
  globalThis.fetch = (url, opts) => new Promise((_, rej) => {
    if (opts && opts.signal) {
      if (opts.signal.aborted) { fetchAbortedSeen = true; const e = new Error('aborted'); e.name = 'AbortError'; rej(e); return; }
      opts.signal.addEventListener('abort', () => { fetchAbortedSeen = true; const e = new Error('aborted'); e.name = 'AbortError'; rej(e); });
    }
    /* 永不 resolve：模拟一个卡住的大文件下载 */
  });

  /* T11 install:cancel 会 abort 登记在 INSTALL_ACS 里的控制器 */
  scope.installing.add('AC|Vanilla');
  const ac = new AbortController();
  scope.INSTALL_ACS.set('AC|Vanilla', ac);
  await handlers['install:cancel']({}, { id: 'AC', loader: 'Vanilla' });
  ok(ac.signal.aborted === true, 'T11 install:cancel 立即 abort 该任务的 AbortController');
  scope.installing.delete('AC|Vanilla');
  scope.installCancelReq.delete('AC|Vanilla');
  scope.INSTALL_ACS.delete('AC|Vanilla');

  /* T12 downloadTo：signal 被 abort → 抛出的错误带 cancelled 标记（且确实打断了 fetch） */
  const ac2 = new AbortController();
  const dlDest = path.join(GD, 'dl-abort-test.bin');
  const dlPromise = scope.downloadTo('https://example.invalid/big.bin', dlDest, null, ac2.signal)
    .then(() => null).catch(e => e);
  await sleep(80);   /* 先让 fetch 挂起（模拟下载进行中） */
  ac2.abort();       /* 再模拟用户点「停止安装」 */
  const dlErr = await dlPromise;
  ok(dlErr && dlErr.cancelled === true, 'T12 abort 中断下载后 downloadTo 抛出 e.cancelled=true', dlErr && dlErr.message);
  ok(fetchAbortedSeen, 'T13 fetch 确实收到了 abort 信号（不是等超时/等完成）');
  ok(!fs.existsSync(dlDest + '.xlc-tmp') && !fs.existsSync(dlDest), 'T14 abort 后 tmp 文件已清理，不留半截');

  /* T15 非 abort 的普通错误不得被误标 cancelled（否则 runPool 会把网络错误当取消） */
  globalThis.fetch = () => Promise.reject(new Error('ECONNRESET 普通网络错误'));
  const netErr = await scope.downloadTo('https://example.invalid/x.bin', dlDest, null, (new AbortController()).signal)
    .then(() => null).catch(e => e);
  ok(netErr && !netErr.cancelled && /ECONNRESET/.test(netErr.message), 'T15 普通网络错误不被误标为取消', netErr && netErr.message);

  /* T16 静态断言：信号穿透到各安装器的关键下载点 */
  ok(src.includes('installVanillaFiles(meta, id, {}, cancelKey, signal)'), 'T16 Vanilla 安装把 signal 传给 installVanillaFiles');
  /* 断言到 signal 为止即可：downloadTo 后面可能还会加参数（如 o.size 用于进度），别写死整行 */
  ok(/downloadTo\(c\.url, path\.join\(vd, gameId \+ '\.jar'\), c\.sha1, signal/.test(src), 'T17 client.jar 下载带 signal');
  ok(/await downloadTo\(url, dest, o\.hash, signal/.test(src), 'T18 assets 下载带 signal');
  ok(src.includes('installForge(payload.id, customName, build, signal)'), 'T19 Forge 安装带 signal（预热阶段可中断）');
  ok(src.includes('const ac = new AbortController();'), 'T20 install:start 为每个任务创建 AbortController');
  globalThis.fetch = realFetch;   /* 还原，别污染后续用例 */

  console.log('\nRESULT: ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
