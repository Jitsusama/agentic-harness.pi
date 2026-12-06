#!/usr/bin/env bash
# sets-r10.sh HEADTAG: base 16161a9d (probe/h3-f84) and the merged head (probe/h3w) over the eight sets, four tools.
cd /world/trees/wcjqsg-1205124927-1765835e/probe/here
for kind in "judge out" "as-main main" "asks asks" "asks-file asksf"; do ./run-set.sh $kind 8 h3-f84:16161a9d h3w:$1; done
