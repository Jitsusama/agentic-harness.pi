#!/usr/bin/env bash
# run-breaks15-half.sh: the four break workers two at a time, two vitest workers each (four cores).
lane=/world/trees/wcjqsg-1205124927-1765835e
cd $lane/.tmp
for pair in "0 1" "2 3"; do
	for k in $pair; do python3 breaks15.py $k 4 $lane/probe/brk$((k+1)) > breaks15-$k.log 2>&1 & done
	wait
done
tail -n 1 breaks15-?.log
