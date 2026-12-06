#!/usr/bin/env bash
# costs3.sh BASETAG HEADTAG: main's readings' costs on main (mfix), the base (h3-f84) and the head (h3w) over the eight sets.
cd /world/trees/wcjqsg-1205124927-1765835e/probe/here
./run-set.sh costs cost 8 mfix:c2 h3-f84:$1 h3w:$2
for f in cases2 plain2 after after2 fuzz1 fuzz2 fuzz3 fuzz4; do
  echo "$f main/base: $(python3 cmp-costs.py $f.json cost-$f-c2.json cost-$f-$1.json | head -1)"
  echo "$f main/head: $(python3 cmp-costs.py $f.json cost-$f-c2.json cost-$f-$2.json | head -1)"
done
