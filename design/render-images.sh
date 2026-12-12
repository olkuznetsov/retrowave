#!/bin/sh
# Renders design/*.html into the PNGs in public/ with headless Chrome:
# og-image.png (link previews), apple-touch-icon.png, favicon-48.png, PWA icons (icon-192/512, icon-maskable-512).
# Run from anywhere: `npm run render:images`. Needs Google Chrome; override the path with CHROME=...
set -e
cd "$(dirname "$0")/.."
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
PROFILE="$(mktemp -d)"   # throwaway profile so the user's running Chrome is never touched
trap 'rm -rf "$PROFILE"' EXIT

shot() { # <html> <out.png> <width> <height>
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files \
    --user-data-dir="$PROFILE" --virtual-time-budget=8000 \
    --window-size="$3,$4" --screenshot="$PWD/$2" "file://$PWD/$1" >/dev/null 2>&1
  echo "rendered $2 ($3x$4)"
}

shot design/og-image.html public/og-image.png 1200 630
shot "design/icon.html#180m" public/apple-touch-icon.png 180 180   # full-bleed: iOS fills transparent corners with black
shot "design/icon.html#48" public/favicon-48.png 48 48
shot "design/icon.html#192" public/icon-192.png 192 192
shot "design/icon.html#512" public/icon-512.png 512 512
shot "design/icon.html#512m" public/icon-maskable-512.png 512 512
