/* 「进游戏设置就崩」复现探针 · 真窗口 + CDP 远程驱动
 * 运行：node qa/probe-gs-live.js
 *
 * 与 probe-gs.js 的区别：这次**窗口是真的显示出来的**（走用户那条路径：真实 GPU 开关、
 * win.show()、后台节流正常），再用 DevTools 协议远程驱动页面逐项点击，
 * 把渲染层的异常 / 控制台报错 / 进程退出全部抓下来。
 * 数据目录用用户真实配置的副本（写不进用户配置），gameDir 只读扫描。 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const PORT = 9333;

const REAL_CFG = path.join(ROOT, 'lmc.config.json');
const DATA = path.join(os.tmpdir(), 'xlc-probe-live-' + Date.now());
fs.mkdirSync(DATA, { recursive: true });
const appVersion = (() => {
  try {
    const m = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return m ? m[1] : '';
  } catch (_) { return ''; }
})();
let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(REAL_CFG, 'utf8')); } catch (_) {}
cfg.seenVersion = appVersion;

/* PROBE_RENAME=1：搭一个夹具游戏目录（假实例），专测「版本信息 → 重命名」这条真写盘路径。
   绝不指向用户真实 .minecraft —— 重命名是真改目录名。 */
const RENAME = process.env.PROBE_RENAME === '1';
let FIXTURE = '';
if (RENAME) {
  FIXTURE = path.join(DATA, 'game');
  const vdir = path.join(FIXTURE, 'versions', 'QA-Old');
  fs.mkdirSync(vdir, { recursive: true });
  fs.writeFileSync(path.join(vdir, 'QA-Old.json'), JSON.stringify({
    id: 'QA-Old', mainClass: 'net.minecraft.client.main.Main',
    libraries: [], arguments: { jvm: [], game: [] }, type: 'release'
  }, null, 2));
  fs.writeFileSync(path.join(vdir, 'QA-Old.jar'), 'not-a-real-jar');
  cfg.gameDir = FIXTURE;
  cfg.defaultVersion = 'QA-Old';
}
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify(cfg, null, 2));
console.log('[setup] dataDir=' + DATA + ' · gameDir=' + cfg.gameDir + (RENAME ? '（夹具，可安全重命名）' : ''));

const REAL = process.env.PROBE_REAL === '1';   /* PROBE_REAL=1 → 直接用真实数据目录（1:1 复现用户环境） */
const env = Object.assign({}, process.env);
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;
if (!REAL) env.LMC_DATA_DIR = DATA;
if (REAL) console.log('[setup] ⚠ 使用真实数据目录（不点保存、不写配置）');

const child = spawn(ELECTRON, ['.', '--remote-debugging-port=' + PORT], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let childOut = '';
child.stdout.on('data', (d) => { childOut += d.toString(); });
child.stderr.on('data', (d) => { childOut += d.toString(); });
let childExit = null;
child.on('exit', (code, sig) => { childExit = { code, sig }; });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const getJson = async (p) => {
  const res = await fetch('http://127.0.0.1:' + PORT + p);
  return res.json();
};

/* 页面里要跑的动作（与 probe-gs-ui.js 同一套，只读 + 最后保存写临时目录） */
const WALK = `(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const log = [];
  const mark = (s) => log.push('GS ' + s);
  try {
    gotoPage('gsettings'); await sleep(1200);
    mark('进游戏设置 tab=' + (document.querySelector('#gsTabs .tab.active')||{}).textContent);
    document.querySelector('#gsTabs .tab[data-gs=basic]').click(); await sleep(2000);
    mark('基础设置实例数=' + ($('#gsDefaultVer')?$('#gsDefaultVer').options.length:-1) + ' 值=' + ($('#gsDefaultVer')?$('#gsDefaultVer').value:'?') + ' 加载器=' + ($('#vsInfo')?$('#vsInfo').textContent.trim().slice(0,50):'?'));
    /* 关键：这里必须**真的选上一个实例**，否则整条实例级路径（version:info → fillVersionCard）都不会跑 */
    const vsel = $('#gsDefaultVer');
    const vopts = vsel ? Array.from(vsel.options).map(o => o.value).filter(Boolean) : [];
    const pick = vopts.find(v => /Create\+/.test(v)) || vopts[0] || '';
    if (vsel && pick) { vsel.value = pick; vsel.dispatchEvent(new Event('change')); }
    await sleep(6000);
    mark('选中实例=' + pick + ' 加载器行=' + ($('#vsInfo')?$('#vsInfo').textContent.trim().slice(0,70):'?') +
      ' 版本名称=' + ($('#gsVerName')?$('#gsVerName').value:'?') +
      ' 文件夹=' + ($('#gsVerFolder')?$('#gsVerFolder').value.slice(-30):'?') +
      ' Java行=' + ($('#gsJavaNow')?$('#gsJavaNow').textContent.trim().slice(0,50):'?'));
    mark('typeof openInstSettings=' + typeof openInstSettings + ' / loadVerSettings=' + typeof loadVerSettings);
    if (typeof openInstSettings === 'function' && pick) {
      try { await openInstSettings(pick); await sleep(4000); mark('openInstSettings(齿轮路径) ok 页面=' + (document.querySelector('.page.active')||{}).id + ' tab=' + (document.querySelector('#gsTabs .tab.active')||{}).textContent); }
      catch (e) { mark('openInstSettings THROW ' + ((e&&e.message)||e)); }
    }
    document.querySelector('#gsTabs .tab[data-gs=mods]').click(); await sleep(1200);
    const msel = $('#modTarget');
    const mopts = msel ? Array.from(msel.options).map(o => o.value) : [];
    mark('MOD管理 选项=' + JSON.stringify(mopts.slice(0, 20)));
    const big = mopts.find(v => /Create\+/.test(v)) || mopts.find(v => v) || '';
    if (msel && big) { msel.value = big; msel.dispatchEvent(new Event('change')); }
    const heap0 = performance.memory ? performance.memory.usedJSHeapSize : 0;
    await sleep(window.__probeRename ? 8000 : 30000);
    const heap1 = performance.memory ? performance.memory.usedJSHeapSize : 0;
    mark('MOD管理 实例=' + big + ' 行数=' + document.querySelectorAll('#modList .mod-row').length +
      ' 图标=' + document.querySelectorAll('#modList img.mod-ic').length +
      ' 堆=' + (heap0 / 1048576).toFixed(0) + '→' + (heap1 / 1048576).toFixed(0) + 'MB' +
      ' 列表=' + ($('#modList') ? $('#modList').textContent.trim().slice(0, 40) : '?'));
    document.querySelector('#gsTabs .tab[data-gs=ver]').click(); await sleep(800);
    mark('导出页 ' + ($('#vsExportTarget')?$('#vsExportTarget').textContent.trim().slice(0,40):'?'));
    document.querySelector('#gsTabs .tab[data-gs=basic]').click(); await sleep(1200);
    mark('回基础 版本名称=' + ($('#gsVerName')?$('#gsVerName').value:'?'));
    for (const m of ['range','dir','custom','auto']) { $('#gsJavaMode').value=m; $('#gsJavaMode').dispatchEvent(new Event('change')); await sleep(200); }
    mark('Java四模式过');
    for (const t of ['0','1','2']) { const r=document.querySelector('input[name=gsRamType][value="'+t+'"]'); if(r){r.checked=true;r.dispatchEvent(new Event('change'));} await sleep(200); }
    mark('内存三档过');
    const det = document.querySelector('#gsBasic details.acc-adv'); if (det) { det.open = true; await sleep(300); }
    $('#gsWinTitle').value='探针标题'; $('#gsWinTitle').dispatchEvent(new Event('input')); await sleep(200);
    mark('高级+标题过');
    if (window.__probeRename) {
      /* 「版本信息 → 重命名」：这是该卡里唯一要过原生确认框的真写盘路径 ——
         把 askConfirm 换成「一律确认」（顶层函数声明，可打桩），其余全走真实链路。 */
      const big2 = $('#gsDefaultVer');
      if (big2 && big2.value) {
        window.askConfirm = async () => true;
        mark('askConfirm 已打桩？' + (String(window.askConfirm).indexOf('=>') >= 0) + ' 原值长度=' + String(askConfirm).length);
        const oldName = big2.value;
        $('#gsVerName').value = oldName + '-改名';
        mark('重命名前 实例=' + oldName + ' 选项数=' + big2.options.length);
        $('#btnVsRename').click();
        for (let i = 0; i < 12; i++) {
          await sleep(1000);
          mark('t+' + (i + 1) + 's 值=' + $('#gsDefaultVer').value + ' n=' + $('#gsDefaultVer').options.length +
            ' 名称=' + $('#gsVerName').value + ' 文件夹尾=' + String($('#gsVerFolder').value).slice(-10) +
            ' toast=' + ($('#toasts') ? $('#toasts').textContent.trim().slice(0, 30) : ''));
        }
        const errs = window.__errs || [];
        mark('渲染层错误数=' + errs.length + ' ' + errs.slice(-2).join(' | ').slice(0, 200));
      } else mark('重命名跳过（下拉没值）');
    }
    if (window.__probeSave) { $('#btnSaveGs').click(); await sleep(2000); mark('保存过 toast=' + (document.querySelector('#toasts')?$('#toasts').textContent.trim().slice(0,60):'')); } else mark('（跳过保存：用的是真实数据目录）');
    return log.join(' | ');
  } catch (e) { log.push('GS THROW ' + ((e&&e.stack)||e)); return log.join(' | '); }
})()`;

(async () => {
  /* 等调试端口就绪 */
  let targets = null;
  for (let i = 0; i < 40; i++) {
    try { targets = await getJson('/json/list'); if (targets && targets.length) break; } catch (_) {}
    await sleep(500);
  }
  if (!targets) { console.log('[FAIL] 调试端口没起来'); return cleanup(2); }
  const page = targets.find(t => t.type === 'page') || targets[0];
  console.log('[cdp] target=' + page.url.slice(0, 60));

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const errors = [];
  const send = (method, params) => new Promise((res) => {
    const mid = ++id;
    pending.set(mid, res);
    ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
  });
  ws.addEventListener('message', (ev) => {
    let m = null;
    try { m = JSON.parse(ev.data); } catch (_) { return; }
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails || {};
      errors.push('EXCEPTION ' + (d.exception && (d.exception.description || d.exception.value) || d.text));
    }
    if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) {
      errors.push('CONSOLE.' + m.params.type + ' ' + (m.params.args || []).map(a => a.value || a.description || '').join(' ').slice(0, 300));
    }
    if (m.method === 'Log.entryAdded') {
      const e = m.params.entry || {};
      if (e.level === 'error') errors.push('LOG ' + String(e.text || '').slice(0, 300));
    }
    if (m.method === 'Inspector.targetCrashed') errors.push('!!! TARGET CRASHED（渲染进程崩溃）');
  });
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Runtime.evaluate', { expression: 'window.__probeSave = ' + (REAL ? 'false' : 'true') + '; window.__probeRename = ' + (RENAME ? 'true' : 'false') });
  await sleep(3500);   /* 等首屏 / 公告 / 引导窗都过去 */

  const r = await send('Runtime.evaluate', { expression: process.env.PROBE_IDLE === '1' ? '(async()=>{await new Promise(r=>setTimeout(r,60000)); return "空闲 60 秒结束";})()' : WALK, awaitPromise: true, returnByValue: true });
  const val = r.result && r.result.result && r.result.result.value;
  console.log('\n[打点] ' + (val || JSON.stringify(r.result).slice(0, 400)));

  await sleep(2500);
  console.log('\n[渲染层异常] ' + (errors.length ? '\n  ' + errors.join('\n  ') : '（无）'));
  console.log('[进程] ' + (childExit ? '已退出 ' + JSON.stringify(childExit) : '仍在运行（没崩）'));
  if (childOut) {
    const bad = childOut.split('\n').filter(l => /Uncaught|Unhandled|Error:|错误|Fatal|crash/i.test(l)).slice(0, 20);
    if (bad.length) console.log('[主进程输出异常行]\n  ' + bad.join('\n  '));
  }
  return cleanup(errors.some(e => /CRASHED|EXCEPTION/.test(e)) ? 1 : 0);
})();

let done = false;
function cleanup(code) {
  if (done) return;
  done = true;
  try { fs.rmSync(DATA, { recursive: true, force: true }); } catch (_) {}
  try { require('./kill-tree')(child); } catch (_) {}
  setTimeout(() => process.exit(code), 800);
}
setTimeout(() => { console.log('[超时] 200 秒到，进程状态：' + (childExit ? '已退出' : '仍在运行')); cleanup(3); }, 200000);
