/* 皮肤库 / 皮肤查询 功能断言（以 LMC_SMOKE_UI_JS 方式在真实窗口里跑；主进程会包一层
 * `(async () => { <本文件> })()`，所以这里**不要**再套 IIFE，直接顶层代码 + return）
 *
 * 钉住的行为（都是踩过就疼的）：
 *   K1  库为空时 list 返回空数组（不报错）
 *   K2  64×64 PNG 能入库存盘，返回的 items 带 dataUrl（前端要靠它画缩略图）
 *   K3  同内容重复导入走 SHA1 去重 —— 复用同一个文件，库里不多一条
 *   K3c 同内容只在账户副本（skin_*.png）里时，导入必须另写 lib_*.png（不能复用副本，
 *       否则导入成功但库列表不显示）
 *   K4  64×32（旧版）能入库
 *   K5  32×32 这种非皮肤尺寸必须被拒（错误文案要提到 64x64）
 *   K5b 128×128 HD 皮肤能收（自动缩到 64×64）—— 账户设置「导入文件」走的就是这条
 *   K5c 96×96（不是 64 的整数倍）仍要拒
 *   K6  改名生效 / 空名字被拒
 *   K7  套用到离线账户 = 复制成 skin_<账户>_<ts>.png，库里原件不动，inUse 标上账户
 *   K8  正在使用的库文件禁止删除
 *   K9  换皮肤后旧文件（没人用了）被清掉，不留垃圾
 *   K10 空闲库文件能删掉，列表同步减少
 *   K11 remove 非法文件名（../）被拒
 *   K12 import-url 非 http(s) 被拒
 *   K13 皮肤查询：非法玩家名直接拒，不发网络请求
 *   K14 套用到不存在的账户被拒
 */
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* 现场造 PNG：整张填一个颜色（同色 → 字节完全相同，去重才测得出来） */
function mkPng(w, h, color) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, w, h);
  return c.toDataURL('image/png');
}

const acc = 'QASkin';
const list = async () => (await window.lmc.skinLibList()).items || [];

/* ---- K1 空库 ---- */
const l0 = await list();
ok(l0.length === 0, 'K1 初始皮肤库为空', 'items=' + l0.length);
if (l0.length) {
  /* 被上次跑脏的话先清干净，否则后面的计数断言没意义 */
  for (const it of l0) { try { await window.lmc.skinLibRemove({ file: it.file }); } catch (_) {} }
}

/* ---- K2 64×64 入库 ---- */
const PNG64 = mkPng(64, 64, '#3aa0a0');
const a1 = await window.lmc.skinLibAddPng({ dataUrl: PNG64, name: '测试甲', model: 'classic', source: 'mojang' });
ok(a1 && a1.ok && !!a1.file, 'K2 64×64 皮肤成功入库', a1 && (a1.file || a1.error));
const a1Items = (a1 && a1.items) || [];
const it1 = a1Items.find(x => x.file === a1.file) || {};
ok(!!it1.dataUrl && it1.dataUrl.indexOf('data:image/png') === 0, 'K2b items 带 dataUrl（缩略图要画）');
ok(it1.name === '测试甲' && it1.model === 'classic', 'K2c 名字与模型记下来了', it1.name + '/' + it1.model);

/* ---- K3 同内容去重 ---- */
const a2 = await window.lmc.skinLibAddPng({ dataUrl: PNG64, name: '测试甲副本', model: 'classic' });
ok(a2 && a2.ok && a2.file === a1.file, 'K3 同内容复用同一个文件（SHA1 去重）', (a2 && a2.file) + ' vs ' + a1.file);
ok(((a2 && a2.items) || []).length === 1, 'K3b 库里仍然只有 1 条', 'items=' + ((a2 && a2.items) || []).length);

/* ---- K3c 同内容只在账户副本里（skin_*.png）时，不能拿副本当库条目复用 ----
   套用会给账户复制一份 skin_<账户>_<ts>.png。旧实现去重时把这些副本也算命中，
   于是导入同内容皮肤只改副本 meta、不写 lib_*.png —— 弹「已导入 1 张皮肤」但库列表永远不出现。
   e2e-skinlib.js 预置了一张副本（内容 = assets/skin-steve.png），这里导入同一张。 */
const qaSampleB64 = '__QA_SKIN_B64__';
const a4 = await window.lmc.skinLibAddPng({ dataUrl: 'data:image/png;base64,' + qaSampleB64, name: '副本去重回归', model: 'classic', source: 'file' });
ok(a4 && a4.ok === true, 'K3c 与账户副本同内容的皮肤能导入', a4 && (a4.file || a4.error));
ok(!!a4 && /^lib_/.test(String(a4.file || '')), 'K3c2 落成库文件 lib_*.png，不复用 skin_* 副本', a4 && a4.file);
ok(((a4 && a4.items) || []).some(x => x.file === (a4 && a4.file)),
  'K3c3 导入后列表里立刻能看到这张（不再「导入成功但看不见」）',
  'items=' + ((a4 && a4.items) || []).map(x => x.file).join(','));

/* ---- K4 64×32 旧版 ---- */
const PNG32 = mkPng(64, 32, '#a03a3a');
const a3 = await window.lmc.skinLibAddPng({ dataUrl: PNG32, name: '测试乙（旧版）', model: 'slim', source: 'local' });
ok(a3 && a3.ok && a3.file && a3.file !== a1.file, 'K4 64×32 也能入库且不与 64×64 混为一谈', a3 && (a3.file || a3.error));

/* ---- K5 非法尺寸 ---- */
const bad = await window.lmc.skinLibAddPng({ dataUrl: mkPng(32, 32, '#ffffff'), name: '方形图标' });
ok(bad && bad.ok === false && /64x64/.test(String(bad.error || '')), 'K5 32×32 被拒且提示尺寸要求', bad && bad.error);

/* ---- K5b/K5c HD 皮肤：128 收（缩到 64），96 拒 ---- */
const hd = await window.lmc.skinLibAddPng({ dataUrl: mkPng(128, 128, '#22aa55'), name: 'HD 测试皮肤', model: 'classic', source: 'file' });
ok(hd && hd.ok && hd.dim && hd.dim.w === 64 && hd.dim.h === 64,
  'K5b 128×128 HD 皮肤自动缩到 64×64 入库（账户设置「导入文件」的路）',
  hd && (hd.dim ? hd.dim.w + 'x' + hd.dim.h : hd.error));
const hdItem = ((hd && hd.items) || []).find(x => x.file === hd.file) || {};
ok(!!hdItem.dataUrl && hdItem.dataUrl.indexOf('data:image/png') === 0, 'K5b2 缩完的图能当缩略图（items 带 dataUrl）');
/* 颜色不能偏：证明走的是最近邻而不是双线性缩小（#22aa55 = 34,170,85） */
let hdPix = '';
try {
  const im = new Image();
  await new Promise((res, rej) => { im.onload = res; im.onerror = rej; im.src = hdItem.dataUrl; });
  const cc = document.createElement('canvas'); cc.width = im.width; cc.height = im.height;
  const gg = cc.getContext('2d'); gg.drawImage(im, 0, 0);
  const dd = gg.getImageData(im.width >> 1, im.height >> 1, 1, 1).data;
  hdPix = dd[0] + ',' + dd[1] + ',' + dd[2] + ',' + dd[3];
} catch (_) {}
ok(hdPix === '34,170,85,255', 'K5b3 缩放后颜色不偏（最近邻，不是双线性糊）', hdPix);
const badHd = await window.lmc.skinLibAddPng({ dataUrl: mkPng(96, 96, '#aa5522'), name: '96 非整数倍' });
ok(badHd && badHd.ok === false && /64x64/.test(String(badHd.error || '')),
  'K5c 96×96（不是 64 的整数倍）仍然被拒', badHd && badHd.error);

/* ---- K6 改名 ---- */
const rn = await window.lmc.skinLibRename({ file: a1.file, name: '改名后的甲' });
const rnIt = ((rn && rn.items) || []).find(x => x.file === a1.file) || {};
ok(rn && rn.ok && rnIt.name === '改名后的甲', 'K6 改名生效', rnIt.name);
const rnEmpty = await window.lmc.skinLibRename({ file: a1.file, name: '   ' });
ok(rnEmpty && rnEmpty.ok === false, 'K6b 空名字被拒', rnEmpty && rnEmpty.error);
const rnBad = await window.lmc.skinLibRename({ file: '../lmc.config.json', name: '越界' });
ok(rnBad && rnBad.ok === false, 'K6c rename 拒绝越界文件名（与 remove 同口径，审计 S1）', rnBad && rnBad.error);

/* ---- K7 套用到离线账户 ---- */
const ap1 = await window.lmc.skinLibApply({ account: acc, file: a1.file, model: 'classic' });
const accSkin1 = ((ap1 && ap1.accounts) || []).find(a => a.name === acc) || {};
ok(ap1 && ap1.ok && /^skin_QASkin_\d+\.png$/.test(String(accSkin1.skin || '')),
  'K7 套用后账户皮肤是复制出来的私有文件', accSkin1.skin);
ok(accSkin1.model === 'classic', 'K7b 模型跟着一起设定了', accSkin1.model);
const afterAp = (ap1 && ap1.items) || [];
const src1 = afterAp.find(x => x.file === a1.file) || {};
ok(src1.inUse && src1.inUse.indexOf(acc) >= 0, 'K7c 库里的原件标成使用中（副本靠 meta.from 追溯回原件）',
  'inUse=' + JSON.stringify(src1.inUse || []));
ok(!afterAp.some(x => x.file === accSkin1.skin), 'K7d 账户私有副本不进皮肤库列表（否则同一张皮肤会显示两遍）',
  accSkin1.skin);

/* ---- K8 正在使用的禁止删除 ---- */
const rmUsed = await window.lmc.skinLibRemove({ file: accSkin1.skin });
ok(rmUsed && rmUsed.ok === false && /正在用/.test(String(rmUsed.error || '')),
  'K8 正在使用的皮肤不能删', rmUsed && rmUsed.error);

/* ---- K9 换皮肤 → 旧文件被清 ---- */
const ap2 = await window.lmc.skinLibApply({ account: acc, file: a3.file, model: 'slim' });
const accSkin2 = ((ap2 && ap2.accounts) || []).find(a => a.name === acc) || {};
const afterAp2 = (ap2 && ap2.items) || [];
ok(ap2 && ap2.ok && accSkin2.skin !== accSkin1.skin, 'K9 换成第二张皮肤', accSkin2.skin);
const src2 = afterAp2.find(x => x.file === a3.file) || {};
ok((src2.inUse || []).indexOf(acc) >= 0, 'K9b 新皮肤在库里标成使用中', 'inUse=' + JSON.stringify(src2.inUse || []));
ok(!afterAp2.some(x => x.file === accSkin1.skin), 'K9c 旧副本文件已清理（不再出现在任何地方）', accSkin1.skin);
ok(accSkin2.model === 'slim', 'K9d 模型同步成苗条', accSkin2.model);

/* ---- K10 空闲文件能删 ---- */
const rmFree = await window.lmc.skinLibRemove({ file: a1.file });
ok(rmFree && rmFree.ok && !(((rmFree.items) || []).some(x => x.file === a1.file)),
  'K10 没人用的库文件能删掉', rmFree && rmFree.error);

/* ---- K11 非法文件名 ---- */
const rmBad = await window.lmc.skinLibRemove({ file: '../lmc.config.json' });
ok(rmBad && rmBad.ok === false, 'K11 remove 拒绝越界文件名', rmBad && rmBad.error);

/* ---- K12 import-url 非 http ---- */
const urlBad = await window.lmc.skinLibImportUrl({ url: 'file:///D:/x.png' });
ok(urlBad && urlBad.ok === false && /http/.test(String(urlBad.error || '')),
  'K12 图片直链只收 http(s)', urlBad && urlBad.error);
const urlInner = await window.lmc.skinLibImportUrl({ url: 'http://127.0.0.1/skin.png' });
ok(urlInner && urlInner.ok === false && /内网|本地/.test(String(urlInner.error || '')),
  'K12b 内网 / 回环地址被拒（审计 S2，拦 SSRF）', urlInner && urlInner.error);

/* ---- K13 皮肤查询非法名字（不该发网络） ---- */
const sk1 = await window.lmc.skinLookup({ name: '这不是名字' });
ok(sk1 && sk1.ok === false && /字母|数字|下划线/.test(String(sk1.error || '')),
  'K13 非法玩家名直接被拒', sk1 && sk1.error);
const sk2 = await window.lmc.skinLookup({ name: 'a b' });
ok(sk2 && sk2.ok === false, 'K13b 带空格的玩家名也被拒', sk2 && sk2.error);

/* ---- K14 账户不存在 ---- */
const apBad = await window.lmc.skinLibApply({ account: '不存在的账户', file: a3.file });
ok(apBad && apBad.ok === false && /账户不存在/.test(String(apBad.error || '')),
  'K14 套用到不存在的账户被拒', apBad && apBad.error);

/* ---- N1..N3b 界面接线（真实主进程 + 真实渲染层，点真按钮）：预览在「账户」页 ---- */
{
  gotoPage('account');
  await sleep(700);
  const cv = document.querySelector('#skinPreview');
  const poses = document.querySelectorAll('#skinPoseRow .pose-btn');
  const poseTxt = Array.from(poses).map(x => x.textContent).join('/');
  ok(!!cv && cv.width === 200 && poses.length === 5 &&
    poseTxt === '走路/跑步/游泳/坐下/默认', 'N1 账户页有皮肤画布 + 5 个姿势按钮（走路/跑步/游泳/坐下/默认）',
    (cv ? cv.width + '×' + cv.height : 'no canvas') + ' / ' + poses.length + ' 个 · ' + poseTxt);

  /* 画布上真的画了东西：不透明像素占比够高 */
  let drawn = false;
  try {
    const ctx = cv.getContext('2d');
    const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
    let nonEmpty = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 8) nonEmpty++;
    drawn = nonEmpty > cv.width * cv.height * 0.2;
  } catch (_) {}
  ok(drawn, 'N2 画布已经画出人形（不透明像素占比 > 20%）');

  const walkBtn = document.querySelector('#skinPoseRow .pose-btn[data-pose=walk]');
  if (walkBtn) walkBtn.click();
  await sleep(200);
  const poseLabel = document.querySelector('#skinPoseName');
  const walked = document.querySelector('#skinPoseRow .pose-btn[data-pose=walk].on');
  ok(!!walked && poseLabel && poseLabel.textContent === '走路', 'N3 点「走路」后按钮高亮 + 角标文字跟着变',
    poseLabel ? poseLabel.textContent : 'no label');

  /* N3b 头追鼠标：指针移到画布右侧，跟随目标必须同步转过去（不依赖 rAF 节奏，隐藏窗口会被节流）；
     N3c 再证明渲染器确实用了这个角度：同一姿势下 yaw 0° / 46° 画出来头部像素必须不同。 */
  let lookTx = 0, lookBack = 9;
  try {
    const r = cv.getBoundingClientRect();
    cv.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, clientX: r.left + r.width * 0.92, clientY: r.top + r.height * 0.4
    }));
    const st = (typeof SKIN_LOOK !== 'undefined') ? SKIN_LOOK.get(cv) : null;
    lookTx = st ? st.tx : 0;
    document.documentElement.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
    const st2 = (typeof SKIN_LOOK !== 'undefined') ? SKIN_LOOK.get(cv) : null;
    lookBack = st2 ? Math.abs(st2.tx) + Math.abs(st2.ty) : 0;
  } catch (e) { lines.push('WARN N3b ' + (e && e.message)); }
  ok(lookTx > 15 && lookBack < 1, 'N3b 鼠标在窗口里移到画布右侧 → 头转过去，指针离开窗口 → 回正',
    'tx=' + lookTx.toFixed(1) + ' back=' + lookBack.toFixed(1));

  /* N3d 鼠标在画布外（侧栏上方）也要生效：这是「窗口内任意位置」的核心 */
  let farTx = 0, farTy = 0;
  try {
    const r = cv.getBoundingClientRect();
    document.body.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, clientX: r.left - 180, clientY: r.top + r.height * 0.95
    }));
    const st = (typeof SKIN_LOOK !== 'undefined') ? SKIN_LOOK.get(cv) : null;
    farTx = st ? st.tx : 0;
    farTy = st ? st.ty : 0;
  } catch (e) { lines.push('WARN N3d ' + (e && e.message)); }
  ok(farTx <= -40 && farTy >= 20, 'N3d 鼠标在画布外（窗口内左侧偏下）也能让头转过去并顶到上限',
    'tx=' + farTx.toFixed(1) + ' ty=' + farTy.toFixed(1));

  /* N6 拖动方向跟手：往上拖 → 视角往上翻（pitch 变小），往下拖 → 往下压。
     以前这一处符号写反了，用户往上拖，人反而往下沉。 */
  let dUp = 0, dDown = 0, dReset = 0;
  try {
    const r = cv.getBoundingClientRect();
    const mx = r.left + r.width / 2, my = r.top + r.height / 2;
    const pe = (type, x, y) => new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 7 });
    const p0 = skinViewOf(cv).pitch;
    cv.dispatchEvent(pe('pointerdown', mx, my));
    cv.dispatchEvent(pe('pointermove', mx, my - 40));
    dUp = skinViewOf(cv).pitch - p0;
    cv.dispatchEvent(pe('pointerup', mx, my - 40));
    const p1 = skinViewOf(cv).pitch;
    cv.dispatchEvent(pe('pointerdown', mx, my));
    cv.dispatchEvent(pe('pointermove', mx, my + 40));
    dDown = skinViewOf(cv).pitch - p1;
    cv.dispatchEvent(pe('pointerup', mx, my + 40));
    cv.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    dReset = Math.abs(skinViewOf(cv).pitch - SKIN_VIEW_DEF.pitch) + Math.abs(skinViewOf(cv).yaw - SKIN_VIEW_DEF.yaw);
  } catch (e) { lines.push('WARN N6 ' + (e && e.message)); }
  ok(dUp < -8 && dDown > 8 && dReset < 0.01,
    'N6 拖动上下跟手（往上拖视角往上翻、往下拖往下压）+ 双击复位',
    'up=' + dUp.toFixed(1) + ' down=' + dDown.toFixed(1) + ' reset=' + dReset.toFixed(2));

  /* N3c 头部跟随真的画进画面：同一姿势下 yaw 0° / 46° 的头部投影必须不同。
     先等贴图解码完（skinImage 命中缓存时是同步的，否则绘制是异步的，立刻读像素会读到上一帧）。 */
  let headDiff = 0, headGrow = 0;
  try {
    /* 必须用 64×64 的贴图：夹具账户当前套的是 64×32 旧皮肤，那条走的是平面画法（没有 3D 转头）。 */
    const url2 = 'data:image/png;base64,' + qaSampleB64;
    await new Promise((res) => {
      try { skinImage(url2, () => res()); } catch (_) { res(); }
      setTimeout(res, 800);
    });
    const hh2 = Math.floor(cv.height * 0.42);
    const bbox = (data) => {
      let x0 = 1e9, x1 = -1;
      for (let y = 0; y < hh2; y++) {
        for (let x = 0; x < cv.width; x++) {
          if (data[(y * cv.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
        }
      }
      return x1 >= x0 ? (x1 - x0 + 1) : 0;
    };
    skinRigStop();
    paintSkinRig(cv, url2, 'idle', 0.6, 'classic', { yaw: 0, pitch: 0 });
    const a1 = cv.getContext('2d').getImageData(0, 0, cv.width, hh2).data;
    const w1 = bbox(a1);
    paintSkinRig(cv, url2, 'idle', 0.6, 'classic', { yaw: 46, pitch: 0 });
    const a2 = cv.getContext('2d').getImageData(0, 0, cv.width, hh2).data;
    const w2 = bbox(a2);
    let diff = 0, tot = 0;
    for (let i = 0; i < a1.length; i += 4) {
      tot++;
      if (Math.abs(a1[i] - a2[i]) + Math.abs(a1[i + 1] - a2[i + 1]) + Math.abs(a1[i + 2] - a2[i + 2]) > 24) diff++;
    }
    headDiff = diff / Math.max(1, tot);
    headGrow = w1 ? (w2 - w1) / w1 : 0;
  } catch (e) { lines.push('WARN N3c ' + (e && e.message)); }
  ok(headGrow > 0.1 || headDiff > 0.05, 'N3c 头部跟随真的画进画面（yaw 0° 与 46° 头部投影明显不同）',
    'grow=' + (headGrow * 100).toFixed(1) + '% diff=' + (headDiff * 100).toFixed(1) + '%');

  /* N5 行走必须是"迈步"（一条腿迈出、一条收起），不能是对称站立 / 对称外张。
     正面视角下靠绕髋横摆做摆腿时画出来左右对称，这条断言专门守着那个退化。 */
  let skew = 0;
  try {
    const url = ((typeof S !== 'undefined' && S.accounts) ? (S.accounts.find(a => a.name === acc) || {}) : {}).skinUrl;
    skinRigStop();
    paintSkinRig(cv, url, 'walk', 1.9, 'classic');
    await sleep(500);
    const y0 = Math.floor(cv.height * 0.62), hh = cv.height - y0;
    const d = cv.getContext('2d').getImageData(0, y0, cv.width, hh).data;
    let L = 0, R = 0;
    for (let y = 0; y < hh; y++) {
      for (let x = 0; x < cv.width; x++) {
        if (d[(y * cv.width + x) * 4 + 3] > 8) { if (x < cv.width / 2) L++; else R++; }
      }
    }
    skew = Math.abs(L - R) / Math.max(1, Math.max(L, R));
  } catch (e) { lines.push('WARN N5 ' + (e && e.message)); }
  ok(skew > 0.06, 'N5 行走是「迈步」不是对称站立（下半身左右像素明显不等）', 'skew=' + skew.toFixed(3));
  try { skinRigStop(); } catch (_) {}

  /* 皮肤库列表还在设置弹窗里：进去看「当前在用」标记，出来时把账户页动画重新起起来 */
  openAccountSettings(acc);
  await sleep(700);
  const curCell = document.querySelectorAll('#accSkinLib .skin-cell.cur');
  ok(curCell.length === 1, 'N4 皮肤库把当前账户在用的那格标了 cur（只标一格）', curCell.length + ' 格');
  try { closeModal(); } catch (_) {}
  await sleep(200);
  gotoPage('account');
  await sleep(300);

  /* ---- N8 坐下点一下：Q 弹（弹簧压扁）；连点 4 下：彩蛋（转圈 + BGM） ----
     判定都走同步状态，不依赖隐藏窗口里被节流的 rAF：
     点一下 → SKIN_SQ.v 立刻被顶起来；第 4 下 → SKIN_EGG.on 变 true 且挂了 audio。 */
  let sqPoke = 0, clickN = 0, eggOn = false, eggSrc = '', eggCls = false;
  let eggOffByPose = null, squashShrink = 0, squashStretch = 0, squashH = [], squashBox = [], flatTopAtStretch = -1;
  try {
    const sitBtn = document.querySelector('#skinPoseRow .pose-btn[data-pose=sit]');
    if (sitBtn) sitBtn.click();
    await sleep(250);
    const r = cv.getBoundingClientRect();
    const mx = r.left + r.width / 2, my = r.top + r.height / 2;
    const click = () => {
      cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: mx, clientY: my, pointerId: 11 }));
      cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: mx, clientY: my, pointerId: 11 }));
    };
    click();
    sqPoke = SKIN_SQ ? SKIN_SQ.v : 0;
    clickN = SKIN_EGG ? SKIN_EGG.n : -1;
    for (let i = 0; i < 3; i++) { click(); await sleep(50); }
    eggOn = !!(SKIN_EGG && SKIN_EGG.on);
    eggSrc = (SKIN_EGG && SKIN_EGG.audio) ? String(SKIN_EGG.audio.src || '') : '';
    eggCls = cv.classList.contains('egg');

    /* 切动作必须把彩蛋收住（不能一直转、一直放歌） */
    const idleBtn = document.querySelector('#skinPoseRow .pose-btn[data-pose=idle]');
    if (idleBtn) idleBtn.click();
    await sleep(150);
    eggOffByPose = !(SKIN_EGG && SKIN_EGG.on);

    /* 压扁真的画进画面：同一帧相位下 sq=0 与 sq=0.9 的人形高度必须明显不同；
       反过来 sq=-0.4（回弹过冲）要比 sq=0 更高更窄 —— 一压一拉都看得见才算「Q弹」 */
    skinRigStop();
    /* 前面 N6 拖过视角，pitch 还留在那里 —— 视角一歪人形就会被画布上下边裁掉，
       量出来的高度就失真。量形变之前先复位到默认视角。 */
    const vw = skinViewOf(cv);
    vw.yaw = SKIN_VIEW_DEF.yaw; vw.pitch = SKIN_VIEW_DEF.pitch;
    /* 形变量量的是「画法」本身，所以用内置 64×64 史蒂夫（走 3D 画法、上下有余量）；
       夹具账户那张是 64×32 老皮肤，走平面画法且本来就顶满画布，向上的拉伸会被裁掉量不准。 */
    const urlS = null;
    const rigH = () => {
      const dd = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let top = -1, bot = -1;
      for (let y = 0; y < cv.height; y++) {
        let any = false;
        for (let x = 0; x < cv.width; x++) {
          if (dd[(y * cv.width + x) * 4 + 3] > 8) { any = true; break; }
        }
        if (any) { if (top < 0) top = y; bot = y; }
      }
      squashBox.push(top + '..' + bot + '/' + cv.width + 'x' + cv.height);
      return top < 0 ? 0 : bot - top + 1;
    };
    paintSkinRig(cv, urlS, 'sit', 0.9, 'classic', null, 0);
    await sleep(200);
    const h0 = rigH();
    paintSkinRig(cv, urlS, 'sit', 0.9, 'classic', null, 0.9);
    await sleep(200);
    const h1 = rigH();
    squashShrink = h0 ? (h0 - h1) / h0 : 0;
    squashH = [h0, h1];
    paintSkinRig(cv, urlS, 'sit', 0.9, 'classic', null, -0.4);
    await sleep(200);
    const h2 = rigH();
    squashStretch = h0 ? (h2 - h0) / h0 : 0;
    squashH.push(h2);
    /* 平面画法（64×32 老皮肤 / 穿甲）本来就顶满画布：拉伸必须被限住，不能把头顶切掉 */
    const urlLegacy = ((typeof S !== 'undefined' && S.accounts) ? (S.accounts.find(a => a.name === acc) || {}) : {}).skinUrl;
    paintSkinRig(cv, urlLegacy, 'sit', 0.9, 'classic', null, -0.4);
    await sleep(200);
    rigH();
    const lastBox = String(squashBox[squashBox.length - 1] || '-1..-1');
    flatTopAtStretch = Number(lastBox.split('..')[0]);
  } catch (e) { lines.push('WARN N8 ' + (e && e.message)); }
  ok(sqPoke > 0.6, 'N8 坐下点一下立刻产生「压扁冲量」（弹簧从这里开始回弹）', 'v=' + sqPoke.toFixed(2));
  ok(clickN === 1, 'N8b 只点一下不算彩蛋，计数从 1 开始', 'n=' + clickN);
  ok(eggOn && eggCls, 'N8c 坐下连点 4 下触发彩蛋（模型开始转圈）', 'on=' + eggOn + ' cls=' + eggCls);
  ok(/bangyouwine\.mp3$/.test(eggSrc), 'N8d 彩蛋带上了 BGM（assets/bangyouwine.mp3）', eggSrc.split('/').pop() || 'no audio');
  ok(eggOffByPose === true, 'N8e 切到别的动作后彩蛋立刻收住', String(eggOffByPose));
  ok(squashShrink > 0.3, 'N8f 压扁真的画进画面（sq=0.9 的人形比 sq=0 矮 30% 以上）',
    'shrink=' + (squashShrink * 100).toFixed(1) + '%');
  /* 彩蛋里的「每一拍弹一下」用的是同一个冲量，拍子按 BGM 的 130BPM 数 */
  let beatMath = 'n/a';
  try { beatMath = [0, 300, 700, 1200].map(ms => skinEggBeat(ms)).join(','); } catch (_) {}
  ok(beatMath === '-1,0,1,2', 'N8i 彩蛋鼓点按 BGM 的 130BPM 数拍（0.46s 一拍、首拍在 0.22s）', beatMath);
  /* 彩蛋的形变必须是一条连续曲线：以前每拍把形状瞬间置成「压扁」，一帧内高度掉 34%，看着一顿一顿 */
  let eggPeak = 0, eggLow = 0, eggStep = 0, eggStepAt = -1;
  try {
    const N = 120;                                   /* 两秒，按 60fps 采样 */
    let prev = null;
    for (let i = 0; i <= N; i++) {
      const u = (i / 60) / SKIN_EGG_BEAT;
      const q = skinEggSquash(u);
      if (q > eggPeak) eggPeak = q;
      if (q < eggLow) eggLow = q;
      if (prev !== null) {
        const d = Math.abs((1 - q * 0.42) - (1 - prev * 0.42));
        if (d > eggStep) { eggStep = d; eggStepAt = i; }
      }
      prev = q;
    }
  } catch (e) { lines.push('WARN N8j ' + (e && e.message)); }
  ok(eggStep < 0.075, 'N8j 彩蛋的压扁是连续的（相邻帧人形高度变化 < 7.5%，不会一顿一顿地闪）',
    'step=' + (eggStep * 100).toFixed(1) + '%@f' + eggStepAt);
  ok(Math.abs(eggPeak - 1) < 0.02 && Math.abs(eggLow + 0.4) < 0.03, 'N8k 彩蛋峰值仍是单击那一档（压到 1.0、过冲到 -0.4）',
    'peak=' + eggPeak.toFixed(2) + ' low=' + eggLow.toFixed(2));
  ok(flatTopAtStretch >= 0, 'N8h 老皮肤（平面画法）拉伸时头顶不被画布切掉', 'top=' + flatTopAtStretch);
  ok(squashStretch > 0.08, 'N8g 回弹会拉过头（sq=-0.4 比正常高 8% 以上，不是只压不弹）',
    'stretch=' + (squashStretch * 100).toFixed(1) + '% h=' + squashH.join('/') + ' box=' + squashBox.join(' '));

  /* 收尾：把账户页动画重新起起来（后面 N4 还要用） */
  renderSkinPreview((S.accounts || []).find(a => a.name === acc) || null);
  await sleep(200);
}

/* ---- N7 坏图只解码一次（审计 L4）----
   账户页的 paintSkinRig 由 rAF 每帧调用；一张坏 PNG（上传中断的半截文件）以前会被
   onerror 删掉缓存 → 每秒重建 60 次 Image。这里直接数 new Image 的次数。 */
{
  const RealImage = window.Image;
  let made = 0;
  window.Image = function () { made++; return new RealImage(); };
  const bad = 'data:image/png;base64,iVBORw0KGgo=';
  let r1 = '?', r2 = '?';
  try {
    skinImage(bad, (im) => { r1 = im ? 'img' : 'null'; });
    await sleep(600);
    const firstRound = made;
    skinImage(bad, (im) => { r2 = im ? 'img' : 'null'; });
    await sleep(200);
    const rec = (typeof SKIN_IMG_CACHE !== 'undefined') ? SKIN_IMG_CACHE.get(bad) : null;
    ok(firstRound === 1 && made === 1, 'N7 坏图解码失败只建一次 Image（不再每帧重试）', 'new Image ×' + made);
    ok(r1 === 'null' && r2 === 'null', 'N7b 坏图两次回调都回 null，走内置史蒂夫兜底', r1 + '/' + r2);
    ok(!!rec && rec.failed === true && rec.ok === false, 'N7c 缓存里留下 failed 记录（下次直接命中）',
      rec ? 'failed=' + rec.failed + ' ok=' + rec.ok : 'no rec');
    ok(typeof SKIN_IMG_CACHE_MAX === 'number' && SKIN_IMG_CACHE_MAX > 0 && SKIN_IMG_CACHE_MAX <= 128,
      'N7d 皮肤图片缓存有上限（不再只增不减）', 'MAX=' + SKIN_IMG_CACHE_MAX);
  } finally {
    window.Image = RealImage;
  }
}

/* ---- 收尾：把夹具皮肤删干净，避免下次跑被脏状态影响 ---- */
{
  const rest = await list();
  for (const it of rest) { if (!(it.inUse || []).length) { try { await window.lmc.skinLibRemove({ file: it.file }); } catch (_) {} } }
}

await sleep(10);
const pass = lines.filter(l => l.startsWith('PASS')).length;
const fail = lines.filter(l => l.startsWith('FAIL')).length;
return { ok: fail === 0, summary: pass + '/' + (pass + fail) + ' PASS', lines };
