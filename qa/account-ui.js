/* 账户设置弹窗 UI 测试（由 qa/e2e-account.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-account.js
 * 覆盖：账户行「设置」按钮的位置（删除左边）与行内按钮瘦身、弹窗结构（预览 / 皮肤 / 模型 / 玩家名）、
 *       模型切换与改名的真实落盘（含皮肤文件跟着改名）、重名与非法名拦截、
 *       在线账户的只读分支、移除皮肤的确认链、preload 通道。
 * 整个流程包在 try 里：中途任何异常也要把已经跑出的 PASS/FAIL 行交回去，不然只剩一句「渲染进程异常」，
 * 看不出卡在第几条（排查这类 UI 测试最费时间的就是这个）。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const q = (s) => document.querySelector(s);
const qa = (s, root) => Array.prototype.slice.call((root || document).querySelectorAll(s));
const txt = (el) => String((el && el.textContent) || '').replace(/\s+/g, ' ').trim();

const ACC_A = 'QA_Skin', ACC_B = 'QA_P2';
const accList = async () => ((await window.lmc.accountList()) || {}).accounts || [];
const accOf = async (n) => (await accList()).find(a => a.name === n);
const rows = () => qa('#accList .ver-row');
const rowOf = (name) => rows().find(r => txt(r.querySelector('.mod-title b')) === name) || null;
const rowBtnTexts = (name) => {
  const r = rowOf(name);
  return r ? qa('.v-act button', r).map(txt) : [];
};
const rowBtn = (name, label) => {
  const r = rowOf(name);
  return r ? qa('.v-act button', r).find(b => txt(b) === label) || null : null;
};
/* 画布绘制是异步的（图片 onload），轮询等中心像素出现 */
async function canvasFilled(sel, tries) {
  for (let i = 0; i < (tries || 30); i++) {
    const cv = q(sel);
    if (cv) {
      const d = cv.getContext('2d').getImageData(Math.floor(cv.width / 2), Math.floor(cv.height / 2), 1, 1).data;
      if (d[3] > 0) return true;
    }
    await sleep(50);
  }
  return false;
}
const boxBtn = (label) => qa('#modalBox button').find(b => txt(b) === label) || null;
/* 「当前」是卡片标题里的一枚 pill —— 不能拿整行文本去正则匹配（行上还有个「设为当前」按钮，
   文字里也含「当前」，那样断言永远为真） */
const hasCurPill = (name) => {
  const r = rowOf(name);
  return r ? qa('.mod-title .pill', r).some(p => txt(p) === '当前') : false;
};
const clickIt = (el, label) => { if (el) el.click(); else lines.push('FAIL 找不到要点的元素：' + label); };
const closeBox = async () => {
  clickIt(q('#accSetClose') || boxBtn('关闭'), '关闭按钮');
  await sleep(300);
};

async function run() {
  /* 启动遮罩 / 开机弹窗：夹具里 seenVersion 已写成当前版本，正常不弹；这里兜底关一次 */
  for (let i = 0; i < 40; i++) { const m = q('#bootMask'); if (!m || m.classList.contains('hide')) break; await sleep(150); }
  if (q('#modalMask') && q('#modalMask').style.display !== 'none') {
    const b = q('#btnClOk') || q('#modalBox .btn');
    if (b) b.click();
    await sleep(500);
  }

  /* ---- A1/A2：账户列表与行内按钮布局（「设置」在「删除」左边） ---- */
  gotoPage('account');
  await sleep(900);
  ok(rows().length === 2, 'A1 账户列表按夹具渲染出 2 个账户', 'rows=' + rows().length);
  const btnsA = rowBtnTexts(ACC_A);
  ok(btnsA.indexOf('设置') >= 0 && btnsA.indexOf('删除') >= 0,
    'A2 每个账户行都有「设置」与「删除」按钮', btnsA.join(' / '));
  ok(btnsA.indexOf('设置') >= 0 && btnsA.indexOf('设置') < btnsA.indexOf('删除'),
    'A2b 「设置」排在「删除」左边（按要求）', btnsA.join(' / '));
  ok(!btnsA.some(t => /更换皮肤|上传皮肤|移除皮肤|^模型/.test(t)),
    'A3 皮肤类按钮已从行上收进「设置」（行内不再摊开）', btnsA.join(' / '));
  ok(!!rowBtn(ACC_B, '设为当前'), 'A4 非当前账户行保留「设为当前」按钮');

  /* ---- A5：弹窗结构 ---- */
  clickIt(rowBtn(ACC_A, '设置'), ACC_A + ' 行的「设置」');
  await sleep(500);
  ok(q('#modalMask').style.display !== 'none', 'A5 点「设置」打开了弹窗');
  const head = txt(q('#modalBox h3'));
  ok(/账户设置/.test(head) && head.indexOf(ACC_A) >= 0, 'A6 弹窗标题写明「账户设置」与账户名', head);
  ok(!q('#modalBox #accSetSkin'), 'A7 弹窗里不再放皮肤预览（已挪到账户页，弹窗只管设置）');
  ok(!!q('#skinPreview') && q('#skinPreview').tagName === 'CANVAS', 'A7a 账户页有皮肤全身预览画布');
  ok(await canvasFilled('#skinPreview'), 'A7b 账户页预览画布真的画上了内容（不是空白）');
  ok(!!boxBtn('更换皮肤'), 'A8 已设皮肤的账户显示「更换皮肤」');
  ok(!!q('#accSetSkinDel') && !q('#accSetSkinDel').disabled, 'A8b 已设皮肤时「移除皮肤」可点');
  const modelBtns = qa('#modalBox [data-model]');
  ok(modelBtns.length === 2 && !!modelBtns.find(b => b.dataset.model === 'slim'),
    'A9 弹窗里有经典 / 苗条两个模型按钮', modelBtns.map(b => b.dataset.model).join(','));
  ok(q('#modalBox [data-model="classic"]').classList.contains('primary') &&
    !q('#modalBox [data-model="slim"]').classList.contains('primary'),
    'A9b 高亮的是账户当前模型（经典）');
  ok(!!q('#accSetName') && q('#accSetName').value === ACC_A, 'A10 玩家名输入框带出当前名字');
  ok(typeof window.lmc.accountRename === 'function', 'A10b preload 暴露了 accountRename 通道');

  /* ---- A11：模型切换真的落盘 ---- */
  clickIt(q('#modalBox [data-model="slim"]'), '苗条按钮');
  await sleep(700);
  const afterModel = await accOf(ACC_A);
  ok(!!afterModel && afterModel.model === 'slim', 'A11 点「苗条」后模型真的写进了配置', 'model=' + (afterModel || {}).model);
  ok(q('#modalBox [data-model="slim"]').classList.contains('primary'),
    'A11b 弹窗里高亮跟着切到苗条');
  ok(/苗条 \(Alex\)/.test(txt(rowOf(ACC_A))), 'A11c 账户卡片上的模型标签同步更新', txt(rowOf(ACC_A)).slice(0, 46));

  /* ---- A12/A13：改名（含皮肤文件跟着改、重名与非法名拦截） ---- */
  const skinBefore = (await accOf(ACC_A)).skin;
  q('#accSetName').value = 'QA_SkinX';
  clickIt(q('#accSetNameSave'), '保存玩家名');
  await sleep(800);
  const renamed = await accOf('QA_SkinX');
  ok(!!renamed, 'A12 改名后账户列表里出现新名字');
  ok(!(await accOf(ACC_A)), 'A12b 旧名字不再存在');
  ok(!!renamed && !!renamed.skin && renamed.skin !== skinBefore && /QA_SkinX/.test(renamed.skin),
    'A12c 皮肤文件跟着账户一起改名', skinBefore + ' → ' + ((renamed || {}).skin || ''));
  ok(/账户设置/.test(txt(q('#modalBox h3'))) && txt(q('#modalBox h3')).indexOf('QA_SkinX') >= 0,
    'A12d 弹窗标题跟着更新', txt(q('#modalBox h3')));
  ok(!!rowOf('QA_SkinX'), 'A12e 账户卡片按新名字渲染', rowBtnTexts('QA_SkinX').join(' / '));

  q('#accSetName').value = ACC_B;
  clickIt(q('#accSetNameSave'), '保存玩家名（重名）');
  await sleep(700);
  ok(!!(await accOf('QA_SkinX')) && !!txt(q('#modalBox h3')).match(/QA_SkinX/),
    'A13 改成已存在的玩家名会被拦下（账户没被改走）', txt(q('#modalBox h3')));

  q('#accSetName').value = 'a';
  clickIt(q('#accSetNameSave'), '保存玩家名（太短）');
  await sleep(700);
  ok(!!(await accOf('QA_SkinX')), 'A13b 非法玩家名（太短）同样拦下', txt(q('#modalBox h3')));

  /* ---- A14：设为当前账户（拿「非当前」的那个账户测：QA_SkinX 一直是当前账户，
       改名时当前账户会跟着新名字走，所以它那一行点不出「设为当前账户」） ---- */
  await closeBox();
  clickIt(rowBtn(ACC_B, '设置'), ACC_B + ' 行的「设置」');
  await sleep(600);
  ok(!!q('#accSetUse'), 'A14 非当前账户的弹窗里有「设为当前账户」');
  clickIt(q('#accSetUse'), '设为当前账户');
  await sleep(900);
  const r = await window.lmc.accountList();
  ok(r.active === ACC_B, 'A14b 点「设为当前账户」后当前账户真的切过去了', 'active=' + r.active);
  ok(hasCurPill(ACC_B), 'A14c 新当前账户的卡片出现「当前」标签', txt(rowOf(ACC_B)).slice(0, 46));
  ok(!hasCurPill('QA_SkinX'), 'A14c2 老当前账户的「当前」标签消失', txt(rowOf('QA_SkinX')).slice(0, 46));
  ok(!q('#accSetUse'), 'A14d 已成为当前账户后，弹窗里不再显示「设为当前账户」');

  /* ---- A15：移除皮肤（确认框走桩，验证整条链路）---- */
  await closeBox();
  clickIt(rowBtn('QA_SkinX', '设置'), 'QA_SkinX 行的「设置」');
  await sleep(600);
  const realConfirm = askConfirm;
  askConfirm = async () => true;
  clickIt(q('#accSetSkinDel'), '移除皮肤');
  await sleep(900);
  askConfirm = realConfirm;
  const afterDel = await accOf('QA_SkinX');
  ok(!!afterDel && !afterDel.skinUrl, 'A15 移除皮肤后该账户回到默认皮肤', 'skinUrl=' + ((afterDel || {}).skinUrl || 'null'));
  ok(!!boxBtn('上传皮肤'), 'A15b 弹窗按钮变成「上传皮肤」');
  ok(!!q('#accSetSkinDel') && q('#accSetSkinDel').disabled, 'A15c 无皮肤时「移除皮肤」置灰');

  /* ---- A16：在线账户只读分支 ---- */
  renderAccounts([{ name: 'QA-Ms', type: 'ms', ownership: 'owned', gamertag: 'QATag', skinUrl: null, model: 'classic' }], 'QA-Ms');
  await sleep(300);
  clickIt(rowBtn('QA-Ms', '设置'), 'QA-Ms 行的「设置」');
  await sleep(500);
  ok(txt(q('#modalBox h3')).indexOf('QA-Ms') >= 0, 'A16 在线账户也能打开账户设置');
  ok(!q('#accSetSkinPick') && !q('#accSetSkinDel'), 'A16b 在线账户不提供上传 / 移除皮肤（皮肤由服务器提供）');
  ok(qa('#modalBox [data-model]').length === 0, 'A16c 在线账户不提供模型切换');
  const nameInput = q('#accSetName') || q('#modalBox input');
  ok(!!nameInput && nameInput.disabled, 'A16d 在线账户的玩家名只读');
  ok(/服务器|微软|认证/.test(txt(q('#modalBox'))), 'A16e 界面说明了皮肤 / 玩家名由谁提供');

  /* ---- A17：关闭 ---- */
  await closeBox();
  ok(q('#modalMask').style.display === 'none', 'A17 点「关闭」弹窗已收起');

  /* ---- A18：失败结果不许清空列表（11-03「改中文名后账户全消失」的根因）----
     account:add 被规则拒绝时返回里没有 accounts，旧的 handler 无条件重画 → 列表被当成空。 */
  await loadAccounts();
  await sleep(200);
  const rowsBefore = rows().length;
  ok(rowsBefore > 0, 'A18 前置：账户列表本来有内容', 'rows=' + rowsBefore);
  renderAccounts(undefined, undefined);
  await sleep(100);
  ok(rows().length === rowsBefore, 'A18b renderAccounts(undefined) 不清空已有列表', 'rows=' + rows().length);
  /* 真实走一遍「输入中文名 → 添加」：被拒绝，但列表必须原样保留 */
  const nameBox = q('#accName');
  if (nameBox) {
    nameBox.value = '中文玩家';
    q('#btnAccAdd').click();
    await sleep(600);
    ok(rows().length === rowsBefore, 'A18c 中文名被拒后账户列表仍在（不再「全部消失」）', 'rows=' + rows().length);
    nameBox.value = '';
  }
  /* 设置页的中文玩家名：主进程拒收并回标记，配置里保留原值 */
  const saved = await window.lmc.saveConfig({ username: '中文玩家' });
  ok(!!saved && saved.username !== '中文玩家' && /^[A-Za-z0-9_]{2,16}$/.test(String(saved.username || '')),
    'A18d 设置页存中文玩家名被拒，配置里仍是合法的 ASCII 玩家名', 'now=' + (saved && saved.username));
  ok(!!saved && saved.usernameRejected === true, 'A18e 拒绝时回 usernameRejected，界面能提示而不是静默吞掉');
}

try {
  await run();
} catch (e) {
  lines.push('FAIL 脚本异常: ' + ((e && e.message) || e));
}
lines.push('DBG ' + JSON.stringify({ rows: rows().length }));
const pass = lines.filter(l => l.startsWith('PASS')).length;
const fail = lines.filter(l => l.startsWith('FAIL')).length;
return { ok: fail === 0, summary: pass + '/' + (pass + fail) + ' PASS', lines };
