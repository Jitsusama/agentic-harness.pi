#!/usr/bin/env bash
# run-breaks14.sh: the four break workers, two vitest workers each.
lane=/world/trees/wcjqsg-1205124927-1765835e
cd $lane/.tmp
for k in 0 1 2 3; do python3 breaks14.py $k 4 $lane/probe/brk$((k+1)) > breaks14-$k.log 2>&1 & done
wait
tail -n 1 breaks14-?.log
