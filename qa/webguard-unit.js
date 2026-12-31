'use strict';
/* 网页容器 / 路径白名单单测（离线，不联网）：node qa/webguard-unit.js
 *
 * 守的是两处「能让主进程替用户打开东西」的口子：
 *   ① 社区页 = 内嵌 BrowserView，页面上的链接是用户发帖内容（可被投毒）→ 必须有导航白名单；
 *   ② translator:open-dir / shell:open → 只能打开游戏目录 / 数据目录里的路径。
 * 判定逻辑集中在 src/webguard-core.js，这里把边界全钉死。 */
const W = require('../src/webguard-core');
const ok = (c, m, extra) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m + (extra !== undefined ? ' [' + extra + ']' : ''));
  if (!c) process.exitCode = 1;
};
const HOST = 'xlc-community.app.workbuddy.host';

/* ---------- W1 内网 / 本地地址一律拦下 ---------- */
const internal = ['localhost', '127.0.0.1', '0.0.0.0', '169.254.169.254', '::1',
  '10.1.2.3', '192.168.1.10', '172.16.0.1', '172.31.255.254', '100.64.0.1',
  'printer.local', 'db.internal', 'foo.localhost', 'fe80::1', 'fd00::1', ''];
ok(internal.every(h => W.internalHost(h)), 'W1 内网 / 本地 / 云元数据地址全被拦下',
  internal.filter(h => !W.internalHost(h)).join(',') || '无漏网');
ok(!W.internalHost('cdn.modrinth.com') && !W.internalHost('example.com') &&
   !W.internalHost('172.32.0.1') && !W.internalHost('11.0.0.1'),
  'W1b 公网地址不被误伤', '172.32/11.0 属于公网段');

/* ---------- W1c 127 段整段 + IPv4-mapped IPv6（审计报告 T1 的绕过洞） ----------
   旧实现只判 `127.0.0.1`，且认不出 URL 规范化后的 `[::ffff:7f00:1]` 形式：
     http://127.0.0.2:8080/admin        → 放行（旧）→ 探测本机开发服务
     http://[::ffff:169.254.169.254]/  → 放行（旧）→ 云元数据凭证暴露
   这两种写法今天必须被拦下。 */
const bypass = ['127.0.0.2', '127.1.2.3', '127.255.255.254',
  '[::ffff:127.0.0.1]', '[::ffff:127.0.0.2]', '[::ffff:169.254.169.254]',
  '[::ffff:10.0.0.1]', '[::ffff:192.168.0.1]', '::ffff:127.0.0.1', '::ffff:7f00:1'];
ok(bypass.every(h => W.internalHost(h)), 'W1c 127 段整段与 IPv4-mapped IPv6 全被拦下',
  bypass.filter(h => !W.internalHost(h)).join(',') || '无漏网');
ok(bypass.every(h => W.nativeInternalHost(h.replace(/^\[|\]$/g, ''))),
  'W1d 兜底路径（无 ipaddr.js 时）同样拦得住', '两条判定路径必须口径一致');
ok(!W.externalOk('http://127.0.0.2:8080/admin') &&
   !W.externalOk('http://[::ffff:169.254.169.254]/latest/meta-data/') &&
   !W.externalOk('http://[::ffff:10.0.0.1]/'),
  'W1e 绕过写法不交给系统浏览器');
ok(W.externalOk('http://2130706433/') === false, 'W1f 十进制 IP 写法被拦');
ok(W.externalOk('http://0x7f000001/') === false, 'W1g 十六进制 IP 写法被拦');
ok(W.externalOk('https://[2001:4860:4860::8888]/'), 'W1h 公网 IPv6 不被误伤');

/* ---------- W2 同域放行（社区站自己） ---------- */
ok(W.sameSite('https://' + HOST + '/', HOST), 'W2 社区本站放行');
ok(W.sameSite('https://' + HOST + '/post/12?x=1#a', HOST), 'W2b 带查询串与锚点的本站地址放行');
ok(W.sameSite('https://sub.' + HOST + '/x', HOST), 'W2c 本站子域放行');
ok(!W.sameSite('https://evil.com/?u=' + HOST, HOST), 'W2d 域名出现在查询串里不算本站');
ok(!W.sameSite('https://' + HOST + '.evil.com/', HOST), 'W2e 后缀拼接的假域名不算本站');
ok(!W.sameSite('http://' + HOST + '/', HOST), 'W2f 本站降级到 http 不放行');
ok(!W.sameSite('file:///C:/Windows/System32/', HOST), 'W2g 本地文件不算本站');
ok(!W.sameSite('javascript:alert(1)', HOST), 'W2h javascript: 不算本站');

/* ---------- W3 交给系统浏览器的外链 ---------- */
ok(W.externalOk('https://github.com/xlc'), 'W3 普通外链可以交给浏览器');
ok(W.externalOk('http://example.com/a'), 'W3b http 外链可以交给浏览器');
ok(!W.externalOk('file:///C:/Users/'), 'W3c file:// 不交给浏览器');
ok(!W.externalOk('http://192.168.1.1/'), 'W3d 内网地址不交给浏览器');
ok(!W.externalOk('http://169.254.169.254/latest/meta-data/'), 'W3e 云元数据地址不交给浏览器');
ok(!W.externalOk('javascript:void(0)'), 'W3f javascript: 不交给浏览器');
ok(!W.externalOk('data:text/html,<h1>x'), 'W3g data: 不交给浏览器');
ok(!W.externalOk('not a url'), 'W3h 非法地址不交给浏览器');

/* ---------- W4 路径白名单（打开文件夹 / 文件） ---------- */
const roots = ['D:\\game', 'D:\\data'];
ok(W.insideRoots('D:\\game', roots), 'W4 根本身可以打开');
ok(W.insideRoots('D:\\game\\resourcepacks', roots), 'W4b 根下的子目录可以打开');
ok(W.insideRoots('D:\\data\\logs\\a.txt', roots), 'W4c 数据目录里的文件可以打开');
ok(!W.insideRoots('D:\\gameevil', roots), 'W4d 同前缀的兄弟目录不能打开');
ok(!W.insideRoots('D:\\', roots), 'W4e 磁盘根不能打开');
ok(!W.insideRoots('C:\\Windows\\System32', roots), 'W4f 系统目录不能打开');
ok(!W.insideRoots('', roots), 'W4g 空路径不能打开');
ok(!W.insideRoots('D:\\game', []), 'W4h 没有允许的根时一律不放行');

console.log(process.exitCode ? '==== 有 FAIL ====' : '==== 全部 PASS ====');
