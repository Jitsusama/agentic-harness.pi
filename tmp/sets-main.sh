#!/usr/bin/env bash
# sets-main.sh TAG: the judge and the two asks tools over the eight sets for probe/mfix, then against main's (95f808b1).
cd /world/trees/wcjqsg-1205124927-1765835e/probe/here
tag=$1
./run-set.sh judge out 8 mfix:$tag
./run-set.sh asks asks 8 mfix:$tag
./run-set.sh asks-file asksf 8 mfix:$tag
for f in cases2 plain2 after after2 fuzz1 fuzz2 fuzz3 fuzz4; do
  echo "== $f"
  python3 cmp2.py $f.json out-$f-95f808b1.json out-$f-$tag.json | grep "^cases\|^LOST" | cut -c1-160
  for p in asks asksf; do
    echo "$p main/head: $(python3 cmp-asks.py $f.json $p-$f-95f808b1.json $p-$f-$tag.json | tail -1 | sed 's/.*| asked/asked/' | cut -c1-160)"
  done
done
