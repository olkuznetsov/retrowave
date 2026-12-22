#!/bin/sh
# room/bake.sh <atlas size> <samples> — model, bake every light separately, export to public/room/
set -e; cd "$(dirname "$0")"; ./build.sh; N=${1:-1024}; SPP=${2:-32}; T=$(mktemp -d); OUT=../public/room3d; mkdir -p $OUT
FF=${FFMPEG:-$HOME/myFolder/Programming/dana-bday-2026/bin/ffmpeg}
# the cat has its own small light map and file: it moves, has fur, and can be re-made in two minutes (room/bake.sh cat)
cat() { C=$(mktemp -d); nice -n 12 ./roombake bake $C n 512 spp ${1:-96} pspp 1 only cat; for i in 0 1 2 3 4 5 6 7 8; do $FF -loglevel error -y -i $C/lm$i.png -quality 88 $OUT/cat$i.webp; done; cp $C/room.json $OUT/cat.json; cp $C/room.bin $OUT/cat.bin; rm -r $C; }
ver() { printf "// Written by room/bake.sh: changes with every bake\nexport const VERSION = '%s';\n" "$(date +%Y%m%d%H%M)" > ../src/room/version.js; }
if [ "$1" = cat ]; then cat $2; ver; ls -la $OUT | grep cat; exit; fi; cat 96
nice -n 12 ./roombake bake $T n $N spp $SPP pspp ${3:-96} skip cat
for i in 0 1 2 3 4 5 6 7 8; do $FF -loglevel error -y -i $T/lm$i.png -quality ${Q:-84} $OUT/lm$i.webp & $FF -loglevel error -y -i $T/lm$i.png -vf scale=1024:1024:flags=area -quality ${Q:-84} $OUT/lm$i-s.webp & $FF -loglevel error -y -i $T/pr$i.png -quality 88 $OUT/pr$i.webp & wait; done
cp $T/room.json $T/room.bin $OUT/; ver; rm -r $T; du -ch $OUT/* | tail -1
