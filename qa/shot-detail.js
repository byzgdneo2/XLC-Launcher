/* 「资源详情」弹窗截图 —— 供人工查验描述区排版（不进回归清单）
 * 运行：node qa/run-shot.js qa/shot-detail.js → qa/out/detail-md.png
 * 为什么单独一张：Modrinth 的作者常把 <img> 拆成多行（<img / width=… / src=… / />），
 * mdToHtml 只认第一行时，弹窗里就变成满屏 width=/src= 源码（用户截图反馈过）。
 * 这里用真实项目的 body（qa/out/_proj.json，缺失时退化成内置样例）走真实 mdToHtml 渲染。 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'src', 'md-core.js'));
const OUT = path.join(__dirname, 'out');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');

const SAMPLE = [
  '<div>',
  '    <img',
  '    width="100%"',
  '    src="https://cdn.modrinth.com/data/cached_images/cca5699bd7a66a33c1411fbdbae0ad410892b98a.png"',
  '    alt="features"',
  '  />',
  '</div>',
  '',
  '<div align="center">',
  '    <img',
  '    width="80%"',
  '    src="https://cdn.modrinth.com/data/cached_images/ae8be89237799453492b8fdf28727ac3dd0c234c.png"',
  '    alt="features"',
  '  />',
  '</div>',
  '',
  '<br>',
  '<div align="center">',
  'We made this addon with lots of care for you, bringing a theme inspired by the new Minecraft update. <br>',
  '<strong>Available on Fabric (1.20.1, 1.21.1, 26.1 to 26.1.2, 26.2, 26.3), Forge (1.20.1, 26.3) and NeoForge (1.21.1, 26.3).</strong><br>',
  'We plan to add more features in the future, join our Discord and share your ideas!',
  '</div>'
].join('\n');

let body = SAMPLE;
try {
  body = JSON.parse(fs.readFileSync(path.join(OUT, '_proj.json'), 'utf8')).body || SAMPLE;
} catch (_) {}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const stubs = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\.minecraft',
    defaultVersion: '1.21.8-Fabric', seenVersion: '',
    plugins: { seedmap: true, server: true, gamepad: true, translator: true, savebackup: true, modalign: true }
  }),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, versions: [{ id: '1.21.8-Fabric', loader: 'Fabric' }], broken: [] }),
  'version:info': () => ({ ok: true, id: '1.21.8-Fabric', mcVer: '1.21.8', loader: 'Fabric' }),
  'manifest:get': () => ({ ok: true, versions: [] }),
  'java:detect': () => ({ ok: true, javas: [], major: 21 }),
  'modrinth:detail': () => ({
    ok: true,
    title: 'Punchy! x Tiny Takeover',
    descHtml: M.mdToHtml(body),
    tags: ['冒险', '游戏机制', '小游戏'],
    pageUrl: 'https://modrinth.com/mod/tiny-takeover-x-punchy',
    sourceUrl: '',
    downloadUrl: '',
    downloads: 290700,
    files: [],
    gallery: [],
    icon: ''
  }),
  'modrinth:translate': () => ({ ok: false, error: 'stub' }),
  'modrinth:cf-desc': () => ({ ok: false, error: 'stub' }),
  'clipboard:write': () => ({ ok: true }),
  'shell:open-external': () => ({ ok: true })
};
for (const ch of Object.keys(stubs)) ipcMain.handle(ch, (e, p) => stubs[ch](e, p));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: false, width: 1280, height: 980, webPreferences: {
      preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: true
    }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1600);
  const code = "(async () => {" +
    "for (let i=0;i<60;i++){const m=document.getElementById('bootMask');if(!m||m.classList.contains('hide'))break;await new Promise(r=>setTimeout(r,150));}" +
    "openResDetail({ id: 'tiny-takeover-x-punchy', title: 'Punchy! x Tiny Takeover', downloads: 290700, author: 'PunchyDevGuy' }, 'modrinth', null, 'MOD', 'mod');" +
    "await new Promise(r=>setTimeout(r,1200));" +
    "const md = document.querySelector('.md-html');" +
    "const mr = md ? md.getBoundingClientRect() : {right:0};" +
    "const over = md ? Array.from(md.querySelectorAll('*')).filter(e=>e.getBoundingClientRect().right > mr.right + 1).slice(0,4).map(e=>e.tagName+'|'+(e.className||'')+'|'+Math.round(e.getBoundingClientRect().width)+'|'+String(e.getAttribute('style')||'').slice(0,40)) : [];" +
    "return 'imgs=' + (md ? md.querySelectorAll('img').length : -1) + ' raw=' + (/<p>\\s*(width|src|alt)=/.test(md ? md.innerHTML : '')) + ' scroll=' + (md ? md.scrollWidth + '/' + md.clientWidth : '') + ' over=' + JSON.stringify(over);" +
  "})()";
  const probe = await win.webContents.executeJavaScript(code, true).catch(e => 'JS-ERR ' + e.message);
  await sleep(800);
  const img = await win.webContents.capturePage();
  const f = path.join(OUT, 'detail-md.png');
  fs.writeFileSync(f, img.toPNG());
  console.log('SAVED', f, img.isEmpty() ? '(EMPTY!)' : '', '| probe =', probe);
  win.destroy();
  app.quit();
});
