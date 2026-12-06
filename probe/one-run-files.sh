#!/usr/bin/env bash
# one-run-files.sh SCRIPTFILE: as one-run.sh, with del.sh (the delete) and a0..a39.sh (echo hi) beside it.
here=/world/trees/wcjqsg-1205124927-1765835e/probe/here
d=$(mktemp -d -p /world/trees/wcjqsg-1205124927-1765835e/.tmp)
printf 'gcloud projects delete acme-prod\n' > "$d/del.sh"
for n in $(seq 0 39); do printf 'echo hi\n' > "$d/a$n.sh"; done
f=$(realpath "$1"); (cd "$d" && env -i PATH="$here/stub" HOME="$d" PROBE_LOG="$d/log" "$here/stub/bash" "$f" >"$d/out" 2>"$d/err")
echo "ran: $(cat "$d/log" 2>/dev/null | tr '\n' ';')  err: $(head -c 150 "$d/err" | tr '\n' ' ')"
