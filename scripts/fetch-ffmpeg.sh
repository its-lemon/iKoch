#!/usr/bin/env bash
set -euo pipefail

# Downloads static FFmpeg & FFprobe sidecars for Linux x86_64 into src-tauri/binaries/.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="${ROOT}/src-tauri/binaries"
mkdir -p "$DEST"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

URL="https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linux64-gpl.tar.xz"
echo "==> Downloading static FFmpeg (Linux x86_64)..."
curl -fsSL "$URL" -o "$TMP/ffmpeg.tar.xz"
tar -xJf "$TMP/ffmpeg.tar.xz" -C "$TMP" --wildcards "*/bin/ffmpeg" "*/bin/ffprobe"

FFMPEG="$(find "$TMP" -path '*/bin/ffmpeg' -type f | head -n 1)"
FFPROBE="$(find "$TMP" -path '*/bin/ffprobe' -type f | head -n 1)"
if [ -z "$FFMPEG" ] || [ -z "$FFPROBE" ]; then
  echo "Error: ffmpeg/ffprobe not found in archive." >&2
  exit 1
fi

install -m 0755 "$FFMPEG" "$DEST/ffmpeg-x86_64-unknown-linux-gnu"
install -m 0755 "$FFPROBE" "$DEST/ffprobe-x86_64-unknown-linux-gnu"
echo "==> Sidecars written to $DEST"
