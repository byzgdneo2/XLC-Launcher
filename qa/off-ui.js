/* 功能开关（原 FEATURE_OFF）UI 测试（以 LMC_SMOKE_UI_JS 方式在真实窗口里执行；直接跑无意义）
 * 1.4 起开关读配置 features.*（外置插件凭 control 权限可改），所以要验四段：
 *   ① 默认（无配置）：下载游戏 4 tab 置灰、默认迁到 MOD；**整合包与导入按钮照常可用**；
 *   ② 模拟插件把 features.downloadGame 打开 → applyFeatureOff(true) 后：
 *      置灰消失、点得动、标题与内容区一致、自动回到默认分类；
 *   ③ 再关回去 → 下载游戏又变灰并迁走，整合包仍不受影响（来回切不能残留）；
 *   ④ 显式 features.modpack=false → 整合包才置灰（开关能力保留，只是默认不再关）。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const txt = (el) => (el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : '');
const tabOf = (c) => document.querySelector('#dlTabs .tab[data-cat="' + c + '"]');
const activeCat = () => {
  const a = document.querySelector('#dlTabs .tab.active');
  return a ? a.dataset.cat : '(无)';
};
const isOff = (c) => !!(tabOf(c) && tabOf(c).classList.contains('tab-off'));

await sleep(600); // 等启动初始化（首屏 applyFeatureOff 已跑）

/* ---------- ① 默认：只有下载游戏下架，整合包照常可用 ---------- */
['release', 'snapshot', 'old', 'all'].forEach(c => ok(isOff(c), 'F1 默认下架：' + c + ' 置灰'));
ok(!isOff('modpack'), 'F1b 整合包不再跟着下架（默认可用，插件不管它）');
['mod', 'resourcepack', 'shader', 'datapack', 'world'].forEach(c => {
  ok(tabOf(c) && !isOff(c), 'F2 资源分类不受影响：' + c);
});
ok(activeCat() === 'mod', 'F3 默认 active 迁到 MOD', activeCat());
ok(typeof dlCat === 'string' && dlCat === 'mod', 'F3b dlCat 同步为 mod', String(dlCat));
ok($('#verList').style.display === 'none', 'F3c 游戏版本列表隐藏', $('#verList').style.display);
{
  const b = document.querySelector('#btnImportModpack');
  ok(!!b && b.disabled === false, 'F3d 导入整合包按钮默认可用（整合包不随下载页下架）');
}
tabOf('all').click();
await sleep(150);
ok(activeCat() === 'mod', 'F4 点置灰的「全部」不切换', 'mod -> ' + activeCat());

/* ---------- ② 模拟插件打开 features（= 「下载恢复器」插件做的事） ---------- */
S.config = Object.assign({}, S.config, { features: { downloadGame: true, modpack: true } });
applyFeatureOff(true);
await sleep(200);
['release', 'snapshot', 'old', 'all', 'modpack'].forEach(c => ok(!isOff(c), 'F5 打开后不再置灰：' + c));
ok(tabOf('all').title === '', 'F5b 置灰提示已清掉', tabOf('all').title);
/* 关键：下架时被逼迁到 MOD，恢复后必须自己回到默认分类，不能让用户以为「点了没生效」 */
ok(activeCat() === 'all', 'F5c 打开后自动回到默认分类「全部」，不停在 MOD', activeCat());
ok(typeof dlCat === 'string' && dlCat === 'all', 'F5d dlCat 同步回 all', String(dlCat));
ok($('#verList').style.display !== 'none', 'F5e 版本列表自动重新显示', $('#verList').style.display);
ok($('#resArea').style.display === 'none', 'F5f 资源区自动隐藏', $('#resArea').style.display);
ok(txt($('#dlTitle')) === '下载游戏', 'F5g 标题跟着回到「下载游戏」', txt($('#dlTitle')));

tabOf('all').click();
await sleep(300);
ok(activeCat() === 'all', 'F6 置灰解除后「全部」可点', activeCat());
ok(txt($('#dlTitle')) === '下载游戏', 'F6b 标题为「下载游戏」', txt($('#dlTitle')));
ok(typeof dlCat === 'string' && dlCat === 'all', 'F6c dlCat 跟随为 all', String(dlCat));
ok($('#verList').style.display !== 'none', 'F6d 版本列表已显示', $('#verList').style.display);
ok($('#resArea').style.display === 'none', 'F6e 资源区已隐藏', $('#resArea').style.display);
{
  const b = document.querySelector('#btnImportModpack');
  ok(!!b && b.disabled === false, 'F7 导入整合包按钮恢复可用');
}
tabOf('modpack').click();
await sleep(400);
ok(activeCat() === 'modpack', 'F7b 整合包 tab 打开后可切', activeCat());
ok(txt($('#dlTitle')) === '下载整合包', 'F7c 标题为「下载整合包」', txt($('#dlTitle')));

/* 用户自己选过分类之后再收到配置变更：不许把界面抢回「全部」（只回退被迫迁移那一次） */
tabOf('mod').click();
await sleep(200);
applyFeatureOff(true);
await sleep(250);
ok(activeCat() === 'mod', 'F7d 用户自己选中的分类不被抢回', 'mod -> ' + activeCat());

/* ---------- ③ 再关回去：下载游戏又灰，整合包仍不受影响 ---------- */
S.config = Object.assign({}, S.config, { features: { downloadGame: false, modpack: true } });
applyFeatureOff(true);
await sleep(200);
['release', 'snapshot', 'old', 'all'].forEach(c => ok(isOff(c), 'F8 关回去后又置灰：' + c));
ok(!isOff('modpack'), 'F8a 整合包依然不灰（下架只针对下载游戏）');
ok(activeCat() === 'mod', 'F8b 关回去后 active 迁回 MOD（不会停在置灰 tab）', activeCat());
{
  const b = document.querySelector('#btnImportModpack');
  ok(!!b && b.disabled === false, 'F8c 导入整合包仍然可用');
}
ok(FEATURE_OFF.downloadGame === true && FEATURE_OFF.modpack === false, 'F9 FEATURE_OFF 状态跟随配置');

/* ---------- ④ 显式关掉整合包：开关能力还在（只是默认不再关） ---------- */
S.config = Object.assign({}, S.config, { features: { downloadGame: false, modpack: false } });
applyFeatureOff(true);
await sleep(200);
ok(isOff('modpack'), 'F9b 显式 features.modpack=false 时整合包仍可被置灰');
{
  const b = document.querySelector('#btnImportModpack');
  ok(!!b && b.disabled === true, 'F9c 显式关掉后导入整合包 disabled');
}
S.config = Object.assign({}, S.config, { features: { downloadGame: false, modpack: true } });
applyFeatureOff(true);
await sleep(150);
ok(!isOff('modpack'), 'F9d 再打开就恢复（来回切无残留）');

const passCount = lines.filter(l => l.startsWith('PASS')).length;
const failCount = lines.filter(l => l.startsWith('FAIL')).length;
lines.forEach(l => console.log(l));
console.log('[UI-JS] ' + (failCount ? 'FAIL' : 'PASS') + ' · ' + passCount + '/' + (passCount + failCount) + ' PASS · 功能开关');
try { const fs = require('fs'); fs.writeFileSync(process.env.XLC_UI_RESULT || '', lines.join('\n'), 'utf8'); } catch (_) {}
return { ok: failCount === 0, lines, summary: passCount + '/' + (passCount + failCount) };
