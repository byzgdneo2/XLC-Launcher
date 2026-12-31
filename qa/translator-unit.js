'use strict';
/* ================================================================
 * 模组翻译器 · 纯逻辑单测（不启动 Electron，直接 node qa/translator-unit.js）
 * ================================================================
 * 这里测的是「翻错了会很难看」的地方：
 *   · 占位符（%s / %1$d / {0} / §7）有没有原样留住
 *   · 该跳过的文本（已是中文 / 纯数字 / 只有格式码）有没有被送出去翻
 *   · 模组自带的汉化会不会被这次翻译覆盖掉
 *   · 资源包 pack_format 与 1.12 老 .lang 格式
 * 真联网、真读 JAR 的路径不在这里（那是主进程的事，由 UI 回归覆盖界面骨架）。
 */
const path = require('path');
const C = require(path.join(__dirname, '..', 'src', 'translator-core'));

const R = [];
const ok = (c, msg, extra) => R.push((c ? 'PASS ' : 'FAIL ') + msg +
  (extra !== undefined && extra !== '' ? '  [' + extra + ']' : ''));

/* ---- 1. 可翻判定 ---- */
ok(C.isTranslatable('Diamond Sword') === true, 'U1 普通英文可翻');
ok(C.isTranslatable('钻石剑') === false, 'U2 已经是中文的跳过');
ok(C.isTranslatable('12345') === false, 'U3 纯数字跳过');
ok(C.isTranslatable('...') === false, 'U4 纯符号跳过');
ok(C.isTranslatable('§7') === false, 'U5 只有格式码跳过');
ok(C.isTranslatable('%s') === false, 'U6 只有占位符跳过');
ok(C.isTranslatable('') === false && C.isTranslatable(null) === false, 'U7 空值跳过');
ok(C.isTranslatable('  Iron Ingot  ') === true, 'U8 前后空格的英文可翻');
ok(C.isTranslatable('用 %s 右键') === false, 'U9 中英混排（已有中文）跳过');

/* ---- 2. 占位符保护 / 还原 ---- */
const sample = 'Deals %1$d damage to %s, costs {0} and %2$.2f%% (§7Shift§r)';
const pr = C.protectPlaceholders(sample);
ok(pr.tokens.length === 7, 'U10 7 个占位符全部被保护', pr.tokens.join(' '));
ok(!/%|§|\{0\}/.test(pr.text), 'U11 保护后的文本里不再有原始占位符', pr.text);
ok(C.restorePlaceholders(pr.text, pr.tokens) === sample, 'U12 原样还原（顺序、大小写都不变）');
ok(C.restorePlaceholders('钻石剑 __XLC0__', ['%s']) === '钻石剑 %s', 'U13 译文里带占位符也能还原');
ok(C.restorePlaceholders('钻石剑', ['%s']) === null, 'U14 占位符丢了 → 判失败（不写坏格式）');
ok(C.restorePlaceholders('__XLC9__ 剑', ['%s']) === null, 'U15 编号越界 → 判失败');
/* 翻译器偶尔会在下划线里塞空格，容错一下 */
ok(C.restorePlaceholders('造成 __ XLC 0 __ 点伤害', ['%1$d']) === '造成 %1$d 点伤害',
  'U16 占位符被空格撑开也能还原');

/* ---- 3. 合并：模组自带汉化优先 ---- */
const en = { 'item.sword': 'Sword', 'item.shield': 'Shield', 'tooltip.a': 'A shiny blade', 'nested': { x: 'Armor' } };
const zhOld = { 'item.sword': '剑（原汉化）' };
const map = new Map([['Sword', '剑'], ['Shield', '盾'], ['A shiny blade', '闪亮的刀刃'], ['Armor', '盔甲']]);
const merged = C.mergeLang(en, zhOld, map);
ok(merged['item.sword'] === '剑（原汉化）', 'U17 原有汉化不被覆盖', merged['item.sword']);
ok(merged['item.shield'] === '盾', 'U18 缺失的键用新译文补上', merged['item.shield']);
ok(merged['tooltip.a'] === '闪亮的刀刃', 'U19 tooltip 文本也会翻');
ok(merged.nested && merged.nested.x === '盔甲', 'U20 嵌套结构保持原样');
const half = C.mergeLang(en, {}, new Map([['Sword', '剑']]));
ok(!('item.shield' in half) && !('tooltip.a' in half), 'U21 没翻成的键直接不写（游戏回落到英文，不留半截中文）');

/* ---- 4. 收集待翻文本 ---- */
const en2 = { a: 'Sword', b: 'Sword', c: '钻石', d: '123', e: { f: 'Shield' } };
const list = C.collectStrings(en2);
ok(list.length === 2 && list[0] === 'Sword' && list[1] === 'Shield', 'U22 去重 + 跳过中文/数字', list.join(' | '));

/* ---- 5. 资源包版本 ---- */
ok(C.packFormatOf('1.20.1') === 15, 'U23 1.20.1 → pack_format 15', C.packFormatOf('1.20.1'));
ok(C.packFormatOf('>=1.21.4') === 46, 'U24 版本区间字符串也能认出 1.21.4 → 46', C.packFormatOf('>=1.21.4'));
ok(C.packFormatOf('1.12.2') === 3, 'U25 1.12.2 → 3');
ok(C.packFormatOf('26.3') === 63, 'U26 新版本号体系 26.3 → 63');
ok(C.packFormatOf('') === 15, 'U27 认不出来时兜底 15');
const pm = C.packMeta('1.20.1', '测试');
ok(pm.pack.pack_format === 15 && pm.pack.supported_formats.max_inclusive >= 99 && /测试/.test(pm.pack.description),
  'U28 pack.mcmeta 带 supported_formats 放宽上限');

/* ---- 6. 1.12 老 .lang ---- */
const langTxt = '#comment\nitem.sword=Sword\nitem.shield = Shield\n\nbadline\n';
const kv = C.parseLangFile(langTxt);
ok(kv['item.sword'] === 'Sword' && kv['item.shield'] === 'Shield' && Object.keys(kv).length === 2,
  'U29 .lang 解析（忽略注释、空行、坏行，等号两边空格容错）');
const back = C.buildLangFile({ 'item.sword': '剑' });
ok(/item\.sword=剑/.test(back) && back.endsWith('\n'), 'U30 .lang 写回格式正确');

/* ---- 7. 文件名消毒 ---- */
ok(!/[\\/:*?"<>|]/.test(C.safeFileName('../../evil:name?')), 'U31 输出文件名不含路径 / 非法字符', C.safeFileName('../../evil:name?'));
ok(C.safeFileName('') === 'mod', 'U32 空名字有兜底');

/* ---- 汇总 ---- */
const fail = R.filter(l => l.startsWith('FAIL'));
console.log(R.join('\n'));
console.log('\n==== 模组翻译器核心: ' + (fail.length ? 'FAIL' : 'PASS') + ' ====');
console.log('  ' + (R.length - fail.length) + '/' + R.length + ' PASS');
process.exit(fail.length ? 1 : 0);
