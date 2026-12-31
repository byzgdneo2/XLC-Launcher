/* 主页皮肤头像 UI 测试（由 qa/e2e-hero.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-hero.js
 * 覆盖：画布存在与尺寸、无皮肤时的默认头像兜底、皮肤面部裁切、帽子层叠加（含透明处）、
 *       按玩家名取皮肤、主页 / 设置页改名实时联动、账户列表刷新后的联动、真实账户接口 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));

const cv = () => $('#heroHead');
const px = (x, y) => {
  const d = cv().getContext('2d').getImageData(x, y, 1, 1).data;
  return d[0] + ',' + d[1] + ',' + d[2] + ',' + d[3];
};
const mid = () => px(Math.floor(cv().width / 2), Math.floor(cv().height / 2));
const topMid = () => px(Math.floor(cv().width / 2), Math.max(1, Math.floor(cv().height * 0.08)));
/* 皮肤是异步加载后绘制的：轮询等待目标颜色出现，避免死等固定时长导致偶发失败 */
async function waitColor(expect, tries) {
  for (let i = 0; i < (tries || 30); i++) {
    if (mid() === expect) return true;
    await sleep(50);
  }
  return false;
}
/* 造一张 64x64 皮肤：面部（8,8,8,8）与帽子层（40,8,8,8）指定颜色，其余透明 */
function makeSkin(face, hat) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const x = c.getContext('2d');
  x.clearRect(0, 0, 64, 64);
  if (face) { x.fillStyle = face; x.fillRect(8, 8, 8, 8); }
  if (hat) { x.fillStyle = hat; x.fillRect(40, 8, 8, 8); }
  return c.toDataURL('image/png');
}

gotoPage('home');
await sleep(300);

/* ---- 1. 结构 ---- */
ok(!!cv() && cv().tagName === 'CANVAS', 'H1 主页 hero 区出现头像画布');
ok(!!$('#heroHeadWrap'), 'H2 头像容器（带边框光晕）存在');
ok(cv().width >= 64 && cv().height >= 64, 'H3 画布尺寸足够大，像素风放大不糊', cv().width + 'x' + cv().height);
ok(/pixelated|crisp-edges/.test(getComputedStyle(cv()).imageRendering || ''), 'H4 头像按像素风渲染（image-rendering）', getComputedStyle(cv()).imageRendering);

/* ---- 2. 无皮肤 → 默认头像 = 内置标准史蒂夫贴图（assets/skin-steve.png） ----
 * 默认皮肤不再手绘，期望值也就不该写死色号：以贴图自身为准，按「面部 8,8 + 帽子层 40,8」
 * 合成 8x8 参考图，和画布逐点比对。换贴图不会假红；裁错区域、帽子层没叠、退回手绘都会红。 */
const refSkin = await new Promise((res) => {
  const i = new Image();
  i.onload = () => res(i);
  i.onerror = () => res(null);
  i.src = '../assets/skin-steve.png';
});
ok(!!refSkin, 'H6a 内置默认皮肤贴图可加载（assets/skin-steve.png）',
  refSkin ? refSkin.width + 'x' + refSkin.height : '加载失败');

renderHeroHead(null);
await sleep(80);
const def = mid();
ok(/,255$/.test(def), 'H5 未上传皮肤时画默认头像，不是空白', def);
/* 返回不一致的格子数（画布中心点 vs 贴图合成结果） */
function defaultDiffPts() {
  if (!refSkin) return 99;
  const c = document.createElement('canvas');
  c.width = 8; c.height = 8;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(refSkin, 8, 8, 8, 8, 0, 0, 8, 8);
  if (!(refSkin.width === 64 && refSkin.height === 32)) g.drawImage(refSkin, 40, 8, 8, 8, 0, 0, 8, 8);
  const ref = g.getImageData(0, 0, 8, 8).data;
  const cvw = cv().width, cvh = cv().height;
  const got = cv().getContext('2d').getImageData(0, 0, cvw, cvh).data;
  const ux = cvw / 8, uy = cvh / 8;
  let bad = 0;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const i = (y * 8 + x) * 4;
    const gx = Math.floor(x * ux + ux / 2), gy = Math.floor(y * uy + uy / 2);
    const j = (gy * cvw + gx) * 4;
    const diff = Math.abs(ref[i] - got[j]) + Math.abs(ref[i + 1] - got[j + 1]) + Math.abs(ref[i + 2] - got[j + 2]);
    if (diff > 24 || Math.abs(ref[i + 3] - got[j + 3]) > 24) bad++;
  }
  return bad;
}
let badPts = 99;
for (let i = 0; i < 30; i++) { badPts = defaultDiffPts(); if (badPts === 0) break; await sleep(50); }
ok(badPts <= 2, 'H6 默认头像与内置史蒂夫贴图逐点一致（面部 + 帽子层）', badPts + ' 点不一致');
const topC = topMid().split(',').map(Number);
ok(topC[3] === 255 && Math.max(topC[0], topC[1], topC[2]) < 90,
  'H7 默认头像顶部是深色头发（不写死色号）', topMid());
/* 眼睛：在面部范围里扫，存在近白眼白 + 偏蓝瞳色即算五官完整 */
let eyeWhite = false, eyeBlue = false;
{
  const g = cv().getContext('2d');
  const ux = cv().width / 8, uy = cv().height / 8;
  for (let y = 2; y < 7; y++) for (let x = 0; x < 8; x++) {
    const gx = Math.floor(x * ux + ux / 2), gy = Math.floor(y * uy + uy / 2);
    const d = g.getImageData(gx, gy, 1, 1).data;
    if (d[3] > 200 && d[0] > 200 && d[1] > 200 && d[2] > 200) eyeWhite = true;
    if (d[3] > 200 && d[2] > d[0] + 40) eyeBlue = true;
  }
}
ok(eyeWhite && eyeBlue, 'H7b 眼睛区域有眼白与蓝瞳（史蒂夫五官完整）', 'white=' + eyeWhite + ' blue=' + eyeBlue);

/* ---- 3. 自定义皮肤：面部裁切 ---- */
const MAG = '255,0,255,255';
renderHeroHead(makeSkin('rgb(255,0,255)', null));
ok(await waitColor(MAG), 'H8 皮肤面部（8,8）被正确裁成头像', mid());
ok($('#heroHeadWrap').title.length > 0, 'H9 头像带悬浮说明文字', $('#heroHeadWrap').title);

/* ---- 4. 帽子层叠加 ---- */
const CYAN = '0,255,255,255';
renderHeroHead(makeSkin('rgb(255,0,255)', 'rgb(0,255,255)'));
ok(await waitColor(CYAN), 'H10 帽子层叠加在面部之上', mid());
/* 帽子层该像素透明时，应露出下面的面部 */
renderHeroHead(makeSkin('rgb(255,0,255)', 'rgba(0,0,0,0)'));
ok(await waitColor(MAG), 'H11 帽子层透明处不遮挡面部', mid());

/* ---- 5. 按玩家名取皮肤 ---- */
const SKIN_A = makeSkin('rgb(255,0,255)', null);
S.accounts = [{ name: 'QA-HeroSkin', skinUrl: SKIN_A }, { name: 'QA-HeroPlain', skinUrl: null }];
const gotA = heroHeadFor('QA-HeroSkin');
ok(!!gotA && await waitColor(MAG), 'H12 有皮肤的账户 → 显示其皮肤', gotA ? 'dataURL 已返回' : '返回 null');
ok(/QA-HeroSkin/.test($('#heroHeadWrap').title) && /皮肤/.test($('#heroHeadWrap').title), 'H13 悬浮说明写明账户名与皮肤来源', $('#heroHeadWrap').title);
const gotB = heroHeadFor('QA-HeroPlain');
await sleep(80);
ok(gotB === null && mid() !== MAG, 'H14 该账户没皮肤 → 回到默认头像', mid());
const gotC = heroHeadFor('QA-NotExist');
await sleep(80);
ok(gotC === null, 'H15 名字对不上任何账户 → 默认头像且不报错');

/* ---- 6. 主页 / 设置页改名实时联动 ---- */
$('#inpName').value = 'QA-HeroSkin';
$('#inpName').dispatchEvent(new Event('input'));
ok(await waitColor(MAG), 'H16 主页玩家名改成有皮肤的账户 → 头像实时跟着换', mid());
$('#inpName').value = 'QA-HeroPlain';
$('#inpName').dispatchEvent(new Event('input'));
await sleep(80);
ok(mid() !== MAG, 'H17 主页改名到没皮肤的账户 → 头像回到默认');
$('#setUsername').value = 'QA-HeroSkin';
$('#setUsername').dispatchEvent(new Event('input'));
ok(await waitColor(MAG), 'H18 设置页改玩家名同样联动主页头像', mid());

/* ---- 7. 账户列表刷新（IPC 数据 → 头像）---- */
renderAccounts([{ name: 'QA-HeroSkin', skinUrl: SKIN_A, type: 'offline', model: 'classic' }], 'QA-HeroSkin');
ok(await waitColor(MAG), 'H19 账户页刷新后主页头像同步为该账户皮肤', mid());
renderAccounts([], 'Steve');
await sleep(80);
ok(/,255$/.test(mid()) && mid() !== MAG, 'H20 没有账户时回到默认头像且不崩');

/* ---- 8. 真实账户接口 ---- */
const r = await window.lmc.accountList();
ok(!!(r && r.ok), 'H21 account:list 接口可用', 'accounts=' + ((r && r.accounts) || []).length);
await loadHeroHead();
await sleep(120);
ok(/,255$/.test(mid()), 'H22 启动时的头像刷新流程可用（真实账户数据）', mid());

/* ---- 9. 主页顶部的测试版提示（1.2-rc3 起文案「快照版」→「测试版」：rc 也算 pre，快照版字样对候选版用户错位） ---- */
const cfgHome = await window.lmc.getConfig();
const tipEl = $('#snapTip');
ok(!!tipEl, 'H23 主页顶部有测试版提示条');
ok(!!tipEl && /测试版/.test(tipEl.textContent) && /候选版/.test(tipEl.textContent) && /我的仓库/.test(tipEl.textContent) && /Issue/.test(tipEl.textContent) && /BUG|bug/.test(tipEl.textContent),
  'H24 提示写明测试版（快照/预发布/候选）可能出严重 BUG 与反馈渠道（我的仓库交 Issue）', (tipEl ? tipEl.textContent.replace(/\s+/g, ' ').slice(0, 50) : ''));
applySnapTip(false);
ok(!!tipEl && getComputedStyle(tipEl).display === 'none', 'H25 正式版时该提示隐藏（不让人误会）');
applySnapTip(true);
ok(!!tipEl && getComputedStyle(tipEl).display !== 'none', 'H26 测试版时该提示显示');
applySnapTip(!!cfgHome.appVersionPre);
ok(!!tipEl && (getComputedStyle(tipEl).display !== 'none') === !!cfgHome.appVersionPre,
  'H27 提示显隐与主进程下发的 appVersionPre 一致', 'pre=' + cfgHome.appVersionPre);

/* ---- 10. 提示里的「Issue」是可直接点的跳转入口（GitHub Issues，1.2-rc3 起替换抖音反馈群） ---- */
const dyLink = $('#snapTipRepo');
ok(!!dyLink && dyLink.tagName === 'A' && /Issue/.test(dyLink.textContent),
  'H28 反馈渠道是可点击的「Issue」入口（不再是死文字）', dyLink ? dyLink.tagName + ':' + dyLink.textContent.trim() : 'missing');
ok(typeof GITHUB_ISSUES_URL === 'string' && GITHUB_ISSUES_URL === 'https://github.com/byzgdneo2/XLC-Launcher/issues',
  'H29 跳转地址是仓库的 GitHub Issues 页', String(GITHUB_ISSUES_URL));
ok(!!dyLink && !!dyLink.getAttribute('title'), 'H30 入口带悬浮说明（鼠标悬停能看出点它是干嘛的）', dyLink ? dyLink.getAttribute('title') : '');
const dyUl = dyLink && dyLink.querySelector('.ul');
ok(!!dyUl && /Issue/.test(dyUl.textContent) && /underline/.test(getComputedStyle(dyUl).textDecorationLine),
  'H31 下划线画在「Issue」上', dyUl ? dyUl.textContent + ' / ' + getComputedStyle(dyUl).textDecorationLine : 'missing');
ok(!!dyLink && getComputedStyle(dyLink).fontWeight === '700',
  'H32 「Issue」加粗显示', dyLink ? getComputedStyle(dyLink).fontWeight : 'missing');

const fail = lines.filter(l => l.indexOf('FAIL') === 0);
return { ok: fail.length === 0, lines, summary: '主页皮肤头像 ' + (lines.length - fail.length) + '/' + lines.length + ' 通过' };
