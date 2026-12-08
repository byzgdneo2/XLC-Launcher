/* 种子手册的纯逻辑：备注 key、列表合并、筛选、损坏 JSON 兜底（单测在 qa/seedbook-unit.js）
 *
 * 为什么要有这个文件：
 *   key 一旦写错，全局 saves 和隔离实例里的同名存档会串台（比如两个世界都叫「主世界」），
 *   备注张冠李戴比没有备注更糟。规则钉在这里，渲染层和主进程都用它，不再各写一份。
 */

/* key = instance + '|' + path.basename(savePath)
 * instance 为空（全局 .minecraft/saves）时用空串占位，和隔离实例区分开。 */
function noteKey(instance, savePath) {
  const inst = String(instance == null ? '' : instance);
  const p = String(savePath == null ? '' : savePath);
  /* path.basename 的纯逻辑版：兼容 \ 和 / 两种分隔符，尾部斜杠先去掉 */
  let base = p.replace(/[\\/]+$/, '');
  const i = Math.max(base.lastIndexOf('/'), base.lastIndexOf('\\'));
  if (i >= 0) base = base.slice(i + 1);
  return inst + '|' + base;
}

/* 读备注文件：损坏 / 非对象 / 数组都当空表，绝不把异常抛给界面 */
function parseNotes(raw) {
  if (!raw) return {};
  let v = raw;
  if (typeof raw === 'string') {
    try { v = JSON.parse(raw); }
    catch (_) { return {}; }
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out = {};
  for (const k of Object.keys(v)) {
    const e = v[k];
    if (!e || typeof e !== 'object' || Array.isArray(e)) continue;
    out[k] = {
      note: typeof e.note === 'string' ? e.note : '',
      tags: Array.isArray(e.tags) ? e.tags.filter(t => typeof t === 'string' && t.trim()).map(t => t.trim()) : [],
      updatedAt: typeof e.updatedAt === 'number' && isFinite(e.updatedAt) ? e.updatedAt : 0
    };
  }
  return out;
}

/* 合并备注到存档列表（不改原对象）：纯前端做，不产生 IPC */
function mergeNotes(saves, notes) {
  const n = notes || {};
  return (Array.isArray(saves) ? saves : []).map(s => {
    const k = noteKey(s && s.instance, s && s.path);
    const e = n[k];
    return e ? Object.assign({}, s, { seedNote: e.note, seedTags: e.tags, seedUpdatedAt: e.updatedAt })
             : Object.assign({}, s, { seedNote: '', seedTags: [], seedUpdatedAt: 0 });
  });
}

/* 搜索 / 筛选：纯字符串匹配，大小写不敏感；tags 也参与搜索 */
function filterSaves(list, q, filter) {
  const needle = String(q == null ? '' : q).trim().toLowerCase();
  const mode = String(filter || 'all');
  return (Array.isArray(list) ? list : []).filter(s => {
    if (mode === 'noted' && !(s && s.seedNote && String(s.seedNote).trim())) return false;
    if (mode === 'instance' && !(s && s.instance)) return false;
    if (!needle) return true;
    const hay = [s && s.levelName, s && s.name, s && s.seed, s && s.mcVersion,
      s && s.seedNote, s && s.instance, Array.isArray(s && s.seedTags) ? s.seedTags.join(' ') : '']
      .filter(Boolean).join(' ').toLowerCase();
    return hay.indexOf(needle) >= 0;
  });
}

/* 种子展示：空种子给一句人话提示；长种子列表里截前 16 位 */
function seedShort(seed) {
  const s = String(seed == null ? '' : seed);
  return s ? s.slice(0, 16) : '—';
}
function seedEmptyText(seed) {
  return String(seed == null ? '' : seed) ? '' : '这个存档没解析到种子（新格式存档可能缺字段）';
}

module.exports = { noteKey, parseNotes, mergeNotes, filterSaves, seedShort, seedEmptyText };
