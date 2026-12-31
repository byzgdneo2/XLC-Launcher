/* 整合包安装链路 UI 测试（以 LMC_SMOKE_UI_JS 在真实主进程里执行）
 * 场景由 qa/e2e-modpack.js 提供：本地「假 Mojang」+ 现场拼的 .mrpack。
 * 调 window.lmc.smokeMpLocal 直接进 installModrinthIndex（生产同一条链路），
 * 落盘事实由主进程回传（渲染层没有 fs / require）。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const PACK = 'D:/LMC启动器/qa/fixture-modpack-out/qa-pack.mrpack';

await sleep(1200);

/* ---- M1 安装一份整合包 ---- */
const r1 = await window.lmc.smokeMpLocal({ zip: PACK, name: 'QAPack' });
ok(r1.ok, 'M1 整合包安装成功', String(r1.error || '').slice(0, 80));
const vid = r1.versionId || '';
ok(vid === 'QAPack', 'M1b 实例名按整合包名生成', vid);
ok(r1.mods === 1, 'M1c 识别到 1 个整合包文件', 'mods=' + r1.mods);

/* ---- M2 mod 与 overrides 必须落在实例目录，而不是游戏根目录 ---- */
ok(/versions[\\/]QAPack$/.test(String(r1.instDir || '')), 'M2 安装目录是 versions/QAPack', String(r1.instDir || ''));
ok(Array.isArray(r1.modsOnDisk) && r1.modsOnDisk.indexOf('qa-mod.jar') >= 0,
  'M2b mod 落进实例的 mods/', JSON.stringify(r1.modsOnDisk));
ok(r1.rootModsExists === false, 'M2c 没有往游戏根目录扔 mods（两个整合包不会互相覆盖）');
ok(r1.configLanded === true, 'M2d overrides 覆盖到实例目录（config/qa.txt）');
ok(r1.versionJson === true, 'M2e 原版版本 json 已落盘');
ok(Array.isArray(r1.libOnDisk) && r1.libOnDisk.indexOf('org') >= 0,
  'M2f 依赖库落在游戏 libraries/', JSON.stringify(r1.libOnDisk));

/* ---- M3 装完即被判定为「隔离实例」：存档/配置不再和根目录混在一起 ---- */
const t = await window.lmc.worldTargetDir({ instance: 'QAPack' });
ok(t.ok && t.isolated === true, 'M3 装完的整合包被判定为隔离实例', 'isolated=' + t.isolated);
ok(/versions[\\/]QAPack[\\/]saves$/.test(String(t.dir || '')), 'M3b 它的存档目录在实例内', String(t.dir || ''));

/* ---- M4 对照组：没被隔离的普通版本仍走游戏根目录 ---- */
const t0 = await window.lmc.worldTargetDir({ instance: '' });
ok(t0.ok && t0.isolated === false, 'M4 根目录实例不被误判为隔离', 'isolated=' + t0.isolated);

/* ---- M5 同名再装一份：给出友好提示，不静默覆盖 ---- */
const r2 = await window.lmc.smokeMpLocal({ zip: PACK, name: 'QAPack' });
ok(!r2.ok && /已经安装过了/.test(String(r2.error || '')), 'M5 同名重复安装被拦下并说明原因', String(r2.error || '').slice(0, 60));

const passCount = lines.filter(l => l.startsWith('PASS')).length;
const failCount = lines.filter(l => l.startsWith('FAIL')).length;
lines.forEach(l => console.log(l));
console.log('[UI-JS] ' + (failCount ? 'FAIL' : 'PASS') + ' · ' + passCount + '/' + (passCount + failCount) + ' PASS · 整合包安装');
return { ok: failCount === 0, lines, summary: passCount + '/' + (passCount + failCount) };
