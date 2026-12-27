'use strict';
/* 主进程安全体检：扫描实例字体库 + 刷新 Mojang 版本清单（Minecraft2Shell / Java4Shell）
 * 只依赖 Node 标准库与主进程注入的上下文，便于离线单测。 */
const fs = require('fs');
const path = require('path');
const S = require('./security-core');

function safeId(x) {
  const s = String(x == null ? '' : x);
  if (!s || s === '.' || s === '..' || /[\\/]/.test(s) || /[\x00-\x1f\x7f]/.test(s)) return '';
  return s;
}

/* 纯本地解析继承链，得到真实 MC 根版本号（不联网，与 loadVersionChain 口径一致） */
function localRootId(id, gd, depth) {
  const sid = safeId(id);
  if (!sid || (depth || 0) > 5) return '';
  try {
    const f = path.join(gd, 'versions', sid, sid + '.json');
    if (!fs.existsSync(f)) return '';
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (j.inheritsFrom) return localRootId(j.inheritsFrom, gd, (depth || 0) + 1) || (j.clientVersion || sid);
    return j.clientVersion || sid;
  } catch (_) { return ''; }
}

function listDirs(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name); }
  catch (_) { return []; }
}

async function scan(ctx) {
  const gd = ctx.gameDir;
  const libRoot = path.join(gd, 'libraries', 'org', 'lwjgl', 'lwjgl-freetype');
  const dirs = listDirs(libRoot);
  const insts = [];
  const summary = { total: 0, safe: 0, needsRefresh: 0, unpatched: 0, notAffected: 0, unknown: 0 };

  for (const folder of listDirs(path.join(gd, 'versions'))) {
    const sid = safeId(folder);
    if (!sid) continue;
    const jf = path.join(gd, 'versions', sid, sid + '.json');
    if (!fs.existsSync(jf)) continue;
    let json = null;
    try { json = JSON.parse(fs.readFileSync(jf, 'utf8')); } catch (_) { continue; }
    const rootId = localRootId(sid, gd) || sid;
    const status = S.freetypeStatus(dirs, rootId);
    const jsonLib = !json.inheritsFrom ? S.freetypeFromJson(json) : null;
    if (status.level === 'safe') summary.safe++;
    else if (status.level === 'needs-refresh') summary.needsRefresh++;
    else if (status.level === 'unpatched-upstream') summary.unpatched++;
    else if (status.level === 'not-affected') summary.notAffected++;
    else summary.unknown++;
    insts.push({
      id: json.id || sid, folder: sid, rootId,
      level: status.level, reason: status.reason, lib: status.lib, note: status.note || '',
      expected: status.expected || [], jsonLib,
      loader: json.inheritsFrom ? 'modded' : 'vanilla'
    });
  }
  summary.total = insts.length;
  insts.sort((a, b) => {
    const rank = { 'needs-refresh': 0, 'unpatched-upstream': 1, 'safe': 2, 'not-affected': 3, 'unknown': 4 };
    return (rank[a.level] || 9) - (rank[b.level] || 9) || a.id.localeCompare(b.id);
  });

  const javas = [];
  try {
    const list = await await_compat(ctx.detectJava());
    for (const j of list || []) javas.push({ path: j.path, ver: j.ver, major: j.major, ...S.javaRisk(j.ver) });
  } catch (_) {}
  const cfgJava = (ctx.config && ctx.config.javaPath || '').trim();
  if (cfgJava) {
    const known = javas.find(j => j.path.toLowerCase() === cfgJava.toLowerCase());
    if (!known && ctx.probeJava) {
      try {
        const r = await await_compat(ctx.probeJava(cfgJava));
        if (r) javas.unshift({ path: cfgJava, ver: r.ver, major: r.major, manual: true, ...S.javaRisk(r.ver) });
      } catch (_) {}
    } else if (known) known.inUse = true;
  }
  const javaNeedsUpdate = javas.filter(j => j.level === 'needs-update').length;

  return {
    ok: true,
    gameDir: gd,
    instances: insts,
    summary,
    javas,
    javaNeedsUpdate,
    freetypeDirExists: fs.existsSync(libRoot),
    advisories: [
      { id: 'Minecraft2Shell', title: 'Minecraft2Shell · FreeType 字体库 RCE',
        text: '恶意资源包中的篡改 TrueType 字体可触发越界写入并远程执行代码。26.x 需刷新版本清单拉取内置 FreeType 2.15.0 修复库；1.20.5–1.21.11 官方未修，请把服务器资源包设为「禁用 / 询问」且不要安装陌生资源包；1.20.4 及更早不受影响。' },
      { id: 'Java4Shell', title: 'Java4Shell · CVE-2026-114938',
        text: 'OpenJDK Base64 缺陷。启动器自带 Java 运行时 Mojang 已推送修复；自己单独安装 / 开服用的 Java 需手动升级到 17.0.21.1 / 21.0.13.1 / 25.0.5.1 或更高。' }
    ]
  };
}

function await_compat(v) { return v && typeof v.then === 'function' ? v : Promise.resolve(v); }

/* 从版本 JSON 的 libraries 里取 lwjgl-freetype 修复构件的下载信息 */
function freetypeArtifact(json) {
  for (const l of ((json && json.libraries) || [])) {
    if (!/^org\.lwjgl:lwjgl-freetype:/.test(String(l.name || ''))) continue;
    const a = l.downloads && l.downloads.artifact;
    if (a && a.url && a.path) return a;
  }
  return null;
}

/* 从当前下载源（失败时兜底备选源）拉最新 Mojang 版本清单，刷新指定根版本 JSON 缓存。
   返回 { ok, rootId, jsonFreetype, artifact, alreadyFixed, changed, reason } */
async function refreshRoot(ctx, rootId) {
  const sid = safeId(rootId);
  if (!sid) return { ok: false, error: '版本号不合法' };
  const target = path.join(ctx.gameDir, 'versions', sid, sid + '.json');
  if (!fs.existsSync(target)) return { ok: false, error: '未找到 ' + sid + ' 的版本文件' };
  const urls = (ctx.manifestUrls && ctx.manifestUrls.length) ? ctx.manifestUrls : [ctx.manifestUrl];
  let lastErr = '';
  for (const murl of urls) {
    if (!murl) continue;
    try {
      const man = await ctx.fetchJson(murl);
      const entry = (man.versions || []).find(v => v.id === sid);
      if (!entry || !entry.url) { lastErr = '版本清单里没有 ' + sid + ' 的下载地址'; continue; }
      const fresh = await ctx.fetchJson(entry.url);
      if (!fresh || !fresh.id) { lastErr = '上游版本文件无效'; continue; }
      const lib = S.freetypeFromJson(fresh);
      const risk = S.mcRisk(sid);
      if (risk.level === 'patch-available' && lib && !S.expectedFreetype(sid).includes(lib)) {
        lastErr = '上游清单仍指向旧字体库 ' + lib; continue;
      }
      let oldLib = null;
      try { oldLib = S.freetypeFromJson(JSON.parse(fs.readFileSync(target, 'utf8'))); } catch (_) {}
      const before = fs.readFileSync(target, 'utf8');
      const after = JSON.stringify(fresh, null, 2);
      if (before.trim() === after.trim()) {
        return { ok: true, rootId: sid, jsonFreetype: lib, artifact: freetypeArtifact(fresh), changed: false, alreadyFixed: true };
      }
      try { fs.writeFileSync(target + '.xlc-bak-' + Date.now(), before, 'utf8'); } catch (_) {}
      fs.writeFileSync(target, after, 'utf8');
      return { ok: true, rootId: sid, jsonFreetype: lib, artifact: freetypeArtifact(fresh), oldFreetype: oldLib, changed: true, alreadyFixed: false };
    } catch (e) { lastErr = e.message; }
  }
  return { ok: false, error: '刷新版本清单失败：' + (lastErr || '网络不可用') };
}

/* 后台自动识别并更新：
   ① 扫所有实例的根版本，找出 26.x 仍指向旧字体库的，静默刷新版本清单；
   ② 按新清单把修复版 lwjgl-freetype.jar 预下载到 libraries/（复用主进程 downloadTo）；
   ③ 1.20.5–1.21.11 官方未修、Java4Shell 自带运行时已修 —— 只记日志，不弹窗不打扰。 */
async function autoRepair(ctx) {
  const gd = ctx.gameDir;
  const log = ctx.log || (() => {});
  const roots = new Set();
  const unpatched = [];
  for (const folder of listDirs(path.join(gd, 'versions'))) {
    const rootId = localRootId(folder, gd);
    if (!rootId) continue;
    const risk = S.mcRisk(rootId);
    if (risk.level === 'patch-available') roots.add(rootId);
    else if (risk.level === 'unpatched-upstream') unpatched.push(rootId);
  }
  const out = { scanned: roots.size, refreshed: 0, downloaded: 0, skipped: 0, errors: [], unpatched: [...new Set(unpatched)] };
  const libRoot = path.join(gd, 'libraries', 'org', 'lwjgl', 'lwjgl-freetype');
  for (const rootId of roots) {
    const dirs = listDirs(libRoot);
    const st = S.freetypeStatus(dirs, rootId);
    let ref = null;
    if (st.level === 'needs-refresh') {
      ref = await refreshRoot(ctx, rootId);
      if (!ref.ok) { out.errors.push(rootId + ': ' + ref.error); continue; }
      if (ref.changed) out.refreshed++;
      else out.skipped++;
    }
    const artifact = (ref && ref.artifact) || null;
    if (!artifact) continue;
    const dest = path.join(gd, 'libraries', artifact.path);
    const exists = fs.existsSync(dest);
    const sizeOk = exists && (!artifact.size || fs.statSync(dest).size === artifact.size);
    if (exists && sizeOk) { out.skipped++; continue; }
    try {
      if (ctx.downloadTo) await ctx.downloadTo(artifact.url, dest, artifact.sha1 || null, null, artifact.size);
      out.downloaded++;
      log('[security] 后台已预下载修复字体库 ' + artifact.path);
    } catch (e) {
      out.errors.push(rootId + ' 下载修复库失败: ' + e.message);
    }
  }
  if (out.unpatched.length) {
    log('[security] 已识别 ' + out.unpatched.length + ' 个未修版本（' + out.unpatched.join(', ') +
      '）：Mojang 未发布修复，建议将服务器资源包设为「禁用 / 询问」且不装陌生资源包');
  }
  return out;
}

module.exports = { safeId, localRootId, scan, refreshRoot, freetypeArtifact, autoRepair };
