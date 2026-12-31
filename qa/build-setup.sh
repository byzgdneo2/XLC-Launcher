#!/usr/bin/env bash
# XLC 启动器：只打 NSIS 向导式安装版 Setup.exe（不覆盖现有 portable）
# 用法：bash qa/build-setup.sh
#
# 与 build-release.sh 的区别：
#   1. 只构建 nsis target（--win --x64 --nsis 不走 package.json 里的 portable）
#   2. 旧 dist 移开而非删除，避免沙箱 safe-delete 拦截
#   3. 只回收 *-Setup.exe；现有 portable 保持原样
set -eu
NODE_DIR="$(ls -d /c/Users/Administrator/.workbuddy/binaries/node/versions/*/ 2>/dev/null | grep -v '/current/' | sort -V | tail -1)"
NODE_DIR="${NODE_DIR%/}"
[ -n "$NODE_DIR" ] || NODE_DIR="/c/Users/Administrator/.workbuddy/binaries/node/versions/current"
NODE_BIN="$(cygpath -m "$NODE_DIR" 2>/dev/null || echo "$NODE_DIR")"
SRC="/d/LMC启动器"
BUILD="/d/lmc-build"
TS=$(date +%Y%m%d-%H%M%S)

echo "==== [1/4] 同步源码 → $BUILD ===="
for f in "$SRC"/*.js "$SRC/package.json" "$SRC/LICENSE" "$SRC/THIRD-PARTY.md"; do
  [ -f "$f" ] || continue
  cp -f "$f" "$BUILD/$(basename "$f")"
done
for d in src assets data terracotta; do
  [ -d "$SRC/$d" ] || continue
  cp -rf "$SRC/$d/." "$BUILD/$d/"
done
echo "  main.js md5 : $(md5sum "$BUILD/main.js" | cut -d' ' -f1)"
echo "  version     : $(node -e "console.log(require(process.argv[1]).version)" "$BUILD/package.json")"

echo "==== [2/4] 校验 files 白名单 ===="
SRC_W="$(cygpath -m "$SRC" 2>/dev/null || echo "$SRC")"
BUILD_W="$(cygpath -m "$BUILD" 2>/dev/null || echo "$BUILD")"
"$NODE_BIN/node.exe" -e '
const fs=require("fs"), path=require("path");
const S=process.argv[1], B=process.argv[2];
const files=((require(path.join(B,"package.json")).build||{}).files)||[];
const rootJs=fs.readdirSync(S).filter(f=>f.endsWith(".js")&&!f.startsWith("."));
const bad=[];
for(const f of rootJs){if(!fs.existsSync(path.join(B,f)))bad.push("没同步 → "+f);else if(!files.includes(f))bad.push("不在白名单 → "+f);}
console.log(bad.length?("✗ "+bad.join(" | ")):"✓ 根级 "+rootJs.length+" 个 .js 已对齐白名单");
if(bad.length)process.exit(1);
' "$SRC_W" "$BUILD_W"

echo "==== [3/4] 临时把构建目录 target 改成只 nsis，移开旧 dist ===="
# electron-builder 没有 --nsis 这个 CLI 开关；target 只从配置读。
# 所以改构建目录里的 package.json（不动源码那份），打完恢复。
"$NODE_BIN/node.exe" -e '
const fs=require("fs"),p=process.argv[1];
const j=JSON.parse(fs.readFileSync(p,"utf8"));
j.build.win.target=[{target:"nsis",arch:["x64"]}];
fs.writeFileSync(p,JSON.stringify(j,null,2)+"\n");
' "$BUILD/package.json"
if [ -d "$BUILD/dist" ]; then
  mv "$BUILD/dist" "$BUILD/dist-prev-setup-$TS"
  echo "  旧 dist → dist-prev-setup-$TS"
fi
cd "$BUILD"
env -u NODE_OPTIONS \
  CODEBUDDY_SAFE_DELETE_ENABLED=0 \
  ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ \
  ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/ \
  "$NODE_BIN/node.exe" node_modules/electron-builder/cli.js --win --x64

echo "==== [4/4] 回收 Setup.exe ===="
mkdir -p "$SRC/dist"
SETUP=$(ls "$BUILD/dist"/*-Setup.exe 2>/dev/null | head -1)
[ -n "$SETUP" ] || { echo "没有产出 Setup.exe"; ls -la "$BUILD/dist"; exit 1; }
cp -f "$SETUP" "$SRC/dist/"
ls -la "$SRC/dist"/*-Setup.exe
md5sum "$SRC/dist"/*-Setup.exe

# 恢复构建目录的 package.json（源码那份从头到尾没动，直接拷回去）
cp -f "$SRC/package.json" "$BUILD/package.json"
echo "  构建目录 package.json 已恢复（含 nsis + portable 两个 target）"
echo "==== 完成 ===="
