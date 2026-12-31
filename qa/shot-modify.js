/* 「修改」页截图（供人工查验视觉效果）
 * 运行：electron qa/shot-modify.js   → qa/out/modify-*.png
 * 说明：不启动真实主进程、不联网 —— 用最小 IPC stub 摆出 Fabric 实例的正常态与挂起对比视图。 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

const stub = {
  'config:get': () => ({ username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\.minecraft' }),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, versions: [{ id: 'QA-Fab' }, { id: 'QA-Van' }], broken: [] }),
  'version:info': (e, p) => (p && p.id === 'QA-Fab')
    ? { ok: true, id: 'QA-Fab', mcVer: '1.21.11', loader: 'Fabric', loaderVer: '0.16.9' }
    : { ok: true, id: (p && p.id) || '', mcVer: '1.20.4', loader: 'Vanilla', loaderVer: '' },
  'mods:list': (e, p) => (p && p.instance === 'QA-Fab')
    ? { ok: true, mods: [{ name: 'fabric-api-0.116.0+1.21.11.jar', size: 1936312, enabled: true }] }
    : { ok: true, mods: [] },
  'manifest:get': () => ({ ok: true, versions: [{ id: '1.21.11', type: 'release' }, { id: '1.20.4', type: 'release' }] }),
  'java:detect': () => ({ ok: true, javas: [], major: 17 }),
  'friends:get': () => ({ ok: true, code: '', friends: [] }),
  'friends:presence': () => ({ ok: true, online: [] }),
  'friends:signal-poll': () => ({ ok: true, items: [] }),
  'mp:status': () => ({ ok: true, installed: false }),
  'plugin:list': () => ({ ok: true, plugins: { seedmap: true, server: true, gamepad: true, translator: true }, third: [] })
};
for (const ch of Object.keys(stub)) ipcMain.handle(ch, (e, p) => stub[ch](e, p));

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const GOTO_FAB = "gotoPage('gsettings');" +
  "const dv = $('#gsDefaultVer');" +
  "dv.innerHTML = '<option value=\"QA-Fab\">QA-Fab</option><option value=\"QA-Van\">QA-Van</option>';" +
  "dv.value = 'QA-Fab'; dv.dispatchEvent(new Event('change'));" +
  "await new Promise(r=>setTimeout(r,400));" +
  "document.querySelector('#gsTabs .tab[data-gs=modify]').click();" +
  "await new Promise(r=>setTimeout(r,900)); 'ok'";

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: true, width: 1280, height: 860,
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1500);
  /* 探测桩（渲染层顶层函数可直接换）：Fabric 已装版本的探测立刻回，免得行上挂着「检测中」 */
  await win.webContents.executeJavaScript(
    'probeOneLoader = () => Promise.resolve({ ok: true, why: "", loaderVer: "0.16.9", builds: 42, at: Date.now() });' +
    'fetchLoaderBuilds = () => Promise.resolve({ ok: true, kind: "Fabric", mcVer: "1.21.11", latest: "0.16.9", recommended: "", list: [{ v: "0.16.9", tag: "最新" }] }); true');

  const shots = [
    ['modify-normal', GOTO_FAB, 1200],
    /* 点 Fabric 的 ✕：行进对比视图「0.16.9 » 移除」+ Fabric API 联动挂起（PCL 同款） */
    ['modify-pending', GOTO_FAB +
      "; const rows = [...document.querySelectorAll('#gsModRows .mrow')];" +
      "const fabRow = rows.find(l => l.querySelector('.mrow-name').textContent === 'Fabric');" +
      "const dbg0 = 'fabRow=' + !!fabRow + ' xbtn=' + !!(fabRow && fabRow.querySelector('.mrow-btn[data-x]'));" +
      "if (fabRow && fabRow.querySelector('.mrow-btn[data-x]')) fabRow.querySelector('.mrow-btn[data-x]').click();" +
      "await new Promise(r=>setTimeout(r,600));" +
      "'dbg ' + dbg0 + ' · pending=' + JSON.stringify(gsModPending) + ' · row0=' + document.querySelector('#gsModRows').innerHTML.slice(0, 140)", 1200]
  ];
  for (const [name, js, wait] of shots) {
    try {
      const ret = await win.webContents.executeJavaScript('(async () => { ' + js + ' })()', true);
      if (ret && ret !== 'ok') console.log('RET', name, ':', ret);
    } catch (e) { console.log('JS-ERR', name, ':', String(e && e.message || e).slice(0, 300)); }
    await sleep(wait);
    let img = await win.webContents.capturePage();
    for (let i = 0; i < 4 && img.isEmpty(); i++) {
      await sleep(700);
      img = await win.webContents.capturePage();
    }
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f, img.isEmpty() ? '(EMPTY!)' : '');
  }
  app.exit(0);
});
