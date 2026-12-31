/* 皮肤三件套视觉验收截图：账户弹窗动作预览（6 姿势）+ 皮肤库网格 + 下载页「皮肤」分类
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS ./node_modules/.bin/electron qa/shot-skin-rig.js
 *       → qa/out/skin-rig-*.png · qa/out/skin-lib-grid.png · qa/out/dl-skin-tab.png
 * 说明：不启动真实主进程，用最小 IPC stub（skinlib:* / skin:lookup 全部打桩，
 *       皮肤贴图用内置 assets/skin-steve.png，不碰用户游戏目录 / 不打 Mojang）。 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

/* ---- 兜底皮肤：真贴图读不到时造一张洋红，保证画布上永远有东西可看 ---- */
let CRC_T = null;
function crc32(buf) {
  if (!CRC_T) { CRC_T = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (const b of buf) c = CRC_T[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function makePng(w, h, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const row = Buffer.alloc(1 + w * 4);
  for (let x = 0; x < w; x++) { row[1 + x * 4] = rgba[0]; row[2 + x * 4] = rgba[1]; row[3 + x * 4] = rgba[2]; row[4 + x * 4] = rgba[3]; }
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
/* 优先用内置标准史蒂夫贴图（与生产默认皮肤同一张，动作骨架看得最真） */
let STEVE;
try {
  STEVE = 'data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'assets', 'skin-steve.png')).toString('base64');
} catch (_) {
  STEVE = 'data:image/png;base64,' + makePng(64, 64, [255, 0, 255, 255]).toString('base64');
}
const ACCS = [
  { name: 'Steve', type: 'offline', uuid: '00000000000000000000000000000001', model: 'classic', skin: 'skin_steve.png', skinUrl: STEVE },
  { name: '玩家001', type: 'offline', uuid: '00000000000000000000000000000002', model: 'slim', skin: null, skinUrl: null },
  { name: 'MojangMan', type: 'ms', uuid: '069a79f444e94726a5befca90e38aaf5', ownership: 'owned', gamertag: 'MojangMan', skin: null, skinUrl: null }
];

/* ---- 最小 IPC stub（形状照真实 handler） ---- */
const stub = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\PCL\\.minecraft',
    defaultVersion: '1.21.8-Fabric 0.19.5', dataDir: 'D:\\LMC启动器\\XLC数据',
    dlThreads: 8, speedLimit: 0,
    winTitle: '', winSize: { w: 0, h: 0, max: false }, forceIsolate: 'auto',
    procPriority: 'normal', launcherVisibility: 'keep', gpuPref: false,
    jvmArgs: '-XX:+UseG1GC', gameArgs: '', preLaunchCmd: '', chinese: true,
    activeAccount: 'Steve', versionSettings: {}
  }),
  'config:set': () => ({ ok: true }),
  'config:save': () => ({ ok: true }),
  'personalize:get-bg': () => ({ ok: false }),
  'personalize:get-accent': () => ({ ok: true, accent: '#10b981' }),
  'dir:scan': () => ({ ok: true, broken: [], versions: [{ id: '1.21.11', loader: 'Vanilla', type: 'release', mcVersion: '1.21.11' }] }),
  'java:detect': () => ({ ok: true, javas: [{ path: 'E:\\jdk21\\bin\\javaw.exe', major: 21 }], major: 21 }),
  'java:list': () => ({ ok: true, javas: [{ path: 'E:\\jdk21\\bin\\javaw.exe', major: 21 }] }),
  'manifest:get': () => ({
    ok: true, via: 'stub',
    manifest: { latest: { release: '1.21.11', snapshot: '26.4-snapshot-2' },
      versions: [{ id: '1.21.11', type: 'release', releaseTime: '2026-09-30T12:00:00+00:00' }] }
  }),
  'mods:list': () => ({ ok: true, instance: '', mods: [] }),
  'sys:meminfo': () => ({ ok: true, totalGB: 16, availGB: 9, mods: 0, optifine: false, recommendGB: 4 }),
  'friends:get': () => ({ ok: true, code: 'ABCD-EFGH-JKLM', friends: [] }),
  'friends:presence': () => ({ ok: true, online: [] }),
  'friends:signal-poll': () => ({ ok: true, items: [] }),
  'mp:status': () => ({ ok: true, installed: false }),
  'plugin:list': () => ({ ok: true, plugins: { seedmap: true, server: true, gamepad: true }, third: [] }),
  'saves:list': () => ({ ok: true, saves: [] }),
  'server:cores': () => ({ ok: true, cores: [] }),
  'server:versions': () => ({ ok: true, core: 'paper', versions: [] }),
  'server:list': () => ({ ok: true, lan: [], servers: [] }),
  'server:javas': () => ({ ok: true, javas: [] }),
  'update:check': () => ({ ok: true, hasUpdate: false, current: '1.2', latest: '1.2' }),
  'update:changelog': () => ({ ok: true, current: '1.2', entry: null, list: [], unseen: false }),
  'version:info': () => ({ ok: false, error: 'stub' }),
  'account:list': () => ({ ok: true, active: 'Steve', accounts: ACCS }),
  'account:skin': () => ({ ok: true }),
  'account:skin-remove': () => ({ ok: true }),
  'account:model': () => ({ ok: true }),
  'account:rename': () => ({ ok: true }),
  'account:ms-app-info': () => ({
    ok: true, builtin: false, custom: false, ready: true, aadReady: false,
    defaultFlow: 'live', officialClientId: '00000000402b5328'
  }),
  /* ---- 皮肤库 stub：两条目（一条「使用中」）+ 空操作写通道 ---- */
  'skinlib:list': () => ({
    ok: true,
    items: [
      { file: 'skin_lib_notch.png', name: 'Notch', model: 'classic', dataUrl: STEVE, inUse: [] },
      { file: 'skin_lib_alex.png', name: 'Alex（这条名字故意很长用来测省略号）', model: 'slim', dataUrl: STEVE, inUse: ['Steve'] },
      { file: 'skin_lib_jeb.png', name: 'jeb_', model: 'classic', dataUrl: STEVE, inUse: [] }
    ]
  }),
  'skinlib:import': () => ({ ok: true, added: 0 }),
  'skinlib:import-url': () => ({ ok: true }),
  'skinlib:add-png': () => ({ ok: true, file: 'skin_lib_new.png' }),
  'skinlib:rename': () => ({ ok: true }),
  'skinlib:remove': () => ({ ok: true }),
  'skinlib:apply': () => ({ ok: true }),
  'skin:lookup': () => ({ ok: true, name: 'Notch', uuid: '069a79f444e94726a5befca90e38aaf5', model: 'classic', capeUrl: null, png: STEVE, size: 1024 * 5 }),
  /* ---- 皮肤站 stub：假列表 + 真贴图（离线账户也能用的那条路） ---- */
  'skin:station-list': () => ({
    ok: true, source: 'littleskin', page: 1, hasNext: true,
    items: [
      { tid: 926519, name: '史蒂夫·经典', author: '初音未来', model: 'classic', likes: 1123, hd: false, url: 'https://littleskin.cn/raw/926519' },
      { tid: 56978, name: 'dream', author: 'dreamfan', model: 'classic', likes: 26557, hd: false, url: 'https://littleskin.cn/raw/56978' },
      { tid: 179, name: 'NiceG_XiGua', author: '西瓜', model: 'classic', likes: 26208, hd: false, url: 'https://littleskin.cn/raw/179' },
      { tid: 16502, name: '蕾姆233', author: 'ReZero', model: 'slim', likes: 24906, hd: false, url: 'https://littleskin.cn/raw/16502' },
      { tid: 90001, name: '这个皮肤名字故意写得很长用来测省略号', author: '某位作者', model: 'slim', likes: 88, hd: true, url: 'https://littleskin.cn/raw/90001' },
      { tid: 90002, name: '蓝发少女', author: '画师A', model: 'slim', likes: 42, hd: false, url: 'https://littleskin.cn/raw/90002' },
      { tid: 90003, name: '红袍法师', author: '画师B', model: 'classic', likes: 31, hd: false, url: 'https://littleskin.cn/raw/90003' },
      { tid: 90004, name: '机械战士', author: '画师C', model: 'classic', likes: 27, hd: false, url: 'https://littleskin.cn/raw/90004' },
      { tid: 90005, name: '像素小猫', author: '画师D', model: 'slim', likes: 19, hd: false, url: 'https://littleskin.cn/raw/90005' },
      { tid: 90006, name: '黑金骑士', author: '画师E', model: 'classic', likes: 15, hd: false, url: 'https://littleskin.cn/raw/90006' },
      { tid: 90007, name: '绿野游侠', author: '画师F', model: 'classic', likes: 12, hd: false, url: 'https://littleskin.cn/raw/90007' },
      { tid: 90008, name: '粉发偶像', author: '画师G', model: 'slim', likes: 9, hd: false, url: 'https://littleskin.cn/raw/90008' }
    ]
  }),
  'skin:grab': () => ({ ok: true, png: STEVE, size: 900, dim: { w: 64, h: 64 } }),
  'skinlib:pick-file': () => ({ ok: true, png: STEVE, size: 900, dim: { w: 64, h: 64 }, name: 'my-skin' }),
  'cache:clear': () => ({ ok: true, freed: 0 }),
  'config:export': () => ({ ok: true, path: 'D:\\桌面\\XLC设置.json' }),
  'config:import': () => ({ ok: true }),
  'ui:confirm': () => ({ ok: true }),
  'open:path': () => ({ ok: true }),
  'licenses:get': () => ({
    ok: true, name: 'Xero Lite Craft Launcher', version: '1.2',
    license: fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'),
    thirdParty: fs.readFileSync(path.join(ROOT, 'THIRD-PARTY.md'), 'utf8')
  })
};
for (const ch of Object.keys(stub)) ipcMain.handle(ch, (_e, p) => stub[ch](p));

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function shot(win, name, wait) {
  await sleep(wait || 900);
  const img = await win.webContents.capturePage();
  const f = path.join(OUT, name + '.png');
  fs.writeFileSync(f, img.toPNG());
  console.log('SAVED', f, fs.statSync(f).size);
}

/* 只拍皮肤画布本身（放大看手脚摆位 / 手持方块 / 盔甲贴片） */
async function shotRect(win, name, rect) {
  const img = await win.webContents.capturePage(rect);
  const f = path.join(OUT, name + '.png');
  fs.writeFileSync(f, img.toPNG());
  console.log('SAVED', f, fs.statSync(f).size);
}

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: false, width: 1280, height: 900,
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: true }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1600);
  win.webContents.on('console-message', (...args) => {
    const d = (typeof args[1] === 'number') ? { level: args[1], message: args[2] } : (args[0] || {});
    if (d.level >= 2) console.log('[PAGE]', String(d.message || '').slice(0, 300));
  });

  const KILL_MODAL = "if (document.querySelector('#modalMask').style.display !== 'none') { closeModal(); await new Promise(r => setTimeout(r, 300)); }";
  const ACC_PAGE = "gotoPage('account'); await new Promise(r => setTimeout(r, 900));" +
    "document.querySelector('#skinPreview').scrollIntoView({block:'center'});" +
    "await new Promise(r => setTimeout(r, 200));";

  /* --- 账户页：动作预览（3D + 头追鼠标）；皮肤库网格仍在设置弹窗里 --- */
  const openAcc = KILL_MODAL + ACC_PAGE;
  const clickPose = (k) => openAcc +
    "document.querySelector('#skinPoseRow .pose-btn[data-pose=" + k + "]').click();" +
    /* 停掉 rAF 用固定相位重画：否则截到 sin(phase)≈0 的一帧，走路/奔跑看着跟站立一样 */
    "skinRigStop();" +
    "paintSkinRig(document.querySelector('#skinPreview')," +
    "  (S.accounts.find(a => a.name === 'Steve') || {}).skinUrl, '" + k + "', 1.9, 'classic');" +
    "await new Promise(r => setTimeout(r, 300)); 'ok'";
  try { await win.webContents.executeJavaScript('(async () => { ' + openAcc + " 'ok' })()", true); } catch (e) { console.log('JSERR idle', e.message); }
  await shot(win, 'skin-rig-idle', 500);
  /* 头追鼠标：固定 yaw 画一帧，确认转的是头而不是整个人歪过去 */
  try {
    await win.webContents.executeJavaScript('(async () => { ' + openAcc +
      "skinRigStop();" +
      "paintSkinRig(document.querySelector('#skinPreview')," +
      "  (S.accounts.find(a => a.name === 'Steve') || {}).skinUrl, 'idle', 0.6, 'classic', { yaw: 44, pitch: 6 });" +
      "await new Promise(r => setTimeout(r, 200)); 'ok' })()", true);
    const rr = await win.webContents.executeJavaScript(
      "(() => { const b = document.querySelector('#skinPreview').getBoundingClientRect();" +
      " return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) }; })()", true);
    await shotRect(win, 'zoom-look-right', rr);
  } catch (e) { console.log('JSERR look', e.message); }
  try {
    await win.webContents.executeJavaScript('(async () => { ' + openAcc + "openAccountSettings('Steve'); await new Promise(r => setTimeout(r, 800)); 'ok' })()", true);
    const rLib = await win.webContents.executeJavaScript(
      "(() => { const b = document.querySelector('#accSkinLib').getBoundingClientRect();" +
      " return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) }; })()", true);
    await shotRect(win, 'zoom-skinlib', rLib);
    await win.webContents.executeJavaScript("(async () => { closeModal(); await new Promise(r => setTimeout(r, 300)); 'ok' })()", true);
  } catch (e) { console.log('RECTERR lib', e.message); }
  for (const k of ['walk', 'run', 'swim', 'sit', 'idle']) {
    try { await win.webContents.executeJavaScript('(async () => { ' + clickPose(k) + ' })()', true); } catch (e) { console.log('JSERR pose', k, e.message); }
    await shot(win, 'skin-rig-' + k, 400);
    try {
      const r = await win.webContents.executeJavaScript(
        "(() => { const b = document.querySelector('#skinPreview').getBoundingClientRect();" +
        " return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) }; })()", true);
      await shotRect(win, 'zoom-' + k, r);
    } catch (e) { console.log('RECTERR', k, e.message); }
  }

  /* --- Q 弹 / 彩蛋（RC1）：同一姿势下几个压扁档位 + 自转 130° 的一帧 ---
     sq=0 正常、0.5 半压、1 满压、-0.4 回弹过冲，四张拼起来看形变够不够（用户嫌原来几乎看不出来） */
  for (const [nm, sq, yaw] of [['squash', 0.72, null], ['sq0', 0, null], ['sq50', 0.5, null], ['sq100', 1, null],
    ['sq-stretch', -0.4, null], ['egg-spin', 0.16, 130]]) {
    try {
      const r = await win.webContents.executeJavaScript('(async () => { ' + openAcc +
        "skinRigStop();" +
        "const c = document.querySelector('#skinPreview');" +
        "const v = skinViewOf(c); v.yaw = SKIN_VIEW_DEF.yaw" + (yaw === null ? '' : ' + ' + yaw) + ";" +
        "paintSkinRig(c, (S.accounts.find(a => a.name === 'Steve') || {}).skinUrl, 'sit', 1.9, 'classic', null, " + sq + ");" +
        "await new Promise(r => setTimeout(r, 250));" +
        "const dd = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;" +
        "let top = -1, bot = -1, lf = 1e9, rt = -1;" +
        "for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {" +
        "  if (dd[(y * c.width + x) * 4 + 3] > 8) { if (top < 0) top = y; bot = y; if (x < lf) lf = x; if (x > rt) rt = x; } }" +
        "const b = c.getBoundingClientRect();" +
        "return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height)," +
        "  figH: bot - top + 1, figW: rt - lf + 1, figTop: top, figBot: bot, cw: c.width, ch: c.height }; })()", true);
      console.log('SQSHOT ' + nm + ' figH=' + r.figH + ' figW=' + r.figW + ' top=' + r.figTop + ' bot=' + r.figBot + ' canvas=' + r.cw + 'x' + r.ch);
      await shotRect(win, 'zoom-sit-' + nm, r);
    } catch (e) { console.log('RECTERR', nm, e.message); }
  }

  /* --- 真点一下，按时间抓帧：确认动画循环里弹簧真的在动（不是只有静态形变） --- */
  try {
    const r = await win.webContents.executeJavaScript('(async () => { ' + openAcc +
      "const c = document.querySelector('#skinPreview');" +
      "document.querySelector('#skinPoseRow .pose-btn[data-pose=sit]').click();" +
      "await new Promise(r => setTimeout(r, 400));" +
      "const b = c.getBoundingClientRect();" +
      "const mx = b.left + b.width / 2, my = b.top + b.height / 2;" +
      "c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: mx, clientY: my, pointerId: 21 }));" +
      "c.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: mx, clientY: my, pointerId: 21 }));" +
      "return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) }; })()", true);
    const t0 = Date.now();
    for (let i = 0; i < 16; i++) {
      await shotRect(win, 'sqseq-' + String(i).padStart(2, '0'), r);
      const ms = Date.now() - t0;
      const body = await win.webContents.executeJavaScript(
        "(() => { const c = document.querySelector('#skinPreview'); const dd = c.getContext('2d').getImageData(0, c.height - 8, 1, 1).data; return SKIN_SQ.v.toFixed(3); })()", true);
      console.log('SQSEQ t=' + ms + 'ms v=' + body);
      await sleep(35);
    }
  } catch (e) { console.log('JSERR sqseq', e.message); }

  /* --- 逐帧量彩蛋的形变：按屏幕刷新逐帧取人形包围盒高度，看相邻帧跳多少（一顿一顿 = 单帧突变） --- */
  try {
    const res = await win.webContents.executeJavaScript('(async () => { ' + openAcc +
      "const c = document.querySelector('#skinPreview');" +
      "document.querySelector('#skinPoseRow .pose-btn[data-pose=sit]').click();" +
      "await new Promise(r => setTimeout(r, 400));" +
      "skinEggStart(c);" +
      "const hs = [];" +
      "const boxH = () => { const dd = c.getContext('2d').getImageData(0,0,c.width,c.height).data;" +
      "  let top=-1,bot=-1; for(let y=0;y<c.height;y++){ for(let x=0;x<c.width;x++){ if(dd[(y*c.width+x)*4+3]>120){ if(top<0)top=y; bot=y; break; } } }" +
      "  return top<0?0:bot-top+1; };" +
      "await new Promise(done => { let n=0; const tick=()=>{ hs.push(boxH()); if(++n<90) requestAnimationFrame(tick); else done(); }; requestAnimationFrame(tick); });" +
      "skinEggStop();" +
      "return hs; })()", true);
    let mx = 0, at = 0;
    for (let i = 1; i < res.length; i++) { const d = Math.abs(res[i] - res[i - 1]); if (d > mx) { mx = d; at = i; } }
    const peak = Math.max(...res), low = Math.min(...res);
    console.log('EGGSMOOTH frames=' + res.length + ' maxStep=' + mx + 'px@f' + at + ' peakH=' + peak + ' lowH=' + low);
    console.log('EGGSMOOTH seq=' + res.join(' '));
  } catch (e) { console.log('JSERR eggsmooth', e.message); }

  /* --- 彩蛋：转圈 + 每拍一弹（连拍 14 帧，约 1.3 秒 ≈ 3 拍，看弹跳有没有跟单击一样大） --- */
  try {
    const r = await win.webContents.executeJavaScript('(async () => { ' + openAcc +
      "const c = document.querySelector('#skinPreview');" +
      "document.querySelector('#skinPoseRow .pose-btn[data-pose=sit]').click();" +
      "await new Promise(r => setTimeout(r, 400));" +
      "skinEggStart(c);" +
      "await new Promise(r => setTimeout(r, 30));" +
      "const b = c.getBoundingClientRect();" +
      "return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) }; })()", true);
    const t0 = Date.now();
    for (let i = 0; i < 14; i++) {
      await shotRect(win, 'eggseq-' + String(i).padStart(2, '0'), r);
      const ms = Date.now() - t0;
      const st = await win.webContents.executeJavaScript(
        "(() => { const c = document.querySelector('#skinPreview'); const dd = c.getContext('2d').getImageData(0,0,c.width,c.height).data;" +
        "let top=-1,bot=-1,lf=1e9,rt=-1; for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){ if(dd[(y*c.width+x)*4+3]>8){ if(top<0)top=y; bot=y; if(x<lf)lf=x; if(x>rt)rt=x; } }" +
        "return skinEggSquash(SKIN_EGG.ph).toFixed(3) + ' ph=' + SKIN_EGG.ph.toFixed(2) + ' beat=' + SKIN_EGG.beat  + ' yaw=' + Math.round(skinViewOf(c).yaw) + ' box=' + lf + '..' + rt + '/' + top + '..' + bot + ' canvas=' + c.width + 'x' + c.height; })()", true);
      console.log('EGGSEQ t=' + ms + 'ms sq=' + st);
      await sleep(80);
    }
    await win.webContents.executeJavaScript('(async () => { skinEggStop(); return 1; })()', true);
  } catch (e) { console.log('JSERR eggseq', e.message); }

  /* --- 行走循环多相位自检（固定相位重画，看四帧是否连贯、有没有穿模） --- */
  for (let i = 0; i < 4; i++) {
    const ph = (0.35 + i * 1.55).toFixed(2);
    try {
      const r = await win.webContents.executeJavaScript('(async () => { ' + openAcc +
        "skinRigStop();" +
        "paintSkinRig(document.querySelector('#skinPreview')," +
        "  (S.accounts.find(a => a.name === 'Steve') || {}).skinUrl, 'walk', " + ph + ", 'classic');" +
        "await new Promise(r => setTimeout(r, 200));" +
        "const b = document.querySelector('#skinPreview').getBoundingClientRect();" +
        "return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) }; })()", true);
      await shotRect(win, 'walkcyc-' + i, r);
    } catch (e) { console.log('JSERR cyc' + i, e.message); }
  }

  /* --- 下载页「皮肤」分类：皮肤站（默认）→ 本地 → 正版 --- */
  const DL_BASE = KILL_MODAL + "gotoPage('download'); await new Promise(r => setTimeout(r, 600));" +
    "document.querySelector('#dlTabs .tab[data-cat=skin]').click(); await new Promise(r => setTimeout(r, 500));";
  try { await win.webContents.executeJavaScript('(async () => { ' + DL_BASE + " 'ok' })()", true); } catch (e) { console.log('JSERR dlskin', e.message); }
  await shot(win, 'dl-skin-station', 1400);
  try { await win.webContents.executeJavaScript('(async () => { ' + DL_BASE + "skSrcSwitch('local'); await new Promise(r => setTimeout(r, 400)); 'ok' })()", true); } catch (e) { console.log('JSERR dllocal', e.message); }
  await shot(win, 'dl-skin-local', 500);
  try { await win.webContents.executeJavaScript('(async () => { ' + DL_BASE + "skSrcSwitch('mojang'); await new Promise(r => setTimeout(r, 300));" +
    "skLookup('Notch'); await new Promise(r => setTimeout(r, 700)); 'ok' })()", true); } catch (e) { console.log('JSERR dlmojang', e.message); }
  await shot(win, 'dl-skin-tab', 600);

  app.exit(0);
});
