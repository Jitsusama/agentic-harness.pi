#!/usr/bin/env bash
# rounds-far.sh ROUNDS DIR...: cost-far.mts for each DIR in turn, ROUNDS times, so load falls on each alike.
cd /world/trees/wcjqsg-1205124927-1765835e/probe
rounds=$1; shift
for r in $(seq 1 $rounds); do for d in "$@"; do node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --stack-size=4000 cost-far.mts $d 2 | grep "cpu ms"; done; done | awk '{d=$1; for(i=4;i<=NF;i++){n[d]++; s[d]+=$i; if(!(d in m)||$i<m[d])m[d]=$i}} END{for(d in m) printf "%s min %d mean %d n %d\n", d, m[d], s[d]/n[d], n[d]}'
cat /proc/loadavg
