#!/usr/bin/env bash
# sets-port.sh BASETAG PORTTAG MAINTAG: the judge and the two asks tools over the eight sets for the base (probe/h3-f84) and the port (probe/gport), then the port against the base and against main with #2869.
cd /world/trees/wcjqsg-1205124927-1765835e/probe/here
base=$1; port=$2; main=$3
for kind in "judge out" "asks asks" "asks-file asksf"; do ./run-set.sh $kind 8 h3-f84:$base gport:$port; done
for f in cases2 plain2 after after2 fuzz1 fuzz2 fuzz3 fuzz4; do
  echo "== $f"
  python3 cmp2.py $f.json out-$f-$base.json out-$f-$port.json | grep "^cases\|^LOST" | cut -c1-160
  for p in asks asksf; do
    echo "$p main/port: $(python3 cmp-asks.py $f.json $p-$f-$main.json $p-$f-$port.json | tail -1 | cut -c1-160)"
    echo "$p base/port: $(python3 cmp-asks.py $f.json $p-$f-$base.json $p-$f-$port.json | tail -1 | cut -c1-160)"
    echo "$p main/base: $(python3 cmp-asks.py $f.json $p-$f-$main.json $p-$f-$base.json | tail -1 | cut -c1-160)"
  done
done
