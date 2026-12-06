#!/usr/bin/env bash
# cmp-sets.sh BASE HEAD [MAIN]: over the eight sets, what HEAD loses of BASE's findings, whether the as-main readings differ, and what MAIN (95f808b1) and BASE ask about that HEAD lets by, as a command and as a file.
cd /world/trees/wcjqsg-1205124927-1765835e/probe/here
base=$1; head=$2; main=${3:-95f808b1}
for f in cases2 plain2 after after2 fuzz1 fuzz2 fuzz3 fuzz4; do
  echo "== $f"
  python3 cmp2.py $f.json out-$f-$base.json out-$f-$head.json | grep "^cases\|^LOST" | cut -c1-160
  echo "as-main: $(python3 cmp-main.py $f.json main-$f-$base.json main-$f-$head.json 2>&1 | tail -1 | cut -c1-160)"
  for p in asks asksf; do
    echo "$p main/head: $(python3 cmp-asks.py $f.json $p-$f-$main.json $p-$f-$head.json | tail -1 | sed 's/.*| asked/asked/' | cut -c1-120)"
    echo "$p main/base: $(python3 cmp-asks.py $f.json $p-$f-$main.json $p-$f-$base.json | tail -1 | sed 's/.*| asked/asked/' | cut -c1-120)"
    echo "$p base/head: $(python3 cmp-asks.py $f.json $p-$f-$base.json $p-$f-$head.json | tail -1 | sed 's/.*| asked/asked/' | cut -c1-120)"
  done
done
