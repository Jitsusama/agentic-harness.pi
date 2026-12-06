#!/usr/bin/env bash
# rounds-both.sh ROUNDS DIR...: cost-far2.mts and cost-walk.mts for each DIR in turn, ROUNDS times, one timing each (a fresh process, as the test has it); cpu and wall, min/q1/median/mean.
cd /world/trees/wcjqsg-1205124927-1765835e/probe
rounds=$1; shift
for r in $(seq 1 $rounds); do for d in "$@"; do for p in far2 walk; do node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --stack-size=4000 cost-$p.mts $d 1 | grep " ms " | sed "s/^/$p /"; done; done; done > ../.tmp/rounds-both.out
python3 - <<'PY'
import collections,statistics
v=collections.defaultdict(list)
for l in open('../.tmp/rounds-both.out'):
    p=l.split(); v[(p[0],p[2],p[1])]+=[float(x) for x in p[4:]]
for d,x in sorted(v.items()):
    x.sort(); print(*d,'min',int(x[0]),'q1',int(x[len(x)//4]),'med',int(statistics.median(x)),'mean',int(sum(x)/len(x)),'n',len(x))
PY
cat /proc/loadavg
