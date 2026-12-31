/* 截图用：切到「游戏设置 → 世界」，等卡片与缩略图都稳定后再交回主进程截图 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
if (typeof gotoPage === 'function') gotoPage('gsettings');
else { const b = document.querySelector('.rail-btn[data-page="gsettings"]'); if (b) b.click(); }
await sleep(600);
const tab = document.querySelector('#gsTabs .tab[data-gs="worlds"]');
tab.click();
await sleep(300);

/* 默认实例没存档时，才在实例列表里找一个有存档的 */
const box = document.querySelector('#gsWorldList');
const sel = document.querySelector('#gsDefaultVer');
if (sel) {
  for (let i = 0; i < 8; i++) {
    await sleep(900);
    if (box.querySelectorAll('.wb-card').length) break;
  }
  if (!box.querySelectorAll('.wb-card').length) {
    const ids = Array.from(sel.options).map(o => o.value).filter(Boolean);
    for (const id of ids) {
      sel.value = id;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(1200);
      if (box.querySelectorAll('.wb-card').length) break;
    }
  }
}
/* 等「不为加载中 + 有卡片 + 有缩略图」连续两次成立 */
let stable = 0;
for (let i = 0; i < 100 && stable < 2; i++) {
  await sleep(300);
  const good = box.querySelectorAll('.wb-card').length > 0 &&
               !/加载中|扫描存档中/.test(box.textContent) &&
               box.querySelectorAll('.wb-thumb img').length >= Math.min(3, box.querySelectorAll('.wb-card').length);
  stable = good ? stable + 1 : 0;
}
console.log('[shot] cards=' + box.querySelectorAll('.wb-card').length + ' imgs=' + box.querySelectorAll('.wb-thumb img').length + ' stable=' + stable);
return { ok: true, summary: box.querySelectorAll('.wb-card').length + ' cards', lines: [] };
