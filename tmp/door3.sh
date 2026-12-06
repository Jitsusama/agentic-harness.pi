#!/usr/bin/env bash
# door3.sh: the door's probed calls on main's guard (mainfix), the base 16161a9d and the merged head 8cff13dd.
lane=/world/trees/wcjqsg-1205124927-1765835e
cd $lane/probe
for pair in mainfix:door-edc2e7fe probe/h3-f84:door-16161a9d harness3:door-8cff13dd; do
  node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --stack-size=4000 run-any.mts $lane/${pair%%:*} ${pair##*:} &
done
wait
node compare-stacked.mjs door-edc2e7fe door-8cff13dd > compare-door-main-8cff13dd.txt
node compare-stacked.mjs door-16161a9d door-8cff13dd > compare-door-base-8cff13dd.txt
node compare-stacked.mjs door-edc2e7fe door-16161a9d > compare-door-main-16161a9d.txt
head -4 compare-door-main-8cff13dd.txt compare-door-base-8cff13dd.txt compare-door-main-16161a9d.txt | cut -c1-200
grep -h "^NOW REFUSED\|^NO LONGER\|^GONE\|^LET BY\|REFUSED" compare-door-*-8cff13dd.txt compare-door-main-16161a9d.txt | cut -c1-160
