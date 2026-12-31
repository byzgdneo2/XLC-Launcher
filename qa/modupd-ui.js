/* MOD 更新 UI 测试（由 qa/e2e-modupd.js 以 LMC_SMOKE_UI_JS 方式在真实窗口里执行；直接跑无意义）
 * 流程：MOD 管理页 → 选 LiveUpd 实例 → 富化后自动检查更新 → 应报出 fabric-api 新版
 *       → 点行上的「更新」（确认框冒烟下自动通过）→ 新 jar 落盘、旧 jar 进回收站 → 自动复查报「都是最新」。
 * 真实联网：Modrinth version_from_hashes + 项目版本列表 + CDN 下载，全程走主进程同一套通道。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));
const txt = (el) => (el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : '');
/* 等条件成立（最多 ms 毫秒），MOD 更新要走真实网络，用轮询而不是死等 */
async function waitFor(desc, fn, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { if (fn()) return true; } catch (_) {}
    await sleep(400);
  }
  lines.push('FAIL 超时等不到：' + desc);
  return false;
}

/* ---------- 进入 MOD 管理页并选中夹具实例 ---------- */
document.querySelector('#gsTabs .tab[data-gs=mods]').click();
await sleep(300);
const mt = $('#modTarget');
const opt = [...mt.options].find(o => o.value === 'LiveUpd');
if (!opt) lines.push('FAIL U0 前置：实例下拉里没有 LiveUpd');
else {
  mt.value = 'LiveUpd';
  mt.dispatchEvent(new Event('change'));
  await sleep(800);
  /* loadMods → enrich → 自动 checkModUpdates，全程真实联网，最多等 90 秒 */
  await waitFor('检查更新出结果（更新角标或「都是最新」）', () => {
    const b = $('#modsUpdBar');
    return b && b.style.display !== 'none' && !/正在检查/.test(b.textContent);
  }, 90000);
  const bar1 = txt($('#modsUpdBar'));
  ok(/可以更新/.test(bar1), 'U1 检查更新发现可更新 MOD（旧版 0.102.0 应报新版）', bar1);
  {
    const u = (typeof modsUpd !== 'undefined' && modsUpd) ? Object.values(modsUpd)[0] : null;
    ok(!!u && /modrinth/.test(u.src || ''), 'U2 更新信息来自 Modrinth', u && JSON.stringify({ src: u.src, cur: u.current, latest: u.latest }));
    ok(!!u && /^0\.116\./.test(u.latest || ''), 'U3 最新版本号是 0.116.x', u && u.latest);
    ok(!!u && /0\.102\.0/.test(u.current || ''), 'U4 当前版本号识别为 0.102.0', u && u.current);
  }
  const updRow = [...document.querySelectorAll('#modList .mod-row')]
    .find(r => /更新/.test(txt(r.querySelector('.v-act'))));
  ok(!!updRow, 'U5 行上出现「更新」按钮', updRow && txt(updRow).slice(0, 60));
  const updBtn = updRow && [...updRow.querySelectorAll('.v-act button')].find(b => txt(b) === '更新');
  ok(!!updBtn && /当前版本/.test(updBtn.title || ''), 'U6 更新按钮悬停提示含当前/最新版本', updBtn && updBtn.title);

  /* 点「更新」→ 确认（冒烟自动通过）→ 下载 + 换新（真实 CDN 下载 2.4MB，最多等 120 秒） */
  if (updBtn) {
    updBtn.click();
    await waitFor('更新完成（更新条清空）', () => {
      const b = $('#modsUpdBar');
      return b && b.style.display === 'none';
    }, 120000);
    await sleep(1500);   /* loadMods 重新读目录 + 自动复查 */
    const listTxt = txt($('#modList'));
    ok(/0\.116\./.test(listTxt) && !/0\.102\.0/.test(listTxt), 'U7 更新后列表显示新版 fabric-api，旧版消失', listTxt.slice(0, 120));
    await waitFor('自动复查完成', () => {
      const b = $('#modsUpdBar');
      return b && b.style.display !== 'none' && !/正在检查/.test(b.textContent);
    }, 90000);
    const bar2 = txt($('#modsUpdBar'));
    ok(/都是最新/.test(bar2), 'U8 更新完自动复查：全部 MOD 都是最新的', bar2);
  } else lines.push('FAIL U7 前置：更新按钮没出现');
}

const passCount = lines.filter(l => l.startsWith('PASS')).length;
const failCount = lines.filter(l => l.startsWith('FAIL')).length;
lines.forEach(l => console.log(l));
console.log('[UI-JS] ' + (failCount ? 'FAIL' : 'PASS') + ' · ' + passCount + '/' + (passCount + failCount) + ' PASS · MOD 更新');
try { const fs = require('fs'); fs.writeFileSync(process.env.XLC_UI_RESULT || '', lines.join('\n'), 'utf8'); } catch (_) {}
return { ok: failCount === 0, lines, summary: passCount + '/' + (passCount + failCount) };
