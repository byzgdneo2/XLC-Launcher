/* MOD 管理页「更新」截图（供人工查验视觉效果）
 * 运行：electron qa/shot-modupd.js   → qa/out/modupd-*.png
 * 说明：不联网 —— mods:check-updates 等通道用 e2e-modupd 实测回来的数据摆出「有更新」的状态。 */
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

const UPD = {
  ok: true, checked: 1, unmatched: 0, cfOk: false,
  updates: {
    'fabric-api-0.102.0+1.21.1.jar': {
      src: 'modrinth', title: 'Fabric API', pageUrl: 'https://modrinth.com/mod/fabric-api',
      current: '0.102.0+1.21.1', latest: '0.116.17+1.21.1',
      fileName: 'fabric-api-0.116.17+1.21.1.jar', url: '', size: 2452735, sha1: '', date: '2026-08-02T00:00:00Z'
    }
  }
};
const stub = {
  'config:get': () => ({ username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\.minecraft' }),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, versions: [{ id: 'LiveUpd' }], broken: [] }),
  'version:info': () => ({ ok: true, id: 'LiveUpd', mcVer: '1.21.1', loader: 'Vanilla', loaderVer: '' }),
  'manifest:get': () => ({ ok: true, versions: [{ id: '1.21.1', type: 'release' }] }),
  'java:detect': () => ({ ok: true, javas: [], major: 17 }),
  'friends:get': () => ({ ok: true, code: '', friends: [] }),
  'friends:presence': () => ({ ok: true, online: [] }),
  'friends:signal-poll': () => ({ ok: true, items: [] }),
  'mp:status': () => ({ ok: true, installed: false }),
  'plugin:list': () => ({ ok: true, plugins: { seedmap: true, server: true, gamepad: true, translator: true }, third: [] }),
  'mods:list': () => ({ ok: true, mods: [{ name: 'fabric-api-0.102.0+1.21.1.jar', size: 2286038, disabled: false }] }),
  'mods:enrich': () => ({
    ok: true,
    meta: {
      'fabric-api-0.102.0+1.21.1.jar': {
        size: 2286038, sha1: '669a75bcbba10bc3fa15f31733587cefb8779064',
        local: { id: 'fabric-api', name: 'Fabric API', version: '0.102.0+1.21.1', description: 'Essential hooks for modding with Fabric.' },
        online: { title: 'Fabric API', slug: 'fabric-api', description: 'Essential hooks for modding with Fabric.', pageUrl: 'https://modrinth.com/mod/fabric-api', iconDataUri: '' },
        version: '0.102.0+1.21.1', loaders: ['fabric'], gameVersions: ['1.21.1']
      }
    }
  }),
  'mods:check-updates': () => UPD
};
for (const ch of Object.keys(stub)) ipcMain.handle(ch, (e, p) => stub[ch](e, p));

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: true, width: 1280, height: 860,
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1500);
  const ret = await win.webContents.executeJavaScript('(async () => {' +
    "gotoPage('gsettings');" +
    "await new Promise(r=>setTimeout(r,300));" +
    "document.querySelector('#gsTabs .tab[data-gs=mods]').click();" +
    "await new Promise(r=>setTimeout(r,400));" +
    "const mt = $('#modTarget');" +
    "mt.innerHTML = '<option value=\"LiveUpd\">LiveUpd</option>';" +
    "mt.value = 'LiveUpd'; mt.dispatchEvent(new Event('change'));" +
    'await new Promise(r=>setTimeout(r,1500));' +
    "const b = $('#modsUpdBar');" +
    "return b ? String(b.textContent || '').replace(/\\s+/g, ' ').trim() : '(no bar)';" +
  '})()', true).catch(e => 'JS-ERR: ' + String(e && e.message || e));
  console.log('BAR:', ret);
  await sleep(600);
  const img = await win.webContents.capturePage();
  const f = path.join(OUT, 'modupd-row.png');
  fs.writeFileSync(f, img.toPNG());
  console.log('SAVED', f, img.isEmpty() ? '(EMPTY!)' : '');
  app.exit(0);
});
