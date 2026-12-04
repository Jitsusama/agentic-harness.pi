#!/usr/bin/env bash
# The harness's merge gate for what Biome and the counts don't judge: the
# type check, knip, the tests a change reaches and the load check, at the
# very commit that merges. merge-gate.sh hands it the head's full commit
# once its own checks have passed, and it hands that on to host-gate.sh;
# run alone, it takes the same:
#
#   bash ~/.local/share/pi-packages/github.com/Jitsusama/agentic-harness.pi/current/scripts/lent-check-gate.sh SHA
#
# Before it, nothing at merge ran them, and the repository has no hosted
# CI, so a change whose last commit came after its author's `pnpm check`
# merged with them unrun at its head: #2310 on 27 November named tsc,
# knip and tests/package at an earlier head (CGFUHT, 3 December).
#
# A change of markdown alone merges as before, since none of the four
# reads it. Any other merges only once scripts/lent-check.sh has run
# scripts/lent-check-run.sh at that very commit, against the commit the
# change was cut from, and it passed. The gate only reads what
# nix-offload's keeper kept of that run (`nix-offload passed ran SHA`), as
# host-gate.sh does, since review_offer gives a gate five minutes. Only
# the keeper writes that record, so a fenced session can't forge one, and
# only a kept run whose words are exactly the ones lent-check-words.sh
# makes here counts: the base among them, so a run against an older base,
# which chose fewer tests, doesn't. A switch that moves the system's bash
# asks for the run again, which takes minutes, not host-gate's hour, so
# no earlier generation's bash is looked for. A refusal says the command
# that clears it.
set -euo pipefail

# The changed paths are read whole with mapfile -d, which came in bash 4.4.
if ((BASH_VERSINFO[0] < 4 || (BASH_VERSINFO[0] == 4 && BASH_VERSINFO[1] < 4))); then
  echo "lent-check-gate: bash $BASH_VERSION can't read the changed paths whole, which needs bash 4.4." >&2
  echo "Run it with a newer bash, as the dev shell's, then merge again." >&2
  exit 1
fi

sha=${1:?Name the commit to merge: lent-check-gate.sh SHA}
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# The runner beside this gate, the install's when the install runs it.
runner="$here/lent-check.sh"
# What nix-offload says when this machine runs no keeper.
NO_KEEPER=69
# A path of markdown, which none of the check's parts reads.
prose='\.md$'

# What changed is read from the gate's own store of hashed objects, as
# host-gate.sh reads it, never from the checkout.
# shellcheck source=gate-objects.sh
source "$here/gate-objects.sh"
gate_objects lent-check-gate "$sha"
listed=$(mktemp "$gate_home/listed.XXXXXX")
trap 'rm -f "$listed"' EXIT
# exec replaces this shell, so its EXIT trap would never run: the list
# goes first. host-gate is given the commit judged here.
hand_on() {
  rm -f "$listed"
  trap - EXIT
  exec bash "$here/host-gate.sh" "$head_id"
}
base=$(stored -c core.commitGraph=false merge-base "$main_id" "$head_id")
stored -c core.commitGraph=false diff -z --name-only --no-renames "$base" "$head_id" > "$listed"
mapfile -d '' -t changed < "$listed"
read=()
for path in ${changed[@]+"${changed[@]}"}; do
  if [[ ! $path =~ $prose ]]; then read+=("$path"); fi
done
if [[ ${#read[@]} == 0 ]]; then
  echo "lent-check-gate: $sha changes only markdown, which the check doesn't read, so it isn't needed"
  hand_on
fi

# shellcheck source=lent-check-words.sh
source "$here/lent-check-words.sh"
lent_check_words "$base"
wanted=$(lent_check_ran)

why=""
clear="Clear it from a harness checkout of $sha: bash $runner, or inside the agent fence the command it prints"
set +e
ran=$(nix-offload passed ran "$head_id")
kept=$?
set -e
if [[ $kept == "$NO_KEEPER" ]]; then
  why="this machine runs no nix-offload keeper, so no check can be taken as passed"
  clear="Merge it from a machine that runs one"
elif [[ $kept != 0 ]]; then
  why="nix-offload couldn't say what passed at $sha (it exited $kept)"
elif [[ -z $ran ]]; then
  why="nothing checked it at $sha and passed"
elif grep -qF -- "$wanted" <<< "$ran"; then
  echo "lent-check-gate: the check passed at $sha against $base"
  hand_on
else
  why="what passed at $sha isn't the check against $base with this machine's bash"
fi

echo "lent-check-gate: $sha changes ${#read[@]} path(s) the check reads, such as $(printf '%q' "${read[0]}" | shown), and $why." >&2
echo "$clear." >&2
exit 1
