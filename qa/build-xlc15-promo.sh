#!/usr/bin/env bash
# XLC 1.5 正式版宣传片合成：帧 → 淡入淡出 → 拼接 → 全新配乐 → 1920×1080 H.264
# 用法：node qa/run-shot.js qa/make-xlc15-frames.js && bash qa/build-xlc15-promo.sh
# 老 ffmpeg（2013）不认中文路径：帧先拷到纯 ASCII 临时目录合成，再拷回 promo/。
set -eu
ROOT="/d/LMC启动器"
OUT="$ROOT/qa/out"
PROMO="$ROOT/promo"
WORK="/c/Users/ADMINI~1/AppData/Local/Temp/xlc15promo"
FRAMES="$WORK/frames"
FPS=30
DUR_FILE="$OUT/x15-promo-manifest.json"
NAME="XLC-Launcher-1.5-宣传片"

command -v ffmpeg >/dev/null || { echo "缺少 ffmpeg"; exit 1; }
[ -f "$DUR_FILE" ] || { echo "缺少 $DUR_FILE（先跑 make-xlc15-frames.js）"; exit 1; }
[ -f /d/tmp/bgm-xlc15.wav ] || { echo "缺少 /d/tmp/bgm-xlc15.wav（先跑 make-xlc15-bgm.py）"; exit 1; }

rm -rf "$WORK"; mkdir -p "$WORK" "$FRAMES" "$PROMO"
COUNT=$(node -e "console.log(require(process.argv[1]).length)" "$DUR_FILE")
for i in $(seq 1 "$COUNT"); do
  n=$(printf "%02d" "$i")
  cp "$OUT/x15frame-$n.png" "$FRAMES/f$n.png"
done
: > "$WORK/list.txt"

node -e '
const m = require(process.argv[1]);
m.forEach((s, i) => console.log(String(i + 1) + " " + s.dur));
' "$DUR_FILE" | while read -r idx dur; do
  src=$(printf "%s/f%02d.png" "$FRAMES" "$idx")
  [ -f "$src" ] || { echo "缺帧 $src"; exit 1; }
  fade_out=$(node -e "console.log(Math.max(0, $dur-0.45).toFixed(2))")
  ffmpeg -nostdin -y -loglevel error \
    -loop 1 -framerate $FPS -i "$src" \
    -vf "scale=1920:1080:flags=lanczos,format=yuv420p,fade=t=in:st=0:d=0.35,fade=t=out:st=$fade_out:d=0.45" \
    -t "$dur" -r $FPS -c:v libx264 -preset medium -crf 19 -profile:v high -level 4.1 \
    "$WORK/clip-$idx.mp4"
  echo "file 'clip-$idx.mp4'" >> "$WORK/list.txt"
  echo "clip $idx ok (${dur}s)"
done

TOTAL=$(node -e "console.log(require(process.argv[1]).reduce((a,s)=>a+s.dur,0).toFixed(2))" "$DUR_FILE")
echo "总时长 $TOTAL s"

ffmpeg -nostdin -y -loglevel error -f concat -safe 0 -i "$WORK/list.txt" \
  -c copy "$WORK/video-silent.mp4"
cp "$WORK/video-silent.mp4" "$PROMO/$NAME-静音.mp4"

if [ "${SOUND:-on}" != "off" ]; then
  cp /d/tmp/bgm-xlc15.wav "$WORK/bgm.wav"
  ffmpeg -nostdin -y -loglevel error -i "$WORK/video-silent.mp4" -i "$WORK/bgm.wav" \
    -c:v copy -c:a aac -strict -2 -b:a 192k -shortest -movflags +faststart \
    "$PROMO/$NAME.mp4"
else
  cp "$WORK/video-silent.mp4" "$PROMO/$NAME.mp4"
fi

ls -la "$PROMO/$NAME.mp4" "$PROMO/$NAME-静音.mp4"
ffprobe -v error -show_entries format=duration,size -show_entries stream=codec_name,width,height,r_frame_rate -of default=nw=1 "$PROMO/$NAME.mp4" 2>/dev/null | head -12
