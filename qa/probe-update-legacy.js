#!/usr/bin/env node
/* 探针：这次部署，谁收得到更新？—— 专门回答「1.0 正式版用户收不收得到」
 *
 * 为什么要它：
 *   1.0 的版本比较把带 alpha/beta/rc/pre/snapshot 关键字的版本一律当 **0 系列**
 *   （见下面 LEGACY 段原文：series = 正式版取首段数字，其余一律 0）。
 *   于是「1.1-snapshotN」在 1.0 眼里比「1.0」还 **旧**，界面会显示
 *     「已是最新版本 · 1.0」+「当前版本比更新源上的版本还要新（本地开发版？）」
 *   —— 装了 1.0 的人**永远收不到任何快照版更新**（写正式版形态的号才收得到）。
 *   这份逻辑已经在用户手里那份 exe 里了，改本仓库源码救不了它；唯一能影响它的，
 *   是下载页里「产物名/版本串」这一份**数据**。所以每次部署完下载页都该跑一下。
 *
 * LEGACY 段是**原样抄自 1.0 安装包**（勿改）：
 *   D:/lmc-build/dist-prev-20261005-105722/win-unpacked/resources/app.asar
 * 新版那侧不照抄：直接从 main.js 里切出「版本号比较 + 页面解析」那一段 eval 进来，
 * 源码改了它跟着变，不会漂。
 *
 * 用法（不参与回归，手动跑）：
 *   node qa/probe-update-legacy.js                  # 抓线上的下载页
 *   node qa/probe-update-legacy.js ./index5.html    # 用本地文件（部署前自检）
 *   node qa/probe-update-legacy.js --ver 1.1        # 顺带回答「若新版命名成 1.1，谁收得到」
 */
const fs = require('fs');
const path = require('path');

const UPDATE_URL = 'https://neo2-pan.app.workbuddy.host/index5.html';
const LOCAL_FALLBACK = 'D:/桌面/workspace/index5.html';
/* 手上有哪些版本的人（1.0=已发布正式版；两个快照=当前开发号） */
const INSTALLED = ['1.0', '1.1-snapshot1', '1.1-snapshot2', '1.1-pre1'];

/* ---------------- LEGACY：1.0 正式版里的原文（照抄，勿改） ---------------- */
const L_VER_STAGE_RANK = { alpha: 1, snapshot: 1, beta: 2, pre: 3, preview: 3, rc: 4, release: 5, stable: 5 };
function lNormVer(v) { return String(v == null ? '' : v).trim().toLowerCase().replace(/[\s_]+/g, ''); }
function lVerParts(v) {
  const s = lNormVer(v);
  const sm = s.match(/(alpha|beta|rc|preview|snapshot|pre|release|stable)/);
  const stage = sm ? sm[1] : 'release';
  const nums = (s.replace(/^v/, '').match(/\d+/g) || []).map(n => parseInt(n, 10));
  const series = (stage === 'release' || stage === 'stable') ? (nums[0] || 0) : 0;
  return { stage, rank: L_VER_STAGE_RANK[stage] || 0, series, nums };
}
function lCompareVer(a, b) {
  const x = lVerParts(a), y = lVerParts(b);
  if (x.series !== y.series) return x.series > y.series ? 1 : -1;
  if (x.rank !== y.rank) return x.rank > y.rank ? 1 : -1;
  const n = Math.max(x.nums.length, y.nums.length);
  for (let i = 0; i < n; i++) {
    const p = x.nums[i] || 0, q = y.nums[i] || 0;
    if (p !== q) return p > q ? 1 : -1;
  }
  return 0;
}
/* 1.0 取版本号的方式（原文 `raw.match(...)` 没带 /g —— **只认页面里第一处**） */
function lParseVersion(raw) {
  const fm = raw.match(/XLC-Launcher-([A-Za-z0-9][A-Za-z0-9._-]*)-\s*(?:Setup|setup|portable|Portable)\s*\.exe/);
  if (fm) return fm[1];
  const bm = raw.match(/启动器[\s\S]{0,120}?<b>\s*([A-Za-z]+\s*\d[\d.]*)\s*<\/b>/i) ||
    raw.match(/XLC-Launcher\s+([A-Za-z]+\s*\d[\d.]*)/i);
  return bm ? bm[1].replace(/\s+/g, '') : '';
}
/* ---------------- /LEGACY ---------------- */

/* 当前算法：从 main.js 切出「版本号比较 + 更新页解析」整段（自包含，不跑主进程） */
function loadCurrent() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const a = src.indexOf('const VER_STAGE_RANK');
  const b = src.indexOf('/* 更新源上的「版本档案」');
  if (a < 0 || b <= a) return null;
  return eval(src.slice(a, b) + '\n;({ verParts, compareVer, parseUpdatePage, isPreVer });');
}

function argOf(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : '';
}
function positional() {
  for (const a of process.argv.slice(2)) {
    if (a.startsWith('--')) { if (a === '--ver') continue; continue; }
    if (a === argOf('--ver')) continue;
    return a;
  }
  return '';
}

(async () => {
  const CUR = loadCurrent();
  if (!CUR) { console.error('[probe] 没在 main.js 里找到版本比较段（锚点变了？）—— 请更新本探针'); process.exit(2); }

  const arg = positional();
  let raw = '', from = '';
  if (arg) {
    if (/^https?:\/\//i.test(arg)) {
      raw = await (await fetch(arg)).text(); from = arg;
    } else {
      raw = fs.readFileSync(arg, 'utf8'); from = path.resolve(arg) + '（本地文件）';
    }
  } else {
    try {
      const r = await fetch(UPDATE_URL, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      raw = await r.text(); from = UPDATE_URL;
    } catch (e) {
      console.warn('[probe] 线上抓取失败（' + e.message + '），改用本地那份：' + LOCAL_FALLBACK);
      raw = fs.readFileSync(LOCAL_FALLBACK, 'utf8');
      from = LOCAL_FALLBACK + '（本地文件 · 线上没抓到）';
    }
  }

  /* 页面上所有的产物名（按出现顺序） */
  const names = [], re = /XLC-Launcher-([A-Za-z0-9][A-Za-z0-9._-]*?)-\s*(?:Setup|setup|portable|Portable)\s*\.exe/g;
  let m;
  while ((m = re.exec(raw))) if (!names.includes(m[1])) names.push(m[1]);

  const lVer = lParseVersion(raw);                        /* 1.0 客户端看到的新版本 */
  const cVer = CUR.parseUpdatePage(raw, from).version;    /* 新客户端看到的新版本 */

  const line = '-'.repeat(74);
  console.log('\n== 下载页对老客户端（1.0）的友好度 ==');
  console.log('页面：' + from);
  console.log('页面里的产物名（按出现顺序）：' + (names.join(' > ') || '（一个都没有）'));
  console.log('  1.0 客户端只认**第一处** → ' + (names[0] || '（无）'));
  console.log('  新客户端扫全页取最高   → ' + (cVer || '（无）'));
  console.log(line);

  const hypo = argOf('--ver');
  const rows = INSTALLED.slice();
  if (hypo && !rows.includes(hypo)) rows.push(hypo);
  /* --ver 模式：两列都按「页面上那个新版叫 hypo」来算（纯假设，页面本身没变） */
  const remoteL = hypo || lVer;
  const remoteC = hypo || cVer;

  console.log((hypo ? '假设' : '页面上') + '更新源上的新版叫：' + (remoteL || '（解析不出）') + (hypo ? '   [--ver 假设]' : ''));
  if (hypo) console.log('（假设的前提：这个号也排在页面第一个出现的位置 —— 老客户端只看第一处）');
  console.log(line);
  console.log('手上版本'.padEnd(18) + '1.0 客户端（已发布、改不了）'.padEnd(34) + '新客户端');
  const bad = [];
  for (const local of rows) {
    const lc = lCompareVer(remoteL, local), cc = CUR.compareVer(remoteC, local);
    const fmt = (c) => c > 0 ? '✅ 收到更新' : (c < 0 ? '✗ 收不到（判「本地更新」）' : '= 已是最新');
    const isL0 = local === '1.0';
    console.log(local.padEnd(18) + fmt(lc).padEnd(34) + fmt(cc));
    if (isL0 && lc <= 0) bad.push(local);
  }
  console.log(line);

  /* 部署纪律：老客户端只认第一处，所以新版必须排在页面第一个出现的位置（只在看真实页面时检查） */
  if (!hypo && names.length && cVer && lVer !== cVer) {
    console.log('⚠ 第一个产物名（' + lVer + '）不是页面里最高的版本（' + cVer + '）。');
    console.log('  新代码不受影响；但 1.0 客户端会把第一个当最新版 —— 部署时新版必须排在最前。');
  }
  if (bad.length) {
    const isPre = L_VER_STAGE_RANK[lVerParts(remoteL).stage] < 5;
    console.log('⚠ 1.0 用户收不到：' + bad.join('、'));
    if (isPre) {
      console.log('  原因：版本串「' + remoteL + '」带预发布关键字，1.0 把这类号一律当 0 系列 → 比 1.0 还旧。');
      console.log('  要覆盖 1.0 用户，更新源上的版本串必须是**正式版形态**（1.1 / 1.1.1 / 2.0）。');
      console.log('  ⚠ 只把文件改名不够：包里 APP_VERSION 若还是 snapshot 号，装完下次检测又会说「发现新版本」→ 死循环提示。');
    } else {
      console.log('  原因：版本串不是「正式版形态」，或没排在页面第一个出现的位置（见上一条）。');
    }
  } else {
    console.log('✅ 1.0 用户也能收到（版本串是正式版形态且排在前面）');
  }
  console.log('');
})();
