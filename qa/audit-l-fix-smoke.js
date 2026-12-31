/* 1.4-snapshot6 审计报告（1104 项，2026-11-09）L1~L4 修复冒烟 —— 纯 node，不启窗口
 *   L1 账户页「默认皮肤」文案不再写死史蒂夫（与账户列表同口径）
 *   L2 插件安装补 CSP 前，entry 必须仍落在临时解包目录内（防 ../ 越界覆写别的插件）
 *   L3 整合包下载的临时文件名取 basename（Modrinth API 给的 filename 不能直接拼路径）
 *   L4 皮肤图片解码失败保留 failed 记录 + 缓存有上限（不再每帧重建 Image）
 * 运行：node qa/audit-l-fix-smoke.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const MAIN = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
const RENDERER = fs.readFileSync(path.join(ROOT, 'src', 'renderer.js'), 'utf8');
const HTML = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  cond ? pass++ : fail++;
}

/* ---- L1 文案 ---- */
ok(HTML.includes('默认皮肤（由游戏按 UUID 自动分配，不一定是史蒂夫）'),
  'L1 账户页说明与账户列表口径一致（不再写死史蒂夫）');
ok(!HTML.includes('默认皮肤（史蒂夫）'),
  'L1b 旧文案「默认皮肤（史蒂夫）」已清掉');

/* ---- L2 插件 CSP 注入的越界校验 ---- */
{
  const at = MAIN.indexOf('v.manifest.entry');
  const seg = at >= 0 ? MAIN.slice(at, at + 900) : '';
  ok(at >= 0 && /const tmpRoot = path\.resolve\(tmp\) \+ path\.sep;/.test(seg),
    'L2 CSP 注入前算出临时目录根');
  ok(/if \(abs\.startsWith\(tmpRoot\)\)/.test(seg),
    'L2b entry 解析结果必须在临时目录内才读写（../ 越界直接跳过）');
}

/* ---- L3 临时文件名 ---- */
ok(/const tmp = path\.join\(os\.tmpdir\(\), 'lmc-' \+ path\.basename\(String\(file\.filename/.test(MAIN),
  'L3 整合包临时文件名取 basename（不再直接用 API 给的 filename）');

/* ---- L4 皮肤图片缓存 ---- */
{
  const at = RENDERER.indexOf('function skinImage(');
  const end = RENDERER.indexOf('/* 头像小图', at);
  const body = at >= 0 ? RENDERER.slice(at, end > at ? end : at + 1600) : '';
  ok(at >= 0, 'L4 找到 skinImage 实现');
  ok(/if \(hit && hit\.failed\) \{ cb\(null\); return; \}/.test(body),
    'L4b 命中去解码失败记录时直接回 null（不再新建 Image）');
  ok(/rec\.failed = true;/.test(body),
    'L4c onerror 里标记 failed，而不是删缓存');
  ok(!/SKIN_IMG_CACHE\.delete\(key\)/.test(body),
    'L4d onerror 不再 delete(key)（旧写法会每帧重试解码）');
  ok(/const SKIN_IMG_CACHE_MAX = \d+;/.test(RENDERER) &&
    /SKIN_IMG_CACHE\.size >= SKIN_IMG_CACHE_MAX/.test(body),
    'L4e 缓存有上限，超出按插入顺序淘汰');
}

console.log('\n==== audit-l-fix-smoke: ' + pass + '/' + (pass + fail) + ' PASS ====');
process.exit(fail ? 1 : 0);
