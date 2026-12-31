/* 主页皮肤头像截图（供人工查验视觉效果）
 * 运行：node qa/shot-hero.js   → qa/out/hero-*.png
 * 说明：不启动真实主进程，用最小 IPC stub 提供主页所需数据；窗口不显示（不会弹到桌面上）。
 *       皮肤取本机 skins 目录里的真实皮肤文件（没有则用默认头像）。 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('disable-software-rasterizer');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

/* 用本机真实皮肤（skins 目录里最新的一张） */
let skinUrl = null, skinName = '（无皮肤 → 默认头像）';
try {
  const dir = path.join(ROOT, 'skins');
  const f = fs.readdirSync(dir).filter(x => /\.png$/i.test(x))
    .map(x => ({ x, t: fs.statSync(path.join(dir, x)).mtimeMs }))
    .sort((a, b) => b.t - a.t)[0];
  if (f) { skinUrl = 'data:image/png;base64,' + fs.readFileSync(path.join(dir, f.x)).toString('base64'); skinName = f.x; }
} catch (_) {}

const ACCOUNTS = {
  ok: true, active: 'QA-Hero',
  accounts: [{ name: 'QA-Hero', type: 'offline', model: 'classic', skinUrl }]
};
/* 「版本更新」卡片用的构造结果（已是最新版本 → 展示锁定地址行） */
const UPDATE_INFO = {
  ok: true, current: '1.0', latest: '1.0', hasUpdate: false, newerThanRemote: false,
  pageUrl: 'https://neo2-pan.app.workbuddy.host/index5.html', notes: '', checkedAt: Date.now(), downloads: []
};
const stub = {
  'config:get': () => ({
    username: 'QA-Hero', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\PCL\\.minecraft',
    appVersion: '1.0', updateDefaultUrl: 'https://neo2-pan.app.workbuddy.host/index5.html',
    /* 故意给 true（模拟快照/预发布版）：主页顶部的「快照版」提示条已移除，
       若哪天它被恢复，这张图会立刻把它照出来 */
    appVersionPre: true,
    portableMode: false, updateUrl: '', autoCheckUpdate: true, seenVersion: '1.0'
  }),
  'account:list': () => ACCOUNTS,
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, versions: [], broken: [] }),
  'java:detect': () => ({ ok: true, javas: [{ path: 'E:\\jdk21\\bin\\javaw.exe', major: 21 }], major: 21 }),
  'manifest:get': () => ({ ok: true, versions: [] }),
  'friends:get': () => ({ ok: true, code: 'ABCD-EFGH-JKLM', friends: [] }),
  'friends:presence': () => ({ ok: true, online: [] }),
  'friends:signal-poll': () => ({ ok: true, items: [] }),
  'mp:status': () => ({ ok: true, installed: false }),
  'update:check': () => UPDATE_INFO,
  'update:cached': () => UPDATE_INFO,
  'update:changelog': () => ({ ok: true, current: '1.0', entry: { version: '1.0', groups: [], items: [] }, list: [], unseen: false })
};
/* 其余通道统一返回 { ok:true }（按 preload 里实际用到的 invoke 通道注册，避免未处理的 invoke 报错刷屏） */
try {
  const src = fs.readFileSync(path.join(ROOT, 'preload.js'), 'utf8');
  for (const ch of new Set(Array.from(src.matchAll(/invoke\(\s*'([^']+)'/g)).map(m => m[1]))) {
    if (!stub[ch]) stub[ch] = () => ({ ok: true });
  }
} catch (_) {}
for (const ch of Object.keys(stub)) {
  try { ipcMain.removeHandler(ch); } catch (_) {}
  const fn = stub[ch];
  ipcMain.handle(ch, () => fn());
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  /* show:false —— 截图在隐藏窗口里完成，绝不把窗口弹到用户桌面上 */
  const win = new BrowserWindow({
    show: false, width: 1280, height: 860, backgroundColor: '#0b0d11',
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false,
      offscreen: true,               /* 离屏：这台机器没有可见桌面，show:false 不带 offscreen 时 rAF 不推进，boot 遮罩永远撤不掉 */
      backgroundThrottling: false   /* 隐藏窗口下也要正常渲染，否则 capturePage 拿到空白 */
    }
  });
  win.setMenuBarVisibility(false);
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  /* 等主页真正就绪再拍：bootMask 被移除 + hero 已渲染。
     原来固定 sleep(2000)，慢机上 boot 还没退就拍，只能截到启动屏 */
  for (let i = 0; i < 60; i++) {
    const ready = await win.webContents.executeJavaScript(
      "({boot: !!document.getElementById('bootMask'), hero: !!document.querySelector('#page-home .hero')})", true);
    if (ready && !ready.boot && ready.hero) break;
    await sleep(250);
  }

  async function shoot(name, js, sel) {
    if (js) {
      const ret = await win.webContents.executeJavaScript('(async () => { ' + js + ' })()', true);
      if (ret && ret !== 'ok') console.log('  [js] ' + name + ' → ' + ret);
    }
    await sleep(900);
    let rect = null;
    if (sel) {
      const r = await win.webContents.executeJavaScript(
        'JSON.stringify((function(){var e=document.querySelector(' + JSON.stringify(sel) + ');if(!e)return null;var b=e.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height};})())', true);
      rect = r ? JSON.parse(r) : null;
    }
    const opts = rect
      ? { x: Math.max(0, Math.round(rect.x) - 12), y: Math.max(0, Math.round(rect.y) - 12), width: Math.round(rect.w) + 24, height: Math.round(rect.h) + 24 }
      : undefined;
    const img = await win.webContents.capturePage(opts);
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED ' + f + ' (' + img.getSize().width + 'x' + img.getSize().height + ')');
  }

  console.log('[skin] ' + skinName);
  /* 1. 整个主页（有皮肤） */
  await shoot('hero-home-full', "gotoPage('home'); 'ok'", null);
  /* 2. hero 区特写（有皮肤） */
  await shoot('hero-avatar-skin', null, '.hero');
  /* 3. hero 区特写（该账户没有皮肤 → 默认头像兜底） */
  await shoot('hero-avatar-default', "renderHeroHead(null); 'ok'", '.hero');
  /* 账户页默认史蒂夫全身预览（先等 loadAccounts 渲染完再覆盖，避免被真实皮肤顶回去） */
  const steveJs = "gotoPage('account'); await new Promise(r=>setTimeout(r,1200)); renderSkinPreview(null); " +
    "(function(){var c=[].slice.call(document.querySelectorAll('#page-account .set-card'))" +
    ".find(function(x){return /皮肤预览/.test(x.textContent);}); if(c) c.scrollIntoView({block:'center'});})(); " +
    "JSON.stringify({active:(document.querySelector('.page.active')||{}).id," +
    "mask:getComputedStyle(document.querySelector('#modalMask')).display," +
    "op:getComputedStyle(document.querySelector('#page-account')).opacity," +
    "over:(function(){var el=document.elementFromPoint(600,400);return el?(el.tagName+'.'+(el.className||'')):'';})()})";
  await shoot('skin-default-steve', steveJs, null);
  /* 4. 设置页「版本更新」卡片：更新源锁定（只读地址 + 已锁定标签）
   *    卡片在页面较深处：先按标题文本定位、滚进视口；隐藏窗口下元素级裁剪会发暗，所以截整窗 */
  const updShotJs = "gotoPage('settings'); " +
    "var c=[].slice.call(document.querySelectorAll('#page-settings .set-card'))" +
    ".find(function(x){return /版本更新/.test(x.textContent);}); " +
    "if(c){ c.scrollIntoView({block:'center'}); } " +
    "renderUpdateResult(" + JSON.stringify(UPDATE_INFO) + "); 'ok'";
  await shoot('update-locked', updShotJs, null);
  app.exit(0);
});
