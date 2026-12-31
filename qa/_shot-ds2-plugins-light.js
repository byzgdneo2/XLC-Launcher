window.__XLC_SHOT_MODE = 'plugins';
window.__XLC_SHOT_THEME = 'light';
/* 深空控制台换肤（工具箱 / 插件页）截图脚本：主进程按 LMC_SMOKE_SHOT 自动落盘。
 * 由 wrapper 注入 window.__XLC_SHOT_MODE / __XLC_SHOT_THEME */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const mode = window.__XLC_SHOT_MODE || 'tools';
const theme = window.__XLC_SHOT_THEME || 'dark';
const lines = [];
const ok = (c, m, x) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined ? ' [' + x + ']' : ''));

/* 关掉首次启动的公告 / 账户引导弹窗（异步出现，要多等几轮） */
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
const target = document.getElementById(mode === 'plugins' ? 'page-plugins' : 'page-tools');
if (target) target.classList.add('active');
/* 触发真实渲染（renderer 监听导航；这里直接调全局函数兜底） */
await sleep(400);
try { if (mode === 'plugins' && typeof renderPlugins === 'function') await renderPlugins(true); } catch (_) {}
try { if (mode === 'tools' && typeof renderTools === 'function') renderTools(true); } catch (_) {}
await dismissBootDialogs();
await sleep(700);

ok(!!target && target.classList.contains('active'), '截图页已激活', mode);
ok(document.body.classList.contains('light-bg') === (theme === 'light'), '主题已切换', theme);
if (mode === 'tools') ok(!!document.querySelector('#toolsWrap .tool-card'), '工具卡片已渲染', document.querySelectorAll('#toolsWrap .tool-card').length);
else ok(!!document.querySelector('#pluginsList .plg-card'), '插件卡片已渲染', document.querySelectorAll('#pluginsList .plg-card').length);
return { ok: !lines.some(l => l.startsWith('FAIL')), summary: 'deepspace2 ' + mode + ' ' + theme, lines };
