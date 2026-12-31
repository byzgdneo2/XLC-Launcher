/* 实验室工具集（7 个新增内置插件）UI 测试
 * 由 qa/e2e-lab-plugins.js 以 LMC_SMOKE_UI_JS 在真实窗口内执行。
 * 对照 Axolotl 实验室真实界面：封面横卡 / 搜索分类收藏 / 各工具核心交互。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const NEW_IDS = ['stronghold', 'skineditor', 'gradient', 'schematic', 'recipe', 'command', 'banner'];
const vis = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; };
const goto = (id) => { openPlugin(id); };

gotoPage('lab');
await sleep(500);

/* ---- 1. 独立实验室页面与真实中文名称 ---- */
ok(!!document.querySelector('#railNav .rail-btn[data-page=lab]') &&
  document.querySelector('.page.active').id === 'page-lab', 'L0 侧栏「实验室」入口直达独立页面');
ok(!!document.querySelector('#labHub') && document.querySelectorAll('#labTools .lab-tool-card').length === 7,
  'L1 实验室首页：7 张封面横卡', document.querySelectorAll('#labTools .lab-tool-card').length + ' 张');
ok(NEW_IDS.every(id => document.querySelector('#page-lab ' + PLG_PANES[id]) &&
  !document.querySelector('#page-plugins ' + PLG_PANES[id])), 'L1b 7 个工具面板全部住在独立实验室页内');
ok(['要塞定位器', '皮肤编辑器', '渐变文字生成器', '投影工坊', '配方生成器', '命令生成器', '旗帜设计师']
  .every(n => document.querySelector('#labTools').textContent.includes(n)), 'L2 工具名称与美西螈中文文案一致');
ok(document.querySelectorAll('#labHub .lab-star').length === 7 && !!document.querySelector('#labSearch') &&
  !!document.querySelector('#labCategory') && !!document.querySelector('#labFavFilter'),
  'L3 实验室筛选栏：搜索 / 分类 / 收藏');
document.querySelector('#labSearch').value = '旗帜';
document.querySelector('#labSearch').dispatchEvent(new Event('input'));
await sleep(60);
ok(document.querySelectorAll('#labTools .lab-tool-card').length === 1, 'L4 搜索筛选生效');
document.querySelector('#labSearch').value = '';
document.querySelector('#labSearch').dispatchEvent(new Event('input'));
document.querySelector('#labCategory').value = 'world';
document.querySelector('#labCategory').dispatchEvent(new Event('change'));
ok(document.querySelectorAll('#labTools .lab-tool-card').length === 1, 'L5 分类筛选生效（世界）');
document.querySelector('#labCategory').value = 'all';
document.querySelector('#labCategory').dispatchEvent(new Event('change'));
document.querySelector('#labTools .lab-star').click();
ok(document.querySelector('#labFavFilter') && document.querySelectorAll('#labTools .lab-star.on').length === 1,
  'L6 收藏星生效');
document.querySelector('#labFavFilter').value = 'favorite';
document.querySelector('#labFavFilter').dispatchEvent(new Event('change'));
ok(document.querySelectorAll('#labTools .lab-tool-card').length === 1, 'L7 收藏筛选生效');
document.querySelector('#labFavFilter').value = 'all';
document.querySelector('#labFavFilter').dispatchEvent(new Event('change'));
document.querySelector('#labTools .lab-star').click(); /* 还原收藏态 */

const cards = [...document.querySelectorAll('#pluginsList .plg-card')];
const builtin = cards.filter(c => !c.querySelector('.plg-tag.comm'));
const defIds = PLUGIN_DEFS.map(x => x.id);
ok(builtin.length === defIds.length, 'L8 内置插件卡片数 = PLUGIN_DEFS 数量', builtin.length + '/' + defIds.length);
ok(NEW_IDS.every(id => defIds.includes(id)), 'L9 7 个新插件都在 PLUGIN_DEFS 中');
const plist = await window.lmc.pluginList();
ok(plist && plist.ok && NEW_IDS.every(id => plist.plugins[id] !== undefined), 'L10 主进程 BUILTIN_PLUGINS 已登记 7 个新 id');
ok(NEW_IDS.every(id => PLG_PANES[id] && document.querySelector(PLG_PANES[id])), 'L11 7 个面板 DOM 与 PLG_PANES 映射齐备');
ok(!['seedmap', 'translator'].some(id => NEW_IDS.includes(id)), 'L12 已有插件（种子地图/模组翻译器）未重复新增');
ok(['#i-compass', '#i-recipe', '#i-banner', '#i-chev-r', '#i-flask'].every(s => document.querySelectorAll(s).length === 1),
  'L13 新增 SVG 图标各唯一');
gotoPage('plugins');
await sleep(120);
document.querySelector('#pluginsList [data-open=stronghold]').click();
ok(document.querySelector('.page.active').id === 'page-lab' && vis('#plgStronghold'),
  'L13b 插件页打开实验室工具自动切到独立实验室页');
gotoPage('lab');

/* ---- 2. 面板打开 / 返回 ---- */
for (const id of NEW_IDS) {
  goto(id);
  await sleep(50);
  ok(vis(PLG_PANES[id]) && !vis('#plgHome'), 'L14 面板可打开: ' + id);
  document.querySelector(PLG_PANES[id] + ' .plg-head .icon-only').click();
  await sleep(30);
  ok(vis('#labHub'), 'L15 面板可返回实验室列表: ' + id);
}

/* ---- 3. 要塞定位器：F3 粘贴 / 观测列表 / Top-K 候选 ---- */
const f3 = labStrongholdParseF3('XYZ: 120.345 / 64.000 / -340.678\nFacing: north (Towards -Z) (-0.2 / -1)');
ok(f3.x === 120.345 && f3.z === -340.678 && f3.deg > 168 && f3.deg < 170, 'L16 纯函数：解析 F3 调试文本', JSON.stringify(f3));
ok(labStrongholdParseF3('/tp 10 64 -20 90').deg === 90, 'L17 纯函数：解析 /tp 坐标与朝向');
ok(!!labStrongholdParseF3('随便一段文字').error, 'L18 纯函数：非法文本报错');
const shA = labStrongholdLocate({ x: 0, z: 0, deg: 0 }, { x: 100, z: 100, deg: 90 });
ok(shA.ok && shA.x === 0 && shA.z === 100, 'L19 纯函数：1.8 射线交点 (0,100)');
ok(!labStrongholdLocate({ x: 0, z: 0, deg: 0 }, { x: 50, z: 0, deg: 0 }).ok, 'L20 纯函数：平行视线拒绝');
const solve = labStrongholdSolve([
  { x: 0, z: 0, deg: 0 }, { x: 100, z: 100, deg: 90 }, { x: -100, z: 100, deg: 270 }
], { version: '1.8', sigma: 2, radius: 12000 });
ok(solve.ok && solve.legacy && solve.candidates[0].x === 0 && solve.candidates[0].z === 100, 'L21 纯函数：1.8 模式求解');
goto('stronghold');
document.querySelector('#shPaste').value = 'XYZ: 0 / 64 / 0\nFacing: south (Towards +Z) (0.0 / 1.0)';
document.querySelector('#btnShAdd').click();
document.querySelector('#shPaste').value = 'XYZ: 100 / 64 / 100\nFacing: west (Towards -X) (-1.0 / 0.0)';
document.querySelector('#btnShAdd').click();
ok(document.querySelectorAll('#shObsList button[data-sh-del]').length === 2 &&
  /最可能区块|要塞大约在/.test(document.querySelector('#shResult').textContent),
  'L22 要塞 UI：粘贴两次观测并算出结果', document.querySelector('#shResult').textContent.replace(/\s+/g, ' ').slice(0, 80));
document.querySelector('#btnShManual').click();
ok(vis('#shManualWrap') && !vis('#shPasteWrap'), 'L23 要塞 UI：切换手动模式');
document.querySelector('#btnShClear').click();
ok(!document.querySelector('#shObsList button[data-sh-del]'), 'L24 要塞 UI：清空观测');

/* ---- 4. 渐变文字生成器：多色标 + 17 适配器 ---- */
const gc = labGradientCode('ABC', '#ff0000', '#0000ff', false);
ok(gc.startsWith('§x§F§F§0§0§0§0A') && gc.endsWith('§x§0§0§0§0§F§FC'), 'L25 纯函数：§x 逐字渐变');
ok(labGradientFormat('AB', ['#ff0000', '#0000ff'], 'vanilla') === labGradientCode('AB', '#ff0000', '#0000ff', false),
  'L26 纯函数：vanilla 适配器');
ok(labGradientFormat('AB', ['#ff0000', '#0000ff'], 'miniMessage') === '<gradient:#FF0000:#0000FF>AB</gradient>',
  'L27 纯函数：MiniMessage 渐变适配器');
ok(labGradientFormat('AB', ['#ff0000', '#0000ff'], 'json').includes('"extra"'), 'L28 纯函数：JSON 文本组件适配器');
ok(labGradientFormat('AB', ['#ff0000', '#0000ff'], 'html').includes('<span style="color:'), 'L29 纯函数：HTML 适配器');
ok(document.querySelectorAll('#gradAdapter option').length >= 17, 'L30 真实输出格式适配器 ≥17 种');
goto('gradient');
ok(document.querySelectorAll('#gradStops .lab-grad-stop').length === 2, 'L31 渐变 UI：默认 2 个颜色停靠点');
document.querySelector('#btnGradAddColor').click();
ok(document.querySelectorAll('#gradStops .lab-grad-stop').length === 3, 'L32 渐变 UI：添加颜色停靠点');
document.querySelector('#gradText').value = 'XLC';
document.querySelector('#gradText').dispatchEvent(new Event('input'));
ok(document.querySelectorAll('#gradPreview span').length === 3 && document.querySelector('#gradCode').value.startsWith('§x§'),
  'L33 渐变 UI：实时预览与输出');
document.querySelector('#gradAdapter').value = 'miniMessage';
document.querySelector('#gradAdapter').dispatchEvent(new Event('change'));
ok(document.querySelector('#gradCode').value.startsWith('<gradient:'), 'L34 渐变 UI：切换输出格式');
document.querySelector('#btnGradRandom').click();
ok(document.querySelectorAll('#gradStops .lab-grad-stop').length === 2, 'L35 渐变 UI：随机配色');

/* ---- 5. 配方生成器 ---- */
const rec = labRecipeJson({
  type: 'crafting_shaped', ns: 'my_pack', name: 'cool_sword',
  grid: ['minecraft:stick', '', '', 'minecraft:diamond', '', '', '', '', ''],
  result: 'minecraft:diamond_sword', count: 1
});
ok(rec && rec.file === 'data/my_pack/recipes/cool_sword.json' && rec.json.pattern.join('|') === 'A|B' &&
  rec.json.key.A.item === 'minecraft:stick' && rec.json.key.B.item === 'minecraft:diamond',
  'L36 纯函数：有序合成自动裁剪空白行列');
ok(labRecipeJson({ type: 'crafting_shaped', grid: Array(9).fill('') }) === null, 'L37 纯函数：空网格返回 null');
const smelt = labRecipeJson({ type: 'smelting', grid: ['minecraft:iron_ore'], result: 'minecraft:iron_ingot', count: 1 });
ok(smelt && smelt.json.type === 'minecraft:smelting' && smelt.json.cookingtime === 200, 'L38 纯函数：熔炼配方');
goto('recipe');
document.querySelector('#recItemInput').value = 'minecraft:iron_ingot';
document.querySelector('#recGrid .lab-rec-cell').click();
document.querySelector('#btnRecGen').click();
ok(/"type": "minecraft:crafting_shaped"/.test(document.querySelector('#recJson').value), 'L39 配方 UI：生成 JSON');
document.querySelector('#btnRecClear').click();
ok(!document.querySelector('#recGrid .lab-rec-cell').dataset.item, 'L40 配方 UI：清空网格');

/* ---- 6. 命令生成器 ---- */
const give = labBuildCommand({
  type: 'give', target: '@a', filter: 'distance=..10',
  fields: { item: 'minecraft:diamond', count: '3' }, nbt: [{ key: 'Unbreakable', val: '1b' }]
});
ok(give === 'give @a[distance=..10] minecraft:diamond{Unbreakable:1b} 3', 'L41 纯函数：give + 选择器 + NBT');
ok(labBuildCommand({ type: 'setblock', fields: { x: '1', y: '64', z: '-2', block: 'minecraft:stone' }, nbt: [] }) ===
  'setblock 1 64 -2 minecraft:stone', 'L42 纯函数：setblock');
ok(labBuildCommand({ type: 'title', target: '@p', fields: { title: 'Hi "XLC"' } }).includes('"Hi \\"XLC\\""'),
  'L43 纯函数：标题 JSON 转义');
goto('command');
document.querySelector('#cmdType').value = 'summon';
document.querySelector('#cmdType').dispatchEvent(new Event('change'));
ok(!!document.querySelector('#cmdForm input[data-key=entity]'), 'L44 命令 UI：切类型刷新表单');
document.querySelector('#cmdForm input[data-key=entity]').value = 'minecraft:ender_dragon';
document.querySelector('#btnCmdGen').click();
ok(document.querySelector('#cmdOut').value === '/summon minecraft:ender_dragon', 'L45 命令 UI：主字段进入命令');
document.querySelector('#cmdNbtKey').value = 'CustomName';
document.querySelector('#cmdNbtVal').value = '"Boss"';
document.querySelector('#btnCmdNbtAdd').click();
ok(/CustomName:"Boss"/.test(document.querySelector('#cmdOut').value), 'L46 命令 UI：追加 NBT');
document.querySelector('#btnCmdClearNbt').click();
ok(!/CustomName/.test(document.querySelector('#cmdOut').value), 'L47 命令 UI：清空 NBT');

/* ---- 7. 旗帜设计师：创建 / 导入 / 导出三版本 ---- */
const bcLegacy = labBannerCommand('red', [
  { pattern: 'border', color: 'black' }, { pattern: 'creeper', color: 'lime' }
], 'legacy');
ok(bcLegacy === '/give @p minecraft:red_banner{BlockEntityTag:{Patterns:[{"Pattern":"minecraft:border","Color":"black"},{"Pattern":"minecraft:creeper","Color":"lime"}]}}',
  'L48 纯函数：1.13–1.20.4 NBT 命令');
ok(labBannerCommand('red', [{ pattern: 'border', color: 'black' }], 'modern').includes('[minecraft:banner_patterns=['),
  'L49 纯函数：1.20.5+ 组件写法');
ok(labBannerCommand('red', [{ pattern: 'border', color: 'black' }], 'classic').startsWith('/give @p banner 1 0'),
  'L50 纯函数：1.12.2 及更早短代码');
ok(labBannerExportText('red', [{ pattern: 'border', color: 'black' }], 'modern', 'materials').includes('羊毛'),
  'L51 纯函数：材料清单');
goto('banner');
ok(document.querySelectorAll('#bannerBase .lab-bn-dye').length === 16 &&
  document.querySelectorAll('#bnCreatePresets .lab-grad-preset').length >= 4,
  'L52 旗帜 UI：16 基色 + Wiki 预设');
document.querySelector('#btnBannerCreate').click();
ok(vis('#bnCreateBox'), 'L53 旗帜 UI：创建面板');
document.querySelector('#bnCreatePresets .lab-grad-preset').click();
ok(LAB_BANNER.layers.length > 0 && !vis('#bnCreateBox'), 'L54 旗帜 UI：从预设创建');
document.querySelector('#btnBannerAdd').click();
ok(document.querySelectorAll('#bannerLayers .lab-bn-row').length === LAB_BANNER.layers.length, 'L55 旗帜 UI：添加图层');
document.querySelector('#btnBannerExport').click();
ok(vis('#bnExportBox') && /banner_patterns/.test(document.querySelector('#bnExportOut').value),
  'L56 旗帜 UI：导出面板 modern 格式');
document.querySelector('#bnExportTabs [data-bn-tab=materials]').click();
ok(/羊毛/.test(document.querySelector('#bnExportOut').value), 'L57 旗帜 UI：导出材料清单');
document.querySelector('#bannerCode').value && ok(/Patterns/.test(document.querySelector('#bannerCode').value), 'L58 旗帜 UI：主预览命令');
const bnPix = document.querySelector('#bannerCanvas').getContext('2d').getImageData(20, 20, 1, 1).data;
ok(bnPix[3] > 0, 'L59 旗帜 UI：预览画布已绘制');
document.querySelector('#btnBannerClear').click();
ok(!/Patterns/.test(document.querySelector('#bannerCode').value), 'L60 旗帜 UI：清空图层');

/* ---- 8. 皮肤编辑器 ---- */
goto('skineditor');
document.querySelector('#btnSkinDemo').click();
const sk = document.querySelector('#skinCanvas');
const skCtx = sk.getContext('2d', { willReadFrequently: true });
ok(skCtx.getImageData(9 * (sk.width / 64), 9 * (sk.width / 64), 1, 1).data[3] > 0,
  'L61 皮肤 UI：示例皮肤已载入', sk.width + '×' + sk.height);
const tc = document.createElement('canvas'); tc.width = 8; tc.height = 8;
const tctx = tc.getContext('2d', { willReadFrequently: true });
ok(labSkinFlood(tctx, 0, 0, 8, 8, '#123456') &&
  Array.from(tctx.getImageData(7, 7, 1, 1).data).slice(0, 3).join(',') === '18,52,86',
  'L62 纯函数：labSkinFlood 全图填充');
labSkinFlood(tctx, 0, 0, 8, 8, '#000000');
ok(!labSkinFlood(tctx, 0, 0, 8, 8, '#000000'), 'L63 纯函数：同色填充返回 false');
skCtx.fillStyle = '#ff0000'; skCtx.fillRect(0, 0, 1, 1);
document.querySelector('#btnSkinUndo').click();
ok(Array.from(skCtx.getImageData(0, 0, 1, 1).data)[3] === 0, 'L64 皮肤 UI：撤销生效');
document.querySelector('#btnLabSkinClear').click();
ok(Array.from(skCtx.getImageData(9 * (sk.width / 64), 9 * (sk.width / 64), 1, 1).data)[3] === 0, 'L65 皮肤 UI：清空生效');

/* ---- 9. 建筑投影工坊 ---- */
const a = [];
const u8 = v => a.push(v & 255);
const i16 = v => { u8(v >> 8); u8(v); };
const i32 = v => { u8(v >> 24); u8(v >> 16); u8(v >> 8); u8(v); };
const str = s => { const b = new TextEncoder().encode(s); i16(b.length); b.forEach(u8); };
const tag = (t, name, fn) => { u8(t); str(name); fn(); };
u8(10); str('');
tag(2, 'Width', () => i16(2));
tag(2, 'Height', () => i16(1));
tag(2, 'Length', () => i16(2));
tag(10, 'Palette', () => { tag(3, 'minecraft:stone', () => i32(0)); tag(3, 'minecraft:grass_block', () => i32(1)); u8(0); });
tag(7, 'BlockData', () => { i32(4); [0, 1, 1, 0].forEach(u8); });
u8(0);
const nbt = labNbtParse(new Uint8Array(a));
ok(nbt.Width === 2 && nbt.Height === 1 && nbt.Length === 2, 'L66 NBT 解析：尺寸标签');
const sd = labSchematicDecode(new Uint8Array(a));
ok(sd.ok && sd.width === 2 && sd.height === 1 && sd.length === 2 && sd.top.length === 2 && sd.top[0].count === 2,
  'L67 纯函数：Sponge v2 .schem 解码与统计', sd.format + ' ' + sd.palette.join(','));
ok(sd.indices.join(',') === '0,1,1,0', 'L68 纯函数：方块索引顺序');
goto('schematic');
const dt = new DataTransfer();
dt.items.add(new File([new Uint8Array(a)], 'test.schem', { type: 'application/octet-stream' }));
const sf = document.querySelector('#schFile');
sf.files = dt.files;
sf.dispatchEvent(new Event('change'));
await sleep(400);
ok(/2 × 1 × 2 格/.test(document.querySelector('#schInfo').textContent) &&
  document.querySelectorAll('#schPalette .lab-tag').length === 2,
  'L69 投影 UI：解析并渲染统计', document.querySelector('#schInfo').textContent.replace(/\s+/g, ' ').slice(0, 80));
ok(document.querySelector('#schView').getContext('2d').getImageData(0, 0, 1, 1).data[3] > 0, 'L70 投影 UI：俯视图已绘制');

/* ---- 10. 深度还原：命令目录 / 预设、配方侧栏、投影 3D 与替换、皮肤设置 ---- */
goto('command');
ok(document.querySelectorAll('#cmdCatalog .lab-cmd-item').length === 14, 'L71 命令目录：14 条命令');
document.querySelector('#cmdSearch').value = 'summon';
document.querySelector('#cmdSearch').dispatchEvent(new Event('input'));
ok(document.querySelectorAll('#cmdCatalog .lab-cmd-item').length === 1, 'L72 命令目录：搜索筛选');
document.querySelector('#cmdCatalog .lab-cmd-item').click();
ok(document.querySelector('#cmdType').value === 'summon', 'L73 命令目录：点击联动参数表单');
document.querySelector('#btnCmdPresets').click();
document.querySelector('#btnCmdSavePreset').click();
ok(document.querySelectorAll('#cmdPresetList .lab-cmd-preset').length >= 1, 'L74 全局预设：保存并列出');
document.querySelector('#cmdPresetList [data-preset-del]').click();
ok(!document.querySelector('#cmdPresetList [data-preset-del]'), 'L75 全局预设：删除');

goto('recipe');
ok(!!document.querySelector('#recVersion') && !!document.querySelector('#recGroup') &&
  !!document.querySelector('#recExp') && !!document.querySelector('#recCookTime'), 'L76 配方 UI：版本与选项区');
document.querySelector('#btnRecNew').click();
ok(document.querySelectorAll('#recList .lab-rec-item').length === 2, 'L77 配方 UI：多配方列表新建');
document.querySelector('#btnRecDelete').click();
ok(document.querySelectorAll('#recList .lab-rec-item').length === 1, 'L78 配方 UI：删除配方');

goto('schematic');
document.querySelector('#btnSchClose').click();
ok(vis('#schEmpty') && !vis('#schWorkspace'), 'L79 投影 UI：未加载时显示空状态');
document.querySelector('#btnSchFromInst').click();
ok(vis('#schInstanceBox'), 'L80 投影 UI：从实例打开');
document.querySelector('#schFile').files = dt.files;
document.querySelector('#schFile').dispatchEvent(new Event('change'));
await sleep(350);
ok(vis('#schWorkspace') && !vis('#schEmpty'), 'L81 投影 UI：加载后进入工作区');
document.querySelector('#btnSchIso').click();
ok(document.querySelector('#btnSchIso').classList.contains('on') &&
  document.querySelector('#schView').getContext('2d').getImageData(0, 0, 1, 1).data[3] > 0, 'L82 投影 UI：3D 等距预览');
document.querySelector('#schReplaceFrom').value = 'minecraft:stone';
document.querySelector('#schReplaceTo').value = 'minecraft:gold_block';
document.querySelector('#btnSchReplace').click();
ok(/gold_block/.test(document.querySelector('#schPalette').textContent), 'L83 投影 UI：方块替换');
document.querySelector('#btnSchClose').click();
ok(vis('#schEmpty'), 'L84 投影 UI：关闭投影回到空状态');

goto('skineditor');
document.querySelector('#btnSkinSettings').click();
ok(vis('#skinSettingsBox') && !!document.querySelector('#skinModel') && !!document.querySelector('#skinAutoSave'),
  'L85 皮肤 UI：编辑器设置面板');

closePlugin();
const fail = lines.filter(l => l.indexOf('FAIL') === 0);
lines.push('[UI-JS] ' + (fail.length === 0 ? 'PASS' : 'FAIL') + ' · ' + (lines.length - fail.length) + '/' + lines.length + ' PASS');
lines.forEach(l => console.log(l));
return { ok: fail.length === 0, lines, summary: '实验室工具集 ' + (lines.length - fail.length) + '/' + lines.length + ' 通过' };
