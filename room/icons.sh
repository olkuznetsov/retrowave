#!/bin/sh
# room/icons.sh [width] [samples] [ids] — path-traced pictures of all 22 consoles → public/images/consoles/*.webp
set -e; cd "$(dirname "$0")"; clang++ -std=c++17 -O3 -march=native -ffast-math -Wall -Wno-unused -o roomicons src/icons.cpp -lz
T=$(mktemp -d); nice -n 12 ./roomicons $T ${1:-480} ${2:-128} $3; FF=${FFMPEG:-$HOME/myFolder/Programming/dana-bday-2026/bin/ffmpeg}
for f in $T/*.pam; do $FF -loglevel error -y -i $f -pix_fmt yuva420p -quality 86 ../public/images/consoles/$(basename $f .pam).webp; $FF -loglevel error -y -i $f -vf scale=240:180:flags=lanczos -pix_fmt yuva420p -quality 78 ../public/images/consoles/$(basename $f .pam)-s.webp; done; rm -r $T
