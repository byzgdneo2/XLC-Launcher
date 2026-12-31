/* 截图验证：把最近渲染出的地图用同一套静态服务逻辑打开，抓图看瓦片是否真加载 */
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const MAPS = path.join(ROOT, 'bluemap', 'maps');
const MIME = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.json':'application/json; charset=utf-8', '.png':'image/png', '.svg':'image/svg+xml', '.ico':'image/x-icon',
  '.woff':'font/woff', '.woff2':'font/woff2', '.ttf':'font/ttf', '.prbm':'application/octet-stream',
  '.dat':'application/octet-stream', '.txt':'text/plain; charset=utf-8' };
app.disableHardwareAcceleration(); app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('force-device-scale-factor', '1');

function serve(webDir) {
  return new Promise((resolve) => {
    const root = path.resolve(webDir);
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent((req.url || '/').split('?')[0]);
      if (p.endsWith('/')) p += 'index.html';
      const abs = path.resolve(root, '.' + p);
      if (!abs.startsWith(root)) { res.writeHead(403); res.end('fb'); return; }
      let st = null, file = abs;
      try { st = fs.statSync(abs); } catch (_) {}
      if (!st) { try { st = fs.statSync(abs + '.gz'); file = abs + '.gz'; } catch (_) {} }
      if (!st) { res.writeHead(404); res.end('nf'); return; }
      file = st.isDirectory() ? path.join(abs, 'index.html') : file;
      const gz = /\.gz$/i.test(file);
      const ext = path.extname(gz ? file.slice(0, -3) : file).toLowerCase();
      const head = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' };
      if (gz) head['Content-Encoding'] = 'gzip';
      res.writeHead(200, head);
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, url: 'http://127.0.0.1:' + srv.address().port + '/' }));
  });
}

(async () => {
  await app.whenReady();
  if (process.env.MAP_WEB) {
    const { url, srv } = await serve(process.env.MAP_WEB);
    const w0 = new BrowserWindow({ width: 1280, height: 840, show: false, backgroundColor: '#0b0f14' });
    await w0.loadURL(url);
    await new Promise(r => setTimeout(r, 9000));
    const i0 = await w0.webContents.capturePage();
    const o0 = path.join(__dirname, 'out'); fs.mkdirSync(o0, { recursive: true });
    fs.writeFileSync(path.join(o0, 'world3d-pcl.png'), i0.toPNG());
    console.log('shot pcl ok', i0.getSize());
    srv.close(); app.quit(); return;
  }
  let list = [];
  try { list = fs.readdirSync(MAPS); } catch (_) {}
  const items = list.map(d => ({ d, w: path.join(MAPS, d, 'web') }))
    .filter(x => fs.existsSync(path.join(x.w, 'index.html')))
    .sort((a, b) => fs.statSync(path.join(b.w, 'index.html')).mtimeMs - fs.statSync(path.join(a.w, 'index.html')).mtimeMs);
  if (!items.length) { console.log('no rendered map'); app.quit(); return; }
  const { url, srv } = await serve(items[0].w);
  console.log('serving', items[0].d, url);
  const win = new BrowserWindow({ width: 1280, height: 840, show: false, backgroundColor: '#0b0f14' });
  win.webContents.on('console-message', (_e, lvl, msg) => { if (lvl >= 3) console.log('[page]', msg.slice(0, 160)); });
  await win.loadURL(url);
  await new Promise(r => setTimeout(r, 9000));
  const img = await win.webContents.capturePage();
  const out = path.join(__dirname, 'out'); fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'world3d.png'), img.toPNG());
  console.log('shot ok', img.getSize());
  srv.close(); app.quit();
})().catch(e => { console.log('ERR', e.message); app.quit(); });
