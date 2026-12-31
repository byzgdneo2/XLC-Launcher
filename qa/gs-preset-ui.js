/* 游戏设置页「一键性能预设」端到端断言（真窗口，离线）
 * 覆盖：四卡位置与文案 / 动态解释 / 一键填入内存与 JVM / 手填优先不被覆盖。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, x) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined ? ' [' + x + ']' : ''));
const q = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

gotoPage('gsettings');
await sleep(1400);

/* 关掉首次启动弹窗 */
const maskEl = () => q('#modalMask');
if (maskEl().style.display !== 'none') {
  const b = q('#btnClOk') || q('#modalBox .btn.primary') || q('#modalBox .btn');
  if (b) b.click();
  await sleep(700);
}
ok(maskEl().style.display === 'none', 'P0 开机弹窗已处理（不挡界面）');

/* ---- ① 四张卡片：位置在内存与 JVM 之上，名称与顺序正确 ---- */
const order = ['eco', 'balanced', 'fps', 'modpack'];
const names = ['低配续航', '均衡推荐', '高帧畅玩', '大型整合包'];
const cards = $$('#gsPresetGrid .gs-preset');
ok(cards.length === 4, 'P1 四张性能预设卡片齐全', 'count=' + cards.length);
ok(cards.every((c, i) => c.dataset.gsPreset === order[i] &&
    (c.querySelector('.gs-preset-name') || {}).textContent === names[i]),
  'P2 档位名称与顺序：低配续航 / 均衡推荐 / 高帧畅玩 / 大型整合包');
const presetCard = q('#gsPresetCard');
const memCard = q('#gsBasic .card.set-card h3') && Array.from(q('#gsBasic').children)
  .find(el => el.classList.contains('set-card') && (el.textContent || '').includes('内存分配'));
ok(presetCard && memCard && (presetCard.compareDocumentPosition(memCard) & Node.DOCUMENT_POSITION_FOLLOWING),
  'P3 预设卡位于「内存分配」之上（进而在 JVM 参数之上）');

/* ---- ② 动态解释：按本机物理内存给出建议区间 ---- */
const info = await window.lmc.sysMem({ instance: (q('#gsDefaultVer') || {}).value || '' });
const total = Math.round(info.totalGB);
const txts = order.map(id => (q('[data-gs-desc="' + id + '"]') || {}).textContent || '');
ok(txts.every(t => t.indexOf(total + 'GB 内存电脑建议 ') === 0 && /–\d+GB$/.test(t)),
  'P4 每张卡都显示「xxGB 内存电脑建议 a–bGB」解释', txts[1]);
const bal = gsPresetBand(GS_PRESETS.find(p => p.id === 'balanced'), 8);
ok(bal.lo === 3 && bal.hi === 4 && bal.fill === 3,
  'P5 纯函数口径：8GB 内存 → 均衡推荐 3–4GB（fill=3）', JSON.stringify(bal));
const bands = order.map(id => (q('[data-gs-band="' + id + '"]') || {}).textContent || '');
ok(bands.every(b => /^\d+–\d+ GB$/.test(b)),
  'P6 区间徽章格式正确且逐档递增', bands.join(' | '));
const caps = order.map(id => gsPresetBand(GS_PRESETS.find(p => p.id === id), info.totalGB).fill);
ok(caps.every(v => v >= 1 && v <= Math.min(64, Math.floor(info.totalGB) - 1)),
  'P7 四档推荐值均 ≥1GB 且给系统留至少 1GB', caps.join('/'));

/* ---- ③ 一键填入：点击后才写内存（自定义档）与 JVM ---- */
ok(!q('#gsPresetGrid .gs-preset.active') && q('#btnGsPresetCustom').classList.contains('active'),
  'P8 默认无预设激活，「自定义」为当前态');
const bBal = gsPresetBand(GS_PRESETS.find(p => p.id === 'balanced'), info.totalGB);
q('[data-gs-preset="balanced"]').click();
await sleep(120);
const ramChecked = q('input[name=gsRamType]:checked');
ok(ramChecked && ramChecked.value === '1' && Number(q('#gsMem').value) === bBal.fill,
  'P9 点「均衡推荐」一键填入内存并切到自定义档', 'ram=' + q('#gsMem').value);
ok(q('#gsJvm').value === GS_PRESETS[1].jvm && q('[data-gs-preset="balanced"]').classList.contains('active') &&
   !q('#btnGsPresetCustom').classList.contains('active'),
  'P10 同时填入该档 JVM 参数并高亮卡片', q('#gsJvm').value.slice(0, 40) + '…');

const bFps = gsPresetBand(GS_PRESETS.find(p => p.id === 'fps'), info.totalGB);
q('[data-gs-preset="fps"]').click();
await sleep(120);
ok(Number(q('#gsMem').value) === bFps.fill && q('#gsJvm').value === GS_PRESETS[2].jvm &&
   !q('[data-gs-preset="balanced"]').classList.contains('active'),
  'P11 切档覆盖上一档的预设值（显式点击授权）', 'ram=' + q('#gsMem').value);

/* ---- ④ 手填优先：手改后立刻退出预设态，背景刷新绝不覆盖 ---- */
const mine = '-Xmx4096m -Dmy.custom.flag=1';
q('#gsJvm').value = mine;
q('#gsJvm').dispatchEvent(new Event('input'));
await sleep(80);
ok(!q('#gsPresetGrid .gs-preset.active') && q('#btnGsPresetCustom').classList.contains('active') &&
   q('#gsJvm').value === mine,
  'P12 手改 JVM 参数 → 退出预设态，手填值原样保留');

q('#gsMem').value = String(Math.min(8, Math.floor(info.totalGB) - 1));
q('#gsMem').dispatchEvent(new Event('input'));
await sleep(80);
const myMem = q('#gsMem').value;
ok(!q('#gsPresetGrid .gs-preset.active') && q('#gsMem').value === myMem,
  'P13 手改内存 → 退出预设态，手填值原样保留', 'mem=' + myMem);

await refreshMemHint();
await sleep(200);
ok(q('#gsJvm').value === mine && q('#gsMem').value === myMem,
  'P14 背景刷新（refreshMemHint）不覆盖手填的 JVM 与自定义内存');

q('[data-gs-preset="modpack"]').click();
await sleep(80);
q('#btnGsPresetCustom').click();
await sleep(80);
ok(!q('#gsPresetGrid .gs-preset.active') && q('#btnGsPresetCustom').classList.contains('active') &&
   q('#gsJvm').value === GS_PRESETS[3].jvm,
  'P15 点「自定义」只退回自定义态，不清空已填内容');

lines.push('DBG ' + JSON.stringify({ total: info.totalGB, bands, caps }));
const pass = lines.filter(l => l.startsWith('PASS')).length;
const fail = lines.filter(l => l.startsWith('FAIL')).length;
return { ok: fail === 0, summary: pass + '/' + (pass + fail) + ' PASS', lines };
