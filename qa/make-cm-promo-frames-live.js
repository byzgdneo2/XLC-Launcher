/* XLC 社区 正式公测宣传片画面帧：真实截图 + 中文文案 → 1920×1080
 * 运行：node qa/run-shot.js qa/make-cm-promo-frames.js
 *   → qa/out/cmframe-*.png + qa/out/cm-promo-manifest.json
 *
 * 版式沿用启动器宣传片：上方 840px 画面区（真实截图 cover 裁切 / 弹窗卡片），
 * 下方 240px 深色文案栏。社区是深色 UI，主色沿用品牌绿 #3ee08c。
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const OUT = path.join(__dirname, 'out');
const SRC = path.join(OUT, 'cm-promo-live-src');
const S = (n) => path.join(OUT, n + '.png').replace(/\\/g, '/');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('force-device-scale-factor', '1');

const scenes = [
  { id: 'title', kind: 'title', dur: 4.6,
    kicker: 'XLC 启动器 · 社区版', title: 'XLC 社区',
    sub: '玩家自己的论坛与反馈入口', tag: '正式公测 · 现已开启', date: 'NOW LIVE  2026.12' },

  { id: 'problem', kind: 'statement', dur: 5.0,
    kicker: '以前', title: '遇到问题，只能自己瞎折腾',
    sub: '搜帖子、翻 QQ 群、反复试版本 —— 没人问，也没人答',
    points: ['启动失败 看不懂日志', 'MOD 装不上 不知道该用哪个加载器', '下载卡住 不知道是不是被限流'] },

  { id: 'home', kind: 'full', image: S('cmp-home'), pos: '50% 0%', zoom: 1.0, dur: 6.4,
    kicker: 'XLC 社区 · 正式公测', title: '论坛、反馈、文档，一个地方全解决',
    sub: '分类清晰、帖子人人可见、问题有人接' },

  { id: 'embed', kind: 'embed', image: S('cmp-guest-crop'), dur: 6.2,
    kicker: '就在启动器里', title: '不用跳浏览器，直接在启动器内打开',
    sub: '侧栏点一下「社区」就进来了 —— 不弹新窗口，不切来切去' },

  { id: 'login', kind: 'card', bg: S('cmp-home'), card: S('cmp-login-card'),
    cardW: 620, cardAR: '420 / 523', dur: 6.6,
    kicker: '账号', title: '手机号一条短信，注册登录一步到位',
    sub: '手机号 / 邮箱两种方式任选 · 老用户回来直接登录，不用重新注册' },

  { id: 'compose', kind: 'full', image: S('cmp-compose'), pos: '50% 0%', zoom: 1.0, dur: 6.2,
    kicker: '发帖', title: '求助、反馈、建议，一帖搞定',
    sub: '四类帖子分流 · 支持 Markdown · 草稿自动保存，不怕写一半丢失' },

  { id: 'feedback', kind: 'detail', image: S('cmp-detail'), dur: 6.4,
    kicker: '闭环', title: '问题反馈，自动变成 GitHub 议题',
    sub: '在「问题反馈」里提交，会同步生成一条 GitHub Issue —— 修好了你能在那儿看到进度' },

  { id: 'outro', kind: 'outro', dur: 5.4,
    title: 'XLC 社区',
    sub: '正式公测 · 现已开启',
    url: 'github.com/byzgdneo2/XLC-Launcher',
    tip: '社区入口：启动器侧栏 →「社区」' }
];

const baseCss = `
  * { margin:0; padding:0; box-sizing:border-box; }
  html,body { width:1920px; height:1080px; overflow:hidden; background:#05080a; }
  body { font-family:"Microsoft YaHei UI","Microsoft YaHei","Segoe UI",sans-serif; color:#eaf3ee; }
  .stage { position:relative; width:1920px; height:1080px; overflow:hidden; }
  .brand { position:absolute; right:96px; bottom:104px; z-index:6; display:flex; align-items:center; gap:11px;
           font-size:20px; color:#d3e6db; opacity:.8; letter-spacing:.05em;
           padding:9px 18px; border-radius:999px; background:rgba(10,18,15,.9);
           border:1px solid rgba(120,170,145,.18); }
  .brand i { width:22px; height:22px; border-radius:7px; display:block;
             background:linear-gradient(135deg,#3ee08c,#1c7f4e); box-shadow:0 0 16px rgba(53,208,127,.55); }
  .cap { position:absolute; left:0; right:0; bottom:0; height:240px; background:#070c0a;
         border-top:1px solid rgba(53,208,127,.20); padding:30px 112px 0 138px; z-index:5; }
  .cap::before { content:""; position:absolute; left:112px; top:30px; width:6px; height:150px;
                 border-radius:3px; background:linear-gradient(#3ee08c,#1c7f4e); }
  .kicker { font-size:23px; letter-spacing:.22em; color:#4ade80; font-weight:700; margin-bottom:14px; }
  .cap h1 { font-size:55px; line-height:1.1; font-weight:800; letter-spacing:-.3px; }
  .cap p { margin-top:11px; font-size:25px; line-height:1.4; color:#a9c0b4; }
`;

const page = (css, body) => `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<style>${baseCss}${css}</style></head><body>${body}</body></html>`;

/* 整屏截图：cover 裁切 + 顶部压暗 */
const fullHtml = (s) => page(`
  .shotwrap { position:absolute; inset:0 0 240px 0; overflow:hidden; background:#05080a; }
  .shot { width:100%; height:100%; object-fit:cover; object-position:${s.pos};
          transform:scale(${s.zoom}); transform-origin:50% 40%; display:block; }
  .fade { position:absolute; inset:0; background:linear-gradient(to bottom, rgba(5,8,10,.30) 0%, transparent 20%); }
`, `<div class="stage">
  <div class="shotwrap"><img class="shot" src="${s.image}"><div class="fade"></div></div>
  <div class="brand"><i></i>XLC 社区</div>
  <div class="cap"><div class="kicker">${s.kicker}</div><h1>${s.title}</h1><p>${s.sub}</p></div>
</div>`);

/* 弹窗卡片：背景虚化 + 居中卡片（登录框） */
const cardHtml = (s) => page(`
  .bg { position:absolute; inset:0 0 240px 0; overflow:hidden; }
  .bg img { width:100%; height:100%; object-fit:cover; object-position:50% 8%;
            filter:blur(22px) brightness(.38) saturate(.75); transform:scale(1.14); }
  .shade { position:absolute; inset:0 0 240px 0;
           background:radial-gradient(62% 58% at 50% 44%, rgba(4,8,7,.28), rgba(4,8,7,.86) 76%); }
  .card { position:absolute; left:50%; top:420px; transform:translate(-50%,-50%);
          width:${s.cardW || 900}px; aspect-ratio:${s.cardAR || 'auto'};
          border-radius:18px; overflow:hidden;
          box-shadow:0 40px 90px rgba(0,0,0,.75), 0 0 0 1px rgba(120,190,155,.24),
                     0 0 90px rgba(53,208,127,.15); }
  .card img { width:100%; height:100%; object-fit:cover; display:block; }
`, `<div class="stage">
  <div class="bg"><img src="${s.bg}"></div><div class="shade"></div>
  <div class="card"><img src="${s.card}"></div>
  <div class="brand"><i></i>XLC 社区</div>
  <div class="cap"><div class="kicker">${s.kicker}</div><h1>${s.title}</h1><p>${s.sub}</p></div>
</div>`);

/* 内嵌场景：左边启动器侧栏 + 右边社区内容区，模拟「在启动器里打开」 */
const embedHtml = (s) => page(`
  .wrap { position:absolute; inset:0 0 240px 0; overflow:hidden; background:#05080a;
          display:flex; align-items:center; justify-content:center; }
  .frame { position:relative; width:1720px; height:790px; border-radius:16px; overflow:hidden;
           display:flex; box-shadow:0 46px 100px rgba(0,0,0,.78), 0 0 0 1px rgba(120,190,155,.24),
                           0 0 110px rgba(53,208,127,.13); background:#0a0f0d; }
  .rail { width:74px; height:100%; background:#0b100e; border-right:1px solid rgba(120,170,145,.13);
          display:flex; flex-direction:column; align-items:center; padding-top:16px; gap:8px; }
  .rail .app { width:42px; height:42px; border-radius:12px; background:linear-gradient(140deg,#3ee08c,#1c7f4e);
               box-shadow:0 0 18px rgba(53,208,127,.45); margin-bottom:14px;
               display:flex; align-items:center; justify-content:center; }
  .rail .app svg { width:22px; height:22px; }
  .rail .ico { width:42px; height:42px; border-radius:11px; display:flex; align-items:center; justify-content:center;
               color:#5c6f66; }
  .rail .ico.on { background:rgba(53,208,127,.14); color:#4ade80; box-shadow:inset 0 0 0 1px rgba(53,208,127,.3); }
  .rail .ico svg { width:20px; height:20px; }
  .body { flex:1; height:100%; overflow:hidden; background:#05080a; position:relative; }
  .body img { width:100%; height:100%; object-fit:cover; object-position:0% 0%; display:block; }
  .tagline { position:absolute; right:26px; top:22px; z-index:3; font-size:20px; letter-spacing:.06em;
             padding:10px 20px; border-radius:999px; background:rgba(6,12,10,.88);
             border:1px solid rgba(53,208,127,.34); color:#7ee8ac; }
`, `<div class="stage">
  <div class="wrap">
    <div class="frame">
      <div class="rail">
        <div class="app"><svg viewBox="0 0 24 24" fill="none"><path d="M12 3l7 4v10l-7 4-7-4V7l7-4z" stroke="#04301c" stroke-width="1.8" stroke-linejoin="round"/></svg></div>
        <div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/></svg></div>
        <div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 19h16"/></svg></div>
        <div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M9 20V9"/></svg></div>
        <div class="ico on"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M20 12a8 8 0 1 1-3.2-6.4"/><path d="M8 11h8v8H8z"/></svg></div>
        <div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3l2.6 5.6L21 9.7l-4.6 4.4 1.1 6.2L12 17.5 6.5 20.3l1.1-6.2L3 9.7l6.4-1.1z"/></svg></div>
        <div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="8" r="3.4"/><path d="M5 20c1.5-3.6 4-5.4 7-5.4S17.5 16.4 19 20"/></svg></div>
        <div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5m7 7L18 18M18 6l-2.5 2.5m-7 7L6 18"/></svg></div>
        <div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 10h4M7 14h7"/></svg></div>
      </div>
      <div class="body"><img src="${s.image}"><div class="tagline">启动器内嵌 · 不弹新窗口</div></div>
    </div>
  </div>
  <div class="brand"><i></i>XLC 社区</div>
  <div class="cap"><div class="kicker">${s.kicker}</div><h1>${s.title}</h1><p>${s.sub}</p></div>
</div>`);

/* 痛点场景：三条现状 */
const statementHtml = (s) => page(`
  .stage { display:flex; flex-direction:column; justify-content:center; padding:0 170px;
           background:radial-gradient(58% 52% at 22% 46%, rgba(224,138,60,.13), transparent 70%),
                      radial-gradient(80% 80% at 100% 110%, rgba(31,138,85,.10), transparent 70%), #070b0a; }
  .kicker { font-size:24px; letter-spacing:.3em; color:#e0a83c; font-weight:700; margin-bottom:22px; }
  h1 { font-size:82px; font-weight:800; line-height:1.14; letter-spacing:-.5px; }
  .sub { margin-top:26px; font-size:29px; color:#a9c0b4; line-height:1.5; max-width:1350px; }
  .pts { margin-top:52px; display:flex; gap:22px; }
  .pt { flex:1; padding:26px 28px; border-radius:16px; background:rgba(255,255,255,.035);
        border:1px solid rgba(224,168,61,.20); font-size:24px; color:#c9d6cf; display:flex; gap:13px; align-items:flex-start; }
  .pt b { color:#e8b95e; font-size:26px; line-height:1.2; }
  .mark { position:absolute; left:0; top:0; width:100%; height:8px;
          background:linear-gradient(90deg,transparent,#e0a83c,transparent); opacity:.75; }
`, `<div class="stage">
  <div class="kicker">${s.kicker}</div>
  <h1>${s.title}</h1>
  <div class="sub">${s.sub}</div>
  <div class="pts">${s.points.map(p => `<div class="pt"><b>×</b><span>${p}</span></div>`).join('')}</div>
  <div class="mark"></div>
</div>`);

/* 详情场景：截图偏右，左侧留白放大标题 */
const detailHtml = (s) => page(`
  .shotwrap { position:absolute; inset:0; overflow:hidden; background:#05080a; }
  .shot { position:absolute; right:0; top:0; height:100%; width:74%; object-fit:cover; object-position:0% 0%;
          border-left:1px solid rgba(53,208,127,.18); display:block; }
  .glow { position:absolute; inset:0;
          background:linear-gradient(90deg,#070b0a 0%,#070b0a 26%,rgba(7,11,10,.86) 42%,rgba(7,11,10,.18) 72%,transparent 100%); }
  .side { position:absolute; left:118px; top:0; bottom:0; width:660px; display:flex; flex-direction:column; justify-content:center; }
  .side .kicker { font-size:23px; letter-spacing:.24em; color:#4ade80; font-weight:700; margin-bottom:20px; }
  .side h1 { font-size:64px; line-height:1.16; font-weight:800; letter-spacing:-.5px; }
  .side p { margin-top:24px; font-size:27px; line-height:1.55; color:#a9c0b4; }
  .arrow { margin-top:36px; display:inline-flex; align-items:center; gap:14px; font-size:23px; color:#7ee8ac;
           padding:12px 22px; border-radius:12px; background:rgba(53,208,127,.09); border:1px solid rgba(53,208,127,.28); }
`, `<div class="stage">
  <div class="shotwrap"><img class="shot" src="${s.image}"></div>
  <div class="glow"></div>
  <div class="side">
    <div class="kicker">${s.kicker}</div>
    <h1>${s.title}</h1>
    <p>${s.sub}</p>
    <div class="arrow">▸ 自动同步成 GitHub Issue · 修复进度可追踪</div>
  </div>
  <div class="brand"><i></i>XLC 社区</div>
</div>`);

/* 开场 */
const titleHtml = (s) => page(`
  .stage { display:flex; flex-direction:column; align-items:center; justify-content:center;
           background:radial-gradient(60% 50% at 50% 42%, rgba(53,208,127,.24), transparent 70%),
                      radial-gradient(90% 90% at 50% 112%, rgba(31,138,85,.17), transparent 70%), #060a09; }
  .logo { width:142px; height:142px; border-radius:38px; margin-bottom:40px;
          background:linear-gradient(140deg,#3ee08c,#1c7f4e);
          box-shadow:0 26px 76px rgba(53,208,127,.38), inset 0 2px 0 rgba(255,255,255,.35);
          display:flex; align-items:center; justify-content:center; }
  .logo svg { width:70px; height:70px; }
  h1 { font-size:118px; font-weight:800; letter-spacing:2px; }
  .kick { font-size:24px; letter-spacing:.34em; color:#4ade80; margin-bottom:26px; font-weight:600; }
  .sub { margin-top:26px; font-size:34px; color:#a9c0b4; letter-spacing:.08em; }
  .tag { margin-top:44px; font-size:22px; color:#7fe0a4; letter-spacing:.16em; font-weight:600;
         border:1px solid rgba(53,208,127,.42); border-radius:999px; padding:12px 30px;
         background:rgba(53,208,127,.08); }
  .date { position:absolute; right:96px; top:82px; font-family:Consolas,"Cascadia Mono",monospace;
          font-size:30px; color:rgba(53,208,127,.5); letter-spacing:.12em; }
  .line { position:absolute; bottom:0; left:0; height:6px; width:100%;
          background:linear-gradient(90deg,transparent,#35d07f,transparent); opacity:.7; }
`, `<div class="stage">
  <div class="date">${s.date}</div>
  <div class="kick">${s.kicker}</div>
  <div class="logo"><svg viewBox="0 0 24 24" fill="none"><path d="M12 3l7 4v10l-7 4-7-4V7l7-4z" stroke="#04301c" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 8v8M8.6 10v4M15.4 10v4" stroke="#04301c" stroke-width="1.8" stroke-linecap="round"/></svg></div>
  <h1>${s.title}</h1>
  <div class="sub">${s.sub}</div>
  <div class="tag">${s.tag}</div>
  <div class="line"></div>
</div>`);

/* 结尾 */
const outroHtml = (s) => page(`
  .stage { display:flex; flex-direction:column; align-items:center; justify-content:center;
           background:radial-gradient(55% 45% at 50% 34%, rgba(53,208,127,.21), transparent 72%), #060a09; }
  h1 { font-size:100px; font-weight:800; letter-spacing:1px; }
  .sub { margin-top:24px; font-size:38px; color:#4ade80; font-weight:700; letter-spacing:.06em; }
  .url { margin-top:46px; font-family:Consolas,"Cascadia Mono",monospace; font-size:28px;
         color:#4ade80; padding:18px 34px; border-radius:16px;
         border:1px solid rgba(53,208,127,.35); background:rgba(53,208,127,.07); }
  .tip { margin-top:26px; font-size:23px; color:#8ba396; letter-spacing:.04em; }
  .bar { position:absolute; bottom:0; left:0; height:6px; width:100%;
         background:linear-gradient(90deg,transparent,#35d07f,transparent); opacity:.7; }
`, `<div class="stage">
  <h1>${s.title}</h1>
  <div class="sub">${s.sub}</div>
  <div class="url">${s.url}</div>
  <div class="tip">${s.tip}</div>
  <div class="bar"></div>
</div>`);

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
        : s.kind === 'card' ? cardHtml(s)
          : s.kind === 'embed' ? embedHtml(s)
            : s.kind === 'statement' ? statementHtml(s)
              : s.kind === 'detail' ? detailHtml(s) : fullHtml(s);
    const f = path.join(SRC, 'cm-frame-' + (i + 1) + '.html');
    fs.writeFileSync(f, html, 'utf8');
    await win.loadFile(f);
    await sleep(420);
    const img = await win.webContents.capturePage();
    const out = path.join(OUT, 'liveframe-' + String(i + 1).padStart(2, '0') + '.png');
    fs.writeFileSync(out, img.toPNG());
    manifest.push({ file: out, dur: s.dur, id: s.id });
    console.log('FRAME', s.id, img.getSize().width + 'x' + img.getSize().height, s.dur + 's');
  }
  fs.writeFileSync(path.join(OUT, 'cm-promo-live-manifest.json'), JSON.stringify(manifest, null, 2));
  console.log('DONE frames=' + manifest.length + ' total=' + manifest.reduce((a, m) => a + m.dur, 0).toFixed(1) + 's');
  app.quit();
});
