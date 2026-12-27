'use strict';
/* XLC 安全体检核心判定（纯函数，主进程与单测共用）
 *
 * 覆盖：
 *   1) Minecraft2Shell —— FreeType 越界写入 RCE（lwjgl-freetype）
 *      · 26.x：Mojang 改了版本清单里的字体库指向，重启启动器拉新库即可
 *      · 1.20.5–1.21.11：仍为 3.3.3 未修，靠服务器资源包策略防护
 *      · 1.20.4 及更早：不使用 FreeType，不受影响
 *   2) Java4Shell (CVE-2026-114938) —— OpenJDK Base64 缺陷
 *      · 修复基线：17.0.21.1 / 21.0.13.1 / 25.0.5.1
 */

const FIXED_FREETYPE = {
  '3.4.3-mojang-2.15.0':    { lines: [3, 4], note: '内置 FreeType 2.15.0 修复构建（26.3 / 26.4）' },
  '3.4.1-mojang-2.15.0.3':  { lines: [1, 2], note: '内置 FreeType 2.15.0.3 修复构建（26.1 / 26.2）' }
};
const JAVA_FIXED_BASELINE = {
  17: '17.0.21.1',
  21: '21.0.13.1',
  25: '25.0.5.1'
};

function parseMcVersion(id) {
  const m = String(id || '').trim().match(/^(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: m[3] != null ? +m[3] : 0 };
}

function cmpNums(a, b) {
  const x = String(a || '').split(/[.\-+_]/).map(s => /^\d+$/.test(s) ? +s : 0);
  const y = String(b || '').split(/[.\-+_]/).map(s => /^\d+$/.test(s) ? +s : 0);
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/* 某 MC 根版本期望的修复库版本名列表 */
function expectedFreetype(rootId) {
  const v = parseMcVersion(rootId);
  if (!v) return [];
  if (v.major >= 26) {
    if (v.minor === 3 || v.minor === 4) return ['3.4.3-mojang-2.15.0'];
    if (v.minor === 1 || v.minor === 2) return ['3.4.1-mojang-2.15.0.3'];
    return Object.keys(FIXED_FREETYPE);   /* 未来 26.x 分支：两类修复库任一可用 */
  }
  return [];
}

/* 判断根版本的 Minecraft2Shell 风险等级（不看磁盘） */
function mcRisk(rootId) {
  const v = parseMcVersion(rootId);
  if (!v) return { level: 'unknown', reason: '无法识别游戏版本' };
  if (v.major >= 26) {
    return {
      level: 'patch-available',
      expected: expectedFreetype(rootId),
      reason: 'Mojang 已在版本清单中换用内置 FreeType 2.15.0 的修复库，刷新版本清单并重启游戏即可'
    };
  }
  if (v.major === 1 && ((v.minor === 20 && v.patch >= 5) || v.minor === 21)) {
    return {
      level: 'unpatched-upstream',
      reason: '该版本线仍使用 lwjgl-freetype 3.3.3，Mojang 未发布修复；需禁用服务器资源包、不装陌生资源包'
    };
  }
  return { level: 'not-affected', reason: '1.20.4 及更早版本不使用 FreeType 渲染字体，不受影响' };
}

/* 结合本地 libraries/org/lwjgl/lwjgl-freetype 目录，给出最终状态 */
function freetypeStatus(dirNames, rootId) {
  const risk = mcRisk(rootId);
  if (risk.level === 'not-affected' || risk.level === 'unknown') return { ...risk, lib: null };
  const names = (dirNames || []).map(String);
  const expected = risk.expected || [];
  const found = expected.find(e => names.includes(e));
  if (found) {
    return { ...risk, level: 'safe', lib: found, note: FIXED_FREETYPE[found] && FIXED_FREETYPE[found].note };
  }
  const old = names.find(n => /^3\.3\.3/.test(n)) || names.find(n => /^3\./.test(n)) || null;
  if (risk.level === 'unpatched-upstream') {
    return { ...risk, lib: old || '3.3.3（Mojang 未修）' };
  }
  return {
    ...risk,
    level: 'needs-refresh',
    lib: old || '缺失',
    reason: '本地仍是旧字体库，需刷新 Mojang 版本清单后重启游戏拉取修复库'
  };
}

/* 从版本 JSON 的 libraries 数组里找 lwjgl-freetype 坐标版本 */
function freetypeFromJson(json) {
  for (const l of ((json && json.libraries) || [])) {
    const name = String(l.name || '');
    const m = name.match(/^org\.lwjgl:lwjgl-freetype:([^:]+)/);
    if (m) return m[1];
    const p = String((l.downloads && l.downloads.artifact && l.downloads.artifact.path) || '');
    const pm = p.match(/^org\/lwjgl\/lwjgl-freetype\/([^/]+)\//);
    if (pm) return pm[1];
  }
  return null;
}

/* Java4Shell 版本基线判定 */
function javaRisk(verStr) {
  const s = String(verStr || '').trim();
  const m = s.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:\.(\d+))?/);
  if (!m) return { level: 'unknown', min: null, reason: '无法识别 Java 版本' };
  const major = +m[1];
  const min = JAVA_FIXED_BASELINE[major];
  if (min) {
    const safe = cmpNums(s, min) >= 0;
    return {
      level: safe ? 'safe' : 'needs-update',
      major, min, current: s,
      reason: safe ? '已高于 Java4Shell 修复基线' : '低于修复基线 ' + min + '（CVE-2026-114938），建议升级'
    };
  }
  if (major > 25) return { level: 'safe', major, min: null, current: s, reason: '高于修复基线分支' };
  return {
    level: 'needs-update', major, min: '21.0.13.1', current: s,
    reason: '非官方修复分支，建议升级到 21.0.13.1 或 25.0.5.1（CVE-2026-114938）'
  };
}

module.exports = {
  FIXED_FREETYPE, JAVA_FIXED_BASELINE,
  parseMcVersion, cmpNums, expectedFreetype, mcRisk, freetypeStatus, freetypeFromJson, javaRisk
};
