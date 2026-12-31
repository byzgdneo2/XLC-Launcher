/* 存档夹具构造工具（qa/saves-smoke.js 与 qa/e2e-saves-ui.js 共用）
 * 合成最小可用的 level.dat（gzip 压 NBT）与 region/*.mca（含高度图的区块），
 * 让「存档列表解析 / 已加载区块预览」这类只读逻辑能在没有真实存档的情况下被测到。
 * 只用 Node 内置模块，不依赖 electron —— 两个调用方一个在纯 node 里跑、一个给 Electron 备夹具。
 *
 * 注意：这是**夹具生成器**，不是游戏存档解析器；主进程的解析实现在 main.js（nbtParse 等）。
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

/* ---------- 极简 NBT 编码器 ---------- */
function nbtStr(s) { const b = Buffer.from(s, 'utf8'); const l = Buffer.alloc(2); l.writeUInt16BE(b.length); return Buffer.concat([l, b]); }
function nbtVal(type, v) {
  if (type === 1) return Buffer.from([v & 0xff]);
  if (type === 3) { const b = Buffer.alloc(4); b.writeInt32BE(v); return b; }
  if (type === 4) { const b = Buffer.alloc(8); b.writeBigInt64BE(BigInt(v)); return b; }
  if (type === 5) { const b = Buffer.alloc(4); b.writeFloatBE(v); return b; }
  if (type === 8) return nbtStr(String(v));
  if (type === 9) { const et = v[0]; const items = v[1]; const h = Buffer.alloc(5); h.writeInt8(et); h.writeInt32BE(items.length, 1); return Buffer.concat([h, ...items.map(x => nbtVal(et, x))]); }
  if (type === 12) { const h = Buffer.alloc(4); h.writeInt32BE(v.length); return Buffer.concat([h, ...v.map(x => { const b = Buffer.alloc(8); b.writeBigInt64BE(BigInt(x)); return b; })]); }
  if (type === 10) {
    const parts = [];
    for (const k of Object.keys(v)) { parts.push(Buffer.from([v[k][0]]), nbtStr(k), nbtVal(v[k][0], v[k][1])); }
    parts.push(Buffer.from([0]));
    return Buffer.concat(parts);
  }
  throw new Error('未支持类型 ' + type);
}
/* root（type 10 + 空名）→ 完整 NBT 文档 */
function nbtDoc(root) {
  return Buffer.concat([Buffer.from([10]), nbtStr(''), nbtVal(10, root)]);
}
/* 9bit × 7/长 的高度图编码（1.14+ 的 MOTION_BLOCKING / OCEAN_FLOOR 都是这个格式） */
function encodeHeightmap(vals) {
  const longs = [];
  for (let l = 0; l < 36; l++) {
    let v = 0n;
    for (let k = 0; k < 7; k++) {
      const i = l * 7 + k;
      const val = i < 256 ? BigInt(vals[i] & 0x1FF) : 0n;
      v |= val << BigInt(k * 9);
    }
    longs.push(v);
  }
  return longs;
}
/* chunks: [{cx,cz,data}] → r.<cx>>5>.<cz>>5>.mca 的完整字节（头部 1024 项位置表 + 数据扇区） */
function buildRegion(chunks) {
  const header = Buffer.alloc(8192);
  const blobs = [];
  let sector = 2;
  chunks.forEach((c) => {
    const comp = zlib.deflateSync(c.data);
    const rec = Buffer.concat([(() => { const b = Buffer.alloc(4); b.writeUInt32BE(comp.length); return b; })(), Buffer.from([2]), comp]);
    const sectors = Math.ceil(rec.length / 4096);
    const lx = ((c.cx % 32) + 32) % 32, lz = ((c.cz % 32) + 32) % 32;
    const idx = lz * 32 + lx;
    header.writeUIntBE((sector << 8) | sectors, idx * 4, 4);
    blobs.push({ sector, buf: rec, sectors });
    sector += sectors;
  });
  const out = Buffer.alloc(sector * 4096);
  header.copy(out, 0);
  for (const b of blobs) b.buf.copy(out, b.sector * 4096);
  return out;
}
/* 一个区块的 NBT（只有高度图，够渲染用）：cx/cz 是区块坐标 */
function chunkNbt(cx, cz, heights) {
  const hb = heights || new Array(256).fill(64);
  const of = hb.slice();
  return nbtDoc({
    Heightmaps: [10, { MOTION_BLOCKING: [12, encodeHeightmap(hb)], OCEAN_FLOOR: [12, encodeHeightmap(of)] }],
    xPos: [3, cx], zPos: [3, cz]
  });
}
/* n×n 的平铺区块（默认 2×2，与 saves-smoke 的 T2 断言一致） */
function flatChunks(n, base) {
  n = n || 2; base = base || 0;
  const out = [];
  for (let cz = 0; cz < n; cz++) for (let cx = 0; cx < n; cx++) out.push({ cx: base + cx, cz, data: chunkNbt(base + cx, cz) });
  return out;
}
/* 旧格式（1.20 时代）level.dat：名称 / 种子 / 生成点 / 天数 / 模式 都在 Data 下 */
function oldLevelDat(opt) {
  opt = opt || {};
  return zlib.gzipSync(nbtDoc({
    Data: [10, {
      LevelName: [8, String(opt.levelName || '世界')],
      LastPlayed: [4, opt.lastPlayed || 1790000000000],
      Version: [10, { Name: [8, String(opt.mcVersion || '1.20.1')], Id: [3, 3465] }],
      RandomSeed: [4, opt.seed === undefined ? '123456789' : opt.seed],
      SpawnX: [3, opt.spawnX === undefined ? 8 : opt.spawnX],
      SpawnY: [3, 70],
      SpawnZ: [3, opt.spawnZ === undefined ? 8 : opt.spawnZ],
      DayTime: [4, (opt.day === undefined ? 42 : opt.day) * 24000 + 5000],
      GameType: [3, opt.gameType === undefined ? 1 : opt.gameType],
      Hardcore: [1, 0],
      Difficulty: [1, 2]
    }]
  }));
}
/* 造一个存档目录：<parent>/<名字>/level.dat [+ region/r.0.0.mca] [+ icon.png]
 * opt.region === false  → 连 region 目录都不建（从未进过世界的存档）
 * opt.emptyRegion === true → 建空 region 目录（进过世界但没存过区块，最容易被缓存坑到的形态） */
function makeWorld(parentDir, name, opt) {
  opt = opt || {};
  const dir = path.join(parentDir, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'level.dat'), oldLevelDat(Object.assign({ levelName: name }, opt)));
  if (opt.region !== false) {
    fs.mkdirSync(path.join(dir, 'region'), { recursive: true });
    if (!opt.emptyRegion) {
      fs.writeFileSync(path.join(dir, 'region', 'r.0.0.mca'),
        buildRegion(opt.chunks || flatChunks(2)));
    }
  }
  if (opt.iconPng) fs.writeFileSync(path.join(dir, 'icon.png'), opt.iconPng);
  return dir;
}

module.exports = { nbtStr, nbtVal, nbtDoc, encodeHeightmap, buildRegion, chunkNbt, flatChunks, oldLevelDat, makeWorld };
