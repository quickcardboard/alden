#!/usr/bin/env bash
# The YouTube video. Needs Playwright, ffmpeg and numpy.  Usage: store/video/make.sh out.mp4
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; out="${1:?where to put the mp4}"; tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
python3 "$here/music.py" "$tmp/music.wav" & music=$!
node "$here/render.js" "$tmp"; wait "$music"
# Gentle on purpose: -20 LUFS (most music online is about -14), by one steady gain.
soft="treble=g=-3:f=5000"
now="$(ffmpeg -hide_banner -i "$tmp/music.wav" -af "$soft,ebur128" -f null - 2>&1 | awk '/^ +I:/{i=$2} END{print i}')"
gain="$(awk -v n="$now" 'BEGIN{printf "%.2f", -20-n}')"
ffmpeg -y -loglevel error -framerate 30 -i "$tmp/%04d.jpg" -i "$tmp/music.wav" \
  -af "$soft,volume=${gain}dB" -ar 48000 -vf "scale=out_color_matrix=bt709:out_range=tv" \
  -c:v libx264 -preset medium -crf 16 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:a aac -b:a 256k -movflags +faststart -shortest "$out"
