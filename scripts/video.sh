#!/usr/bin/env bash
# The demo video (scripts/video.ts) as an MP4 (H.264), and the short clips of
# the README and the store: ffmpeg in Docker, painting under a memory cap.
#
#   scripts/video.sh <out.mp4>      the whole minute, 1920×462 at 12 fps
#   scripts/video.sh --clips        docs/demo.gif (README) and docs/rush.webm + rush.jpg (store)
set -euo pipefail
cd "$(dirname "$0")/.."
cap() { systemd-run --user --scope -q -p MemoryMax=4G -p MemorySwapMax=0 "$@"; }
ff() { docker run --rm -i --memory=2g --entrypoint ffmpeg -v "$PWD/docs:/out" kiosko-test/ffmpeg:latest -hide_banner -loglevel error -y "$@"; }
if [ "${1:-}" = "--clips" ]; then
  # README: 12 s from the bell to the plate going out, 960 wide, 8 fps, 128 colours.
  cap node scripts/video.ts 960 231 8 14 26 | ff -f rawvideo -pix_fmt rgba -s 960x231 -r 8 -i - \
    -vf "split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4" /out/demo.gif
  # Store: 8 s of the rush, 960 wide, VP9, and its poster.
  cap node scripts/video.ts 960 231 12 44 52 | ff -f rawvideo -pix_fmt rgba -s 960x231 -r 12 -i - -c:v libvpx-vp9 -b:v 0 -crf 38 -an /out/rush.webm
  cap node scripts/video.ts 1920 462 1 47 48 | ff -f rawvideo -pix_fmt rgba -s 1920x462 -r 1 -i - -frames:v 1 -q:v 3 /out/rush.jpg
  ls -l docs/demo.gif docs/rush.webm docs/rush.jpg
  exit 0
fi
out="${1:?out.mp4}"
dir="$(cd "$(dirname "$out")" && pwd)"
cap node scripts/video.ts 1920 462 12 0 60 | docker run --rm -i --memory=2g --entrypoint ffmpeg -v "$dir:/out" kiosko-test/ffmpeg:latest -hide_banner -loglevel error -y \
  -f rawvideo -pix_fmt rgba -s 1920x462 -r 12 -i - -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p -movflags +faststart "/out/$(basename "$out")"
ls -l "$out"
