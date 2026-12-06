#!/usr/bin/env bash
# sets-one.sh DIR TAG: the judge and the two asks tools over the eight sets for probe/DIR, kept under TAG.
cd /world/trees/wcjqsg-1205124927-1765835e/probe/here
for kind in "judge out" "asks asks" "asks-file asksf"; do ./run-set.sh $kind 8 $1:$2; done
