/* 存档备份 / 模组清单对齐 UI 测试（由 qa/e2e-bkalign.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-bkalign.js
 *
 * 覆盖用户要求：
 *   ①「打开插件后，在存档管理页面的『打开目录』旁边加一个『备份存档』」
 *      —— 按钮真的插在宿主页的按钮行里、位置在打开目录之后 / 删除之前，且能真备出一份 zip；
 *   ②「插件的设置里加一个自动备份存档」—— 开关 / 时机 / 保留份数能存进配置；
 *   ③「模组清单对齐…修改的是联机的页面」—— 联机页真的多出一张卡，能生成清单、能比对出差异；
 *   ④ 插件停用后两个页面上的注入物都不再出现（钩子按插件开关跳过的约定）。
 *
 * 断言里查的是「真实落盘结果」（savesBackups 返回的是磁盘上真有的文件、清单来自真 mods 目录），
 * 不是只看界面上的文字；只有钩子这类纯 UI 的东西才查 DOM。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const q = (s) => document.querySelector(s);
const qa = (s, root) => Array.prototype.slice.call((root || document).querySelectorAll(s));
const txt = (el) => String((el && el.textContent) || '').replace(/\s+/g, ' ').trim();
async function until(fn, tries, gap) {
  for (let i = 0; i < (tries || 40); i++) {
    let v = null;
    try { v = fn(); } catch (_) {}
    if (v) return v;
    await sleep(gap || 250);
  }
  return null;
}
async function untilAsync(fn, tries, gap) {
  for (let i = 0; i < (tries || 40); i++) {
    let v = null;
    try { v = await fn(); } catch (_) {}
    if (v) return v;
    await sleep(gap || 250);
  }
  return null;
}

const W = '备份测试世界';
const bkList = () => window.lmc.savesBackups();
const bkCount = async () => { const r = await bkList(); return (r && r.items) ? r.items.length : -1; };
const hubOf = (n) => (SAVE_HUB.list || []).find(s => (s.levelName || s.name) === n) || null;
const bkRows = () => qa('#bkList .bk-row');

async function run() {
  /* 启动遮罩 / 开机公告：夹具的 seenVersion 写成当前版本，正常不弹，这里兜底 */
  for (let i = 0; i < 60; i++) { const m = q('#bootMask'); if (!m || m.classList.contains('hide')) break; await sleep(150); }
  if (q('#modalMask') && q('#modalMask').style.display !== 'none') {
    const b = q('#btnClOk') || q('#modalBox .btn');
    if (b) b.click();
    await sleep(400);
  }

  /* ---------------- 存档备份 ---------------- */
  ok(typeof window.lmc.savesBackup === 'function' && typeof window.lmc.savesRestore === 'function',
    'B0 preload 暴露 savesBackup / savesRestore / savesBackups',
    ['savesBackup', 'savesRestore', 'savesBackups', 'savesBackupAll', 'savesBackupReveal', 'savesBackupDelete']
      .filter(k => typeof window.lmc[k] === 'function').length + '/6');

  gotoPage('saves');
  const card = await until(() => qa('#savesList .save-card')[0], 80, 250);
  ok(!!card, 'B1 存档列表渲染出夹具存档');
  if (!card) return;

  const w = hubOf(W);
  ok(!!w, 'B1b 取到存档对象（SAVE_HUB）');

  ok(!q('#savesDetail #sdBackup'), 'B2 打开详情之前不存在「备份存档」按钮（不是常驻 DOM）');

  await showSaveDetail(w);
  const btn = await until(() => q('#savesDetail #sdBackup'), 40, 200);
  ok(!!btn, 'B2b 打开存档详情后「备份存档」按钮出现（插件钩子插进来了）');
  ok(!!btn && /备份存档/.test(txt(btn)), 'B2c 按钮文案是「备份存档」', btn ? txt(btn) : '');
  /* 位置：用户明确要求「打开目录」旁边 —— 也就是在 打开目录 之后、删除之前 */
  const row = q('#savesDetail .sc-btns');
  const order = row ? qa('.btn', row).map(b => b.id) : [];
  const iFolder = order.indexOf('sdFolder'), iBackup = order.indexOf('sdBackup'), iDel = order.indexOf('sdDel');
  ok(iBackup === iFolder + 1 && iBackup < iDel, 'B2d 按钮排在「打开目录」右边、「删除存档」左边', order.join(' → '));

  if (btn) btn.click();
  const n1 = await untilAsync(async () => { const n = await bkCount(); return n >= 1 ? n : 0; }, 60, 300);
  ok(n1 === 1, 'B3 点「备份存档」真的落了一份 zip', 'items=' + n1);
  const r1 = await bkList();
  const it1 = (r1.items || [])[0] || {};
  ok(it1.save === W, 'B3b 备份 sidecar 里记着存档名', it1.save);
  ok(it1.files >= 2 && it1.bytes > 0, 'B3c 备份里有真文件（level.dat / region）', it1.files + ' 个 / ' + it1.bytes + 'B');
  ok(/存档备份/.test(r1.root || ''), 'B3d 默认备到数据目录下的「存档备份」', r1.root);

  /* ---- 插件面板：设置项与列表 ---- */
  gotoPage('plugins');
  openPlugin('savebackup');
  ok(q('#plgBackup') && q('#plgBackup').style.display !== 'none', 'B4 插件面板 #plgBackup 被切出来');
  const rows1 = await until(() => (bkRows().length >= 1 ? bkRows() : null), 40, 250);
  ok(!!rows1, 'B4b 面板里的备份列表列出了刚备的那一份', 'rows=' + (rows1 ? rows1.length : 0));
  ok(!!q('#bkAuto') && !!q('#bkOnLaunch') && !!q('#bkOnExit') && !!q('#bkKeep'),
    'B4c 设置区有「自动备份 + 启动前 + 退出后 + 保留份数」四个控件');
  ok(!!q('#bkDir') && /存档备份/.test(q('#bkDir').value || ''), 'B4d 备份目录展示的就是真实落盘目录', q('#bkDir') && q('#bkDir').value);

  /* ---- 存配置：auto + keep=1 ---- */
  q('#bkAuto').checked = true;
  q('#bkAuto').dispatchEvent(new Event('change'));
  ok(q('#bkOnLaunch').disabled === false && q('#bkOnExit').disabled === false, 'B5 勾上自动备份后两个时机才可用');
  q('#bkKeep').value = '1';
  q('#bkSave').click();
  const cfgOk = await untilAsync(async () => {
    const c = await window.lmc.getConfig();
    return (c && c.backup && c.backup.auto === true && c.backup.keep === 1) ? c.backup : 0;
  }, 40, 200);
  ok(!!cfgOk, 'B5b 设置真的写进了配置（auto=true / keep=1）', cfgOk ? JSON.stringify(cfgOk) : '');

  /* ---- 再来一份 → 保留 1 份的规则真的会删旧的 ---- */
  gotoPage('saves');
  await showSaveDetail(w);
  await sleep(300);
  q('#savesDetail #sdBackup').click();
  const pruned = await untilAsync(async () => { const n = await bkCount(); return n === 1 ? n : 0; }, 60, 300);
  ok(pruned === 1, 'B6 keep=1 时再备一次只留最新一份（旧的自动清掉）', 'items=' + pruned);

  /* ---- 恢复：先兜底再解压 ----
     先把保留份数改回 10（直接用通道写，保留份数的界面保存路径已由 B5b 覆盖）：
     keep=1 时兜底那份会把旧的挤掉，就看不出「多出来一份」了 */
  gotoPage('plugins');
  openPlugin('savebackup');
  await sleep(600);                       /* 等 initBackupPane 把控件值刷完，别跟它抢着改 #bkKeep */
  const keepReset = await window.lmc.saveConfig({ backup: { auto: false, onLaunch: true, onExit: true, dir: '', keep: 10 } });
  ok(!!keepReset && keepReset.backup && keepReset.backup.keep === 10, 'B7 保留份数改回 10（接下去要看到「多一份」）',
    keepReset && keepReset.backup ? String(keepReset.backup.keep) : '');
  if (keepReset) { S.config = keepReset; BK_CFG = keepReset.backup; }
  await bkRefreshList();
  const beforeRestore = await bkCount();
  const rb = q('#bkList [data-bk-restore]');
  ok(!!rb, 'B7a 备份行上有「恢复」按钮');
  if (rb) rb.click();
  const afterRestore = await untilAsync(async () => { const n = await bkCount(); return n > beforeRestore ? n : 0; }, 80, 300);
  ok(afterRestore > beforeRestore, 'B7b 恢复前先自动兜底一份（列表多一条）', beforeRestore + ' → ' + afterRestore);
  const r2 = await bkList();
  ok((r2.items || []).some(x => x.tag === 'before-restore'), 'B7c 兜底那份带「恢复前兜底」标签',
    (r2.items || []).map(x => x.tag).join(','));
  const stillThere = await window.lmc.savesList();
  ok(!!(stillThere && (stillThere.saves || []).some(s => (s.levelName || s.name) === W)),
    'B7d 恢复之后存档还在（没有把世界弄丢）');

  /* ---- 删除：走系统回收站 ---- */
  const before = await bkCount();
  const db = q('#bkList [data-bk-del]');
  ok(!!db, 'B8 备份行上有「删除」按钮');
  if (db) db.click();
  /* 期望值可能是 0（只有一份时删完就空了），不能拿 0 当「没等到」用 */
  const delPoll = await untilAsync(async () => { const n = await bkCount(); return n === before - 1 ? { n } : 0; }, 60, 300);
  ok(!!delPoll && delPoll.n === before - 1, 'B8b 删除后列表少一份', before + ' → ' + (delPoll ? delPoll.n : '超时'));

  /* ---- 立即备份全部存档（一次把所有世界都备一遍） ---- */
  const beforeAll = await bkCount();
  q('#bkAll').click();
  const afterAll = await untilAsync(async () => { const n = await bkCount(); return n > beforeAll ? { n } : 0; }, 80, 300);
  ok(!!afterAll && afterAll.n > beforeAll, 'B8c 「立即备份全部存档」把存档都备了一遍',
    beforeAll + ' → ' + (afterAll ? afterAll.n : '超时'));

  /* ---------------- 模组清单对齐 ---------------- */
  gotoPage('mp');
  const host = await until(() => q('#mpPluginHost .mp-plg-card'), 60, 250);
  ok(!!host, 'M1 联机页被插件插进了一张卡片（#mpPluginHost 有内容）');
  ok(!!q('#maMineBtn') && !!q('#maPaste') && !!q('#maDiffBtn'), 'M1b 卡片里有「生成清单 / 粘贴框 / 比对」三件套');
  ok(q('#maCopyBtn').disabled === true, 'M1c 还没生成清单时「复制」是禁用的');

  q('#maMineBtn').click();
  const note = await until(() => {
    const n = q('#maMineNote');
    return (n && n.style.display !== 'none' && /个模组/.test(txt(n))) ? txt(n) : null;
  }, 60, 250);
  ok(!!note, 'M2 生成清单后给出「N 个模组」的说明', (note || '').slice(0, 50));
  ok(!!note && /3/.test(note), 'M2b 清单里正好 3 个模组（readme.txt 不算）', note || '');
  ok(q('#maCopyBtn').disabled === false && q('#maSendBtn').disabled === false, 'M2c 生成后「复制 / 发给好友」解禁');
  const mine = MA_STATE.mine;
  ok(/^XLC-MODS\/1/.test(mine || ''), 'M2d 清单首行是格式标记 XLC-MODS/1', (mine || '').split('\n')[0]);
  ok((mine || '').split('\n').length === 4, 'M2e 清单共 4 行（1 行头 + 3 个模组）');

  /* ---- 自己跟自己比：应当完全一致 ---- */
  q('#maPaste').value = mine;
  q('#maDiffBtn').click();
  const same = await until(() => (MA_STATE.result && MA_STATE.result.ok) ? MA_STATE.result : null, 40, 200);
  ok(!!same && same.same === 3 && same.missing.length === 0 && same.extra.length === 0,
    'M3 拿自己的清单比对 → 完全一致', same ? 'same=' + same.same + ' missing=' + same.missing.length + ' extra=' + same.extra.length : '');
  ok(/完全一致/.test(txt(q('#maResult'))), 'M3b 结果区文案是「完全一致」', txt(q('#maResult')).slice(0, 40));

  /* ---- 造一份「对方」的清单：少一个（sodium）、iris 版本不同（名字也不同）----
     missing = 对方有我没有 → iris 1.7.5；extra = 我有对方没有 → iris 1.8.0 + sodium */
  const theirs = mine.split('\n').filter(l => !/sodium-fabric/.test(l))
    .map(l => l.replace(/iris-fabric-1\.8\.0\.jar/, 'iris-fabric-1.7.5.jar')).join('\n');
  q('#maPaste').value = theirs;
  q('#maDiffBtn').click();
  const diff = await until(() => (MA_STATE.result && MA_STATE.result.ok && MA_STATE.result.missing.length) ? MA_STATE.result : null, 40, 200);
  ok(!!diff, 'M4 比对出差异');
  ok(!!diff && diff.missing.length === 1 && /iris-fabric-1\.7\.5\.jar/.test(diff.missing[0].name),
    'M4b 「对方有、你没有」列出对方的 iris 1.7.5', diff ? diff.missing.map(x => x.name).join(',') : '');
  ok(!!diff && diff.extra.length === 2 && diff.extra.some(x => /sodium-fabric/.test(x.name)) &&
    diff.extra.some(x => /iris-fabric-1\.8\.0\.jar/.test(x.name)),
    'M4c 「你有、对方没有」列出本机的 sodium 与 iris 1.8.0', diff ? diff.extra.map(x => x.name).join(',') : '');
  ok(!!q('#maCopyMissing'), 'M4d 有差异时给出「复制缺失清单」按钮');

  /* ---- 同名但内容不同（只有哈希变了）→ 归到「版本不同」而不是删/加 ---- */
  const renamed = mine.split('\n').map(l => {
    if (!/sodium-fabric/.test(l)) return l;
    const p = l.split(' ');
    p[0] = p[0].replace(/^./, p[0][0] === 'a' ? 'b' : 'a');   /* 只改哈希首字符，文件名与体积不动 */
    return p.join(' ');
  }).join('\n');
  q('#maPaste').value = renamed;
  q('#maDiffBtn').click();
  const diff2 = await until(() => (MA_STATE.result && MA_STATE.result.ok && MA_STATE.result.differ.length) ? MA_STATE.result : null, 40, 200);
  ok(!!diff2 && diff2.differ.length === 1 && /sodium-fabric/.test(diff2.differ[0].name),
    'M4e 同名但哈希不同 → 归到「版本 / 来源不一样」', diff2 ? diff2.differ.map(x => x.name).join(',') : '');
  ok(!!diff2 && diff2.missing.length === 0 && diff2.extra.length === 0,
    'M4f 只改了哈希时，sodium 不会被错算成「少一个 + 多一个」',
    diff2 ? 'missing=' + diff2.missing.length + ' extra=' + diff2.extra.length : '');

  /* ---- 停用插件：两处注入物都要消失 ---- */
  const off1 = await window.lmc.pluginToggle({ id: 'modalign', enabled: false });
  if (off1 && off1.plugins) PLG.on = off1.plugins;
  gotoPage('mp');
  await sleep(400);
  ok(!q('#mpPluginHost .mp-plg-card') && !q('#mpPluginHost').innerHTML.trim(),
    'M5 停用模组清单对齐后，联机页那张卡不再出现');

  const off2 = await window.lmc.pluginToggle({ id: 'savebackup', enabled: false });
  if (off2 && off2.plugins) PLG.on = off2.plugins;
  gotoPage('saves');
  await showSaveDetail(w);
  await sleep(200);
  ok(!q('#savesDetail #sdBackup'), 'B9 停用存档备份后，存档详情里不再插「备份存档」按钮');

  /* ---- 再启用：钩子恢复（证明是按开关跳过，不是被永久摘掉） ---- */
  const on1 = await window.lmc.pluginToggle({ id: 'savebackup', enabled: true });
  if (on1 && on1.plugins) PLG.on = on1.plugins;
  await showSaveDetail(w);
  ok(!!(await until(() => q('#savesDetail #sdBackup'), 30, 150)), 'B9b 重新启用后按钮又回来了');
  const on2 = await window.lmc.pluginToggle({ id: 'modalign', enabled: true });
  if (on2 && on2.plugins) PLG.on = on2.plugins;
  gotoPage('mp');
  ok(!!(await until(() => q('#mpPluginHost .mp-plg-card'), 60, 250)), 'M5b 重新启用后卡片又回来了');

  /* 收尾：把 keep 还原成默认 10，别让这条测试污染后续手动验收 */
  await window.lmc.saveConfig({ backup: { auto: false, onLaunch: true, onExit: true, dir: '', keep: 10 } });
}

try {
  await run();
} catch (e) {
  lines.push('FAIL 脚本异常: ' + ((e && e.message) || e));
}
lines.push('DBG ' + JSON.stringify({
  backups: (await bkList().catch(() => ({}))).items ? (await bkList()).items.length : -1,
  hookBtn: !!q('#savesDetail #sdBackup'),
  card: !!q('#mpPluginHost .mp-plg-card')
}));
const pass = lines.filter(l => l.startsWith('PASS')).length;
const fail = lines.filter(l => l.startsWith('FAIL')).length;
return { ok: fail === 0, summary: pass + '/' + (pass + fail) + ' PASS', lines };
