#!/usr/bin/env bash
# run-brk-guessed.sh: four break workers on plain copies brk1..4, three vitest workers each.
lane=/world/trees/wcjqsg-1205124927-1765835e
bash $lane/.tmp/brk-fresh.sh 1 2 3 4
for k in 0 1 2 3; do (cd $lane/probe/brk$((k+1)) && python3 $lane/.tmp/brk-guessed.py $k 4 > $lane/logs/brk-guessed-$k.log 2>&1) & done
wait
cat $lane/logs/brk-guessed-?.log | cut -c1-330
