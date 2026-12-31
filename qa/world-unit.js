'use strict';
/* 世界（存档）下载单测（离线，不联网）：node qa/world-unit.js
 *
 * 守的是「装世界」这一步最容易出事的地方：
 *   ① 名字清洗（Windows 非法字符 / 结尾点空格 / 超长），不然 saves 下建不出目录；
 *   ② zip 里 level.dat 到底在第几层（根 / 一层目录 / 外面又套了一层），剥错一层就会
 *      在 saves 里留一个打不开的世界；
 *   ③ 同名避让（绝不覆盖用户已有存档）；
 *   ④ 流式解压真的把文件写对、且拦住 ../ 越界条目。
 * 解压用 buildZip 现场造包，和线上 zip 同一套中央目录格式。 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildZip } = require('../zipio');
const W = require('../src/world-core');

const ok = (c, m, extra) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m + (extra !== undefined ? ' [' + extra + ']' : ''));
  if (!c) process.exitCode = 1;
};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xlc-world-unit-'));

/* ---------- W1~W5 名字清洗 ---------- */
ok(W.sanitizeName('SkyBlock 空岛') === 'SkyBlock 空岛', 'W1 正常名字原样保留');
ok(W.sanitizeName('a/b\\c:d*e?f"g<h>i|j') === 'a b c d e f g h i j',
  'W2 Windows 非法字符换成空格并压成一个', W.sanitizeName('a/b\\c:d*e?f"g<h>i|j'));
ok(W.sanitizeName('  我的世界...  ') === '我的世界', 'W3 首尾空格与结尾的点都去掉', W.sanitizeName('  我的世界...  '));
ok(W.sanitizeName('///') === 'World' && W.sanitizeName('') === 'World' && W.sanitizeName(null) === 'World',
  'W4 清完为空时兜底 World');
ok(W.sanitizeName('x'.repeat(120)).length === 60, 'W5 超长截到 60 字',
  W.sanitizeName('x'.repeat(120)).length);

/* ---------- W6~W10 level.dat 在哪一层 ---------- */
ok(W.detectPrefix(['level.dat', 'region/r.0.0.mca']) === '', 'W6 文件直接躺在包根 → 前缀为空');
ok(W.detectPrefix(['MyWorld/level.dat', 'MyWorld/region/r.0.0.mca']) === 'MyWorld/',
  'W7 常见形态：一层世界目录', W.detectPrefix(['MyWorld/level.dat', 'MyWorld/region/r.0.0.mca']));
ok(W.detectPrefix(['pack/MyWorld/level.dat', 'pack/MyWorld/region/r.0.0.mca']) === 'pack/MyWorld/',
  'W8 外面又套了一层包裹目录 → 剥到 level.dat 那一层', W.detectPrefix(['pack/MyWorld/level.dat']));
ok(W.detectPrefix(['readme.txt', 'icon.png']) === null, 'W9 没有 level.dat → null（不是存档）');
ok(W.detectPrefix(['World/level.dat', 'World/backup/old/level.dat']) === 'World/',
  'W10 多个 level.dat 取最浅的那个');
ok(W.detectPrefix(['World\\level.dat']) === 'World/', 'W10b 反斜杠分隔也能认');

/* ---------- W11~W14 重名避让 ---------- */
const taken = new Set(['空岛']);
ok(W.uniqueName('空岛', n => taken.has(n)) === '空岛 (2)', 'W11 同名 → 加序号 (2)');
taken.add('空岛 (2)');
ok(W.uniqueName('空岛', n => taken.has(n)) === '空岛 (3)', 'W12 (2) 也被占 → 继续往后找');
ok(W.uniqueName('新世界', n => taken.has(n)) === '新世界', 'W13 不冲突时原名不动');
ok(W.isZipLike('world.zip') && W.isZipLike('存档.ZIP') && W.isZipLike('a.jar') &&
   !W.isZipLike('world.rar') && !W.isZipLike('x.7z'),
  'W14 只认 zip/jar，rar/7z 提前拒绝');

/* ---------- W15~W19 流式解压 ---------- */
const zipPath = path.join(tmp, 'world.zip');
fs.writeFileSync(zipPath, buildZip([
  { name: 'World/level.dat', data: Buffer.from('LEVELDATA') },
  { name: 'World/region/r.0.0.mca', data: Buffer.from('REGION-BYTES'.repeat(100)) },
  { name: 'World/data/idcounts.dat', data: Buffer.from('') },
  { name: 'README.txt', data: Buffer.from('not part of the save') }
]));

(async () => {
  const names = await W.listNames(zipPath);
  ok(names.length === 4 && names.includes('World/level.dat'), 'W15 只读中央目录就能列出条目名', names.length);
  const prefix = W.detectPrefix(names);
  ok(prefix === 'World/', 'W16 从真实 zip 条目名认出前缀', prefix);

  const dest = path.join(tmp, 'saves', '空岛');
  const n = await W.extractZipStream(zipPath, dest, prefix);
  ok(n === 3, 'W17 前缀内 3 个文件都解出来了', n);
  ok(fs.readFileSync(path.join(dest, 'level.dat'), 'utf8') === 'LEVELDATA',
    'W18 level.dat 落在 dest 根上（没有多套一层 World/）');
  ok(fs.readFileSync(path.join(dest, 'region', 'r.0.0.mca'), 'utf8') === 'REGION-BYTES'.repeat(100),
    'W19 二进制内容完整（流式解压没截断）');
  ok(fs.existsSync(path.join(dest, 'data', 'idcounts.dat')) &&
     fs.statSync(path.join(dest, 'data', 'idcounts.dat')).size === 0,
    'W20 空文件也会建出来');
  ok(!fs.existsSync(path.join(dest, 'README.txt')) && !fs.existsSync(path.join(dest, 'World')),
    'W21 前缀外的文件 / 多余目录都没有被解出来');

  /* zip-slip：条目名带 ../ 必须被拦住，不能写到 dest 外面 */
  const evilZip = path.join(tmp, 'evil.zip');
  fs.writeFileSync(evilZip, buildZip([
    { name: 'W/level.dat', data: Buffer.from('x') },
    { name: 'W/../../escaped.txt', data: Buffer.from('escaped') }
  ]));
  const evilDest = path.join(tmp, 'evil-out');
  await W.extractZipStream(evilZip, evilDest, 'W/');
  ok(fs.existsSync(path.join(evilDest, 'level.dat')) &&
     !fs.existsSync(path.join(tmp, 'escaped.txt')) && !fs.existsSync(path.join(os.tmpdir(), 'escaped.txt')),
    'W22 ../ 条目被拦在目标目录外（zip-slip）');

  /* 坏包：不是 zip 就明确报错，别静默返回 0 */
  const badPath = path.join(tmp, 'bad.zip');
  fs.writeFileSync(badPath, Buffer.from('not a zip at all, just text'));
  let err = '';
  try { await W.listNames(badPath); } catch (e) { err = e.message; }
  ok(/ZIP|中央目录|空/.test(err), 'W23 不是 zip 时报错（不静默通过）', err);

  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  console.log('\n世界下载单测完成：' + (process.exitCode ? '有 FAIL' : '全过'));
})();
