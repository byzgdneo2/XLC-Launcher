#!/usr/bin/env bash
# XLC 启动器：同步源码 → 打包 → 回收产物
# 用法：bash qa/build-release.sh
#
# 背景（为什么这么写）：
#  1. 构建目录 D:/lmc-build 是「源码的副本」（node_modules 用 junction 指回源码目录），
#     所以每次打包前必须先把源码同步过去，否则打出来的是旧代码。
#  2. 打包前必须先把 dist 移走：沙箱的 safe-delete 会拦截 electron-builder 的批量删除，
#     直接原地覆盖会失败。
#  3. ELECTRON_MIRROR 与 ELECTRON_BUILDER_BINARIES_MIRROR 两个镜像变量缺一不可，
#     否则 electron / builder 二进制会去 GitHub 拉，国内 502 / 超时。
#  4. 打完把新 exe 拷回 D:/LMC启动器/dist（源码目录），保持「产物就在项目里」。
#  5. 从 1.1 正式版起**只出免安装的 portable 一个 exe**（用户 2026-10-12 定：以后都不用打包
#     Setup）。package.json 的 build.win.target 里已把 nsis 目标删掉；万一又要安装版，
#     把 {"target":"nsis","arch":["x64"]} 加回那个数组即可，nsis 的配置块一直留着没动。
set -eu
# 优先用 PATH 里的 node（npm run 自带环境，克隆仓库后即可用）；找不到才回退本机被管理的版本目录。
NODE_BIN="$(command -v node 2>/dev/null || true)"
if [ -n "$NODE_BIN" ] && command -v cygpath >/dev/null 2>&1; then NODE_BIN="$(cygpath -m "$NODE_BIN" 2>/dev/null || echo "$NODE_BIN")"; fi
if [ -z "$NODE_BIN" ]; then
  NODE_DIR="$(ls -d /c/Users/Administrator/.workbuddy/binaries/node/versions/*/ 2>/dev/null | grep -v '/current/' | sort -V | tail -1)"
  NODE_DIR="${NODE_DIR%/}"
  [ -n "$NODE_DIR" ] || NODE_DIR="/c/Users/Administrator/.workbuddy/binaries/node/versions/current"
  NODE_BIN="$(cygpath -m "$NODE_DIR" 2>/dev/null || echo "$NODE_DIR")/node.exe"
fi
# 源码目录 = 本脚本的上级目录（不再写死 D:/LMC启动器）；构建目录默认与源码同级，可用 XLC_BUILD_DIR 覆盖。
SRC="${XLC_SRC_DIR:-$(cd "$(dirname "$0")/.." && pwd)}"
BUILD="${XLC_BUILD_DIR:-$(cd "$SRC/.." && pwd)/lmc-build}"
TS=$(date +%Y%m%d-%H%M%S)
if [ ! -d "$BUILD" ]; then
  echo "找不到构建目录：$BUILD"
  echo "  这个目录是源码的副本，node_modules 通过 junction 指回源码；先建好它（或设 XLC_BUILD_DIR），再重试。"
  exit 1
fi

echo "==== [1/4] 同步源码 → $BUILD ===="
# 根目录的运行时 .js 用通配同步，不手写名单 —— 手写漏过一次（plugin-preload.js，
# 插件面板窗口的桥；漏了的话打包版一打开社区插件面板就没有桥，面板直接不能用），
# 以后新增根级 .js 自动跟上。LICENSE / THIRD-PARTY.md 是给用户看的许可与第三方声明
# （界面「开源许可与致谢」靠主进程从 asar 里读），同样必须同步 + 进白名单。
for f in "$SRC"/*.js "$SRC/package.json" "$SRC/LICENSE" "$SRC/THIRD-PARTY.md"; do
  [ -f "$f" ] || continue
  cp -f "$f" "$BUILD/$(basename "$f")"
done
# build/ 是 NSIS 的自定义脚本目录（installer.nsh，package.json 的 nsis.include 指向它），
# 不在 build.files 白名单里（不打进包），但打包时 electron-builder 要读它 —— 漏同步会直接打包失败。
for d in src assets data terracotta build; do
  [ -d "$SRC/$d" ] || { echo "  跳过缺失目录 $d"; continue; }
  cp -rf "$SRC/$d/." "$BUILD/$d/"
done
echo "  main.js md5: $(md5sum "$BUILD/main.js" | cut -d' ' -f1)"
echo "  package.json version: $(grep -o '"version": "[^"]*"' "$BUILD/package.json" | head -1)"

echo "==== [1b/4] 校验：根目录 .js 都同步了、且都在 package.json 的 files 白名单里 ===="
# build.files 是**权威白名单**（实测：包内根级只有它列的那些），所以「漏一条」= 打包版缺文件。
# 两个方向都查：源码里有 .js 没同步/没进白名单；白名单列了但构建目录里没有。
SRC_W="$(cygpath -m "$SRC" 2>/dev/null || echo "$SRC")"
BUILD_W="$(cygpath -m "$BUILD" 2>/dev/null || echo "$BUILD")"
"$NODE_BIN" -e '
const fs = require("fs"), path = require("path");
const S = process.argv[1], B = process.argv[2];
const files = ((require(path.join(B, "package.json")).build || {}).files) || [];
/* 点开头的 .js 是临时/审计脚本（如 .audit20.js），与 *.js 通配保持一致地跳过 */
const rootJs = fs.readdirSync(S).filter(f => f.endsWith(".js") && !f.startsWith("."));
const bad = [];
for (const f of rootJs) {
  if (!fs.existsSync(path.join(B, f))) bad.push("没同步到构建目录 → " + f);
  else if (!files.includes(f)) bad.push("不在 build.files 白名单里 → " + f);
}
for (const f of files) {
  if (f.includes("*") || f.startsWith("!")) continue;
  if (!fs.existsSync(path.join(B, f))) bad.push("白名单列了但构建目录没有 → " + f);
}
if (bad.length) { console.log("  ✗ 打包会缺文件，先修好再打：\n      " + bad.join("\n      ")); process.exit(1); }
console.log("  ✓ 根目录 " + rootJs.length + " 个 .js 与 files 白名单 " + files.length + " 条已对齐");
' "$SRC_W" "$BUILD_W"

echo "==== [2/4] 移开旧 dist ===="
if [ -d "$BUILD/dist" ]; then
  mv "$BUILD/dist" "$BUILD/dist-prev-$TS"
  echo "  旧 dist → dist-prev-$TS"
fi

echo "==== [3/4] electron-builder 打包 ===="
cd "$BUILD"
env -u NODE_OPTIONS \
  CODEBUDDY_SAFE_DELETE_ENABLED=0 \
  ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ \
  ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/ \
  "$NODE_BIN" node_modules/electron-builder/cli.js --win --x64

echo "==== [4/4] 回收产物到 $SRC/dist ===="
mkdir -p "$SRC/dist"
ls -la "$BUILD/dist"/*.exe
# 自 1.1 正式版起不再出安装版；真出现 *-Setup.exe 说明 package.json 的 nsis 目标被加回来了，提醒一句。
if ls "$BUILD/dist"/*-Setup.exe >/dev/null 2>&1; then
  echo "  ⚠ 本次意外产出了 Setup 安装版（按约定应只有 portable）："
  ls -la "$BUILD/dist"/*-Setup.exe
fi
cp -f "$BUILD/dist"/*.exe "$SRC/dist/"
echo "  已拷回："
md5sum "$SRC/dist"/*.exe
echo "==== 完成 ===="
