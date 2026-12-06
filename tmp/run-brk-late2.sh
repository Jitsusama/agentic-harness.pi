#!/usr/bin/env bash
# run-brk-late2.sh: on plain copies of followup (brk1..8), the breaks of the late judgement, main's holds, the end by stretches and the joined name.
lane=/world/trees/wcjqsg-1205124927-1765835e
bash $lane/.tmp/brk-fresh-fup.sh 1 2 3 4 5 6 7 8
for k in 0 1 2 3 4 5 6 7; do (cd $lane/probe/brk$((k+1)) && python3 $lane/.tmp/brk-late2.py $k 8 > $lane/logs/brk-late2-$k.log 2>&1) & done
wait
cat $lane/logs/brk-late2-?.log | cut -c1-330
