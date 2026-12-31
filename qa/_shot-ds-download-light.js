window.__XLC_SHOT_MODE = 'download';
window.__XLC_SHOT_THEME = 'light';
/* 深空控制台换肤截图：由 qa/shot-deepspace.js 注入，跑完主进程按 LMC_SMOKE_SHOT 自动落盘。
 * 环境变量 XLC_SHOT_MODE = home | download，XLC_SHOT_THEME = dark | light */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const mode = window.__XLC_SHOT_MODE || 'home';
const theme = window.__XLC_SHOT_THEME || 'dark';
const lines = [];
const ok = (c, m, x) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined ? ' [' + x + ']' : ''));

/* 关掉首次启动的更新公告 / 账户引导弹窗，否则截图全被遮住。
   公告是 IPC 异步弹的，按钮可能几十毫秒后才出现 —— 没找到要继续等，不能一上来就 break。 */
async function dismissBootDialogs() {
  let idle = 0;
  for (let i = 0; i < 45 && idle < 4; i++) {
    const b = document.getElementById('btnClOk') || document.getElementById('btnAccGuideOk');
    if (b && b.offsetParent !== null) { b.click(); idle = 0; await sleep(220); }
    else { idle++; await sleep(180); }
  }
}
await dismissBootDialogs();

/* 主题：切 body.light-bg（浅色走 --hud-* 变量覆盖） */
document.body.classList.toggle('light-bg', theme === 'light');
/* 页面：直接切 .page.active（不走 gotoPage，避免 IPC 依赖） */
document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
const target = document.getElementById(mode === 'download' ? 'page-download' : 'page-home');
if (target) target.classList.add('active');
/* 给列表塞点内容，避免空骨架看不出效果（只改 DOM 展示，不碰事件绑定） */
if (mode === 'home') {
  const wl = document.getElementById('worldList');
  if (wl && !wl.querySelector('.mini-item')) {
    wl.innerHTML = '<div class="mini-item"><span class="dot-ic"><svg class="ic sm"><use href="#i-globe"/></svg></span>' +
      '<span class="mi-main"><b>新建世界</b><span>1.21.4 · 昨天 22:14</span></span></div>' +
      '<div class="mini-item"><span class="dot-ic"><svg class="ic sm"><use href="#i-globe"/></svg></span>' +
      '<span class="mi-main"><b>建筑大计划</b><span>1.21.4 · 3 天前</span></span></div>';
  }
  const pl = document.getElementById('playList');
  if (pl && !pl.querySelector('.mini-item')) {
    pl.innerHTML = '<div class="mini-item"><span class="dot-ic"><svg class="ic sm"><use href="#i-clock"/></svg></span>' +
      '<span class="mi-main"><b>1.21.4-Fabric</b><span>上次游玩 · 昨天</span></span></div>';
  }
  const log = document.getElementById('logPanel');
  if (log) log.innerHTML = '<div class="t-dim">[00:00:01] 系统初始化完成 · 载入配置 OK</div>' +
    '<div>[00:00:02] 版本链校验 1.21.4-Fabric OK</div>' +
    '<div class="t-warn">[00:00:03] 检测到可用更新</div>' +
    '<div class="t-err">[00:00:04] 资源加载失败（示例错误行）</div>';
} else {
  /* 切回「全部」分类，避免落在 MOD 分类（那会触发联网搜索、列表一直加载中） */
  const allTab = document.querySelector('#dlTabs .tab[data-cat="all"]');
  if (allTab) allTab.click();
  await sleep(300);
  const fakeRows = '<div class="ver-row pinned"><span class="v-name">26.3 <span class="badge">最新正式版</span></span>' +
      '<span class="pill release">正式版</span><span class="v-date">2026-12-01</span></div>' +
      '<div class="ver-row"><span class="v-name">26.4-snapshot-2 <span class="badge pin-preview">最新预览版</span></span>' +
      '<span class="pill snapshot">快照版</span><span class="v-date">2026-11-28</span></div>' +
      '<div class="ver-row"><span class="v-name">1.21.4-fabric</span><span class="pill loader">Fabric</span>' +
      '<span class="v-date">2024-12-03</span></div>' +
      '<div class="ver-row"><span class="v-name">1.7.10</span><span class="pill">远古版</span>' +
      '<span class="v-date">2014-05-14</span></div>';
  /* 当前可能是 MOD 分类（resArea 可见），两个列表都塞，保证截图能看到版本行 */
  for (const id of ['verList', 'resList']) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = fakeRows;
  }
  const ra = document.getElementById('resArea');
  if (ra) ra.style.display = 'none';
}
/* 切页后公告可能才弹出来，再关一次 */
await dismissBootDialogs();
await sleep(500);
/* 截图前的最后一刻再摆一次假数据：renderer 的异步重绘都结束了，这次能留住 */
if (mode === 'download') {
  const rows = '<div class="ver-row pinned"><span class="v-name">26.3 <span class="badge">最新正式版</span></span><span class="pill release">正式版</span><span class="v-date">2026-12-01</span></div>' +
    '<div class="ver-row"><span class="v-name">26.4-snapshot-2 <span class="badge pin-preview">最新预览版</span></span><span class="pill snapshot">快照版</span><span class="v-date">2026-11-28</span></div>' +
    '<div class="ver-row"><span class="v-name">1.21.4-fabric</span><span class="pill loader">Fabric</span><span class="v-date">2024-12-03</span></div>' +
    '<div class="ver-row"><span class="v-name">1.7.10</span><span class="pill">远古版</span><span class="v-date">2014-05-14</span></div>';
  const vl = document.getElementById('verList');
  if (vl) { vl.innerHTML = rows; vl.style.display = 'flex'; }
  const ra = document.getElementById('resArea');
  if (ra) ra.style.display = 'none';
}
ok(!!target && target.classList.contains('active'), '截图页已激活', mode);
ok(document.body.classList.contains('light-bg') === (theme === 'light'), '主题已切换', theme);
return { ok: !lines.some(l => l.startsWith('FAIL')), summary: 'deepspace ' + mode + ' ' + theme, lines };
