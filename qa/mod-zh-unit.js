/* 模组中文化 / 中文搜索 单元验证：直接在 Node 里复制 main.js 的核心逻辑做断言，
 * 不启动 Electron（纯数据层验证，秒级）。
 * 用法：node qa/mod-zh-unit.js  → 输出 [ZH-UNIT] PASS/FAIL */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

const db = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'mod-zh-db.json'), 'utf8'));
/* entries 值统一为字符串（PCL 库格式：slug → "中文名 (English Name)"） */
const entries = {};
for (const k of Object.keys(db.entries || {})) {
  const v = db.entries[k];
  const s = (v && typeof v === 'object') ? (v.zh || '') : String(v || '');
  if (s && s.trim()) entries[k] = s;
}
const keywords = db.keywords || {};

function zhKey(s) {
  return String(s || '').toLowerCase().trim()
    .replace(/[\s_.\-']+(fabric|forge|neoforge|quilt)$/i, '')
    .replace(/[\s_.\-']+/g, '')
    .replace(/^(the)/, '')
    .replace(/(fabric|forge|neoforge|quilt|api|lib|mod|plugin|core)$/i, '');
}
function zhVariants(k) {
  const out = [k];
  if (!k) return out;
  const m = k.match(/^(.+?)s(?=[a-z]{2,}$)/);
  if (m) out.push(m[1] + k.slice(m[0].length));
  out.push(k.replace(/^([a-z]{3,8}?)(?=[a-z]{3,}$)/, '$1s'));
  return [...new Set(out)];
}
function zhKeyEq(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  return zhVariants(a).includes(b) || zhVariants(b).includes(a);
}
function zhByModId(id) {
  const k = String(id || '').toLowerCase().trim();
  if (!k) return '';
  if (entries[k]) return entries[k];
  const nk = zhKey(k);
  if (nk && entries[nk]) return entries[nk];
  for (const key in entries) if (zhKeyEq(zhKey(key), nk)) return entries[key];
  return '';
}
function zhBySlug(title) {
  const t = String(title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (t.length < 3) return '';
  if (entries[t]) return entries[t];
  const nt = zhKey(title);
  if (nt && entries[nt]) return entries[nt];
  for (const key in entries) if (zhKeyEq(zhKey(key), t) || zhKeyEq(zhKey(key), nt)) return entries[key];
  return '';
}
function zhKeywordsFor(q) {
  const s = String(q || '').trim();
  if (!s || !/[\u4e00-\u9fff]/.test(s)) return null;
  if (keywords[s]) return keywords[s].slice();
  for (const key in keywords) if (key.length >= 2 && s.includes(key)) return keywords[key].slice();
  const hit = [];
  for (const id in entries) {
    if (id && typeof id === 'string' && (s.includes(entries[id]) || entries[id].includes(s))) hit.push(id);
    if (hit.length >= 8) break;
  }
  return hit.length ? hit : null;
}
function toSearchKeywords(q) {
  const list = zhKeywordsFor(q);
  if (!list || !list.length) return null;
  const uniq = [...new Set(list.map(s => String(s).trim().toLowerCase()).filter(Boolean))].slice(0, 3);
  return uniq.length ? uniq : null;
}

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra ? '  → ' + extra : '')); }
}
console.log('[ZH-UNIT] 内置库规模: ' + Object.keys(entries).length + ' 条，关键词 ' + Object.keys(keywords).length + ' 组');

console.log('\n[1] modid 精确命中');
ok('sodium → 钠', (zhByModId('sodium') || '').includes('钠'), zhByModId('sodium'));
ok('jei → 物品管理器', zhByModId('jei').includes('物品管理器'), zhByModId('jei'));
ok('create → 机械动力', zhByModId('create').includes('机械动力'), zhByModId('create'));
ok('fabric-api 归一化', zhByModId('fabric-api').includes('Fabric'), zhByModId('fabric-api'));

console.log('\n[2] 归一化 / 后缀剥离');
ok('sodium_fabric ≡ sodium', zhByModId('sodium_fabric') === zhByModId('sodium'));
ok('XAERO_MINIMAP 大写', zhByModId('XAERO_MINIMAP').includes('小地图'), zhByModId('XAERO_MINIMAP'));
ok('entity_model_features_fabric', zhByModId('entity_model_features_fabric').includes('实体模型'), zhByModId('entity_model_features_fabric'));

console.log('\n[3] 标题宽松匹配（无 modid 场景）');
ok("Xaero's Minimap", zhBySlug("Xaero's Minimap").includes('小地图'), zhBySlug("Xaero's Minimap"));
ok('Cloth Config API', zhBySlug('Cloth Config API').includes('配置'), zhBySlug('Cloth Config API'));

console.log('\n[4] 未收录返回空（不误命中）');
ok('unknown-mod-xyz → 空', zhByModId('unknown-mod-xyz') === '', zhByModId('unknown-mod-xyz'));
ok('空输入 → 空', zhByModId('') === '');

console.log('\n[5] 中文搜索映射');
const t1 = toSearchKeywords('小地图');
ok('「小地图」→ 英文', !!t1 && t1.some(k => /xaero|journeymap|minimap/.test(k)), t1 && t1.join(' '));
const t2 = toSearchKeywords('光影');
ok('「光影」→ 英文', !!t2 && t2.some(k => /shader|iris|optifine/.test(k)), t2 && t2.join(' '));
const t3 = toSearchKeywords('优化');
ok('「优化」→ 英文', !!t3 && t3.some(k => /optimiz|performance|sodium|embeddium/.test(k)), t3 && t3.join(' '));
const t4 = toSearchKeywords('小地图模组');
ok('包含式「小地图模组」', !!t4, t4 && t4.join(' '));
const t5 = toSearchKeywords('sodium');
ok('纯英文不映射', t5 === null);
const t6 = toSearchKeywords('物品管理器');
ok('「物品管理器」', !!t6 && t6.some(k => /jei|rei|emi/.test(k)), t6 && t6.join(' '));
const t7 = toSearchKeywords('暮色森林');
ok('「暮色森林」', !!t7 && t7.some(k => /twilight/.test(k)), t7 && t7.join(' '));
const t8 = toSearchKeywords('机械动力');
ok('「机械动力」', !!t8 && t8.some(k => /create/.test(k)), t8 && t8.join(' '));

console.log('\n[6] 数据完整性');
let bad = [];
for (const k in entries) {
  if (!k || typeof k !== 'string') bad.push(String(k) + ' 键非字符串');
  else if (!String(entries[k]).trim()) bad.push(k + ' 缺中文名');
}
ok('所有条目都有中文名', bad.length === 0, bad.slice(0, 5).join(', '));
let badKw = [];
for (const k in keywords) {
  if (!Array.isArray(keywords[k]) || !keywords[k].length) badKw.push(k);
  else if (keywords[k].some(x => typeof x !== 'string' || !x.trim())) badKw.push(k + ' 含空词');
}
ok('所有关键词组非空且为字符串数组', badKw.length === 0, badKw.slice(0, 5).join(', '));

console.log('\n[ZH-UNIT] ' + (fail === 0 ? 'PASS' : 'FAIL') + '  ' + pass + '/' + (pass + fail));
process.exit(fail === 0 ? 0 : 1);
