/* 真实网络验证：中文搜索词 → 英文关键词 → Modrinth / CurseForge 实际返回结果
 * 用法：node qa/mod-zh-live.js  → 输出 [ZH-LIVE] PASS/FAIL
 * 注意：会发真实网络请求（Modrinth 直连 + MCIM 镜像），约 20~40 秒 */
const path = require('path');
const fs = require('fs');
const db = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'mod-zh-db.json'), 'utf8'));
const entries = db.entries || {}, keywords = db.keywords || {};
const UA = 'xlc-launcher/1.0 (https://github.com/xlc-launcher; contact: lmclauncher@outlook.com)';

function zhKeywordsFor(q) {
  const s = String(q || '').trim();
  if (!s || !/[\u4e00-\u9fff]/.test(s)) return null;
  if (keywords[s]) return keywords[s].slice();
  for (const key in keywords) if (key.length >= 2 && s.includes(key)) return keywords[key].slice();
  return null;
}
function toSearchKeywords(q) {
  const list = zhKeywordsFor(q);
  if (!list || !list.length) return null;
  const uniq = [...new Set(list.map(s => String(s).trim().toLowerCase()).filter(Boolean))].slice(0, 3);
  return uniq.length ? uniq : null;
}
/* 与 main.js mrSearchByKeywords 等价：逐词查 relevance 再合并去重 */
async function mrSearchByWords(kws, limit) {
  const seen = new Set(), out = [];
  const groups = await Promise.all(kws.map(kw => mrSearch(kw, limit).catch(() => [])));
  for (const g of groups) for (const h of g) { if (seen.has(h.id)) continue; seen.add(h.id); out.push(h); }
  return out;
}
function zhByModId(id) {
  const k = String(id || '').toLowerCase().trim();
  if (entries[k] && entries[k].zh) return entries[k].zh;
  return '';
}

async function mrSearch(q, limit) {
  const url = 'https://api.modrinth.com/v2/search?limit=' + (limit || 5) +
    '&index=relevance&query=' + encodeURIComponent(q) + '&facets=' + encodeURIComponent(JSON.stringify([['project_type:mod']]));
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const j = await res.json();
  return (j.hits || []).map(h => ({ id: h.project_id, slug: h.slug, title: h.title, dl: h.downloads }));
}
async function cfSearch(q, limit) {
  const url = 'https://mod.mcimirror.top/curseforge/v1/mods/search?gameId=432&classId=6&sortField=6&sortOrder=desc&pageSize=' +
    (limit || 5) + '&searchFilter=' + encodeURIComponent(q);
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const j = await res.json();
  return (j.data || []).map(m => ({ id: 'cf' + m.id, slug: m.slug, title: m.name, dl: m.downloadCount || 0 }));
}

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra ? '  → ' + extra : '')); }
}

(async () => {
  const cases = [
    { zh: '小地图', want: /xaero|journey|minimap|voxel|antique/i, label: '小地图' },
    { zh: '光影', want: /shader|iris|oculus|optifine/i, label: '光影' },
    { zh: '物品管理器', want: /jei|rei|emi|roughly|recipe/i, label: '物品管理器' },
    { zh: '暮色森林', want: /twilight/i, label: '暮色森林' },
    { zh: '机械动力', want: /create/i, label: '机械动力' }
  ];
  for (const c of cases) {
    const kws = toSearchKeywords(c.zh);
    console.log('\n[中文搜索] 「' + c.label + '」 → ' + (kws ? kws.join(' / ') : '(未映射)'));
    ok('映射非空', !!kws, String(kws));
    if (kws) {
      try {
        const merged = await mrSearchByWords(kws, 20);
        const top = merged.slice(0, 8);
        ok('Modrinth 合并结果 ' + merged.length + ' 条', merged.length > 0);
        ok('Top8 命中预期模组', top.some(h => c.want.test(h.title) || c.want.test(h.slug || '')),
          top.map(h => h.title).join(' | '));
        const zhHit = top.filter(h => zhByModId(h.slug || '') || zhByModId(h.id)).length;
        console.log('    · Top8 中文名库命中 ' + zhHit + '/8');
      } catch (e) {
        ok('Modrinth 请求', false, e.message);
      }
      /* CF 只用最长的单个关键词（与 main.js 一致） */
      const cfQuery = kws.slice().sort((a, b) => b.length - a.length)[0];
      try {
        const cf = await cfSearch(cfQuery, 20);
        const cTop = cf.slice(0, 8);
        ok('CurseForge(query=' + cfQuery + ') 返回 ' + cf.length + ' 条', cf.length > 0);
        ok('CF Top8 命中预期模组', cTop.some(h => c.want.test(h.title)),
          cTop.map(h => h.title).join(' | '));
      } catch (e) {
        ok('CurseForge 请求', false, e.message);
      }
    }
  }

  console.log('\n[ZH-LIVE] ' + (fail === 0 ? 'PASS' : 'FAIL') + '  ' + pass + '/' + (pass + fail));
  process.exit(fail === 0 ? 0 : 1);
})();
