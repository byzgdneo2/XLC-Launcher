/* 探针：验证「内置登录窗口」的机制 —— 真开一个 BrowserWindow，让它跳转到
 * login.live.com/oauth20_desktop.srf?code=...，看导航拦截能不能把授权码取出来。
 *
 * 默认用本地页面（PROBE_PAGE=local）制造这次跳转，全程不联网、窗口隐藏 —— 这是可重复的机制验证；
 * PROBE_PAGE=remote 则真的去加载微软授权页，用来确认「微软是否允许这个内置浏览器」。
 * 两者都不需要人工点击，跑完自己退出。
 *
 * 运行：node qa/probe-ms-window.js
 *      PROBE_PAGE=remote node qa/probe-ms-window.js
 * 产出：qa/out/probe-ms-window.png（remote 模式）+ 控制台结论 */
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');

/* 渲染开关组合按 PROBE_GL 切换，用来绕开不同环境下 GL 上下文创建失败的问题：
 *   shot  = 和 qa/shot-update.js 一致（本项目验证过能出图的组合）
 *   nogl  = 只软渲染，不开 in-process-gpu
 *   swift = SwiftShader 软件 GL
 *   plain = 什么开关都不加 */
const PROBE_MODE = process.env.PROBE_GL || 'shot';
const SWITCHES = {
  shot: ['disable-gpu', 'disable-gpu-compositing', 'disable-software-rasterizer', 'no-sandbox', 'in-process-gpu'],
  nogl: ['disable-gpu', 'disable-gpu-compositing', 'no-sandbox'],
  swift: ['disable-gpu', 'use-gl=swiftshader', 'no-sandbox'],
  plain: []
}[PROBE_MODE] || [];
app.disableHardwareAcceleration();
SWITCHES.forEach(s => app.commandLine.appendSwitch(s));

const OUT = path.join(__dirname, 'out');
const PAGE = process.env.PROBE_PAGE || 'local';
const CLIENT_ID = '00000000402b5328';
const REDIRECT = 'https://login.live.com/oauth20_desktop.srf';
const SCOPE = 'service::user.auth.xboxlive.com::MBI_SSL';
const AUTH = 'https://login.live.com/oauth20_authorize.srf?' + new URLSearchParams({
  client_id: CLIENT_ID, response_type: 'code', redirect_uri: REDIRECT,
  scope: SCOPE, state: 'probe', prompt: 'select_account'
}).toString();
const LOCAL = 'data:text/html;charset=utf-8,' + encodeURIComponent(
  '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=' +
  REDIRECT + '?code=PROBE_CODE_123&state=probe"><p>redirecting…</p>');

/* 和 main.js 的 msCleanUA() 保持一致：去掉 Electron/应用名，只留标准 Chromium 标识 */
function cleanUA() {
  const ua = String(app.userAgentFallback || '');
  const chrome = (ua.match(/Chrome\/([\d.]+)/) || [])[1] || '126.0.0.0';
  return 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + chrome + ' Safari/537.36';
}
/* 和 main.js 的 msGrabAuthCode() 同一套判定 */
function grabAuthCode(url, state) {
  let p = null;
  try { p = new URL(String(url || '')); } catch (_) { return null; }
  if (!/login\.live\.com$/i.test(p.hostname)) return null;
  if (p.pathname.indexOf('oauth20_desktop') < 0) return null;
  const err = p.searchParams.get('error');
  if (err) return { error: p.searchParams.get('error_description') || ('微软返回错误: ' + err) };
  const code = p.searchParams.get('code');
  if (!code) return null;
  const st = p.searchParams.get('state');
  if (st && st !== state) return { error: 'state 校验失败' };
  return { code: code };
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

console.log('[PROBE] 渲染模式=' + PROBE_MODE + ' 开关=' + (SWITCHES.join(' ') || '(无)') + ' · 页面=' + PAGE);

app.whenReady().then(async () => {
  const watchdog = setTimeout(() => { console.log('\n[PROBE] 看门狗超时，强制退出'); app.exit(2); }, 90000);
  const win = new BrowserWindow({
    width: 520, height: 760, show: false, autoHideMenuBar: true, backgroundColor: '#fff',
    webPreferences: {
      nodeIntegration: false, contextIsolation: true, sandbox: false,
      backgroundThrottling: false, partition: 'persist:xlc-mslogin-probe'
    }
  });
  const ua = cleanUA();
  try { win.webContents.setUserAgent(ua); } catch (_) {}
  console.log('[PROBE] UA = ' + ua);
  console.log('[PROBE] 目标 = ' + (PAGE === 'remote' ? AUTH.slice(0, 100) + '…' : '(本地页面 → ' + REDIRECT + '?code=PROBE_CODE_123)'));

  let grabbed = null, navUrl = '', failLoad = '';
  const onNav = (_e, u) => { navUrl = u; const r = grabAuthCode(u, 'probe'); if (r && !grabbed) grabbed = r; };
  win.webContents.on('will-redirect', onNav);
  win.webContents.on('will-navigate', onNav);
  win.webContents.on('did-navigate', onNav);
  win.webContents.on('did-redirect-navigation', onNav);
  win.webContents.on('did-fail-load', (_e, c, d, _u, main) => { if (main && c !== -3) failLoad = d + ' (' + c + ')'; });

  try { await win.loadURL(PAGE === 'remote' ? AUTH : LOCAL); } catch (e) { failLoad = String((e && e.message) || e); }
  await sleep(4000);

  /* remote 模式下再截图 + 取页面文本，判断微软有没有拦我们 */
  let title = '', text = '';
  if (PAGE === 'remote') {
    try { title = win.webContents.getTitle(); } catch (_) {}
    try { text = await win.webContents.executeJavaScript('document.body ? document.body.innerText.slice(0,3000) : ""', true); } catch (_) {}
    try {
      const img = await win.webContents.capturePage();
      fs.mkdirSync(OUT, { recursive: true });
      fs.writeFileSync(path.join(OUT, 'probe-ms-window.png'), img.toPNG());
    } catch (_) {}
  }

  const BLOCK_HINTS = ['此浏览器或应用可能不安全', '不受支持', 'unsupported browser', 'not supported',
    'isn\'t secure', 'upgrade your browser', 'Something went wrong'];
  const lower = String(text || '').toLowerCase();
  const hit = BLOCK_HINTS.filter(h => lower.indexOf(h.toLowerCase()) >= 0);

  console.log('\n=== 结论 ===');
  console.log('最终 URL   : ' + (navUrl || '(未记录)'));
  console.log('截获结果   : ' + (grabbed ? JSON.stringify(grabbed) : '(无)'));
  console.log('加载失败   : ' + (failLoad || '无'));
  if (PAGE === 'remote') {
    console.log('页面标题   : ' + (title || '(空)'));
    console.log('页面字数   : ' + String(text || '').length);
    console.log('命中拦截词 : ' + (hit.length ? hit.join(' / ') : '无'));
    console.log('有登录控件 : ' + /email|电子邮件|电话|phone|skype|密码|password|下一步|next/i.test(text));
    console.log('截图       : ' + path.join(OUT, 'probe-ms-window.png'));
    console.log('\n页面文本前 240 字：\n' + String(text || '').slice(0, 240));
  }
  let verdict;
  if (PAGE === 'local') {
    verdict = (grabbed && grabbed.code === 'PROBE_CODE_123')
      ? 'PASS 窗口 → 跳转 → 截获授权码 链路正常' : 'FAIL 没有截获到授权码';
  } else {
    const looksOk = !failLoad && !hit.length && String(text || '').length > 200;
    verdict = looksOk ? 'PASS 内置窗口可以正常打开微软登录页（看截图确认）' : 'NEED-REVIEW 内置窗口加载异常，请看截图';
  }
  console.log('\n[PROBE] ' + verdict);
  clearTimeout(watchdog);
  app.exit(/^PASS/.test(verdict) ? 0 : 1);
}).catch((e) => { console.log('[PROBE] 异常: ' + ((e && e.stack) || e)); app.exit(1); });
