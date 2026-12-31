/* 真实存档诊断：直接对 .minecraft 下真实存档跑 saves:list / saves:preview
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS node qa/diag-saves.js */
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

const GD = process.argv[2] || 'D:\\PCL 正式版 2.13.0.1\\.minecraft';
const CFG_PATH = path.join(__dirname, 'lmc.config.json');
const cfgBackup = fs.existsSync(CFG_PATH) ? fs.readFileSync(CFG_PATH, 'utf8') : null;
fs.writeFileSync(CFG_PATH, JSON.stringify({ gameDir: GD, username: 'Diag' }));

process.on('exit', () => {
  try { if (cfgBackup === null) fs.unlinkSync(CFG_PATH); else fs.writeFileSync(CFG_PATH, cfgBackup); } catch (_) {}
});

eval(fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8') +
  '\n;globalThis.__X = { nbtParse, nbtReadTag, readLevelMeta, decodeHeightmap };');
const { nbtParse, nbtReadTag, readLevelMeta } = globalThis.__X;

/* ---------- 直接解析 level.dat 看真实结构 ---------- */
function dumpLevelDat(p) {
  const raw = fs.readFileSync(p);
  let obj = null;
  try { obj = nbtParse(raw); } catch (e) { return { err: e.message }; }
  const d = obj && obj.Data ? obj.Data : obj;
  const keys = d ? Object.keys(d) : [];
  return {
    keys,
    LevelName: d && d.LevelName,
    RandomSeed: d && d.RandomSeed !== undefined ? String(d.RandomSeed) : undefined,
    WorldGenSettings: d && d.WorldGenSettings ? Object.keys(d.WorldGenSettings) : undefined,
    WGSseed: d && d.WorldGenSettings ? String(d.WorldGenSettings.seed) : undefined,
    Version: d && d.Version ? JSON.stringify(d.Version) : undefined,
    DayTime: d && d.DayTime !== undefined ? String(d.DayTime) : undefined,
    SpawnX: d && d.SpawnX,
    GameType: d && d.GameType,
    DataVersion: d && d.DataVersion !== undefined ? String(d.DataVersion) : undefined
  };
}
function dumpChunkTypes(p) {
  /* 找一个 region 的首个有效区块，打印根级键与各键 NBT 类型 */
  const regionDir = path.join(p, 'region');
  let files = [];
  try { files = fs.readdirSync(regionDir).filter(f => /\.mca$/i.test(f)); } catch (e) { return { err: 'no region: ' + e.message }; }
  if (!files.length) return { err: 'region 目录为空' };
  const fp = path.join(regionDir, files[0]);
  const buf = fs.readFileSync(fp);
  const head = buf.subarray(0, 4096);
  for (let i = 0; i < 1024; i++) {
    const entry = head.readUIntBE(i * 4, 4);
    if (!entry) continue;
    const off = ((entry >> 8) & 0xffffff) * 4096;
    if (!off) continue;
    const len = buf.readUInt32BE(off), comp = buf.readUInt8(off + 4);
    const raw = buf.subarray(off + 5, off + 5 + len);
    let data;
    try { data = comp === 1 ? zlib.gunzipSync(raw) : (comp === 2 ? zlib.inflateSync(raw) : raw); }
    catch (e) { return { err: '解压失败 comp=' + comp + ' ' + e.message }; }
    /* 手工读根级键与类型 */
    const out = { file: files[0], chunkIdx: i, comp };
    try {
      let o = 0;
      const t = data.readUInt8(o); o += 1;
      const n = data.readUInt16BE(o); o += 2 + n;
      out.rootType = t;
      const types = {};
      for (;;) {
        const tt = data.readUInt8(o); o += 1;
        if (tt === 0) break;
        const nl = data.readUInt16BE(o); const name = data.toString('utf8', o + 2, o + 2 + nl); o += 2 + nl;
        types[name] = tt;
        const r = nbtReadTag(data, o, tt); o = r[1];
      }
      out.types = types;
    } catch (e) { out.parseErr = e.message; out.parseStack = e.stack.split('\n')[1]; }
    return out;
  }
  return { err: '没有有效区块' };
}

(async () => {
  const list = await handlers['saves:list']({});
  if (!list.ok) { console.log('saves:list 失败:', list.error); return; }
  console.log('存档总数:', list.saves.length);
  for (const s of list.saves) {
    console.log('--------------------------------------------');
    console.log('名称:', s.name, '| 实例:', s.instance || '(全局)', '| 版本:', s.mcVersion);
    console.log('  levelName:', JSON.stringify(s.levelName), 'seed:', JSON.stringify(s.seed), 'lastPlayed:', s.lastPlayed);
    console.log('  spawn:', JSON.stringify(s.spawn), 'day:', s.day, 'gameType:', s.gameType, 'difficulty:', s.difficulty);
    console.log('  hasRegion:', s.hasRegion, 'regions:', s.regions, 'size:', s.size, 'icon:', !!s.icon);
    const dmp = dumpLevelDat(path.join(s.path, 'level.dat'));
    console.log('  [level.dat]', JSON.stringify(dmp));
    const ck = dumpChunkTypes(s.path);
    console.log('  [chunk]', JSON.stringify(ck).slice(0, 1200));
    const pv = await handlers['saves:preview']({}, { path: s.path });
    console.log('  [preview]', pv.ok ? ('OK ' + pv.w + 'x' + pv.h + ' loaded=' + pv.chunksLoaded + ' total=' + pv.chunksTotal + ' usedHM=' + pv.usedHeightmap + ' H=' + pv.minH + '~' + pv.maxH) : ('FAIL ' + pv.error));
    if (pv.ok) {
      const outDir = path.join(__dirname, 'out');
      fs.mkdirSync(outDir, { recursive: true });
      const png = Buffer.from(pv.png.split(',')[1], 'base64');
      const f = path.join(outDir, 'real-' + s.instance.replace(/[\\/:*?"<>|]/g, '_') + '-' + s.name.replace(/[\\/:*?"<>|]/g, '_') + '.png');
      fs.writeFileSync(f, png);
      console.log('  预览图已保存:', f);
    }
  }
})().catch(e => console.log('异常:', e.stack));
