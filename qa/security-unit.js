'use strict';
/* Minecraft2Shell / Java4Shell 安全判定单测（离线）：node qa/security-unit.js */
const S = require('../src/security-core');
const M = require('../src/security-main');
const fs = require('fs');
const path = require('path');
const os = require('os');
const ok = (c, m, extra) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m + (extra !== undefined ? ' [' + extra + ']' : ''));
  if (!c) process.exitCode = 1;
};

ok(S.parseMcVersion('26.3').major === 26 && S.parseMcVersion('26.1.2').patch === 2 &&
   S.parseMcVersion('1.21.1').minor === 21 && S.parseMcVersion('1.20.5').patch === 5,
  'S1 版本号解析');
ok(S.cmpNums('21.0.13.1', '21.0.13') > 0 && S.cmpNums('17.0.20', '17.0.21.1') < 0 &&
   S.cmpNums('21.0.13.1', '21.0.13.1') === 0, 'S2 四段版本比较');

ok(JSON.stringify(S.expectedFreetype('26.3')) === JSON.stringify(['3.4.3-mojang-2.15.0']) &&
   JSON.stringify(S.expectedFreetype('26.4')) === JSON.stringify(['3.4.3-mojang-2.15.0']) &&
   JSON.stringify(S.expectedFreetype('26.2')) === JSON.stringify(['3.4.1-mojang-2.15.0.3']) &&
   JSON.stringify(S.expectedFreetype('26.1.2')) === JSON.stringify(['3.4.1-mojang-2.15.0.3']),
  'S3 26.x 各分支期望修复库精确对应');
ok(S.mcRisk('26.3').level === 'patch-available' && S.mcRisk('1.21.1').level === 'unpatched-upstream' &&
   S.mcRisk('1.20.5').level === 'unpatched-upstream' && S.mcRisk('1.20.4').level === 'not-affected' &&
   S.mcRisk('1.19.2').level === 'not-affected', 'S4 版本风险区间');

ok(S.freetypeStatus(['3.4.3-mojang-2.15.0'], '26.3').level === 'safe' &&
   S.freetypeStatus(['3.4.1-mojang-2.15.0.3'], '26.1.2').level === 'safe' &&
   S.freetypeStatus(['3.4.1-mojang-2.15.0.3'], '26.3').level === 'needs-refresh',
  'S5 修复库分支不能串用');
ok(S.freetypeStatus(['3.3.3'], '26.3').level === 'needs-refresh' &&
   S.freetypeStatus([], '26.3').level === 'needs-refresh' &&
   S.freetypeStatus(['3.3.3'], '1.21.1').level === 'unpatched-upstream' &&
   S.freetypeStatus([], '1.20.4').level === 'not-affected', 'S6 磁盘库状态判定');

ok(S.freetypeFromJson({ libraries: [{ name: 'org.lwjgl:lwjgl:3.3.3' },
  { downloads: { artifact: { path: 'org/lwjgl/lwjgl-freetype/3.4.3-mojang-2.15.0/lwjgl-freetype-3.4.3-mojang-2.15.0.jar' } } }] })
  === '3.4.3-mojang-2.15.0' &&
  S.freetypeFromJson({ libraries: [{ name: 'org.lwjgl:lwjgl-freetype:3.3.3' }] }) === '3.3.3',
  'S7 从版本 JSON 提取字体库版本（name 与 downloads.path 两种形态）');

ok(S.javaRisk('17.0.21.1').level === 'safe' && S.javaRisk('21.0.13.1').level === 'safe' &&
   S.javaRisk('25.0.5.1').level === 'safe' && S.javaRisk('25.0.5.2').level === 'safe',
  'S8 Java4Shell 修复基线通过');
ok(S.javaRisk('17.0.20.1').level === 'needs-update' && S.javaRisk('21.0.12').level === 'needs-update' &&
   S.javaRisk('25.0.4').level === 'needs-update' && S.javaRisk('1.8.0_402').level === 'needs-update' &&
   S.javaRisk('unknown').level === 'unknown', 'S9 Java4Shell 低版本/未知判定');

/* ---------- 主进程扫描 / 刷新（离线，临时目录） ---------- */
(async () => {
  const gd = fs.mkdtempSync(path.join(os.tmpdir(), 'xlc-sec-'));
  const put = (rel, obj) => { const f = path.join(gd, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(obj)); };
  put('versions/26.3/26.3.json', { id: '26.3', libraries: [{ name: 'org.lwjgl:lwjgl-freetype:3.3.3' }] });
  put('versions/26.3-Fabric/26.3-Fabric.json', { id: '26.3-Fabric', inheritsFrom: '26.3', mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient' });
  put('versions/1.21.1/1.21.1.json', { id: '1.21.1', libraries: [{ name: 'org.lwjgl:lwjgl-freetype:3.3.3' }] });
  put('versions/1.20.1/1.20.1.json', { id: '1.20.1' });
  fs.mkdirSync(path.join(gd, 'libraries/org/lwjgl/lwjgl-freetype/3.3.3'), { recursive: true });
  fs.mkdirSync(path.join(gd, 'libraries/org/lwjgl/lwjgl-freetype/3.4.3-mojang-2.15.0'), { recursive: true });

  const scan = await M.scan({
    gameDir: gd, config: {},
    detectJava: () => [
      { path: 'C:/java17/bin/javaw.exe', ver: '17.0.20', major: 17 },
      { path: 'C:/java21/bin/javaw.exe', ver: '21.0.13.1', major: 21 }
    ]
  });
  const byId = Object.fromEntries(scan.instances.map(i => [i.id, i]));
  ok(byId['26.3'].level === 'safe' && byId['26.3-Fabric'].level === 'safe' && byId['26.3-Fabric'].rootId === '26.3',
    'S10 扫描：26.3 与继承实例按修复库判安全', byId['26.3-Fabric'].rootId);
  ok(byId['1.21.1'].level === 'unpatched-upstream' && byId['1.20.1'].level === 'not-affected',
    'S11 扫描：1.21.1 未修需策略防护、1.20.1 不受影响');
  ok(scan.javaNeedsUpdate === 1 && scan.javas.length === 2, 'S12 扫描：Java4Shell 基线检出 1 个待升级');

  const fixedJson = { id: '26.3', libraries: [{ name: 'org.lwjgl:lwjgl-freetype:3.4.3-mojang-2.15.0' }] };
  const ref = await M.refreshRoot({
    gameDir: gd,
    manifestUrl: 'https://fake/manifest.json',
    fetchJson: async (u) => u.endsWith('manifest.json')
      ? { versions: [{ id: '26.3', url: 'https://fake/26.3.json' }] }
      : fixedJson
  }, '26.3');
  const after = JSON.parse(fs.readFileSync(path.join(gd, 'versions/26.3/26.3.json'), 'utf8'));
  ok(ref.ok && ref.changed && S.freetypeFromJson(after) === '3.4.3-mojang-2.15.0',
    'S13 刷新：写入修复版版本 JSON', ref.jsonFreetype);
  ok(fs.readdirSync(path.join(gd, 'versions/26.3')).some(f => f.startsWith('26.3.json.xlc-bak-')),
    'S14 刷新：旧版本 JSON 已备份');
  const bad = await M.refreshRoot({ gameDir: gd, manifestUrl: 'x', fetchJson: async () => ({ versions: [] }) }, '26.3');
  ok(bad.ok === false && !!bad.error, 'S15 刷新：清单缺失条目安全失败');
  fs.rmSync(gd, { recursive: true, force: true });

  /* 后台自动识别 + 更新（刷新清单 + 预下载修复库） */
  const gd2 = fs.mkdtempSync(path.join(os.tmpdir(), 'xlc-sec-auto-'));
  put2(gd2, 'versions/26.3/26.3.json', { id: '26.3', libraries: [{ name: 'org.lwjgl:lwjgl-freetype:3.3.3' }] });
  put2(gd2, 'versions/26.3-Fabric/26.3-Fabric.json', { id: '26.3-Fabric', inheritsFrom: '26.3' });
  put2(gd2, 'versions/1.21.1/1.21.1.json', { id: '1.21.1', libraries: [{ name: 'org.lwjgl:lwjgl-freetype:3.3.3' }] });
  put2(gd2, 'versions/1.20.1/1.20.1.json', { id: '1.20.1' });
  fs.mkdirSync(path.join(gd2, 'libraries/org/lwjgl/lwjgl-freetype/3.3.3'), { recursive: true });
  const art = {
    url: 'https://fake/freetype.jar', sha1: 'abc', size: 123,
    path: 'org/lwjgl/lwjgl-freetype/3.4.3-mojang-2.15.0/lwjgl-freetype-3.4.3-mojang-2.15.0.jar'
  };
  const fixed = { id: '26.3', libraries: [{ name: 'org.lwjgl:lwjgl-freetype:3.4.3-mojang-2.15.0', downloads: { artifact: art } }] };
  const downloads = [];
  const auto = await M.autoRepair({
    gameDir: gd2,
    manifestUrls: ['https://bad/manifest.json', 'https://good/manifest.json'],
    fetchJson: async (u) => u.includes('bad') ? { versions: [] } : (u.endsWith('manifest.json')
      ? { versions: [{ id: '26.3', url: 'https://good/26.3.json' }] } : fixed),
    downloadTo: async (url, dest, sha1) => {
      downloads.push({ url, dest, sha1 });
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, 'x'.repeat(123));
    },
    log: () => {}
  });
  ok(auto.refreshed === 1 && auto.downloaded === 1 && auto.errors.length === 0 &&
     S.freetypeFromJson(JSON.parse(fs.readFileSync(path.join(gd2, 'versions/26.3/26.3.json'), 'utf8'))) === '3.4.3-mojang-2.15.0',
    'S16 后台自动识别并刷新清单（双源兜底）', JSON.stringify({ refreshed: auto.refreshed, downloaded: auto.downloaded }));
  ok(downloads.length === 1 && downloads[0].sha1 === 'abc' && downloads[0].dest.includes('3.4.3-mojang-2.15.0'),
    'S17 后台预下载修复字体库到 libraries/');
  ok(auto.unpatched.includes('1.21.1') && !auto.unpatched.includes('1.20.1'),
    'S18 未修版本线只识别记录，不误改', auto.unpatched.join(','));
  fs.rmSync(gd2, { recursive: true, force: true });
})();
function put2(gd, rel, obj) { const f = path.join(gd, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(obj)); }
