/* 网页容器 / 路径白名单判定（纯函数，单测在 qa/webguard-unit.js）
 *
 * 背景：启动器里有两个「能让主进程替用户打开东西」的口子 ——
 *   ① 社区页是内嵌在主窗口里的 BrowserView，页面上的链接是**用户发帖内容**（可被投毒）；
 *   ② shell:open / translator:open-dir 会把路径交给系统打开。
 * 这两处一旦没有白名单，渲染层（或被投毒的页面）就能让主进程
 * 打开本地任意文件、探测内网服务。这里把判定集中成纯函数，方便单测覆盖。
 *
 * 判定只做「允许 / 不允许」的粗粒度判断，具体动作留给调用方（拦下 / 交系统浏览器）。 */

const path = require('path');

/* ipaddr.js：现成的 IP 地址解析库（MIT / BSD）。
   为什么必须要它：Node 的 WHATWG URL 会把 IPv4-mapped IPv6 规范化成十六进制形式 ——
   `http://[::ffff:127.0.0.1]/` 的 hostname 变成 `[::ffff:7f00:1]`，
   `http://[::ffff:169.254.169.254]/` 变成 `[::ffff:a9fe:a9fe]`（云元数据地址）。
   只做字符串匹配的旧实现认不出这两种写法 → 内网/元数据地址能从社区帖子链接里绕过去。
   拿不到这个库（例如 asar 里没带上）就退回下面的原生判定，两条路径都覆盖同样的洞。 */
let ipaddr = null;
try { ipaddr = require('ipaddr.js'); } catch (_) { ipaddr = null; }

/* IPv4-mapped IPv6 → 内层 IPv4：
   `::ffff:7f00:1`（hextet 形式）与 `::ffff:127.0.0.1`（点分形式）都要认。
   解不开就返回 ''（调用方按「可疑」处理）。 */
function unmapIpv4(h) {
  const s = String(h || '');
  if (!/^::ffff:/i.test(s)) return '';
  const tail = s.slice(7);
  const dotted = tail.match(/^([0-9]{1,3}(?:\.[0-9]{1,3}){3})$/);
  if (dotted) return dotted[1];
  const hex = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (hex) {
    const n = ((parseInt(hex[1], 16) & 0xffff) << 16) | (parseInt(hex[2], 16) & 0xffff);
    return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
  }
  return '';
}

/* 原生判定（不依赖 ipaddr.js 的兜底路径，单测也单独覆盖）：
   127.0.0.0/8 整段、10/8、172.16-31.*、192.168/16、169.254/16、0.0.0.0/8、
   100.64-127.*（运营商级 NAT）、IPv6 链路本地 fe80::/10 与唯一本地 fc00::/7。 */
function nativeInternalHost(h) {
  const s = String(h || '').toLowerCase();
  if (!s) return true;
  if (/^::ffff:/i.test(s)) {
    const m = unmapIpv4(s);
    if (!m) return true;          /* 映射了却解不开 → 保守当内网 */
    return nativeInternalHost(m);
  }
  if (s === '0.0.0.0' || s === '::' || s === '::1' || s === '169.254.169.254') return true;
  if (/^127\./.test(s)) return true;                                                     /* 127.0.0.0/8 整段 */
  if (/^10\./.test(s) || /^192\.168\./.test(s) || /^169\.254\./.test(s) || /^0\./.test(s)) return true;
  if (/^172\.(1[6-9]|2[0-9]|3[01])\./.test(s)) return true;                              /* 172.16/12 */
  if (/^100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\./.test(s)) return true;             /* 运营商级 NAT 100.64/10 */
  if (/^fe80:/i.test(s) || /^f[cd][0-9a-f]{2}:/i.test(s)) return true;                    /* IPv6 链路本地 / 唯一本地 */
  return false;
}

/* 内网 / 本地 / 云元数据地址判定：
   127.0.0.0/8、10./192.168./172.16-31. 私网段、100.64-127. 运营商级 NAT、
   169.254.169.254（云厂商元数据）、*.local / *.internal、IPv6 链路本地与唯一本地，
   以及伪装成 IPv6 的 IPv4-mapped 写法（::ffff:127.0.0.1 等）。 */
function internalHost(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');  /* 剥掉 IPv6 方括号 */
  if (!h) return true;
  if (h === 'localhost' || h === 'localhost.localdomain') return true;
  if (h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (ipaddr) {
    let addr = null;
    try { addr = ipaddr.parse(h); } catch (_) { addr = null; }   /* 不是 IP 字面量 → 域名，走下面 */
    if (addr) {
      try {
        if (addr.kind() === 'ipv6' && addr.isIPv4MappedAddress()) addr = addr.toIPv4Address();
        const r = addr.range();
        /* loopback(127/8 ::1) · private(10/8 172.16/12 192.168/16) · linkLocal(169.254/16 fe80::/10)
           uniqueLocal(fc00::/7) · unspecified(0.0.0.0 ::) · carrierGradeNat(100.64/10)
           以及各种隧道封装（ipv4Mapped/rfc6145/rfc6052/6to4/teredo）——都能落到内网 */
        if (r === 'loopback' || r === 'private' || r === 'linkLocal' || r === 'uniqueLocal' ||
            r === 'unspecified' || r === 'carrierGradeNat' || r === 'ipv4Mapped' ||
            r === 'rfc6145' || r === 'rfc6052' || r === '6to4' || r === 'teredo' ||
            r === 'reserved' || r === 'benchmarking' || r === 'multicast' || r === 'broadcast') return true;
        return false;
      } catch (_) { /* 落到原生判定 */ }
    }
  }
  return nativeInternalHost(h);
}

/* 是否属于「本站」：协议必须是 https，且 host 等于 baseHost 或它的子域。
   （只看 hostname，不看整条 URL —— 否则 "?x=本站域名" 那种拼接会被误判成同域）
   opts.allowHttp 只给本地单测用（生产保持 https-only，防止降级到 http 被中间人劫持）。 */
function sameSite(url, baseHost, opts) {
  try {
    const x = new URL(String(url || ''));
    const allowHttp = !!(opts && opts.allowHttp);
    if (x.protocol !== 'https:' && !(allowHttp && x.protocol === 'http:')) return false;
    const base = String(baseHost || '').toLowerCase();
    if (!base) return false;
    const h = x.hostname.toLowerCase();
    return h === base || h.endsWith('.' + base);
  } catch (_) { return false; }
}

/* 是否可以「交给系统浏览器打开」：http/https 且不是内网 / 本地地址。
   file:// 、javascript: 、data: 之类一律不行。 */
function externalOk(url) {
  try {
    const x = new URL(String(url || ''));
    if (x.protocol !== 'https:' && x.protocol !== 'http:') return false;
    return !internalHost(x.hostname);
  } catch (_) { return false; }
}

/* 路径是否落在允许的根目录内（roots 里的任一个）：
   路径等于根，或以根 + 分隔符开头（避免 "D:\gameevil" 被 "D:\game" 误判为在内）。 */
function insideRoots(abs, roots) {
  let a;
  try { a = path.resolve(String(abs || '')); } catch (_) { return false; }
  return (Array.isArray(roots) ? roots : [])
    .filter(Boolean)
    .map(r => { try { return path.resolve(String(r)); } catch (_) { return ''; } })
    .filter(Boolean)
    .some(r => a === r || a.startsWith(r + path.sep));
}

/* 给一个 webContents 装上导航护栏（社区 BrowserView 用；主进程与单测共用同一份接线）。
 *
 *   同域链接        → 放行，页内跳
 *   站外 http(s)    → 交给系统浏览器（onExternal）
 *   file:// / 内网 / javascript: 等 → 拦下（onBlocked）
 *
 * opts: { baseHost, onExternal(url), onBlocked(url) } */
function attachNavigationGuard(webContents, opts) {
  const o = opts || {};
  const baseHost = String(o.baseHost || '');
  const allowHttp = !!o.allowHttp;               /* 仅本地单测开；生产同域必须 https */
  const onExternal = typeof o.onExternal === 'function' ? o.onExternal : () => {};
  const onBlocked = typeof o.onBlocked === 'function' ? o.onBlocked : () => {};
  const same = (u) => sameSite(u, baseHost, { allowHttp });
  const handler = (u) => {
    if (same(u)) return 'same';
    if (externalOk(u)) { onExternal(u); return 'external'; }
    onBlocked(u);
    return 'blocked';
  };
  webContents.on('will-navigate', (e, u) => {
    if (same(u)) return;    /* 同域：放行 */
    e.preventDefault();
    handler(u);
  });
  webContents.setWindowOpenHandler(({ url }) => {
    if (same(url)) {
      try { webContents.loadURL(url); } catch (_) {}
    } else {
      handler(url);
    }
    return { action: 'deny' };
  });
  return { classify: handler };
}

module.exports = { internalHost, nativeInternalHost, sameSite, externalOk, insideRoots, attachNavigationGuard };
