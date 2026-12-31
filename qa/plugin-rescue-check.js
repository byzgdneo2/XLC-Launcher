'use strict';
/* 下载恢复器 2.0.1 · 面板自检（打桩，不需要启动器主进程）
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS ./node_modules/.bin/electron qa/plugin-rescue-check.js
 *       或者 node qa/e2e-plugin-rescue.js（会自己 spawn）
 * 验的是这个要发给别人的插件本身：面板只显示「下载游戏」一项、按钮状态对、
 * 写设置时**只传 features.downloadGame**（不能顺手把整合包开关抹掉）。
 * 同时留两张截图（qa/out/plugin-rescue-*.png）供人眼看一下版面有没有挤坏。 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const PANEL = path.join(ROOT, 'dist-plugins', 'download-rescue', 'panel.html');
const OUT = path.join(__dirname, 'out');
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: false, width: 960, height: 720,
    webPreferences: {
      preload: path.join(__dirname, 'plugin-rescue-stub.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: true
    }
  });
  const pageErrors = [];
  win.webContents.on('console-message', (...args) => {
    const d = (typeof args[1] === 'number') ? { level: args[1], message: args[2] } : (args[0] || {});
    if (d.level >= 3) pageErrors.push(String(d.message || ''));
  });
  win.webContents.on('render-process-gone', (_e, d) => pageErrors.push('render gone: ' + JSON.stringify(d)));

  await win.loadFile(PANEL);
  await sleep(1200);
  const js = (code) => win.webContents.executeJavaScript(code);
  const q = (sel) => 'document.querySelector(' + JSON.stringify(sel) + ')';

  /* ---- 面板初始状态：只列一项，状态「已下架」，按钮方向正确 ---- */
  const rows = await js('document.querySelectorAll("#switches .sw").length');
  ok(rows === 1, 'P1 面板只列「下载游戏」一项（不再显示整合包）', 'rows=' + rows);
  ok(await js('!!document.querySelector("#stModpack")') === false, 'P1b 整合包那一行已移除');
  const txt0 = await js(q('#stDownloadGame') + '.textContent');
  ok(txt0 === '已下架', 'P2 状态显示「已下架」', txt0);
  ok(await js(q('#btnOn') + '.disabled') === false, 'P2b 「恢复下载页」可点');
  ok(await js(q('#btnOff') + '.disabled') === true, 'P2c 「还原成下架」在已下架时不可点');
  const shot0 = await win.webContents.capturePage();
  fs.writeFileSync(path.join(OUT, 'plugin-rescue-off.png'), shot0.toPNG());

  /* ---- 点「恢复下载页」：只写 downloadGame，整包不动 ---- */
  await js(q('#btnOn') + '.click()');
  await sleep(900);
  const log1 = await js('xlcStubLog()');
  const set1 = (log1.sets || [])[0] || {};
  ok(!!set1.features && set1.features.downloadGame === true, 'P3 恢复时写入 downloadGame=true', JSON.stringify(set1));
  ok(!!set1.features && !Object.prototype.hasOwnProperty.call(set1.features, 'modpack'),
    'P3b 写入里没有 modpack 字段（不会顺手关掉整合包）', JSON.stringify(set1.features));
  ok(log1.features && log1.features.modpack === true, 'P3c 桩里的整合包开关原样保留', JSON.stringify(log1.features));
  const txt1 = await js(q('#stDownloadGame') + '.textContent');
  ok(txt1 === '已恢复', 'P4 状态跟着变成「已恢复」', txt1);
  ok(await js(q('#btnOn') + '.disabled') === true, 'P4b 已恢复后「恢复」按钮置灰');
  ok(await js(q('#btnOff') + '.disabled') === false, 'P4c 这时「还原」可点');
  const hint1 = await js(q('#hint') + '.textContent');
  ok(/已恢复/.test(hint1), 'P4d 提示语说明了刚做了什么', String(hint1).slice(0, 40));
  const shot1 = await win.webContents.capturePage();
  fs.writeFileSync(path.join(OUT, 'plugin-rescue-on.png'), shot1.toPNG());

  /* ---- 点「还原成下架」：同样只写 downloadGame=false ---- */
  await js(q('#btnOff') + '.click()');
  await sleep(900);
  const log2 = await js('xlcStubLog()');
  const set2 = (log2.sets || [])[1] || {};
  ok(set2.features && set2.features.downloadGame === false && !Object.prototype.hasOwnProperty.call(set2.features, 'modpack'),
    'P5 还原时只写 downloadGame=false', JSON.stringify(set2.features));
  ok(log2.features && log2.features.modpack === true, 'P5b 还原之后整合包依然开着');
  const txt2 = await js(q('#stDownloadGame') + '.textContent');
  ok(txt2 === '已下架', 'P6 状态回到「已下架」', txt2);

  ok(pageErrors.length === 0, 'P7 面板无脚本报错', pageErrors.slice(0, 2).join(' | '));

  const passCount = lines.filter(l => l.startsWith('PASS')).length;
  const failCount = lines.filter(l => l.startsWith('FAIL')).length;
  lines.forEach(l => console.log(l));
  console.log('\n==== 下载恢复器面板: ' + (failCount ? 'FAIL' : 'PASS') + ' · ' + passCount + '/' + (passCount + failCount) + ' ====');
  app.exit(failCount ? 1 : 0);
}).catch((e) => {
  console.log('[FAIL] 自检脚本异常: ' + (e && e.stack || e));
  app.exit(2);
});
