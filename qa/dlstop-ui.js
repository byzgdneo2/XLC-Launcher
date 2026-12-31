/* 下载「停止」端到端 UI 脚本（配合 qa/e2e-dlstop.js 的本地慢速服务器）
 * 协议：末尾 return { ok, summary, lines }，ok() 收集 PASS/FAIL 行。
 * 覆盖：
 *   D1 分段下载中「停止」→ 立刻取消，且不留目标文件 / 不留 .xlc-tmp
 *   D2 取消后再点一次「停止」→ 主进程说没有这个任务（任务号已注销）
 *   D3 不取消的小文件：正常下完（证明加了取消信号没把正常路径弄坏）
 *   D4 缺 jobKey 也能下（老调用方兼容） */
const lines = [];
const ok = (cond, name, detail) => lines.push((cond ? 'PASS ' : 'FAIL ') + name + (detail ? ' · ' + detail : ''));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const BASE = 'http://127.0.0.1:18923';

await sleep(1600);
const cfg = await window.lmc.getConfig();
const gameDir = String((cfg && cfg.gameDir) || '').replace(/[\\/]+$/, '');
const dirPath = gameDir + '\\qa-dl';

/* ---- D1：16MB 慢速文件，下到一半点停止 ---- */
const bigDest = dirPath + '\\big.bin';
const big = window.lmc.smokeDownload({ url: BASE + '/big.bin', dest: bigDest, jobKey: 'qa|big' });
await sleep(1500);
const c1 = await window.lmc.downloadCancel('qa|big');
const r1 = await big;
ok(!!c1 && c1.ok === true, 'D1 停止请求被接受', JSON.stringify(c1));
ok(!!r1 && r1.cancelled === true && r1.ok === false, 'D1b 下载被真的打断（cancelled=true）', JSON.stringify({ ok: r1 && r1.ok, cancelled: r1 && r1.cancelled, error: r1 && r1.error }));
/* 分段路径被 abort 是抛错退出，拿不到已收字节数，所以用耗时判断「确实传了一会儿才被打断」 */
ok(!!r1 && r1.ms >= 1400, 'D1c 是「下到一半」停的（跑了 1.5s 才被打断）', 'ms=' + (r1 && r1.ms));
ok(!!r1 && r1.destExists === false, 'D1d 目标位置没有留半截文件');
ok(!!r1 && r1.tmpExists === false, 'D1e 临时文件 .xlc-tmp 已清干净');

/* ---- D2：任务号已注销，再点停止应报「没有正在进行的下载」 ---- */
const c2 = await window.lmc.downloadCancel('qa|big');
ok(!!c2 && c2.ok === false, 'D2 任务结束后任务号已注销（再停会明确报无任务）', JSON.stringify(c2));

/* ---- D3：正常下完一个小文件（1MB，快） ---- */
const smallDest = dirPath + '\\small.bin';
const r3 = await window.lmc.smokeDownload({ url: BASE + '/small.bin', dest: smallDest, jobKey: 'qa|small' });
ok(!!r3 && r3.ok === true && r3.cancelled === false, 'D3 不打断时正常下完', JSON.stringify({ ok: r3 && r3.ok, got: r3 && r3.got, err: r3 && r3.error }));
ok(!!r3 && r3.destExists === true && r3.tmpExists === false, 'D3b 落盘成功、临时文件已改名', JSON.stringify({ dest: r3 && r3.destExists, tmp: r3 && r3.tmpExists }));

/* ---- D4：不带 jobKey（老调用方 / 其他内部调用）照样能下 ---- */
const noKeyDest = dirPath + '\\nokey.bin';
const r4 = await window.lmc.smokeDownload({ url: BASE + '/small.bin', dest: noKeyDest });
ok(!!r4 && r4.ok === true, 'D4 不传 jobKey 也能正常下载（兼容旧调用）', JSON.stringify({ ok: r4 && r4.ok, err: r4 && r4.error }));

/* ---- D5：服务器不认 Range → 回退单流，这条路径也要能被「停止」打断 ---- */
const noRangeDest = dirPath + '\\norange.bin';
const nr = window.lmc.smokeDownload({ url: BASE + '/norange.bin', dest: noRangeDest, jobKey: 'qa|norange' });
await sleep(1500);
const c5 = await window.lmc.downloadCancel('qa|norange');
const r5 = await nr;
ok(!!c5 && c5.ok === true && !!r5 && r5.cancelled === true, 'D5 单流回退路径同样能停（cancelled=true）', JSON.stringify({ cancel: c5, cancelled: r5 && r5.cancelled, err: r5 && r5.error }));
ok(!!r5 && r5.destExists === false && r5.tmpExists === false, 'D5b 单流被打断后同样不留半截文件', JSON.stringify({ dest: r5 && r5.destExists, tmp: r5 && r5.tmpExists }));

/* ---- D6：按钮形态 —— 下载中「安装」变成红描边「停止」，收工后还原成原样 ---- */
const fake = document.createElement('button');
fake.className = 'btn primary';
fake.innerHTML = '<svg class="ic sm"><use href="#i-download"/></svg> 安装';
document.body.appendChild(fake);
const disarmFake = armDlStop(fake, 'qa|fake');
ok(fake.textContent === '停止' && fake.classList.contains('stop') && fake.disabled === false,
  'D6 下载期间按钮变成可点的「停止」', 'text=' + fake.textContent + ' class=' + fake.className + ' disabled=' + fake.disabled);
const c6 = await window.lmc.downloadCancel('qa|fake');
ok(!!c6 && c6.ok === false, 'D6b 按钮上的停止真的会去打主进程（假任务号 → 明确回无任务）', JSON.stringify(c6));
disarmFake();
ok(!fake.classList.contains('stop') && fake.dataset.busy === undefined, 'D6c 收工后按钮回到普通样式（不再残留红描边 / 忙标记）', fake.className);
fake.remove();

const pass = lines.filter(l => l.startsWith('PASS ')).length;
const fail = lines.filter(l => l.startsWith('FAIL ')).length;
return { ok: fail === 0, summary: pass + '/' + (pass + fail) + ' PASS', lines };
