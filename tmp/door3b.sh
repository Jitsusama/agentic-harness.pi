#!/usr/bin/env bash
# door3.sh BASETAG HEADTAG: the door's probed calls on main's guard (mainfix), the base $1 and the merged head $2.
lane=/world/trees/wcjqsg-1205124927-1765835e
cd $lane/probe
for pair in mainfix:door-edc2e7fe probe/h3-f84:door-$1 harness3:door-$2; do
  node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --stack-size=4000 run-any.mts $lane/${pair%%:*} ${pair##*:} &
done
wait
node compare-stacked.mjs door-edc2e7fe door-$2 > compare-door-main-$2.txt
node compare-stacked.mjs door-$1 door-$2 > compare-door-base-$2.txt
node compare-stacked.mjs door-edc2e7fe door-$1 > compare-door-main-$1.txt
head -4 compare-door-main-$2.txt compare-door-base-$2.txt compare-door-main-$1.txt | cut -c1-200
grep -h "^NOW REFUSED\|^NO LONGER\|^GONE\|^LET BY\|REFUSED" compare-door-*-$2.txt compare-door-main-$1.txt | cut -c1-160
