#!/usr/bin/env bash
# run-breaks16.sh: six break workers, two vitest workers each.
lane=/world/trees/wcjqsg-1205124927-1765835e
cd $lane/.tmp
for k in 0 1 2 3 4 5; do python3 breaks16.py $k 6 $lane/probe/brk$((k+1)) > breaks16-$k.log 2>&1 & done
wait
tail -n 1 breaks16-?.log
