#!/usr/bin/env bash
# run-brk-c5b.sh: on plain copies of followup (brk1..3), the three breaks of the second council mend that survived, each alone.
lane=/world/trees/wcjqsg-1205124927-1765835e
bash $lane/.tmp/brk-fresh-fup.sh 1 2 3
(cd $lane/probe/brk1 && BRK_ONLY='^s1c ' python3 $lane/.tmp/brk-c5.py 0 1 > $lane/logs/brk-c5b-0.log 2>&1) &
(cd $lane/probe/brk2 && BRK_ONLY='^s4b ' python3 $lane/.tmp/brk-c5.py 0 1 > $lane/logs/brk-c5b-1.log 2>&1) &
(cd $lane/probe/brk3 && BRK_ONLY='^h2b ' python3 $lane/.tmp/brk-c5.py 0 1 > $lane/logs/brk-c5b-2.log 2>&1) &
wait
cat $lane/logs/brk-c5b-?.log | cut -c1-330
