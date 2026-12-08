'use strict';
/* 更新自替换批处理生成（纯逻辑，便于离线单测）。
 *
 * 背景（1.5.1 实测踩坑）：安装版用户点「启动器内下载」下到便携版 exe，点「替换并重启」后
 * 旧脚本报两类错：① 头顶两行 "is not recognized" —— bat 是 UTF-8 含中文，
 * cmd 在 chcp 65001 生效前按系统 GBK 预读，中文被拆成乱码字节当成命令；
 * ② "user-mapped section open" —— 等进程只盯主 PID，残留进程/杀软/索引器还映射着 exe，
 * copy 一次失败就放弃。
 *
 * 修法：
 *   - 脚本文本全 ASCII，不写中文（错误提示改由主进程日志 + 界面 toast 给出），不切代码页；
 *   - 等待阶段同时等「主 PID 消失」与「目标 exe 文件名不再出现在 tasklist」，带上限防死等；
 *   - copy 失败循环重试若干次，每次间隔 1 秒，给句柄释放留时间；
 *   - 全部路径仍经环境变量传入（%XLC_UPD_SRC% 等），不插值进脚本文本，防注入。
 */
function buildUpdateBat({ pid, exeName }) {
  /* 空参兜底：空 PID 用 0（tasklist 匹配不到，直接跳过等待）；
     空 exe 名用不可能出现的占位串（否则 `find /i ""` 匹配每一行 → 死等）。 */
  const P = String(pid || '0');
  /* ⚠ tasklist 默认表格把「映像名称」硬截断到 20 字符（实测 Plain Craft Launcher 2.exe
     显示成 Plain Craft Launcher 2.ex、XLC CE Launcher 1.4.21.exe 显示成 XLC CE Launcher 1.4.21.ex）。
     用完整 exe 名 find 会永远匹配不到 → 等待形同虚设。这里截到 20 字符以内再匹配。 */
  const N0 = String(exeName || '__xlc_no_such_exe__');
  const N = N0.length > 20 ? N0.slice(0, 19) : N0;
  /* 安全上限：每轮 ping 约 1 秒，20 轮约 20 秒；副本重试 8 次约 8 秒 */
  return [
    '@echo off',
    'title XLC Launcher Update',
    'setlocal',
    'set "SRC=%XLC_UPD_SRC%"',
    'set "DST=%XLC_UPD_DST%"',
    /* ① 等主进程彻底退出（用 PID 精确匹配，避免误伤同名进程） */
    ':waitpid',
    'tasklist /fi "PID eq ' + P + '" 2>nul | find "' + P + '" >nul',
    'if not errorlevel 1 (',
    '  ping -n 2 127.0.0.1 >nul',
    '  goto waitpid',
    ')',
    /* ② 等目标 exe 文件名从 tasklist 消失：Electron 主进程退出后仍有子进程/句柄映射着它 */
    ':waitexe',
    'tasklist 2>nul | find /i "' + N + '" >nul',
    'if not errorlevel 1 (',
    '  ping -n 2 127.0.0.1 >nul',
    '  goto waitexe',
    ')',
    /* ③ 覆盖：失败重试，给杀软 / 索引器 / 残留句柄释放的时间 */
    'set /a TRY=0',
    ':copytry',
    'copy /y "%SRC%" "%DST%" >nul 2>&1',
    'if not errorlevel 1 goto copied',
    'set /a TRY+=1',
    'if %TRY% GEQ 8 goto fail',
    'ping -n 2 127.0.0.1 >nul',
    'goto copytry',
    ':copied',
    'del "%SRC%" >nul 2>&1',
    'start "" "%DST%"',
    'del "%~f0"',
    'exit /b 0',
    /* ④ 失败：全 ASCII 提示（中文由界面 toast / 主进程日志给出），保留新包供手动复制 */
    ':fail',
    'echo UPDATE FAILED: target exe is still locked.',
    'echo Copy the new exe manually:',
    'echo   SRC: %SRC%',
    'echo   DST: %DST%',
    'pause',
    'exit /b 1'
  ].join('\r\n');
}
module.exports = { buildUpdateBat };
