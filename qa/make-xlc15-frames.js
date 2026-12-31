/* XLC 1.5 正式版宣传片画面帧：1920×1080
 * 全新版式（与社区公测片不同）：左侧竖排文案栏 + 右侧大图，草方块绿 + 琥珀点缀。
 * 运行：node qa/run-shot.js qa/make-xlc15-frames.js
 *   → qa/out/x15frame-*.png + qa/out/x15-promo-manifest.json
 * 素材来自 qa/shot-xlc15.js 拍的 qa/out/x15-*.png（全部为本次新拍）。
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const OUT = path.join(__dirname, 'out');
const SRC = path.join(OUT, 'x15-src');
const S = (n) => 'file:///' + path.join(OUT, n + '.png').replace(/\\/g, '/');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('force-device-scale-factor', '1');

/* 幕表：全部文案为 1.5 正式版全新撰写 */
const scenes = [
  { id: 'title', kind: 'title', dur: 4.8,
    kicker: 'XLC LAUNCHER · RELEASE', big: '1.5', title: '正式版',
    sub: '下载，从头重做', tag: '2026.12 · 现已发布' },

  { id: 'problem', kind: 'statement', dur: 5.0,
    kicker: 'BEFORE · 以前', title: '装个 MOD，先考一把版本学',
    sub: '哪个游戏版本？哪种加载器？前置装齐没有？——弹窗里翻半天，还可能装错',
    points: ['弹窗里找「某个 MC 版本的某个加载器版本」', '整合包一点安装就抓最新，不能挑', '下载一卡住，还以为是文件坏了'] },

  { id: 'modpage', kind: 'shot', image: S('x15-modpage'), pos: '50% 0%', dur: 6.6,
    no: '01', kicker: '整页 · 装 MOD', title: '选版本，不用再开盲盒',
    sub: '项目卡 → 游戏版本 → 按 Fabric / NeoForge / Forge / Quilt 分组的版本列表，一眼看清能装什么',
    bullets: ['每张卡片写清能不能装、为什么', '前置 MOD 直接钻进去，最多 5 层'] },

  { id: 'install', kind: 'shot', image: S('x15-install'), pos: '50% 0%', dur: 6.8,
    no: '02', kicker: '整页 · 装游戏', title: '从版本到加载器，一页搞定',
    sub: '顶上选版本、下面一列加载器卡片，点开哪张就在卡片里铺出它的全部版本',
    bullets: ['「获取中 / 可以添加 / 不兼容原因」写在卡片上', '改个名字就是装成自定义实例'] },

  { id: 'modpack', kind: 'shot', image: S('x15-modpack'), pos: '50% 0%', dur: 6.2,
    no: '03', kicker: '整页 · 整合包 / 资源包 / 光影', title: '先挑版本，再安装',
    sub: '不再一点「安装」就抓最新版；按 MC 版本折叠，想要哪个装哪个',
    bullets: ['按钮按类型变：安装整合包 / 资源包 / 光影 / 装入存档', '数据包还会多问一句「装进哪个存档」'] },

  { id: 'stability', kind: 'features', dur: 6.4,
    no: '04', kicker: '修复 · 下载链', title: '卡住、限流、代理抖，都不再算「文件坏了」',
    sub: '这一版把下载链修了一整轮',
    cards: [
      ['限流退避', '429 / 503 按服务器给的等待时间重试；16 线程碰上限流立刻退单线程'],
      ['代理自愈', '直连兜底成功就恢复走代理，不再一抖就把域名永久拉黑'],
      ['不留空壳', '装失败就清掉空目录，重装不会被上次残留挡住'],
      ['Quilt 自愈', 'maven 坐标 org.quiltmc 修正，本地已下好的加载器也扫得到']
    ] },

  { id: 'community', kind: 'shot', image: S('x15-community'), pos: '50% 0%', dur: 6.4,
    no: '05', kicker: '上线 · 社区', title: '论坛、反馈、文档，就在一个地方',
    sub: '侧栏一点，启动器内嵌打开——不跳浏览器、不弹新窗口',
    bullets: ['手机号一条短信注册登录', '问题反馈自动同步成 GitHub Issue'] },

  { id: 'extras', kind: 'extras', dur: 6.2,
    no: '06', kicker: '还有 · 这些也来了', title: '装机之外，体验也补齐了',
    sub: '',
    cards: [
      ['安装版 Setup', '标准 Windows 向导，自选目录，装完自动打开；「应用和功能」里显示为 XLC Launcher 1.5'],
      ['世界地图', '游戏设置新增「世界」页签，BlueMap 渲染 3D 地图，独立窗口预览'],
      ['崩溃日志导出', '诊断页一键把崩溃报告 + 游戏日志 + 初诊结论打成 zip，提 Issue 直接附上'],
      ['官网统一', '检查更新与下载更新都走官网，GitHub 只在官网连不上时兜底']
    ] },

  { id: 'outro', kind: 'outro', dur: 5.4,
    title: 'XLC Launcher 1.5', sub: '正式版 · 现已发布',
    url: 'github.com/byzgdneo2/XLC-Launcher', tip: '安装版与便携版任选 · 每个发行版附 MD5 / SHA256' }
];

const baseCss = `
  * { margin:0; padding:0; box-sizing:border-box; }
  html,body { width:1920px; height:1080px; overflow:hidden; background:#060a10; }
  body { font-family:"Microsoft YaHei UI","Microsoft YaHei","Segoe UI",sans-serif; color:#eef4f0; }
  .stage { position:relative; width:1920px; height:1080px; overflow:hidden;
           background:radial-gradient(70% 60% at 88% 10%, rgba(63,168,109,.12), transparent 70%),
                      radial-gradient(60% 50% at 10% 100%, rgba(245,197,90,.06), transparent 70%), #060a10; }
  .stage::after { content:""; position:absolute; inset:0; pointer-events:none;
                  background-image:linear-gradient(rgba(124,232,107,.035) 1px, transparent 1px),
                                   linear-gradient(90deg, rgba(124,232,107,.035) 1px, transparent 1px);
                  background-size:48px 48px; }
  .top { position:absolute; left:104px; top:54px; z-index:7; display:flex; align-items:center; gap:16px;
         font-size:19px; letter-spacing:.22em; color:#7ce86b; font-weight:700; }
  .top i { width:26px; height:26px; border-radius:8px; display:block;
           background:linear-gradient(135deg,#7ce86b,#228a4c); box-shadow:0 0 20px rgba(124,232,107,.5); }
  .no { position:absolute; right:104px; top:48px; z-index:7; font-family:Consolas,monospace;
        font-size:23px; letter-spacing:.12em; color:rgba(245,197,90,.62); }
  .rail { position:absolute; right:46px; top:0; bottom:0; width:5px; z-index:7;
          background:linear-gradient(180deg,transparent,#7ce86b 22%,#f5c55a 78%,transparent); opacity:.6; }
`;

const page = (css, body) => `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<style>${baseCss}${css}</style></head><body>${body}</body></html>`;

/* 左侧文案栏（竖排大标题），右侧大图 */
const shotHtml = (s) => page(`
  .left { position:absolute; left:0; top:0; bottom:0; width:700px; z-index:5; padding:186px 0 0 104px; }
  .left .kick { font-size:22px; letter-spacing:.24em; color:#7ce86b; font-weight:700; margin-bottom:26px; }
  .left h1 { font-size:52px; line-height:1.16; font-weight:800; letter-spacing:-.6px; max-width:560px; }
  .left .sub { margin-top:26px; font-size:21px; line-height:1.55; color:#a9bcc0; width:540px; }
  .left ul { margin-top:34px; list-style:none; }
  .left li { font-size:19px; color:#d9e6df; margin-bottom:15px; padding-left:28px; position:relative; line-height:1.45; width:540px; }
  .left li::before { content:""; position:absolute; left:0; top:13px; width:10px; height:10px; border-radius:3px;
                     background:#f5c55a; box-shadow:0 0 12px rgba(245,197,90,.5); }
  .shotwrap { position:absolute; left:690px; right:0; top:112px; bottom:52px; overflow:hidden;
              border-radius:20px 0 0 20px; border:1px solid rgba(124,232,107,.28);
              box-shadow:-30px 30px 90px rgba(0,0,0,.6); background:#080d13; }
  .shotwrap img { width:100%; height:100%; object-fit:cover; object-position:${s.pos}; display:block; }
  .badge { position:absolute; right:36px; bottom:74px; z-index:6; font-family:Consolas,monospace; font-size:17px;
           letter-spacing:.1em; color:#7ce86b; padding:8px 16px; border-radius:8px;
           background:rgba(6,12,12,.86); border:1px solid rgba(124,232,107,.3); }
  .foot { position:absolute; left:104px; bottom:52px; z-index:6; font-size:19px; color:#71868a; letter-spacing:.06em; }
`, `<div class="stage">
  <div class="top"><i></i>XLC LAUNCHER 1.5</div><div class="no">${s.no} / 06</div>
  <div class="shotwrap"><img src="${s.image}"></div><div class="badge">LIVE UI · 1.5 正式版</div>
  <div class="left"><div class="kick">${s.kicker}</div><h1>${s.title}</h1><p class="sub">${s.sub}</p>
    <ul>${s.bullets.map(b => `<li>${b}</li>`).join('')}</ul></div>
  <div class="foot">XLC Launcher · 开源 · 免费 · 便携</div><div class="rail"></div>
</div>`);

/* 纯文字痛点幕 */
const statementHtml = (s) => page(`
  .wrap { position:absolute; left:0; top:0; bottom:0; width:1500px; padding:230px 0 0 150px; }
  .kick { font-size:25px; letter-spacing:.3em; color:#f5c55a; font-weight:700; margin-bottom:30px; }
  h1 { font-size:84px; line-height:1.12; font-weight:800; letter-spacing:-.5px; }
  .sub { margin-top:34px; font-size:30px; color:#a9bcc0; line-height:1.5; max-width:1200px; }
  .pts { margin-top:64px; display:flex; flex-direction:column; gap:20px; }
  .pt { display:flex; align-items:center; gap:20px; font-size:26px; color:#d9e6df;
        padding:22px 28px; border-radius:14px; background:rgba(255,255,255,.035);
        border:1px solid rgba(245,197,90,.18); max-width:1240px; }
  .pt b { color:#f5c55a; font-size:30px; }
  .ghost { position:absolute; right:120px; bottom:100px; font-family:Consolas,monospace; font-size:290px;
           font-weight:800; color:rgba(124,232,107,.055); line-height:1; }
`, `<div class="stage"><div class="wrap"><div class="kick">${s.kicker}</div><h1>${s.title}</h1>
  <p class="sub">${s.sub}</p><div class="pts">${s.points.map(p => `<div class="pt"><b>×</b><span>${p}</span></div>`).join('')}</div></div>
  <div class="ghost">1.5</div><div class="rail"></div></div>`);

/* 四宫格卡片幕（修复 / 附加功能） */
const cardsHtml = (s) => page(`
  .wrap { position:absolute; left:0; top:0; bottom:0; width:100%; padding:186px 120px 0 104px; }
  .kick { font-size:22px; letter-spacing:.24em; color:#7ce86b; font-weight:700; margin-bottom:22px; }
  h1 { font-size:56px; line-height:1.16; font-weight:800; letter-spacing:-.5px; max-width:1500px; }
  .sub { margin-top:20px; font-size:25px; color:#a9bcc0; }
  .grid { margin-top:52px; display:grid; grid-template-columns:1fr 1fr; gap:22px 26px; max-width:1660px; }
  .card { padding:26px 30px; border-radius:16px; background:linear-gradient(135deg, rgba(124,232,107,.07), rgba(255,255,255,.02));
          border:1px solid rgba(124,232,107,.22); }
  .card b { display:block; font-size:29px; color:#7ce86b; margin-bottom:12px; }
  .card span { font-size:20px; line-height:1.5; color:#c3d2cd; }
`, `<div class="stage"><div class="top"><i></i>XLC LAUNCHER 1.5</div><div class="no">${s.no} / 06</div>
  <div class="wrap"><div class="kick">${s.kicker}</div><h1>${s.title}</h1><p class="sub">${s.sub}</p>
  <div class="grid">${s.cards.map(c => `<div class="card"><b>${c[0]}</b><span>${c[1]}</span></div>`).join('')}</div></div>
  <div class="rail"></div></div>`);

/* 开场 */
const titleHtml = (s) => page(`
  .stage { display:flex; flex-direction:column; align-items:center; justify-content:center;
           background:radial-gradient(58% 52% at 50% 40%, rgba(124,232,107,.22), transparent 70%),
                      radial-gradient(60% 50% at 50% 108%, rgba(245,197,90,.10), transparent 70%), #060a10; }
  .kick { font-size:24px; letter-spacing:.42em; color:#7ce86b; font-weight:700; margin-bottom:18px; }
  .big { font-family:Consolas,"Microsoft YaHei UI",monospace; font-size:260px; font-weight:800; line-height:.95;
         letter-spacing:-14px; color:#f2fbf5; text-shadow:0 0 80px rgba(124,232,107,.32); }
  .ttl { font-size:72px; font-weight:800; letter-spacing:10px; margin-top:6px; color:#7ce86b; }
  .sub { margin-top:30px; font-size:36px; color:#d9e6df; letter-spacing:.14em; }
  .tag { margin-top:48px; font-size:22px; color:#f5c55a; letter-spacing:.2em; font-weight:700;
         border:1px solid rgba(245,197,90,.42); border-radius:999px; padding:12px 34px; background:rgba(245,197,90,.07); }
  .line { position:absolute; bottom:0; left:0; height:7px; width:100%;
          background:linear-gradient(90deg,transparent,#7ce86b,#f5c55a,transparent); opacity:.8; }
  .pix { position:absolute; left:60px; top:60px; width:130px; height:130px; border-radius:28px;
         background:linear-gradient(135deg,#7ce86b,#228a4c); box-shadow:0 20px 70px rgba(124,232,107,.35);
         display:flex; align-items:center; justify-content:center; }
  .pix svg { width:66px; height:66px; }
`, `<div class="stage"><div class="pix"><svg viewBox="0 0 24 24" fill="none"><path d="M12 3l7 4v10l-7 4-7-4V7l7-4z" stroke="#06301a" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 8v8M8.6 10v4M15.4 10v4" stroke="#06301a" stroke-width="1.8" stroke-linecap="round"/></svg></div>
  <div class="kick">${s.kicker}</div><div class="big">${s.big}</div><div class="ttl">${s.title}</div>
  <div class="sub">${s.sub}</div><div class="tag">${s.tag}</div><div class="line"></div></div>`);

/* 结尾 */
const outroHtml = (s) => page(`
  .stage { display:flex; flex-direction:column; align-items:center; justify-content:center;
           background:radial-gradient(56% 46% at 50% 34%, rgba(124,232,107,.20), transparent 72%), #060a10; }
  h1 { font-size:92px; font-weight:800; letter-spacing:1px; }
  .sub { margin-top:22px; font-size:40px; color:#7ce86b; font-weight:700; letter-spacing:.08em; }
  .url { margin-top:48px; font-family:Consolas,monospace; font-size:27px; color:#7ce86b;
         padding:18px 36px; border-radius:14px; border:1px solid rgba(124,232,107,.35); background:rgba(124,232,107,.07); }
  .tip { margin-top:26px; font-size:23px; color:#8ba396; }
  .bar { position:absolute; bottom:0; left:0; height:7px; width:100%;
         background:linear-gradient(90deg,transparent,#7ce86b,#f5c55a,transparent); opacity:.8; }
`, `<div class="stage"><h1>${s.title}</h1><div class="sub">${s.sub}</div><div class="url">${s.url}</div>
  <div class="tip">${s.tip}</div><div class="bar"></div></div>`);

app.whenReady().then(async () => {
  fs.mkdirSync(SRC, { recursive: true });
  const win = new BrowserWindow({
    show: false, width: 1920, height: 1080, useContentSize: true,
    webPreferences: { offscreen: true, contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  win.webContents.setZoomFactor(1);
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const manifest = [];
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    const html = s.kind === 'title' ? titleHtml(s)
      : s.kind === 'outro' ? outroHtml(s)
        : s.kind === 'statement' ? statementHtml(s)
          : s.kind === 'features' || s.kind === 'extras' ? cardsHtml(s) : shotHtml(s);
    const f = path.join(SRC, 'x15-frame-' + (i + 1) + '.html');
    fs.writeFileSync(f, html, 'utf8');
    await win.loadFile(f);
    await sleep(460);
    const img = await win.webContents.capturePage();
    const out = path.join(OUT, 'x15frame-' + String(i + 1).padStart(2, '0') + '.png');
    fs.writeFileSync(out, img.toPNG());
    manifest.push({ file: out, dur: s.dur, id: s.id });
    console.log('FRAME', s.id, img.getSize().width + 'x' + img.getSize().height, s.dur + 's');
  }
  fs.writeFileSync(path.join(OUT, 'x15-promo-manifest.json'), JSON.stringify(manifest, null, 2));
  console.log('DONE frames=' + manifest.length + ' total=' + manifest.reduce((a, m) => a + m.dur, 0).toFixed(1) + 's');
  app.quit();
});
