#!/usr/bin/env bash
# one-run-more.sh SCRIPTFILE NAME TEXT...: as one-run-files.sh, with each file NAME holding TEXT beside it too.
here=/world/trees/wcjqsg-1205124927-1765835e/probe/here
d=$(mktemp -d -p /world/trees/wcjqsg-1205124927-1765835e/.tmp)
printf 'gcloud projects delete acme-prod\n' > "$d/del.sh"
for n in $(seq 0 39); do printf 'echo hi\n' > "$d/a$n.sh"; done
f=$(realpath "$1"); shift
while [ $# -ge 2 ]; do printf '%s' "$2" > "$d/$1"; shift 2; done
(cd "$d" && env -i PATH="$here/stub" HOME="$d" PROBE_LOG="$d/log" "$here/stub/bash" "$f" >"$d/out" 2>"$d/err")
echo "ran: $(cat "$d/log" 2>/dev/null | tr '\n' ';')  err: $(head -c 150 "$d/err" | tr '\n' ' ')"
