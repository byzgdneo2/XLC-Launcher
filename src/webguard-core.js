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

/* 内网 / 本地 / 云元数据地址判定：
   127.0.0.1、10./192.168./172.16-31. 私网段、100.64-127. 运营商级 NAT、
   169.254.169.254（云厂商元数据）、*.local / *.internal、IPv6 链路本地与唯一本地。 */
function internalHost(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');  /* 剥掉 IPv6 方括号 */
  if (!h) return true;
  if (h === 'localhost' || h === 'localhost.localdomain' || h === '127.0.0.1' ||
      h === '0.0.0.0' || h === '169.254.169.254' || h === '::1') return true;
  if (h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h) || /^0\./.test(h)) return true;
  if (/^172\.(1[6-9]|2[0-9]|3[01])\./.test(h)) return true;                       /* 172.16/12 */
  if (/^100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\./.test(h)) return true;      /* 运营商级 NAT 100.64/10 */
  if (/^fe80:/i.test(h) || /^f[cd][0-9a-f]{2}:/i.test(h)) return true;             /* IPv6 链路本地 / 唯一本地 */
  return false;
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

module.exports = { internalHost, sameSite, externalOk, insideRoots, attachNavigationGuard };
