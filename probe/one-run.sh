#!/usr/bin/env bash
# one-run.sh SCRIPTFILE: runs it under bash with the stand-in gcloud and prints what it logged.
here=/world/trees/wcjqsg-1205124927-1765835e/probe/here
d=$(mktemp -d -p /world/trees/wcjqsg-1205124927-1765835e/.tmp)
f=$(realpath "$1"); (cd "$d" && env -i PATH="$here/stub" HOME="$d" PROBE_LOG="$d/log" "$here/stub/bash" "$f" >"$d/out" 2>"$d/err")
echo "ran: $(cat "$d/log" 2>/dev/null | tr '\n' ';')  err: $(head -c 150 "$d/err" | tr '\n' ' ')"
