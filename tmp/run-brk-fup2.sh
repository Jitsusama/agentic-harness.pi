#!/usr/bin/env bash
# run-brk-fup2.sh: on plain copies of followup, the council mend's breaks (brk5, brk6) and the guess mend's 44 (brk1..4).
lane=/world/trees/wcjqsg-1205124927-1765835e
bash $lane/.tmp/brk-fresh-fup.sh 1 2 3 4 5 6
for k in 0 1; do (cd $lane/probe/brk$((k+5)) && python3 $lane/.tmp/brk-council.py $k 2 > $lane/logs/brk-council-$k.log 2>&1) & done
for k in 0 1 2 3; do (cd $lane/probe/brk$((k+1)) && python3 $lane/.tmp/brk-guessed.py $k 4 > $lane/logs/brk-guessed-fup-$k.log 2>&1) & done
wait
cat $lane/logs/brk-council-?.log $lane/logs/brk-guessed-fup-?.log | cut -c1-330
