#!/usr/bin/env bash
# run-brk-some.sh TAG: on plain copies of followup (brk1..6), the breaks around the late guesses' places, of three lists.
lane=/world/trees/wcjqsg-1205124927-1765835e
bash $lane/.tmp/brk-fresh-fup.sh 1 2 3 4 5 6
for k in 0 1; do
(cd $lane/probe/brk$((k+1)) && BRK_ONLY='^(l4|l5|l6|l7|l8|k4|k9) ' python3 $lane/.tmp/brk-late2.py $k 2 > $lane/logs/brk-some-$1-l$k.log 2>&1) &
(cd $lane/probe/brk$((k+3)) && BRK_ONLY='^(q1|q1b|q4|q6|s3c|s1|s1b) ' python3 $lane/.tmp/brk-c5.py $k 2 > $lane/logs/brk-some-$1-q$k.log 2>&1) &
(cd $lane/probe/brk$((k+5)) && BRK_ONLY='^(c12|c5|c6|c3|c3b|c2) ' python3 $lane/.tmp/brk-council.py $k 2 > $lane/logs/brk-some-$1-c$k.log 2>&1) &
done
wait
cat $lane/logs/brk-some-$1-??.log | cut -c1-260
