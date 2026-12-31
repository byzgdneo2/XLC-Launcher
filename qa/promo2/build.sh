#!/usr/bin/env bash
# XLC 宣传片：逐帧渲染 → 合成配乐 → 输出 mp4
# 用法：
#   bash qa/promo2/build.sh            # 全流程
#   SKIP_RENDER=1 bash qa/promo2/build.sh   # 只重做配乐与合成
set -eu
ROOT="/d/LMC启动器"
cd "$ROOT"
OUT="promo/XLC-Launcher-1.4-宣传片.mp4"
mkdir -p promo qa/out

if [ "${SKIP_RENDER:-0}" != "1" ]; then
  echo "① 渲染画面帧（1210 帧 @30fps）…"
  node qa/promo2/render.js --out qa/out/promo2-video.mp4
fi

echo "② 合成配乐（125 BPM / 40.32s）…"
node qa/promo2/music.js qa/out/bgm.wav

echo "③ 混流…"
ffmpeg -nostdin -y -loglevel error \
  -i qa/out/promo2-video.mp4 -i qa/out/bgm.wav \
  -c:v copy -c:a aac -strict -2 -b:a 192k -shortest -movflags +faststart \
  "$OUT"

ls -la "$OUT"
ffprobe -v error -show_entries format=duration,size -show_entries stream=codec_name,width,height,r_frame_rate \
  -of default=nw=1 "$OUT"
