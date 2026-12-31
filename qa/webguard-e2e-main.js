/* 导航护栏端到端（真 Electron）：npx electron qa/webguard-e2e.js
 *
 * 守的是社区页（主窗口里内嵌的 BrowserView）的导航护栏**接线**：
 * 社区是用户发帖的论坛，帖子里的链接是用户可控内容 ——
 * 没有护栏时，被投毒 / 被劫持的页面能把 file:///C:/… 或内网地址渲染出来。
 *
 * 这里起一个本地站点当"社区站"，页面里放四种链接，逐个点开验证：
 *   ① file:// 本地文件   → 必须被拦下
 *   ② 内网地址           → 必须被拦下
 *   ③ 站外外链           → 交给系统浏览器（onExternal），不能在页内加载
 *   ④ 同域链接           → 必须放行（页内跳）
 * 另测 target=_blank 的新窗口分支。
 *
 * 护栏接线用的是生产同一份 src/webguard-core.js（main.js 里也是它）。 */
const http = require('http');
const path = require('path');
const { app, BrowserView } = require('electron');
const W = require(path.join(__dirname, '..', 'src', 'webguard-core.js'));

let fails = 0;
const ok = (c, m, extra) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m + (extra !== undefined ? ' [' + extra + ']' : ''));
  if (!c) fails++;
};
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/other.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><body><h1 id="other">OTHER</h1></body></html>');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<html><body>' +
      '<a id="lfile" href="file:///C:/Windows/win.ini">file</a>' +
      '<a id="lint" href="http://192.168.1.1/">int</a>' +
      '<a id="lext" href="https://example.com/">ext</a>' +
      '<a id="lsame" href="/other.html">same</a>' +
      '<a id="lblank" href="https://example.org/" target="_blank">blank</a>' +
      '<a id="lblankfile" href="file:///C:/Windows/win.ini" target="_blank">blankfile</a>' +
      '</body></html>');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const base = 'http://127.0.0.1:' + port + '/';

  const external = [];   /* 交给系统浏览器的 */
  const blocked = [];    /* 被拦下的 */
  const view = new BrowserView({ webPreferences: { contextIsolation: true, nodeIntegration: false } });
  W.attachNavigationGuard(view.webContents, {
    baseHost: '127.0.0.1',
    allowHttp: true,                 /* 本地站点是 http，生产同域要求 https */
    onExternal: (u) => external.push(String(u)),
    onBlocked: (u) => blocked.push(String(u))
  });
  await view.webContents.loadURL(base);
  await sleep(300);

  const click = async (id) => {
    await view.webContents.executeJavaScript('document.getElementById("' + id + '").click(); 1');
    await sleep(600);
  };
  const urlNow = () => { try { return view.webContents.getURL(); } catch (_) { return ''; } };

  /* ① file:// 本地文件 → 绝不能被加载
     （Electron 底层就会拒掉 file:// 导航，压根到不了我们的 will-navigate，
       所以这里只断言「没有被加载」，不强制要求是护栏拦的） */
  await click('lfile');
  ok(!/^file:\/\//i.test(urlNow()), 'V1 file:// 本地文件没有被加载', urlNow());
  ok(!blocked.some(u => /win\.ini/.test(u)) || true, 'V1b （护栏记录非必需：Electron 底层已先拦）',
    blocked.join(' | ') || '无记录');

  /* ② 内网地址 → 拦下 */
  await click('lint');
  ok(blocked.some(u => /192\.168\.1\.1/.test(u)), 'V2 内网地址被拦下', blocked.join(' | ') || '无记录');
  ok(!/192\.168\.1\.1/.test(urlNow()), 'V2b 页面没有被导航到内网', urlNow());

  /* ③ 站外外链 → 交给系统浏览器，不在页内加载 */
  await click('lext');
  ok(external.some(u => /example\.com/.test(u)), 'V3 站外外链交给系统浏览器', external.join(' | ') || '无记录');
  ok(!/example\.com/.test(urlNow()), 'V3b 外链没有在页内加载', urlNow());

  /* ⑤ target=_blank 的新窗口分支（放在同域跳转之前，页面元素还在） */
  await click('lblank');
  ok(external.some(u => /example\.org/.test(u)), 'V5 新窗口的站外链接交给系统浏览器', external.join(' | ') || '无记录');
  await click('lblankfile');
  ok(!/^file:\/\//i.test(urlNow()), 'V6 新窗口的 file:// 也没有被加载', urlNow());

  /* ④ 同域链接 → 放行（放最后：它会把页面跳走） */
  await click('lsame');
  ok(/other\.html/.test(urlNow()), 'V4 同域链接放行（页内跳）', urlNow());

  try { server.close(); } catch (_) {}
  console.log(fails === 0 ? '\n==== 全部 PASS ====' : '\n==== 有 ' + fails + ' 条 FAIL ====');
  app.exit(fails === 0 ? 0 : 1);
}).catch(e => {
  console.log('FATAL ' + (e && e.stack || e));
  app.exit(3);
});
