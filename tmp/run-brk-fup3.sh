#!/usr/bin/env bash
# run-brk-fup3.sh: on fresh copies of followup, the breaks that survived or were made since: council's in brk5, the guess mend's in brk1..3.
lane=/world/trees/wcjqsg-1205124927-1765835e
bash $lane/.tmp/brk-fresh-fup.sh 1 2 3 5
(cd $lane/probe/brk5 && BRK_ONLY='^(c6|c11|c15|r12|r22) ' python3 $lane/.tmp/brk-council.py 0 1 > $lane/logs/brk-council3.log 2>&1) &
for k in 0 1 2; do (cd $lane/probe/brk$((k+1)) && BRK_ONLY='^(g4|g27b|g5|g25|g31|g35|g19|g26|g28b|g32|g36|g20|g29|g33) ' python3 $lane/.tmp/brk-guessed.py $k 3 > $lane/logs/brk-guessed3-$k.log 2>&1) & done
wait
cat $lane/logs/brk-council3.log $lane/logs/brk-guessed3-?.log | cut -c1-260
