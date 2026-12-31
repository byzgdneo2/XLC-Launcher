/* 个性化外观：毛玻璃 / 透明效果已全部移除
 * 背景：用户要求「把毛玻璃透明效果全都删掉，按钮也删掉」——
 *   ①设置 → 个性化里的「液态玻璃」整档（含开关与通透度滑块）连同 #lg-lens 折射层一起删除；
 *   ②背景图（MC 全景 / 自定义图片）模式下侧栏 / 标题栏 / 卡片 / 弹窗的半透明 + 背景模糊改回不透明实色；
 *   ③弹窗遮罩不再模糊背后的界面。
 * 这里逐条验证「真的删干净了」，而不是只把按钮藏起来。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const out = {};

const body = document.body;
const q = (s) => document.querySelector(s);
const bf = (el) => { if (!el) return ''; const s = getComputedStyle(el); return String(s.backdropFilter || s.webkitBackdropFilter || ''); };
const bfPseudo = (el, pseudo) => { if (!el) return ''; const s = getComputedStyle(el, pseudo); return String(s.backdropFilter || s.webkitBackdropFilter || ''); };
/* 把 rgb()/rgba() 的透明度读出来（1 = 完全不透明） */
const alphaOf = (color) => {
  const m = String(color || '').match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const parts = m[1].split(',').map(x => x.trim());
  return parts.length < 4 ? 1 : Number(parts[3]);
};
const cardOf = () => q('#page-personal .set-card') || q('#page-personal .card');
const rail = q('#rail');
const titlebar = q('#titlebar');

gotoPage('settings');
await sleep(1400);

/* ---- ⓪ 前置：开机弹窗（更新公告 / 无账户引导）会盖住界面，也会把手柄焦点关在弹窗里 ---- */
const maskEl = () => q('#modalMask');
if (maskEl().style.display !== 'none') {
  const b = q('#btnClOk') || q('#modalBox .btn.primary') || q('#modalBox .btn');
  out.dismissed = !!b;
  if (b) b.click();
  await sleep(700);
}
out.maskOpen = maskEl().style.display !== 'none';
out.modalText = (() => {
  const b = q('#modalBox');
  return out.maskOpen && b ? (b.innerText || '').replace(/\s+/g, ' ').slice(0, 60) : '';
})();
ok(!out.maskOpen, '⓪ 开机弹窗已处理（公告自动关掉，不挡界面也不锁焦点）', out.modalText);

/* ---- ① 设置页里「液态玻璃」的按钮 / 滑块 / 提示全都不存在了 ---- */
out.lgCard = !!q('#lgModeList');
out.lgRadioN = document.querySelectorAll('#page-personal input[name=lgMode]').length;
out.lgRange = !!q('#pLgStrength');
out.lgLine = !!q('#lgStrengthLine');
out.lgHint = !!q('#lgPerfHint');
out.personalTxt = (q('#page-personal') ? (q('#page-personal').innerText || '') : '').replace(/\s+/g, ' ');
ok(!out.lgCard && out.lgRadioN === 0, '① 个性化页不再有「液态玻璃」开关（单选按钮已删除）',
  'list=' + out.lgCard + ' radio=' + out.lgRadioN);
ok(!out.lgRange && !out.lgLine && !out.lgHint, '① 通透度滑块与性能提示一并删除',
  'range=' + out.lgRange + ' line=' + out.lgLine + ' hint=' + out.lgHint);
ok(!/液态玻璃/.test(out.personalTxt), '① 个性化页文案里不再出现「液态玻璃」', out.personalTxt.slice(0, 50));

/* ---- ② 页面里不再有折射层，也不会再被加上 .lg ---- */
out.lensDef = !!q('#lg-lens');
out.hasLgClass = body.classList.contains('lg');
ok(!out.lensDef, '② #lg-lens 折射层（feImage + feDisplacementMap）已从页面移除');
ok(!out.hasLgClass, '② body 上不再有 .lg（纯色 / 背景图模式都不会挂玻璃层）');

/* ---- ③ 全窗层与浮层不再有背景模糊（backdrop-filter） ---- */
out.bfBodyAfter = bfPseudo(body, '::after');
out.bfRail = bf(rail);
out.bfTitle = bf(titlebar);
out.bfCard = bf(cardOf());
ok(!/blur|url\(/.test(out.bfBodyAfter), '③ 全窗玻璃层已移除（body::after 无 backdrop-filter）', out.bfBodyAfter || '(空)');
ok(!/blur|url\(/.test(out.bfRail) && !/blur|url\(/.test(out.bfTitle),
  '③ 侧栏 / 标题栏不再有毛玻璃模糊', 'rail=' + (out.bfRail || '(空)') + ' title=' + (out.bfTitle || '(空)'));
ok(!/blur|url\(/.test(out.bfCard), '③ 卡片不再有毛玻璃模糊', out.bfCard || '(空)');

/* ---- ④ 弹窗遮罩：不再模糊背景，只用深色实底压暗 ---- */
const prevMask = maskEl().style.display;
maskEl().style.display = '';
await sleep(80);
out.bfMask = bf(maskEl());
out.maskBg = getComputedStyle(maskEl()).backgroundColor;
out.maskAlpha = alphaOf(out.maskBg);
out.bfModal = bf(q('#modalBox'));
maskEl().style.display = prevMask;
ok(!/blur|url\(/.test(out.bfMask), '④ 弹窗遮罩不再模糊背后的界面（毛玻璃已删）', out.bfMask || '(空)');
ok(out.maskAlpha !== null && out.maskAlpha >= 0.85, '④ 弹窗遮罩改为深色实底（几乎不透明，不再是透明玻璃）',
  out.maskBg + ' alpha=' + out.maskAlpha);
ok(!/blur|url\(/.test(out.bfModal), '④ 弹窗本身不再是一块玻璃', out.bfModal || '(空)');

/* ---- ⑤ 背景图模式（MC 全景 / 自定义图片）：面板是不透明实色 ---- */
const prevMode = S.config.bgMode;
S.config.bgMode = 'panorama';
applyPersonalize();
await sleep(220);
out.hasBg = body.classList.contains('has-bg');
out.hasBgBgImg = String(body.style.backgroundImage || '').slice(0, 24);
out.railBg = getComputedStyle(rail).backgroundColor;
out.railAlpha = alphaOf(out.railBg);
out.hasBgCardBg = getComputedStyle(cardOf()).backgroundColor;
out.hasBgCardAlpha = alphaOf(out.hasBgCardBg);
out.hasBgRailBf = bf(rail);
out.hasBgTitleBf = bf(titlebar);
out.hasBgCardBf = bf(cardOf());
ok(out.hasBg && /url\(/.test(out.hasBgBgImg), '⑤ 背景图模式仍能生效（背景只留在窗口底层）', out.hasBgBgImg);
ok(out.railAlpha === 1 && out.hasBgCardAlpha === 1,
  '⑤ 背景图模式下侧栏与卡片是不透明实色（不再半透明）',
  'rail=' + out.railBg + ' card=' + out.hasBgCardBg);
ok(!/blur|url\(/.test(out.hasBgRailBf) && !/blur|url\(/.test(out.hasBgTitleBf) && !/blur|url\(/.test(out.hasBgCardBf),
  '⑤ 背景图模式下也不再挂毛玻璃模糊',
  'rail=' + (out.hasBgRailBf || '(空)') + ' card=' + (out.hasBgCardBf || '(空)'));

/* 浅色底同样不透明（此前浅色主题下侧栏 / 标题栏是半透明白） */
const prevBg = S.config.bgColor;
S.config.bgColor = '#ffffff';
applyPersonalize();
await sleep(200);
out.lightOn = body.classList.contains('light-bg');
out.lightRailBg = getComputedStyle(rail).backgroundColor;
out.lightRailAlpha = alphaOf(out.lightRailBg);
ok(out.lightOn, '⑤ 浅色背景（白底）仍自动切浅色主题');
ok(out.lightRailAlpha === 1, '⑤ 浅色主题下侧栏 / 标题栏也是实色（不再半透明白）', out.lightRailBg);

/* ---- ⑥ 即便硬塞配置，也不会再出现玻璃（字段已被白名单移除） ---- */
const savedLg = await window.lmc.saveConfig({ liquidGlass: true, lgStrength: 3 });
out.savedLgFlag = savedLg && savedLg.liquidGlass;
out.savedLgSt = savedLg && savedLg.lgStrength;
ok(out.savedLgFlag !== true && out.savedLgSt !== 3,
  '⑥ 液态玻璃配置字段已被白名单移除（传入也落不了盘）',
  'lg=' + out.savedLgFlag + ' st=' + out.savedLgSt);
S.config = Object.assign({}, S.config, { liquidGlass: true, bgMode: prevMode });
applyPersonalize();
await sleep(180);
out.lgForced = body.classList.contains('lg');
out.bfForced = bfPseudo(body, '::after');
ok(!out.lgForced && !/blur|url\(/.test(out.bfForced),
  '⑥ 就算配置里带着 liquidGlass=true，界面也不再挂玻璃层（代码已删除）', 'cls=' + out.lgForced);

/* ---- ⑦ 手柄焦点模式里不再有「液态玻璃」单选 ---- */
out.gpHasLgRadio = (() => { try { return gpFocusables().some(e => e.name === 'lgMode'); } catch (_) { return false; } })();
out.gpNames = (() => { try { return gpFocusables().map(e => e.name || e.id || e.tagName).join(','); } catch (e) { return 'ERR ' + e.message; } })();
ok(!out.gpHasLgRadio, '⑦ 手柄焦点不再落到已删除的液态玻璃开关上', out.gpNames.slice(0, 60));

/* ---- ⑧ 个性化保存仍然正常（背景 / 主题色 / 背景图走白名单） ---- */
S.config.bgMode = prevMode;
S.config.bgColor = prevBg;
applyPersonalize();
const saved = await window.lmc.saveConfig({
  bgMode: S.config.bgMode || 'default',
  bgColor: S.config.bgColor || '',
  accentColor: S.config.accentColor || '',
  bgImage: S.config.bgImage || ''
});
out.savedMode = saved && saved.bgMode;
out.savedOk = !!saved;
ok(out.savedOk, '⑧ 个性化设置仍能保存（毛玻璃删除不影响背景 / 主题色 / 背景图）', 'bgMode=' + out.savedMode);

lines.push('DBG ' + JSON.stringify(out));
const pass = lines.filter(l => l.startsWith('PASS')).length;
const fail = lines.filter(l => l.startsWith('FAIL')).length;
return { ok: fail === 0, summary: pass + '/' + (pass + fail) + ' PASS', lines };
