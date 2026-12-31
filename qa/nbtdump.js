/* 通用 NBT 转储：node qa/nbtdump.js <file> [maxLen] */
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
const fs = require('fs'), path = require('path');
const CFG_PATH = path.join(__dirname, 'lmc.config.json');
if (!fs.existsSync(CFG_PATH)) fs.writeFileSync(CFG_PATH, JSON.stringify({ gameDir: '.', username: 'x' }));
eval(fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8') + '\n;globalThis.__X = { nbtParse };');
const { nbtParse } = globalThis.__X;
const raw = fs.readFileSync(process.argv[2]);
const obj = nbtParse(raw);
const j = JSON.stringify(obj, (k, v) => typeof v === 'bigint' ? v.toString() + 'n' : (Buffer.isBuffer(v) ? '<buf ' + v.length + '>' : v), 1);
console.log(j.slice(0, Number(process.argv[3] || 4000)));
