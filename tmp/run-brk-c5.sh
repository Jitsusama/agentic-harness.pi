#!/usr/bin/env bash
# run-brk-c5.sh: on plain copies of followup (brk1..4), the second council mend's breaks.
lane=/world/trees/wcjqsg-1205124927-1765835e
bash $lane/.tmp/brk-fresh-fup.sh 1 2 3 4
for k in 0 1 2 3; do (cd $lane/probe/brk$((k+1)) && python3 $lane/.tmp/brk-c5.py $k 4 > $lane/logs/brk-c5-$k.log 2>&1) & done
wait
cat $lane/logs/brk-c5-?.log | cut -c1-330
