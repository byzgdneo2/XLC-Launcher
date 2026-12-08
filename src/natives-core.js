'use strict';
/* 新版 MC（1.21.9+ / 26.x）natives 子目录解析 —— 纯逻辑，无 fs / 无平台依赖。
 *
 * 背景：PCL 2.13 / 26.3 这类实例的 version.json 里 arguments.jvm 声明了
 *   -Djava.library.path=${natives_directory}/java
 *   -Dorg.lwjgl.system.SharedLibraryExtractPath=${natives_directory}/lwjgl
 *   -Djna.tmpdir=${natives_directory}/jna
 *   -Dio.netty.native.workdir=${natives_directory}/netty
 * JVM 会到 natives/<sub> 找 dll；老启动器只把 dll 拍平到 natives 根目录，
 * 于是 lwjgl.dll "明明在那却找不到"（UnsatisfiedLinkError）。
 *
 * 这个模块只负责从 json 里算出「当前平台要把 dll 同步到哪些子目录」，
 * 落盘复制仍由主进程做。version.json 是外部数据，所有子目录名都做穿越校验。
 */

/* 规则条目是否适用于当前平台（与 main.js 的 rulePass 同口径：os.name/os.arch）。
   features 不在这里判 —— natives 目录声明不带 feature。 */
function ruleApplies(rules, opts) {
  if (!rules || !rules.length) return true;
  opts = opts || {};
  const osName = opts.osName || 'windows';
  const osArch = opts.osArch || 'x64';
  let allow = false;
  for (const r of rules) {
    const os = r.os || {};
    let osOk = true;
    if (os.name) osOk = osOk && os.name === osName;
    if (os.arch) osOk = osOk && os.arch === osArch;
    if (r.action === 'allow' && osOk) allow = true;
    else if (r.action === 'disallow' && osOk) allow = false;
  }
  return allow;
}

/* 把 arguments.jvm 的一条（字符串 / 数组 / {rules,value} 对象）摊平成字符串。 */
function flattenItem(x) {
  if (typeof x === 'string') return x;
  if (Array.isArray(x)) return x.map(flattenItem).join(' ');
  if (x && typeof x === 'object' && Object.prototype.hasOwnProperty.call(x, 'value')) return flattenItem(x.value);
  return '';
}

/* 子目录名合法性：只收单层名字，挡掉 ../、盘符、反斜杠、引号等。
   26.x 的声明都是单层（java / lwjgl / jna / netty），不需要多层路径。 */
function safeSub(raw) {
  if (typeof raw !== 'string') return '';
  let s = raw.replace(/\\/g, '/').replace(/\/+$/, '');
  if (!s || s.indexOf('/') >= 0) return '';   // 只接受单层
  if (s === '.' || s === '..') return '';
  if (/[<>:"|?*\x00-\x1f]/.test(s)) return '';
  return s;
}

/* 从 version json 的 arguments.jvm 抽出当前平台要用的 natives 子目录。
   只认 ${natives_directory}/<sub>（带斜杠才算子目录；不带就是根目录，旧行为）。
   opts: { osName, osArch } 默认 windows/x64。返回去重后的相对目录名数组。 */
function nativesSubdirsFromJson(json, opts) {
  const jvm = (json && json.arguments && json.arguments.jvm) || [];
  const out = [];
  const re = /\$\{natives_directory\}[\\/]+([^\s"'{}]+)/g;
  for (const item of jvm) {
    if (!ruleApplies(item && item.rules, opts)) continue;
    const s = flattenItem(item);
    let m;
    while ((m = re.exec(s))) {
      const sub = safeSub(m[1]);
      if (sub && out.indexOf(sub) < 0) out.push(sub);
    }
  }
  return out;
}

function needSyncSubdirs(subs) { return Array.isArray(subs) && subs.length > 0; }

module.exports = { ruleApplies, flattenItem, safeSub, nativesSubdirsFromJson, needSyncSubdirs };
