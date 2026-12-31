#!/usr/bin/env bash
# 宣传片合成：帧 → 淡入淡出 → 拼接 → 加背景琶音 → 1920x1080 H.264
# 用法：
#   node qa/run-shot.js qa/shot-promo.js        # ① 拍真实界面素材 → qa/out/promo-*.png
#   node qa/run-shot.js qa/make-promo-frames.js # ② 排版成画面帧 → qa/out/frame-*.png
#   bash qa/build-promo.sh                      # ③ 合成 → promo/XLC-Launcher-<版本>-宣传视频.mp4
# 说明：老版 ffmpeg（2013）没有 xfade / zoompan，这里用逐段编码 + concat -c copy
#       （避免一次性 filter_complex 过长）；段间节奏交给 fade。
set -eu
ROOT="/d/LMC启动器"
OUT="$ROOT/qa/out"
PROMO="$ROOT/promo"
# 老 ffmpeg（2013）不认中文路径：帧先拷到纯 ASCII 临时目录里合成，完成后再拷回
WORK="/c/Users/ADMINI~1/AppData/Local/Temp/xlc-promo"
FRAMES="$WORK/frames"
FPS=30
DUR_FILE="$OUT/promo-manifest.json"
NAME="XLC-Launcher-1.4-pre1-宣传视频"

command -v ffmpeg >/dev/null || { echo "缺少 ffmpeg"; exit 1; }
[ -f "$DUR_FILE" ] || { echo "缺少 $DUR_FILE（先跑 node qa/run-shot.js qa/make-promo-frames.js）"; exit 1; }

rm -rf "$WORK"; mkdir -p "$WORK" "$FRAMES" "$PROMO"
COUNT=$(node -e "console.log(require(process.argv[1]).length)" "$DUR_FILE")
for i in $(seq -w 1 "$COUNT"); do cp "$OUT/frame-$i.png" "$FRAMES/f$i.png"; done
: > "$WORK/list.txt"

node -e '
const m = require(process.argv[1]);
m.forEach((s, i) => console.log(String(i + 1) + " " + s.dur));
' "$DUR_FILE" | while read -r idx dur; do
  src=$(printf "%s/f%02d.png" "$FRAMES" "$idx")
  [ -f "$src" ] || { echo "缺帧 $src"; exit 1; }
  # 画面保持静态：不再做 overlay 平移推轨。
  # 原因：1920→1958 缩放后每帧平移约 0.6px，取整成不均匀的 1px 跳变，
  #       静态图再经亚像素重采样，观感就是持续的发颤（"抖动"）。
  # 节奏交给段间淡入淡出，画面稳、底部文案也不糊。
  fade_out=$(node -e "console.log(Math.max(0, $dur-0.45).toFixed(2))")
  ffmpeg -nostdin -y -loglevel error \
    -loop 1 -framerate $FPS -i "$src" \
    -vf "scale=1920:1080:flags=lanczos,format=yuv420p,fade=t=in:st=0:d=0.35,fade=t=out:st=$fade_out:d=0.45" \
    -t "$dur" -r $FPS -c:v libx264 -preset medium -crf 19 -profile:v high -level 4.1 \
    "$WORK/clip-$idx.mp4"
  # 列表里只写文件名：老 ffmpeg 的 concat 会把带盘符的绝对路径当相对路径再拼一次
  echo "file 'clip-$idx.mp4'" >> "$WORK/list.txt"
  echo "clip $idx ok (${dur}s)"
done

TOTAL=$(node -e "console.log(require(process.argv[1]).reduce((a,s)=>a+s.dur,0).toFixed(2))" "$DUR_FILE")
echo "总时长 $TOTAL s"

# 先拼出无声视频（各段参数一致，可 -c copy）
ffmpeg -nostdin -y -loglevel error -f concat -safe 0 -i "$WORK/list.txt" \
  -c copy "$WORK/video-silent.mp4"
cp "$WORK/video-silent.mp4" "$PROMO/$NAME-静音.mp4"

# 背景音乐：真实的音符琶音（qa/make-promo-bgm.py 合成），不再是恒音高 drone
if [ "${SOUND:-on}" != "off" ]; then
  python "$ROOT/qa/make-promo-bgm.py" "$TOTAL" "$WORK/bgm.wav"
  ffmpeg -nostdin -y -loglevel error -i "$WORK/video-silent.mp4" -i "$WORK/bgm.wav" \
    -c:v copy -c:a aac -strict -2 -b:a 160k -shortest -movflags +faststart \
    "$PROMO/$NAME.mp4"
else
  cp "$WORK/video-silent.mp4" "$PROMO/$NAME.mp4"
fi

ls -la "$PROMO/$NAME.mp4" "$PROMO/$NAME-静音.mp4"
ffprobe -v error -show_entries format=duration,size -show_entries stream=codec_name,width,height,r_frame_rate -of default=nw=1 "$PROMO/$NAME.mp4" 2>/dev/null | head -12
