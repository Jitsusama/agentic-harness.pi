#!/usr/bin/env bash
# pack.sh: makes carry-work.tar.gz from the lane folder (run from it).
cd /world/trees/wcjqsg-1205124927-1765835e || exit 1
{ find .tmp -maxdepth 1 -type f \( -name '*.py' -o -name '*.sh' -o -name '*.md' -o -name '*.json' -o -name '*.txt' -o -name '*.list' -o -name '*.keep' -o -name 'breaks*.log' \); echo .tmp/body; echo .tmp/b11-0497; echo .tmp/round7-answers; echo logs; ls msg-*.txt; echo env.sh; } | grep -v '/raw\|/echo\|/tmp' | sort -u > .tmp/carry-work.list
tar -czf carry-work.tar.gz -T .tmp/carry-work.list && ls -l carry-work.tar.gz carry-probe.tar.gz | awk '{print $5, $9}'
