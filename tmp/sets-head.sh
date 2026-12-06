#!/usr/bin/env bash
# sets-head.sh DIR TAG: one tree (probe/DIR) over the eight sets, four tools.
cd /world/trees/wcjqsg-1205124927-1765835e/probe/here
for kind in "judge out" "as-main main" "asks asks" "asks-file asksf"; do ./run-set.sh $kind 8 $1:$2; done
