#!/usr/bin/env bash
# run-brk-fup4.sh: on fresh copies of followup, the council's r breaks and c11 (brk5, brk6) and the guess mend's g31 (brk1).
lane=/world/trees/wcjqsg-1205124927-1765835e
bash $lane/.tmp/brk-fresh-fup.sh 1 5 6
for k in 0 1; do (cd $lane/probe/brk$((k+5)) && BRK_ONLY='^(c11|r[0-9]+) ' python3 $lane/.tmp/brk-council.py $k 2 > $lane/logs/brk-council4-$k.log 2>&1) & done
(cd $lane/probe/brk1 && BRK_ONLY='^g31 ' python3 $lane/.tmp/brk-guessed.py 0 1 > $lane/logs/brk-guessed4.log 2>&1) &
wait
cat $lane/logs/brk-council4-?.log $lane/logs/brk-guessed4.log | cut -c1-260
