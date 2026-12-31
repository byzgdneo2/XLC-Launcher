/* 存档管理冒烟：合成 level.dat + region（高度图 NBT）→ 校验列表解析、地图预览 PNG、删除安全校验
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS node qa/saves-smoke.js */
const Module = require('module');
const handlers = {};
const trashed = [];
const electronStub = {
  app: { isPackaged: false, getPath: () => require('os').tmpdir(), whenReady: () => new Promise(() => {}), requestSingleInstanceLock: () => true, quit() {}, disableHardwareAcceleration() {}, commandLine: { appendSwitch() {} }, on() {} },
  BrowserWindow: class {},
  ipcMain: { handle: (n, f) => { handlers[n] = f; }, on() {} },
  dialog: { showOpenDialog: async () => ({ canceled: true }) },
  shell: { trashItem: async (p) => { trashed.push(p); }, openPath: async () => '', openExternal: async () => {} }
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  const p = String(request);
  if (p.startsWith('./')) return origLoad.call(this, require('path').join(__dirname, '..', p), this);
  return origLoad.apply(this, arguments);
};
const fs = require('fs'), path = require('path'), zlib = require('zlib');

/* ---------- NBT / region 构造工具：与 qa/e2e-saves-ui.js 共用（qa/lib-saves-fixture.js） ---------- */
/* 注意：本文件把 Module._load 劫持去加载根目录的 main.js（`./` 前缀一律改指项目根），
   所以这里必须用绝对路径 require，否则会被重定向到 <root>/lib-saves-fixture 上 */
const { nbtDoc, encodeHeightmap, buildRegion, flatChunks } =
  require(require('path').join(__dirname, 'lib-saves-fixture.js'));

/* ---------- 夹具 ---------- */
const CFG_PATH = path.join(__dirname, 'lmc.config.json');
const cfgBackup = fs.existsSync(CFG_PATH) ? fs.readFileSync(CFG_PATH, 'utf8') : null;
const fixture = path.join(__dirname, 'fixture-saves');
fs.rmSync(fixture, { recursive: true, force: true });
const worldDir = path.join(fixture, 'saves', '测试世界');
fs.mkdirSync(path.join(worldDir, 'region'), { recursive: true });
const instWorldDir = path.join(fixture, 'versions', '1.20.1-Fabric', 'saves', '实例世界');
fs.mkdirSync(path.join(instWorldDir, 'region'), { recursive: true });

const SEED = '123456789';
const DAY = 42;
/* level.dat */
function buildLevel(levelName) {
  return zlib.gzipSync(nbtDoc({
    Data: [10, {
      LevelName: [8, levelName],
      LastPlayed: [4, 1790000000000],
      Version: [10, { Name: [8, '1.20.1'], Id: [3, 3465] }],
      RandomSeed: [4, SEED],
      SpawnX: [3, 8], SpawnY: [3, 70], SpawnZ: [3, 8],
      DayTime: [4, DAY * 24000 + 5000],
      GameType: [3, 1],
      Hardcore: [1, 0],
      Difficulty: [1, 2]
    }]
  }));
}
fs.writeFileSync(path.join(worldDir, 'level.dat'), buildLevel('测试世界'));
fs.writeFileSync(path.join(instWorldDir, 'level.dat'), buildLevel('实例世界'));
/* icon.png（1x1 PNG） */
const onePxPng = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001' + '0d0a2db40000000049454e44ae426082', 'hex');
fs.writeFileSync(path.join(worldDir, 'icon.png'), onePxPng);

/* 区块：2×2 区块，丘陵地形 + 左侧水体（用于校验水色渲染） */
const CHUNKS = [];
for (let cz = 0; cz < 2; cz++) {
  for (let cx = 0; cx < 2; cx++) {
    const hb = new Array(256).fill(63), of = new Array(256).fill(63);
    for (let z = 0; z < 16; z++) {
      for (let x = 0; x < 16; x++) {
        const wx = cx * 16 + x, wz = cz * 16 + z;
        let h = 64 + Math.round(10 * Math.sin(wx / 6) * Math.cos(wz / 6) + 6 * Math.sin(wz / 4));
        const isWater = (wx + wz) < 18;      // 西北角一片水
        if (isWater) { hb[z * 16 + x] = 63; of[z * 16 + x] = 56; }
        else { hb[z * 16 + x] = h; of[z * 16 + x] = h; }
      }
    }
    const root = { Heightmaps: [10, { MOTION_BLOCKING: [12, encodeHeightmap(hb)], OCEAN_FLOOR: [12, encodeHeightmap(of)] }], xPos: [3, cx], zPos: [3, cz] };
    CHUNKS.push({ cx, cz, data: nbtDoc(root) });
  }
}
fs.writeFileSync(path.join(worldDir, 'region', 'r.0.0.mca'), buildRegion(CHUNKS));

/* ---------- 新格式夹具（1.21.9+/25w31a 布局）：种子在 world_gen_settings.dat、region 在 dimensions/ 下 ---------- */
const NEW_SEED = '-5109463857771308024';
const newDir = path.join(fixture, 'saves', '新格式世界');
fs.mkdirSync(path.join(newDir, 'dimensions', 'minecraft', 'overworld', 'region'), { recursive: true });
fs.mkdirSync(path.join(newDir, 'dimensions', 'minecraft', 'the_nether', 'region'), { recursive: true });
fs.writeFileSync(path.join(newDir, 'level.dat'), zlib.gzipSync(nbtDoc({
  Data: [10, {
    LevelName: [8, '新格式世界'],
    LastPlayed: [4, 1790770929874],
    Version: [10, { Name: [8, '26.3'], Id: [3, 5023], Series: [8, 'main'] }],
    DataVersion: [3, 5023],
    GameType: [3, 0],
    difficulty_settings: [10, { difficulty: [8, 'normal'], hardcore: [1, 0], locked: [1, 0] }],
    spawn: [10, { pos: [9, [3, [8, 64, 8]]], dimension: [8, 'minecraft:overworld'], yaw: [5, 0], pitch: [5, 0] }],
    Time: [4, 4664494]
  }]
})));
fs.mkdirSync(path.join(newDir, 'data', 'minecraft'), { recursive: true });
fs.writeFileSync(path.join(newDir, 'data', 'minecraft', 'world_gen_settings.dat'), zlib.gzipSync(nbtDoc({
  DataVersion: [3, 5023],
  data: [10, { seed: [4, NEW_SEED], generate_structures: [1, 1], bonus_chest: [1, 0] }]
})));
/* 主世界区块：复用 CHUNKS；下界区块：单一高度 */
const NETHER_CHUNKS = [{ cx: 0, cz: 0, data: nbtDoc({
  Heightmaps: [10, { MOTION_BLOCKING: [12, encodeHeightmap(new Array(256).fill(90))], OCEAN_FLOOR: [12, encodeHeightmap(new Array(256).fill(90))] }],
  xPos: [3, 0], zPos: [3, 0]
}) }];
fs.writeFileSync(path.join(newDir, 'dimensions', 'minecraft', 'overworld', 'region', 'r.0.0.mca'), buildRegion(CHUNKS));
fs.writeFileSync(path.join(newDir, 'dimensions', 'minecraft', 'the_nether', 'region', 'r.0.0.mca'), buildRegion(NETHER_CHUNKS));

fs.writeFileSync(CFG_PATH, JSON.stringify({ gameDir: fixture, username: 'SaveTest' }));

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  cond ? pass++ : fail++;
}

eval(fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8'));

(async () => {
  try {
    /* ===== T1 存档列表与元信息解析 ===== */
    const r = await handlers['saves:list']({});
    ok(r.ok && r.saves.length === 3, 'T1 存档列表（全局×2 + 版本隔离×1）', 'count=' + (r.saves && r.saves.length));
    const w = r.saves.find(s => s.name === '测试世界');
    ok(!!w, 'T1b 找到测试世界');
    if (w) {
      ok(w.levelName === '测试世界' && w.seed === SEED && w.mcVersion === '1.20.1', 'T1c level.dat 解析（名称/种子/版本）',
        JSON.stringify({ n: w.levelName, seed: w.seed, ver: w.mcVersion }));
      ok(w.spawn && w.spawn.x === 8 && w.spawn.z === 8, 'T1d 生成点解析', JSON.stringify(w.spawn));
      ok(w.day === DAY, 'T1e 游戏天数 = DayTime/24000', 'day=' + w.day);
      ok(w.gameType === 1 && w.hardcore === false, 'T1f 模式/硬核标记');
      ok(w.icon && w.icon.startsWith('data:image/png;base64,'), 'T1g 存档 icon.png 读取');
      ok(w.hasRegion && w.regions === 1, 'T1h region 统计', 'regions=' + w.regions);
      ok(w.size > 0, 'T1i 存档体积统计', 'size=' + w.size);
    }
    const iw = r.saves.find(s => s.instance === '1.20.1-Fabric');
    ok(!!iw, 'T1j 版本隔离存档带实例标记', iw && iw.instance);

    /* ===== T5 新格式（1.21.9+）存档：种子在 world_gen_settings.dat、region 在 dimensions/ 下 ===== */
    const nw = r.saves.find(s => s.name === '新格式世界');
    ok(!!nw, 'T5 发现新格式存档');
    if (nw) {
      ok(nw.seed === NEW_SEED, 'T5b 新格式种子从 world_gen_settings.dat 读出（负数 Long）', String(nw.seed));
      ok(nw.levelName === '新格式世界' && nw.mcVersion === '26.3', 'T5c 新格式名称/版本解析', JSON.stringify({ n: nw.levelName, v: nw.mcVersion }));
      ok(nw.spawn && nw.spawn.x === 8 && nw.spawn.y === 64 && nw.spawn.z === 8, 'T5d 新格式生成点 spawn.pos 解析', JSON.stringify(nw.spawn));
      ok(nw.day === 194, 'T5e 新格式天数 = Time/24000', 'day=' + nw.day);
      ok(nw.difficulty === 2 && nw.difficultyName === 'normal' && !nw.hardcore, 'T5f difficulty_settings 解析（normal→2）', JSON.stringify({ d: nw.difficulty, n: nw.difficultyName }));
      ok(nw.hasRegion && Array.isArray(nw.dims) && nw.dims.length === 2, 'T5g 识别新布局两个维度', JSON.stringify(nw.dims));
      const pvN = await handlers['saves:preview']({}, { path: newDir });
      ok(pvN.ok && pvN.dim === 'overworld', 'T5h 新格式默认渲染主世界', pvN.ok ? 'dim=' + pvN.dim : pvN.error);
      ok(pvN.ok && pvN.spawnPx && pvN.spawnPx.x >= 0, 'T5i 主世界绘制生成点标记', JSON.stringify(pvN.spawnPx));
      const pvNe = await handlers['saves:preview']({}, { path: newDir, dim: 'the_nether' });
      ok(pvNe.ok && pvNe.dim === 'the_nether' && pvNe.dimLabel === '下界' && pvNe.chunksLoaded === 1, 'T5j 按维度渲染（下界）',
        pvNe.ok ? JSON.stringify({ dim: pvNe.dim, label: pvNe.dimLabel, loaded: pvNe.chunksLoaded }) : pvNe.error);
      ok(pvNe.ok && !pvNe.spawnPx, 'T5k 非主世界不画生成点');
    }

    /* ===== T2 地图预览渲染 ===== */
    const pv = await handlers['saves:preview']({}, { path: worldDir });
    ok(pv.ok, 'T2 预览渲染成功', pv.error || '');
    if (pv.ok) {
      ok(pv.w === 32 && pv.h === 32, 'T2b 尺寸 = 2×2 区块 × 16', pv.w + 'x' + pv.h);
      ok(pv.chunksLoaded === 4, 'T2c 已加载区块计数', 'loaded=' + pv.chunksLoaded);
      ok(!!pv.usedHeightmap, 'T2d 走高度图路径（1.14+ 存档）');
      ok(pv.minH >= 0 && pv.maxH > pv.minH, 'T2e 高度范围合理', pv.minH + '~' + pv.maxH);
      const b64 = pv.png.split(',')[1];
      const png = Buffer.from(b64, 'base64');
      ok(png.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'T2f PNG 签名正确');
      /* 解出 IDAT 校验像素（PNG 结构：8 签名 + IHDR(25) + IDAT ...） */
      let off = 8, idat = Buffer.alloc(0), ihdrOk = false;
      while (off < png.length) {
        const len = png.readUInt32BE(off), type = png.toString('ascii', off + 4, off + 8);
        const data = png.subarray(off + 8, off + 8 + len);
        if (type === 'IHDR') ihdrOk = (data.readUInt32BE(0) === 32 && data.readUInt32BE(4) === 32);
        if (type === 'IDAT') idat = Buffer.concat([idat, data]);
        if (type === 'IEND') break;
        off += 12 + len;
      }
      ok(ihdrOk, 'T2g IHDR 声明 32×32');
      let colors = 0, waterPx = 0, landPx = 0;
      try {
        const raw = zlib.inflateSync(idat);
        const seen = new Set();
        for (let y = 0; y < 32; y++) {
          const rowStart = y * (32 * 4 + 1) + 1;
          for (let x = 0; x < 32; x++) {
            const o = rowStart + x * 4;
            const r0 = raw[o], g0 = raw[o + 1], b0 = raw[o + 2];
            seen.add(r0 + ',' + g0 + ',' + b0);
            if (b0 > r0 + 30 && b0 > g0) waterPx++;
            if (g0 >= r0 && g0 > b0) landPx++;
          }
        }
        colors = seen.size;
      } catch (e) { console.log('  解压 IDAT 失败:', e.message); }
      ok(colors > 8, 'T2h 像素颜色丰富（非空白图）', 'distinct=' + colors);
      ok(waterPx > 10, 'T2i 水体被识别并渲染为蓝色', 'waterPx=' + waterPx);
      ok(landPx > 10, 'T2j 陆地渲染', 'landPx=' + landPx);
      const outDir = path.join(__dirname, 'out');
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'save-preview.png'), png);
      console.log('  → 预览图已写出: qa/out/save-preview.png');
    }

    /* ===== T3 删除安全校验 ===== */
    const bad1 = await handlers['saves:delete']({}, { path: fixture });
    ok(!bad1.ok && /不是存档目录|不在游戏目录/.test(bad1.error), 'T3 拒绝删除非存档目录', bad1.error);
    const bad2 = await handlers['saves:delete']({}, { path: path.join(fixture, 'saves', '不存在') });
    ok(!bad2.ok && /不是有效存档/.test(bad2.error), 'T3b 拒绝删除无效存档', bad2.error);
    const bad3 = await handlers['saves:delete']({}, { path: 'D:\\Windows\\saves\\x' });
    ok(!bad3.ok && /不在游戏目录/.test(bad3.error), 'T3c 拒绝删除游戏目录之外', bad3.error);
    const good = await handlers['saves:delete']({}, { path: worldDir });
    ok(good.ok && trashed.length === 1 && trashed[0] === worldDir, 'T3d 合法存档走回收站删除', 'trashed=' + trashed.length);

    /* ===== T4 无区块存档的兜底提示 ===== */
    const pv2 = await handlers['saves:preview']({}, { path: instWorldDir });
    ok(!pv2.ok && (pv2.noRegion || /区块/.test(pv2.error)), 'T4 无 region 时给出明确提示', pv2.error);

    /* ===== T6 实时检测：预览每次都现场扫 region 目录，不吃任何缓存 =====
       用户要求「每次存档预览都自动检测区块文件，不用存缓存」—— 这条断言就是那个要求的地基：
       在「列表刚扫过、并且说这个存档没有区块」之后往磁盘里补区块文件，同一个进程里再预览
       必须立刻能看到。谁要是给 saves:preview 加了记忆化 / 复用 saves:list 的结果，这里立刻红。 */
    const l0 = await handlers['saves:list']({});
    const iw0 = l0.saves.find(s => s.name === '实例世界');
    ok(iw0 && !iw0.hasRegion, 'T6a 前置：此刻列表里「实例世界」确实没有区块（缓存若存在一定已填好）');
    fs.writeFileSync(path.join(instWorldDir, 'region', 'r.0.0.mca'), buildRegion(CHUNKS));
    const t6a = await handlers['saves:preview']({}, { path: instWorldDir });
    ok(t6a.ok && t6a.chunksLoaded === 4, 'T6b 扫描之后新写入的 region 立刻能被预览读到（无缓存）',
      t6a.ok ? 'loaded=' + t6a.chunksLoaded : t6a.error);
    ok(t6a.ok && t6a.regions === 1 && Array.isArray(t6a.dims) && t6a.dims.length === 1,
      'T6c regions / dims 来自本次现场扫描', t6a.ok ? JSON.stringify(t6a.dims) : t6a.error);
    /* 再加一个区块文件 + 新建下界维度目录：同一份「列表快照」下，计数与维度都该跟着变 */
    fs.writeFileSync(path.join(instWorldDir, 'region', 'r.1.0.mca'), buildRegion(flatChunks(2, 32)));
    fs.mkdirSync(path.join(instWorldDir, 'DIM-1', 'region'), { recursive: true });
    fs.writeFileSync(path.join(instWorldDir, 'DIM-1', 'region', 'r.0.0.mca'), buildRegion(NETHER_CHUNKS));
    const t6c = await handlers['saves:preview']({}, { path: instWorldDir });
    ok(t6c.ok && t6c.regions === 2, 'T6d 新增区块文件后 regions 立刻变化（1 → 2）', 'regions=' + (t6c && t6c.regions));
    ok(t6c.ok && Array.isArray(t6c.dims) && t6c.dims.length === 2, 'T6e 新建的下界维度目录立刻出现在维度列表', JSON.stringify(t6c && t6c.dims));
    ok(t6c.ok && typeof t6c.scannedAt === 'number' && Date.now() - t6c.scannedAt < 60000,
      'T6f 返回本次检测时间戳 scannedAt（界面用来显示新鲜度）', String(t6c && t6c.scannedAt));
    const l1 = await handlers['saves:list']({});
    const iw1 = l1.saves.find(s => s.name === '实例世界');
    /* 注意两个 regions 的口径不同：预览给的是「当前维度」的文件数（2），列表给的是各维度**合计**（2+1=3） */
    ok(iw1 && iw1.hasRegion && iw1.regions === 3, 'T6g 重新调用 saves:list 同样看得到新区块（列表也不缓存跨调用结果）',
      iw1 ? 'regions=' + iw1.regions : '未找到');

    console.log('----\nRESULT: ' + pass + ' pass, ' + fail + ' fail');
  } finally {
    if (cfgBackup !== null) fs.writeFileSync(CFG_PATH, cfgBackup);
    else { try { fs.unlinkSync(CFG_PATH); } catch (_) {} }
    fs.rmSync(fixture, { recursive: true, force: true });
  }
  process.exit(fail ? 1 : 0);
})().catch(e => {
  if (cfgBackup !== null) fs.writeFileSync(CFG_PATH, cfgBackup); else { try { fs.unlinkSync(CFG_PATH); } catch (_) {} }
  fs.rmSync(fixture, { recursive: true, force: true });
  console.error('FATAL', e);
  process.exit(1);
});
