/* 网络环境诊断（真 Electron 主进程，不建窗口）
   跑：env -u http_proxy -u https_proxy -u HTTP_PROXY -u HTTPS_PROXY npx electron qa/net-diag.js
   目的：模拟「用户双击启动器」时的进程环境，看
     ① 环境变量里有没有代理  ② 注册表里有没有系统代理（detectProxyUrl 同款逻辑）
     ③ Chromium 自己认的代理（session.resolveProxy）
     ④ 原生 fetch 直连 / 走注册表代理 分别能不能拿到 cdn.modrinth.com 的字节
   任何一个环节对不上，就能解释「开着代理却 fetch failed」。 */
const { app, session } = require('electron');
const https = require('https');
const { Readable } = require('stream');

function regProxy() {
  try {
    const out = require('child_process').execFileSync('reg', [
      'query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'
    ], { encoding: 'utf8', windowsHide: true, timeout: 3000 });
    const enable = /ProxyEnable\s+REG_DWORD\s+0x1/i.test(out);
    const m = out.match(/ProxyServer\s+REG_SZ\s+(\S+)/i);
    const bypass = out.match(/ProxyOverride\s+REG_SZ\s*(.*)/i);
    return { enable, server: m ? m[1].trim() : '', override: bypass ? bypass[1].trim() : '' };
  } catch (e) { return { error: e.message }; }
}

async function probe(label, url, init) {
  const t0 = Date.now();
  try {
    const res = await fetch(url, Object.assign({ signal: AbortSignal.timeout(12000) }, init || {}));
    let got = 0;
    try {
      const r = res.body && res.body.getReader();
      if (r) { const c = await r.read(); got = c.value ? c.value.length : 0; try { await r.cancel(); } catch (_) {} }
    } catch (_) {}
    console.log('[probe] ' + label + ' → HTTP ' + res.status + ' · 首块 ' + got + 'B · ' + (Date.now() - t0) + 'ms');
    return true;
  } catch (e) {
    const c = e && e.cause;
    console.log('[probe] ' + label + ' → 失败 ' + (Date.now() - t0) + 'ms · ' + e.message +
      ' · cause=' + (c ? (c.code || c.message) : '无'));
    return false;
  }
}

function proxyFetchOnce(proxyUrl, url) {
  return new Promise((resolve, reject) => {
    const { HttpsProxyAgent } = require(require.resolve('https-proxy-agent', { paths: [__dirname + '/..'] }) );
    const agent = new HttpsProxyAgent(proxyUrl);
    const u = new URL(url);
    const req = https.request(u, { agent, headers: { 'user-agent': 'XLC-diag' } }, (res) => {
      const code = res.statusCode;
      res.once('data', () => { resolve(code); try { req.destroy(); } catch (_) {} });
      res.once('end', () => resolve(code));
    });
    req.setTimeout(12000, () => { req.destroy(new Error('timeout')); });
    req.on('error', reject);
    req.end();
  });
}

app.whenReady().then(async () => {
  const TARGET = 'https://cdn.modrinth.com/data/ch7UHY2J/versions/wRpRMTbq/2.4.8.mrpack';
  console.log('==== 环境变量 ====');
  for (const k of ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'ALL_PROXY', 'all_proxy']) {
    if (process.env[k]) console.log('  ' + k + ' = ' + process.env[k]);
  }
  console.log('  (以上没列出的就是没设)');

  console.log('==== 注册表系统代理（detectProxyUrl 同款）====');
  console.log('  ' + JSON.stringify(regProxy()));

  console.log('==== Chromium resolveProxy ====');
  for (const u of ['https://cdn.modrinth.com/', 'https://mod.mcimirror.top/', 'https://api.modrinth.com/']) {
    try { console.log('  ' + u + ' → ' + await session.defaultSession.resolveProxy(u)); }
    catch (e) { console.log('  ' + u + ' → 解析失败 ' + e.message); }
  }

  console.log('==== 原生 fetch 直连（模拟「没检测到代理」时的启动器）====');
  await probe('直连 cdn.modrinth.com', TARGET);

  const rp = regProxy();
  let pxy = '';
  if (rp.server) {
    const m = rp.server.match(/https?=([^;]+)/i);
    pxy = /^https?:\/\//.test(rp.server) ? rp.server : (m ? 'http://' + m[1] : (/^[\w.-]+:\d+$/.test(rp.server) ? 'http://' + rp.server : ''));
  }
  if (pxy) {
    console.log('==== 走注册表代理 ' + pxy + ' ====');
    try { console.log('  cdn.modrinth.com → HTTP ' + await proxyFetchOnce(pxy, TARGET)); }
    catch (e) { console.log('  cdn.modrinth.com → 失败 ' + e.message + ' · code=' + (e.code || '')); }
    try { console.log('  api.modrinth.com → HTTP ' + await proxyFetchOnce(pxy, 'https://api.modrinth.com/v2/project/sodiumplus')); }
    catch (e) { console.log('  api.modrinth.com → 失败 ' + e.message + ' · code=' + (e.code || '')); }
  } else {
    console.log('==== 注册表里没有可用代理地址 ====');
  }

  console.log('==== 结束 ====');
  app.quit();
});
