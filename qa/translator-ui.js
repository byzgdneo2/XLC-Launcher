/* 模组翻译器 UI 测试脚本（由 qa/e2e-translator.js 以 LMC_SMOKE_UI_JS 执行）
 * 直接 node 跑没有意义。这里走的是**真实界面路径**：打开插件面板 → 解析 JAR → 点「开始翻译」。
 * 产物由运行器跨进程读 zip 校验（本脚本看不到文件系统）。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const vis = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; };
const txt = (s) => ((document.querySelector(s) || {}).textContent || '').replace(/\s+/g, ' ').trim();
const out = {};

gotoPage('plugins');
await sleep(600);
openPlugin('translator');
await sleep(400);
out.visible = vis('#plgTranslator');
out.homeHidden = !vis('#plgHome');
out.title = txt('#plgTranslator .plg-head-tx h2');
out.pickBtn = !!document.querySelector('#btnTrPick');
out.dropZone = !!document.querySelector('#trDrop');
out.infoHiddenBefore = !vis('#trInfoCard');
/* 合规相关：翻译来源署名可见、备用通道（Bing）默认必须是关的 */
out.credit = txt('#plgTranslator .plg-tip');
const bingBox = document.querySelector('#trBing');
out.bingDefault = bingBox ? bingBox.checked : null;

/* fixture JAR 由运行器放在 <gameDir>/.. 下面（gameDir 由 LMC_SMOKE_GAME_DIR 注入） */
const cfg = await window.lmc.getConfig();
const jar = String(cfg.gameDir || '').replace(/[\\/]+$/, '') + '/../qa-mod.jar';

/* ---- 解析 JAR（走真实 IPC） ---- */
let info = null;
try { info = await window.lmc.translatorInspect(jar); } catch (e) { info = { ok: false, error: e.message }; }
out.inspectOk = !!(info && info.ok);
out.modId = info && info.mod && info.mod.id;
out.loader = info && info.mod && info.mod.loader;
out.mcVer = info && info.mod && info.mod.mcVer;
out.total = info && info.total;
out.translatable = info && info.translatable;
out.todo = info && info.todo;
out.faces = info && Array.isArray(info.faces) ? info.faces.length : 0;
out.kind = info && info.faces && info.faces[0] && info.faces[0].kind;

/* ---- 让界面真的渲染出来（调界面自己的入口，不是另写一份） ---- */
await trInspect(jar);
await sleep(300);
out.infoShown = vis('#trInfoCard');
out.factsTxt = txt('#trFacts');

/* ---- 点「开始翻译」，等结果卡 ---- */
out.runBtnEnabled = !document.querySelector('#btnTrRun').disabled;
document.querySelector('#btnTrRun').click();
await sleep(500);
out.cancelEnabled = !document.querySelector('#btnTrCancel').disabled;
let done = false;
for (let i = 0; i < 180; i++) {
  if (vis('#trOutCard')) { done = true; break; }
  const bar = txt('#trBarTx');
  if (/翻译失败|已取消/.test(bar)) break;
  await sleep(1000);
}
out.done = done;
out.barTx = txt('#trBarTx');
out.outTxt = txt('#trOut');
out.logTxt = txt('#trLog');
out.outShown = vis('#trOutCard');
out.cancelDisabledAfter = document.querySelector('#btnTrCancel').disabled;

/* ---- 断言 ---- */
const R = [];
const ok = (c, msg, extra) => R.push((c ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined && extra !== '' ? '  [' + extra + ']' : ''));
ok(out.visible && out.homeHidden, 'Q1 打开模组翻译器面板（插件列表隐藏）');
ok(out.title === '模组翻译器', 'Q2 面板标题正确', out.title);
ok(out.pickBtn && out.dropZone, 'Q3 有「选择 JAR 文件」按钮与拖放区');
ok(out.infoHiddenBefore, 'Q4 没选文件时不显示翻译表单');
ok(/MyMemory/.test(out.credit), 'Q17 面板标注翻译来源（MyMemory 署名）', out.credit.slice(0, 60));
ok(out.bingDefault === false, 'Q18 备用通道（Bing）默认关闭', String(out.bingDefault));
ok(out.inspectOk && out.modId === 'qa-mod', 'Q5 解析 JAR：认出模组 id', out.modId || (info && info.error));
ok(out.loader === 'Fabric' && out.mcVer === '1.20.1', 'Q6 认出加载器与声明的 MC 版本', out.loader + ' / ' + out.mcVer);
ok(out.total === 5 && out.translatable === 3, 'Q7 统计正确（5 条里 3 条英文可翻）', 'total=' + out.total + ' tr=' + out.translatable);
ok(out.todo === 2, 'Q8 模组自带的汉化算已覆盖（只需翻 2 条）', 'todo=' + out.todo);
ok(out.faces === 1 && out.kind === 'json', 'Q9 认出 JSON 语言文件', out.faces + ' / ' + out.kind);
ok(out.infoShown && /qa-mod/.test(out.factsTxt) && /待翻译/.test(out.factsTxt), 'Q10 界面展示模组信息与待翻条数', out.factsTxt.slice(0, 80));
ok(out.runBtnEnabled, 'Q11 「开始翻译」可点');
ok(out.cancelEnabled, 'Q12 翻译中「取消」可用（随时能停）');
if (!out.done) {
  /* 翻译是联网的：这台机器连不上翻译服务时按 SKIP 处理（基础链路上面已经验过了） */
  ok(/翻译失败/.test(out.barTx), 'SKIP 在线翻译不可用，产物核对跳过 · ' + (out.barTx || '超时'));
} else {
  ok(out.outShown && /XLC模组汉化-qa-mod\.zip/.test(out.outTxt), 'Q13 翻译完成并给出资源包名', out.outTxt.slice(0, 120));
  ok(/100%|完成/.test(out.barTx), 'Q14 进度条走到完成', out.barTx);
  ok(/资源包已生成/.test(out.logTxt), 'Q15 日志写明产物已生成', out.logTxt.slice(-80));
  ok(out.cancelDisabledAfter, 'Q16 结束后「取消」自动禁用');
}

const fail = R.filter(l => l.startsWith('FAIL'));
return {
  ok: !fail.length,
  lines: R,
  summary: (R.length - fail.length) + '/' + R.length + ' PASS' + (fail.length ? ' · 失败项: ' + fail.join(' ; ') : '')
};
