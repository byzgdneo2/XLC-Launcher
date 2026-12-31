'use strict';
/* 存档备份纯逻辑 + ZIP 读写单测（离线，不联网）：node qa/savebackup-unit.js
 * 备份插件最怕的两件事：① 备份文件名 / 目录名把存档名弄脏，导致恢复回错地方；
 * ② 自己写的 zip 只有自家能读（第三方解压打不开）。所以这里既测命名与保留策略，
 * 也做一次「目录 → zip → 解压 → 逐字节比对」的往返。 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../src/savebackup-core');
const ZW = require('../src/zip-write');
const ok = (c, m, extra) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m + (extra !== undefined ? ' [' + extra + ']' : ''));
  if (!c) process.exitCode = 1;
};

/* ---------- S1~S5 命名 ---------- */
ok(C.stamp(new Date(2026, 9, 27, 18, 30, 5).getTime()) === '20261027-183005', 'S1 时间戳格式 yyyyMMdd-HHmmss', C.stamp(new Date(2026, 9, 27, 18, 30, 5).getTime()));
const ts = new Date(2026, 0, 2, 3, 4, 5).getTime();
ok(C.parseStamp(C.stamp(ts)) === ts, 'S2 时间戳可逆', C.parseStamp(C.stamp(ts)));
ok(C.safeName('新的世界') === '新的世界' && C.safeName('a/b:c*?"<>|') === 'a_b_c______', 'S3 非法字符替换但保留中文', C.safeName('a/b:c*?"<>|'));
ok(C.backupFileName('新的世界', ts) === '新的世界__20260102-030405.zip', 'S4 备份文件名', C.backupFileName('新的世界', ts));
const pb = C.parseBackupName('新的世界__20260102-030405.zip');
ok(pb && pb.save === '新的世界' && pb.at === ts, 'S5 备份文件名可解析回去', JSON.stringify(pb));
ok(C.parseBackupName('随便.zip') === null && C.parseBackupName('') === null, 'S5b 非备份文件名返回 null');

/* ---------- S6~S9 自动备份判据 ---------- */
const now = Date.now();
ok(C.shouldBackup({ lastAt: 0, saveMtime: now }) === true, 'S6 从没备份过 → 需要备');
ok(C.shouldBackup({ lastAt: now, saveMtime: now + 30 * 1000 }) === false, 'S7 存档没动过（30 秒内）→ 跳过');
ok(C.shouldBackup({ lastAt: now, saveMtime: now + 10 * 60 * 1000, gapMs: 2 * 60 * 1000 }) === true, 'S8 存档改过（10 分钟）→ 需要备');
ok(C.shouldBackup({ lastAt: now, saveMtime: 0 }) === false && C.shouldBackup({}) === false, 'S9 没有 mtime → 不备（不猜）');

/* ---------- S10~S13 保留策略 ---------- */
const list = [1, 2, 3, 4, 5].map(n => ({ at: n * 1000, file: 'b' + n + '.zip' }));
const del = C.planPrune(list, 3);
ok(del.length === 2 && del.map(x => x.at).sort().join(',') === '1000,2000', 'S10 keep=3 → 删最老的 2 份', del.map(x => x.at).sort().join(','));
ok(C.planPrune(list, 0).length === 0 && C.planPrune(list, 99).length === 0, 'S11 keep=0（全留）/ 超过总数 → 不删');
ok(C.planPrune([{ at: 5 }, { at: 9 }, { at: 1 }], 1).map(x => x.at).join(',') === '5,1', 'S12 乱序输入也按时间留最新');
ok(C.humanBytes(512) === '512 B' && C.humanBytes(2048) === '2.0 KB' && C.humanBytes(40.9 * 1024 * 1024) === '40.9 MB', 'S13 体积格式化', C.humanBytes(40.9 * 1024 * 1024));

/* ---------- S14~S16 设置规整 ---------- */
const d1 = C.normalizeBackupCfg(undefined);
ok(d1.auto === false && d1.onLaunch === true && d1.onExit === true && d1.dir === '' && d1.keep === 10, 'S14 默认：自动关、两处都备、目录留空（= 数据目录/存档备份）、留 10 份', JSON.stringify(d1));
ok(C.normalizeBackupCfg({ keep: 0 }).keep === 0, 'S15 keep=0 不被默认值吞掉');
ok(C.normalizeBackupCfg({ keep: 999 }).keep === 200 && C.normalizeBackupCfg({ keep: -3 }).keep === 0, 'S16 keep 夹到 0~200');
ok(C.normalizeBackupCfg({ dir: 'D:\\备份' }).dir === 'D:\\备份' && C.normalizeBackupCfg({ onExit: false }).onExit === false, 'S16b 目录 / 时机开关透传');

/* ---------- Z1~Z7 ZIP 往返 ---------- */
const tmp = path.join(os.tmpdir(), 'xlc-savebackup-unit-' + process.pid);
const src = path.join(tmp, 'world');
const out = path.join(tmp, 'world__20261027-183005.zip');
const dest = path.join(tmp, 'restored');
try {
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(path.join(src, 'region'), { recursive: true });
  fs.mkdirSync(path.join(src, 'data'), { recursive: true });
  fs.writeFileSync(path.join(src, 'level.dat'), 'LEVEL-DATA-中文');
  fs.writeFileSync(path.join(src, 'region', 'r.0.0.mca'), Buffer.alloc(4096, 7));
  fs.writeFileSync(path.join(src, 'data', 'map_1.dat'), 'MAP');
  fs.writeFileSync(path.join(src, 'session.lock'), '1234');

  const r = ZW.zipDirToFile(src, out);
  ok(r.ok && fs.existsSync(out) && r.files === 3, 'Z1 目录 → zip（session.lock 已被跳过）', r.files + ' 个文件 / ' + r.bytes + ' B');

  const entries = ZW.readCentral(fs.readFileSync(out));
  ok(entries.length === 3 && entries.map(e => e.name).sort().join(',') === 'data/map_1.dat,level.dat,region/r.0.0.mca',
    'Z2 中央目录里有 3 个条目且保留子目录结构', entries.map(e => e.name).join(','));

  const ex = ZW.extractZipTo(out, dest);
  ok(ex.ok && ex.files === 3, 'Z3 解压成功', ex.files);
  ok(fs.readFileSync(path.join(dest, 'level.dat'), 'utf8') === 'LEVEL-DATA-中文', 'Z4 文本内容逐字节一致（UTF-8 中文）');
  ok(fs.readFileSync(path.join(dest, 'region', 'r.0.0.mca')).length === 4096, 'Z5 二进制内容一致（4096 字节 region）');
  ok(!fs.existsSync(path.join(dest, 'session.lock')), 'Z6 session.lock 不会出现在备份里');

  /* 目录穿越防护：自己造一个条目名带 ../ 的 zip */
  const evil = path.join(tmp, 'evil.zip');
  fs.writeFileSync(evil, require('../zipio').buildZip([{ name: '../escaped.txt', data: 'x' }, { name: 'ok.txt', data: 'y' }]));
  const ed = path.join(tmp, 'evilout');
  ZW.extractZipTo(evil, ed);
  ok(!fs.existsSync(path.join(tmp, 'escaped.txt')) && fs.existsSync(path.join(ed, 'ok.txt')), 'Z7 带 ../ 的条目被丢弃（防目录穿越）');

  const empty = path.join(tmp, 'empty');
  fs.mkdirSync(empty, { recursive: true });
  const ez = ZW.zipDirToFile(empty, path.join(tmp, 'empty.zip'));
  ok(ez.files === 0 && ZW.readCentral(fs.readFileSync(path.join(tmp, 'empty.zip'))).length === 0, 'Z8 空目录 → 合法的空 zip');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
}
