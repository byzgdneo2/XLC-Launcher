window.__XLC_SHOT_MODE = 'account';
window.__XLC_SHOT_THEME = 'light';
/* 深空控制台换肤（账户页 / 好友页）截图脚本：主进程按 LMC_SMOKE_SHOT 自动落盘。
 * 由 wrapper 注入 window.__XLC_SHOT_MODE / __XLC_SHOT_THEME */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const mode = window.__XLC_SHOT_MODE || 'account';
const theme = window.__XLC_SHOT_THEME || 'dark';
const lines = [];
const ok = (c, m, x) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined ? ' [' + x + ']' : ''));

async function dismissBootDialogs() {
  let idle = 0;
  for (let i = 0; i < 45 && idle < 4; i++) {
    const b = document.getElementById('btnClOk') || document.getElementById('btnAccGuideOk');
    if (b && b.offsetParent !== null) { b.click(); idle = 0; await sleep(220); }
    else { idle++; await sleep(180); }
  }
}
await dismissBootDialogs();

document.body.classList.toggle('light-bg', theme === 'light');
document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
const target = document.getElementById(mode === 'friends' ? 'page-friends' : 'page-account');
if (target) target.classList.add('active');
await sleep(500);
/* 触发真实渲染兜底（账户/好友都有现成渲染函数） */
try { if (mode === 'account' && typeof renderAccounts === 'function') await renderAccounts(); } catch (_) {}
try { if (mode === 'friends' && typeof loadFriends === 'function') await loadFriends(); } catch (_) {}
await dismissBootDialogs();
await sleep(700);

ok(!!target && target.classList.contains('active'), '截图页已激活', mode);
ok(document.body.classList.contains('light-bg') === (theme === 'light'), '主题已切换', theme);
if (mode === 'account') ok(document.querySelectorAll('#page-account .set-card').length >= 3, '账户卡片已渲染', document.querySelectorAll('#page-account .set-card').length);
else ok(document.querySelectorAll('#page-friends .set-card').length >= 3, '好友卡片已渲染', document.querySelectorAll('#page-friends .set-card').length);
return { ok: !lines.some(l => l.startsWith('FAIL')), summary: 'deepspace3 ' + mode + ' ' + theme, lines };
