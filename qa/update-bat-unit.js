'use strict';
/* 更新自替换批处理单测：node qa/update-bat-unit.js
 * 钉住 1.5.1 实测两个坑的修法：乱码命令（bat 含中文）+ 只等主 PID 就 copy（句柄未释放）。 */
const path = require('path');
const { buildUpdateBat } = require(path.join(__dirname, '..', 'src', 'update-bat-core'));

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  PASS ' + name + (extra ? ' [' + extra + ']' : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' [' + extra + ']' : '')); }
}

const bat = buildUpdateBat({ pid: 34500, exeName: 'Xero Lite Craft Launcher 1.5.1.exe' });
console.log('---- 更新自替换批处理单测 ----');

/* A. 编码与注入 */
ok(/^[\x00-\x7f]*$/.test(bat), 'B1 脚本全 ASCII（cmd 不会把 UTF-8 中文按 GBK 读成乱码命令）');
ok(!/chcp/.test(bat), 'B2 不切代码页（chcp 65001 与预读时序正是乱码根源）');
ok(!/[一-龥]/.test(bat), 'B3 脚本里没有任何中文字符');
ok(bat.indexOf('%XLC_UPD_SRC%') >= 0 && bat.indexOf('%XLC_UPD_DST%') >= 0,
  'B4 路径走环境变量，不插值进脚本文本');
ok(bat.indexOf('34500') >= 0 && bat.indexOf('Xero Lite Craft Lau') >= 0,
  'B5 PID 与 exe 名带进等待判断（PID 精确、exe 名查残留）');
ok(bat.indexOf('Xero Lite Craft Launcher 1.5.1.exe') < 0,
  'B5b exe 名截到 20 字符内 —— tasklist 默认输出会截断长进程名，用全名 find 永远匹配不到');

/* B. 等待机制 */
ok(/tasklist \/fi "PID eq 34500"/.test(bat), 'B6 先等主进程 PID 退出');
ok(/:waitexe/.test(bat) && /tasklist 2>nul \| find \/i "Xero Lite Craft Lau"/.test(bat),
  'B7 再等目标 exe 从 tasklist 消失（用截断后的 19 字符匹配）');
const waitpidAt = bat.indexOf(':waitpid'), waitexeAt = bat.indexOf(':waitexe'), copyAt = bat.indexOf(':copytry');
ok(waitpidAt >= 0 && waitexeAt > waitpidAt && copyAt > waitexeAt,
  'B8 顺序正确：等 PID → 等 exe → 覆盖');

/* C. copy 重试 */
ok(/if %TRY% GEQ 8 goto fail/.test(bat), 'B9 copy 失败最多重试 8 次');
ok((bat.match(/ping -n 2 127\.0\.0\.1/g) || []).length >= 3,
  'B10 等待与重试都有间隔（ping 让句柄释放）');
ok(/copy \/y "%SRC%" "%DST%"/.test(bat), 'B11 覆盖命令仍在');
ok(/:fail[\s\S]*echo UPDATE FAILED[\s\S]*pause/.test(bat), 'B12 失败分支给 ASCII 提示并 pause，保留新包供手动复制');

/* D. 空参兜底 */
const bat2 = buildUpdateBat({});
ok(/^[\x00-\x7f]*$/.test(bat2), 'B13 空参也生成合法 ASCII 脚本');
ok(/PID eq 0/.test(bat2) && /find \/i "__xlc_no_such_exe__"/.test(bat2),
  'B14 空参兜底：PID 用 0、exe 名用占位串（避免 find 空串匹配所有行导致死等）');

console.log('\n---- update-bat: ' + pass + ' PASS / ' + fail + ' FAIL ----');
process.exit(fail ? 1 : 0);
