/* 宣传片画面框：UI 截图 + 中文文案 → 1920×1080 成片帧（Chromium 渲染，中文字体清晰）
 * 运行：node qa/run-shot.js qa/make-promo-frames.js → qa/out/frame-*.png + promo-manifest.json
 * 版式：上方 840px 画面区（截图 cover 裁切 / 弹窗卡片），下方 240px 深色文案栏。 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const OUT = path.join(__dirname, 'out');
const SRC = path.join(OUT, 'promo-src');
const S = (n) => path.join(OUT, n + '.png').replace(/\\/g, '/');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('force-device-scale-factor', '1');

const scenes = [
  { id: 'title', kind: 'title', dur: 3.2,
    kicker: 'MINECRAFT 启动器', title: 'XLC 启动器',
    sub: '轻量 · 全中文 · 一站式', tag: 'v1.4 预发布 · 免费开源' },

  { id: 'skin', kind: 'card', bg: S('promo-account'), card: S('promo-skin-card'), cardH: 690, dur: 7.4,
    kicker: '1.4 新增 · 皮肤预览', title: '皮肤是立体的，头会跟着你转',
    sub: '贴到带厚度的方块上，拖动转视角 · 鼠标一动，头就朝你转' },

  { id: 'home', kind: 'full', image: S('promo-home'), pos: '50% 0%', zoom: 1.02, dur: 5.4,
    kicker: '开箱即用', title: '装好就能玩，全程中文',
    sub: '版本、Java、内存自动就绪 —— 不用先学一遍配置' },

  { id: 'mods', kind: 'full', image: S('promo-mods'), pos: '50% 14%', zoom: 1.06, dur: 6.2,
    kicker: '资源下载 · MOD', title: '两个源合一，同一个 MOD 只出现一次',
    sub: 'Modrinth + CurseForge 跨源去重 · 中文关键词直接搜' },

  { id: 'modver', kind: 'card', bg: S('promo-mods'), card: S('promo-modver-crop'), dur: 5.8,
    kicker: '独有 · 安装 MOD', title: '装之前先挑版本',
    sub: 'Fabric / NeoForge / Forge 分类筛选，装错版本这种事不再发生' },

  { id: 'modpack', kind: 'full', image: S('promo-modpack'), pos: '50% 0%', zoom: 1.02, dur: 7.0,
    kicker: '1.4 新增 · 整合包导入', title: '导入也有进度，不再停在 100%',
    sub: '读包 → 装加载器 → 还原文件，右下角一条线走完；停止下载也不会串成「导入失败」' },

  { id: 'world', kind: 'full', image: S('promo-world'), pos: '50% 10%', zoom: 1.06, dur: 5.6,
    kicker: '独有 · 世界下载', title: '6472 个现成世界，一键进存档',
    sub: '下载即解压到 saves · 同名自动编号，不会覆盖你的存档' },

  { id: 'saves', kind: 'full', image: S('promo-saves'), pos: '50% 12%', zoom: 1.06, dur: 5.2,
    kicker: '存档管理', title: '存档看得见，丢不了',
    sub: '地图预览 · 自动备份 · 版本隔离一眼分清' },

  { id: 'plugins', kind: 'full', image: S('promo-plugins'), pos: '50% 10%', zoom: 1.06, dur: 5.0,
    kicker: '插件中心', title: '小地图、服务器、手柄、模组翻译',
    sub: '内置插件开箱可用，第三方插件一键装卸' },

  { id: 'outro', kind: 'outro', dur: 5.0,
    title: 'XLC 启动器',
    sub: '免费 · 开源 · 无广告 · 不写注册表',
    url: 'github.com/byzgdneo2/XLC-Launcher' }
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

const fullHtml = (s) => page(`
  .shotwrap { position:absolute; inset:0 0 240px 0; overflow:hidden; background:#05080a; }
  .shot { width:100%; height:100%; object-fit:cover; object-position:${s.pos};
          transform:scale(${s.zoom}); transform-origin:50% 40%; display:block; }
  .fade { position:absolute; inset:0; background:linear-gradient(to bottom, rgba(5,8,10,.35) 0%, transparent 22%); }
`, `<div class="stage">
  <div class="shotwrap"><img class="shot" src="${s.image}"><div class="fade"></div></div>
  <div class="brand"><i></i>XLC 启动器</div>
  <div class="cap"><div class="kicker">${s.kicker}</div><h1>${s.title}</h1><p>${s.sub}</p></div>
</div>`);

const cardHtml = (s) => page(`
  .bg { position:absolute; inset:0 0 240px 0; overflow:hidden; }
  .bg img { width:100%; height:100%; object-fit:cover; object-position:50% 10%;
            filter:blur(26px) brightness(.42) saturate(.8); transform:scale(1.12); }
  .shade { position:absolute; inset:0 0 240px 0;
           background:radial-gradient(65% 60% at 50% 46%, rgba(4,8,7,.35), rgba(4,8,7,.86) 78%); }
  .card { position:absolute; left:50%; top:${s.cardH ? 74 : 36}px; transform:translateX(-50%);
          height:${s.cardH || 756}px; border-radius:18px; overflow:hidden;
          box-shadow:0 40px 90px rgba(0,0,0,.72), 0 0 0 1px rgba(120,190,155,.22),
                     0 0 90px rgba(53,208,127,.14); }
  .card img { height:100%; display:block; }
`, `<div class="stage">
  <div class="bg"><img src="${s.bg}"></div><div class="shade"></div>
  <div class="card"><img src="${s.card}"></div>
  <div class="brand"><i></i>XLC 启动器</div>
  <div class="cap"><div class="kicker">${s.kicker}</div><h1>${s.title}</h1><p>${s.sub}</p></div>
</div>`);

const titleHtml = (s) => page(`
  .stage { display:flex; flex-direction:column; align-items:center; justify-content:center;
           background:radial-gradient(60% 50% at 50% 42%, rgba(53,208,127,.22), transparent 70%),
                      radial-gradient(90% 90% at 50% 110%, rgba(31,138,85,.16), transparent 70%), #060a09; }
  .logo { width:132px; height:132px; border-radius:36px; margin-bottom:44px;
          background:linear-gradient(140deg,#3ee08c,#1c7f4e);
          box-shadow:0 24px 70px rgba(53,208,127,.35), inset 0 2px 0 rgba(255,255,255,.35);
          display:flex; align-items:center; justify-content:center; }
  .logo svg { width:66px; height:66px; }
  h1 { font-size:112px; font-weight:800; letter-spacing:2px; }
  .kick { font-size:24px; letter-spacing:.34em; color:#4ade80; margin-bottom:26px; font-weight:600; }
  .sub { margin-top:26px; font-size:34px; color:#a9c0b4; letter-spacing:.08em; }
  .tag { margin-top:40px; font-size:20px; color:#7f968a; letter-spacing:.2em;
         border:1px solid rgba(120,160,140,.28); border-radius:999px; padding:10px 22px; }
  .line { position:absolute; bottom:0; left:0; height:6px; width:100%;
          background:linear-gradient(90deg,transparent,#35d07f,transparent); opacity:.7; }
`, `<div class="stage">
  <div class="kick">${s.kicker}</div>
  <div class="logo"><svg viewBox="0 0 24 24" fill="none"><path d="M12 3l7 4v10l-7 4-7-4V7l7-4z" stroke="#04301c" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 8v8M8.6 10v4M15.4 10v4" stroke="#04301c" stroke-width="1.8" stroke-linecap="round"/></svg></div>
  <h1>${s.title}</h1>
  <div class="sub">${s.sub}</div>
  <div class="tag">${s.tag}</div>
  <div class="line"></div>
</div>`);

const outroHtml = (s) => page(`
  .stage { display:flex; flex-direction:column; align-items:center; justify-content:center;
           background:radial-gradient(55% 45% at 50% 34%, rgba(53,208,127,.20), transparent 72%), #060a09; }
  h1 { font-size:96px; font-weight:800; letter-spacing:1px; }
  .sub { margin-top:26px; font-size:32px; color:#b3c9bd; letter-spacing:.06em; }
  .url { margin-top:52px; font-family:Consolas,"Cascadia Mono",monospace; font-size:30px;
         color:#4ade80; padding:20px 38px; border-radius:16px;
         border:1px solid rgba(53,208,127,.35); background:rgba(53,208,127,.07); }
  .bar { position:absolute; bottom:0; left:0; height:6px; width:100%;
         background:linear-gradient(90deg,transparent,#35d07f,transparent); opacity:.7; }
`, `<div class="stage">
  <h1>${s.title}</h1>
  <div class="sub">${s.sub}</div>
  <div class="url">${s.url}</div>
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
        : s.kind === 'card' ? cardHtml(s) : fullHtml(s);
    const f = path.join(SRC, 'frame-' + (i + 1) + '.html');
    fs.writeFileSync(f, html, 'utf8');
    await win.loadFile(f);
    await sleep(340);
    const img = await win.webContents.capturePage();
    const out = path.join(OUT, 'frame-' + String(i + 1).padStart(2, '0') + '.png');
    fs.writeFileSync(out, img.toPNG());
    manifest.push({ file: out, dur: s.dur, id: s.id });
    console.log('FRAME', s.id, img.getSize().width + 'x' + img.getSize().height, s.dur + 's');
  }
  fs.writeFileSync(path.join(OUT, 'promo-manifest.json'), JSON.stringify(manifest, null, 2));
  console.log('DONE frames=' + manifest.length + ' total=' + manifest.reduce((a, m) => a + m.dur, 0).toFixed(1) + 's');
  app.quit();
});
