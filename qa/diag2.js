/* 深挖真实存档：level.dat 全结构 + 种子/生成点位置 + 新维度目录
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS node qa/diag2.js "<存档目录>" */
const Module = require('module');
const handlers = {};
const electronStub = {
  app: { isPackaged: false, getPath: () => require('os').tmpdir(), whenReady: () => new Promise(() => {}), requestSingleInstanceLock: () => true, quit() {}, disableHardwareAcceleration() {}, commandLine: { appendSwitch() {} }, on() {} },
  BrowserWindow: class {},
  ipcMain: { handle: (n, f) => { handlers[n] = f; }, on() {} },
  dialog: { showOpenDialog: async () => ({ canceled: true }), showSaveDialog: async () => ({ canceled: true }) },
  shell: { trashItem: async () => {}, openPath: async () => '', openExternal: async () => {} }
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  const p = String(request);
  if (p.startsWith('./')) return origLoad.call(this, require('path').join(__dirname, '..', p), this);
  return origLoad.apply(this, arguments);
};
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const CFG_PATH = path.join(__dirname, 'lmc.config.json');
const cfgBackup = fs.existsSync(CFG_PATH) ? fs.readFileSync(CFG_PATH, 'utf8') : null;
fs.writeFileSync(CFG_PATH, JSON.stringify({ gameDir: 'D:\\PCL 正式版 2.13.0.1\\.minecraft', username: 'Diag' }));
process.on('exit', () => { try { if (cfgBackup === null) fs.unlinkSync(CFG_PATH); else fs.writeFileSync(CFG_PATH, cfgBackup); } catch (_) {} });

eval(fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8') + '\n;globalThis.__X = { nbtParse };');
const { nbtParse } = globalThis.__X;

const j = (v) => JSON.stringify(v, (k, val) => typeof val === 'bigint' ? val.toString() + 'n' : (Buffer.isBuffer(val) ? '<buf ' + val.length + '>' : val), 1);

const dir = process.argv[2];
/* 1. level.dat */
const p = path.join(dir, 'level.dat');
const raw = fs.readFileSync(p);
console.log('level.dat 大小:', raw.length, 'gzip:', raw[0] === 0x1f);
const obj = nbtParse(raw);
console.log('=== level.dat 完整结构 ===');
console.log(j(obj).slice(0, 3000));
/* 2. 找种子：全盘搜含 seed 的 nbt/dat */
console.log('\n=== 目录树（2 层） ===');
function tree(d, depth, pre) {
  let items = [];
  try { items = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
  for (const it of items) {
    if (depth === 0) break;
    if (it.isDirectory()) { console.log(pre + it.name + '/'); if (depth > 1) tree(path.join(d, it.name), depth - 1, pre + '  '); }
  }
}
tree(dir, 3, '');
console.log('\n=== 文件（非 mca，前 40） ===');
function files(d, depth, pre, out) {
  let items = [];
  try { items = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
  for (const it of items) {
    if (it.isDirectory()) { if (depth > 0) files(path.join(d, it.name), depth - 1, pre + it.name + '/', out); }
    else if (!/\.mca$/i.test(it.name)) out.push(pre + it.name);
  }
}
const out = []; files(dir, 2, '', out);
console.log(out.slice(0, 40).join('\n'));
/* 3. 搜 seed 关键字 */
console.log('\n=== 含 "seed" 的 dat/nbt 文件 ===');
for (const f of out) {
  if (!/\.(dat|nbt|json)$/i.test(f)) continue;
  try {
    const b = fs.readFileSync(path.join(dir, f));
    let t = null;
    if (b[0] === 0x1f && b[1] === 0x8b) { try { t = zlib.gunzipSync(b); } catch (_) {} }
    if (!t) { try { t = zlib.inflateSync(b); } catch (_) {} }
    if (!t) t = b;
    const s = t.toString('latin1');
    if (/seed/i.test(s)) console.log(' *', f, 'size=' + b.length);
  } catch (_) {}
}
