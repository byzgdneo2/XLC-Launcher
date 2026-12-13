@echo off
setlocal EnableExtensions
set "ELECTRON_RUN_AS_NODE="
rem 依赖与 Electron 二进制都走国内镜像（二进制默认从 GitHub 拉，国内常超时）
set "ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/"
cd /d "%~dp0"

rem 切 UTF-8 代码页：有些精简/沙箱 cmd 里 chcp 不是内建命令，走绝对路径并容错
if exist "%SystemRoot%\System32\chcp.com" "%SystemRoot%\System32\chcp.com" 65001 >nul 2>&1

rem 找 npm：PATH → 常见安装位置 → WorkBuddy 内置 Node（版本目录倒序取最新）
set "NPM_CMD="
for /f "delims=" %%P in ('where npm.cmd 2^>nul') do if not defined NPM_CMD set "NPM_CMD=%%P"
if not defined NPM_CMD if exist "%LOCALAPPDATA%\Programs\nodejs\npm.cmd" set "NPM_CMD=%LOCALAPPDATA%\Programs\nodejs\npm.cmd"
if not defined NPM_CMD if exist "%ProgramFiles%\nodejs\npm.cmd" set "NPM_CMD=%ProgramFiles%\nodejs\npm.cmd"
if not defined NPM_CMD if exist "%ProgramFiles(x86)%\nodejs\npm.cmd" set "NPM_CMD=%ProgramFiles(x86)%\nodejs\npm.cmd"
if not defined NPM_CMD (
  for /f "delims=" %%D in ('dir /b /ad /o-n "%USERPROFILE%\.workbuddy\binaries\node\versions" 2^>nul') do (
    if /i not "%%D"=="current" if exist "%USERPROFILE%\.workbuddy\binaries\node\versions\%%D\npm.cmd" (
      if not defined NPM_CMD set "NPM_CMD=%USERPROFILE%\.workbuddy\binaries\node\versions\%%D\npm.cmd"
    )
  )
)

if not defined NPM_CMD (
  echo [XLC] 没找到 npm：请先安装 Node.js（https://nodejs.org/），装好后重开本脚本。
  echo [XLC] 若只是想用启动器，不必装 Node.js —— 直接双击 dist\XLC-Launcher-2.0-snapshot7-portable.exe 即可。
  pause
  exit /b 1
)

echo [XLC] 使用 npm: %NPM_CMD%

if not exist "node_modules" (
  echo [XLC] 首次运行，正在安装依赖（Electron 二进制约 270MB，视网速 1-5 分钟）...
  call "%NPM_CMD%" install --registry=https://registry.npmmirror.com --no-audit --no-fund
  if errorlevel 1 (
    echo [XLC] 依赖安装失败，请检查网络后重试。
    pause
    exit /b 1
  )
)

call "%NPM_CMD%" start
pause
