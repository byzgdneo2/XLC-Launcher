/* 全新配置下：下载游戏默认可用（无 features 字段 / 无迁移标记） */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, x) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined ? ' [' + x + ']' : ''));
const tabOf = (c) => document.querySelector('#dlTabs .tab[data-cat="' + c + '"]');
const activeCat = () => { const a = document.querySelector('#dlTabs .tab.active'); return a ? a.dataset.cat : '(无)'; };
const isOff = (c) => !!(tabOf(c) && tabOf(c).classList.contains('tab-off'));
const txt = (el) => (el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : '');

await sleep(700);

/* D1 四个游戏分类默认不置灰 */
['release', 'snapshot', 'old', 'all'].forEach(c => ok(!isOff(c), 'D1 默认可用：' + c + ' 未置灰'));
/* D2 默认停在游戏分类，而非被迫迁到 MOD */
ok(activeCat() === 'all', 'D2 默认分类为「全部」（未被迫迁到 MOD）', activeCat());
/* D3 版本列表可见、资源区隐藏 */
ok($('#verList') && $('#verList').style.display !== 'none', 'D3 游戏版本列表可见', $('#verList') && $('#verList').style.display);
ok($('#resArea') && $('#resArea').style.display === 'none', 'D4 资源区隐藏', $('#resArea') && $('#resArea').style.display);
/* D5 标题为「下载游戏」 */
ok(txt($('#dlTitle')) === '下载游戏', 'D5 标题为「下载游戏」', txt($('#dlTitle')));
/* D6 四个分类都点得动 */
for (const c of ['release', 'snapshot', 'old', 'all']) {
  tabOf(c).click();
  await sleep(120);
  ok(activeCat() === c, 'D6 点击「' + c + '」可切换', activeCat());
}

const pass = lines.filter(l => l.startsWith('PASS')).length;
const fail = lines.filter(l => l.startsWith('FAIL')).length;
lines.forEach(l => console.log(l));
console.log('[UI-JS] ' + (fail ? 'FAIL' : 'PASS') + ' · ' + pass + '/' + (pass + fail) + ' PASS · 下载游戏默认开启');
try { const fs = require('fs'); fs.writeFileSync(process.env.XLC_UI_RESULT || '', lines.join('\n'), 'utf8'); } catch (_) {}
return { ok: fail === 0, lines, summary: pass + '/' + (pass + fail) };
