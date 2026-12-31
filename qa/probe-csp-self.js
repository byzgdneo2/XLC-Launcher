/* 一次性探针：面板是 file:// 文档，作者自己写的 `default-src 'self'` 能不能加载同目录的
 * panel.js / panel.css？这决定了示例插件的 CSP 该怎么写。
 *
 * **实测结论（本机 Electron，2026-10）**：三种写法（`'self'` / `file:` / 不写）都能加载同目录的
 * 外部 js 与 css —— 也就是说作者自写 CSP **不会**把示例插件自己的资源挡住；
 * 而安装期注入的那条 CSP 用 `file:` scheme 源（不用 `'self'`）是有意为之：
 * 多条 CSP 取交集，用 scheme 源描述「同目录文件」最直白、不依赖 `'self'` 在 file:// 下的实现细节。
 *
 * 运行：node_modules/electron/dist/electron.exe qa/probe-csp-self.js
 * 产出：控制台结论 + qa/out/probe-csp-self/（临时页面，跑完自动删） */
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');

app.disableHardwareAcceleration();
['disable-gpu', 'disable-gpu-compositing', 'no-sandbox', 'in-process-gpu'].forEach(s => app.commandLine.appendSwitch(s));

const TMP = path.join(__dirname, 'out', 'probe-csp-self');
const here = (p) => 'file:///' + path.join(TMP, p).replace(/\\/g, '/');

const CASES = {
  self: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'",
  filescheme: "default-src 'none'; script-src file:; style-src file: 'unsafe-inline'",
  none: ''
};

function build(name, csp) {
  fs.mkdirSync(TMP, { recursive: true });
  fs.writeFileSync(path.join(TMP, 'ext.js'), 'window.__EXT_JS = "loaded";\n');
  fs.writeFileSync(path.join(TMP, 'ext.css'), 'body { outline: 3px solid rgb(1, 2, 3); }\n');
  fs.writeFileSync(path.join(TMP, name + '.html'),
    '<!DOCTYPE html><html><head><meta charset="utf-8">' +
    (csp ? '<meta http-equiv="Content-Security-Policy" content="' + csp + '">' : '') +
    '<link rel="stylesheet" href="ext.css"><title>' + name + '</title></head>' +
    '<body><script src="ext.js"></script></body></html>');
}

app.whenReady().then(async () => {
  /* 探针自己会一个个建窗 / 关窗，别让「最后一个窗口关掉」把进程带走 */
  app.removeAllListeners('window-all-closed');
  app.on('window-all-closed', () => {});
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log('\n面板（file://）里作者自写 CSP 的实测结果：\n');
  for (const [name, csp] of Object.entries(CASES)) {
    build(name, csp);
    const w = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: false } });
    const vio = [];
    w.webContents.on('console-message', () => {});
    try { await w.loadURL(here(name + '.html')); } catch (_) {}
    await new Promise(r => setTimeout(r, 700));
    const r = await w.webContents.executeJavaScript(
      '(function(){ var s = getComputedStyle(document.body).outlineColor;' +
      ' return { js: String(window.__EXT_JS || ""), css: s }; })()', true).catch(e => ({ err: String(e.message) }));
    console.log('  CSP = ' + (csp || '（不写）'));
    console.log('     外部 panel.js 执行 = ' + JSON.stringify(r.js) + ' · 外部 css 生效 = ' +
      (r.css === 'rgb(1, 2, 3)' ? '是' : '否（' + r.css + '）') + '\n');
    w.destroy();
  }
  fs.rmSync(TMP, { recursive: true, force: true });
  app.exit(0);
}).catch(e => { console.error(e); app.exit(1); });
