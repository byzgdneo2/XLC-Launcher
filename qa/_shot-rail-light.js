window.__XLC_SHOT_THEME = 'light';
/* 侧边栏深空换肤截图脚本：由 wrapper 注入 window.__XLC_SHOT_THEME */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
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
/* 停在默认主页，侧边栏自然可见；点一个非默认项再切回，验证 active 与指示条跟随 */
const seedBtn = document.querySelector('#railNav .rail-btn[data-page="seeds"]');
const homeBtn = document.querySelector('#railNav .rail-btn[data-page="home"]');
await sleep(250);
if (seedBtn && homeBtn) { seedBtn.click(); await sleep(250); homeBtn.click(); }
await dismissBootDialogs();
await sleep(600);

ok(document.body.classList.contains('light-bg') === (theme === 'light'), '主题已切换', theme);
ok(!!document.querySelector('#railNav .rail-btn.active'), '侧边栏有选中项');
ok(document.querySelectorAll('#railNav .rail-btn').length === 13, '13 个导航按钮齐全', document.querySelectorAll('#railNav .rail-btn').length);
return { ok: !lines.some(l => l.startsWith('FAIL')), summary: 'rail ' + theme, lines };
