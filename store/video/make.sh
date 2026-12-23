#!/usr/bin/env bash
# The YouTube video. Needs Playwright, ffmpeg and numpy.  Usage: store/video/make.sh out.mp4
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; out="${1:?where to put the mp4}"; tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
python3 "$here/music.py" "$tmp/music.wav" & music=$!
node "$here/render.js" "$tmp"; wait "$music"
ffmpeg -y -loglevel error -framerate 30 -i "$tmp/%04d.jpg" -i "$tmp/music.wav" \
  -af loudnorm=I=-14:TP=-1.5:LRA=11 -ar 48000 -vf "scale=out_color_matrix=bt709:out_range=tv" \
  -c:v libx264 -preset medium -crf 16 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:a aac -b:a 256k -movflags +faststart -shortest "$out"
