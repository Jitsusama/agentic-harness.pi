#!/usr/bin/env bash
# rounds-far3.sh ROUNDS DIR...: cost-far2.mts for each DIR in turn, ROUNDS times; cpu and wall, min/q1/median/mean.
cd /world/trees/wcjqsg-1205124927-1765835e/probe
rounds=$1; shift
for r in $(seq 1 $rounds); do for d in "$@"; do node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --stack-size=4000 cost-far2.mts $d 2 | grep " ms "; done; done > ../.tmp/rounds-far3.out
python3 - <<'PY'
import collections,statistics
v=collections.defaultdict(list)
for l in open('../.tmp/rounds-far3.out'):
    p=l.split(); v[(p[1],p[0])]+=[float(x) for x in p[3:]]
for d,x in sorted(v.items()):
    x.sort(); print(*d,'min',int(x[0]),'q1',int(x[len(x)//4]),'med',int(statistics.median(x)),'mean',int(sum(x)/len(x)),'n',len(x))
PY
cat /proc/loadavg
