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
# merge-gate.sh reaches this gate only on a cloud room, since on any
# other machine it has a room judge the commit (gate-there.sh), and a
# room runs the check itself, below. What follows of a keeper is how
# this script still answers run alone on a machine that has one, from
# when a lent builder ran the check: nothing makes such a run now, so
# there it refuses, saying to ask through merge-gate.sh.
#
# A change merged only once scripts/lent-check-run.sh had run at that
# very commit on a lent builder, against the commit the change was cut
# from, and passed. The gate only reads what nix-offload's keeper kept
# of that run (`nix-offload passed ran SHA`), as host-gate.sh does,
# since review_offer gives a gate five minutes. Only
# the keeper writes that record, so a fenced session can't forge one, and
# only a kept run whose words are exactly the ones lent-check-words.sh
# makes here counts: the base among them, so a run against an older base,
# which chose fewer tests, doesn't. A switch that moves the system's bash
# asks for the run again, which takes minutes, not host-gate's hour, so
# no earlier generation's bash is looked for. A refusal says the command
# that clears it. A change of markdown alone asks for it too: the rules
# under tests/package read the skills, the docs and every folder's note
# (1OGSE7's council on #2728, D). Nothing lets a merge past an outage
# of the keeper or of every lender, since a lever any session can pull
# undoes the gate: harness merges wait, and the refusal names the one who
# mends it (1OGSE7's ruling of 3 December, on its council's E for #2718).
#
# A cloud room runs no keeper and borrows no builder, so there the gate
# runs scripts/lent-check-run.sh itself, at the commit and against the
# same base, in a checkout it cuts from its own store, each time it is
# asked (gate-here.sh says why, and what it doesn't guard). That takes
# minutes, so a room's `review.merge.gates` entry names its time, as
# `{ "command": "bash .../scripts/merge-gate.sh", "minutes": 90 }`: the
# check was about two minutes of a room for a small change on 4 December,
# and host-gate.sh's run of test:host follows it in the same time.
set -euo pipefail

# The changed paths are read whole with mapfile -d, which came in bash 4.4.
if ((BASH_VERSINFO[0] < 4 || (BASH_VERSINFO[0] == 4 && BASH_VERSINFO[1] < 4))); then
  echo "lent-check-gate: bash $BASH_VERSION can't read the changed paths whole, which needs bash 4.4." >&2
  echo "Run it with a newer bash, as the dev shell's, then merge again." >&2
  exit 1
fi

sha=${1:?Name the commit to merge: lent-check-gate.sh SHA}
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# The gate beside this one, which has a cloud room judge a commit where
# this machine is none.
whole="$here/merge-gate.sh"
# What nix-offload says when this machine runs no keeper.
NO_KEEPER=69

# What changed is read from the gate's own store of hashed objects, as
# host-gate.sh reads it, never from the checkout.
# shellcheck source=gate-objects.sh
source "$here/gate-objects.sh"
# shellcheck source=gate-here.sh
source "$here/gate-here.sh"
gate_objects lent-check-gate "$sha"
# The commit as it was named, for a command a refusal prints, and as a
# line says it: with the folder's own commit after it where the gate
# reads the package from a folder.
asked=$sha
sha+=$(gate_as)
listed=$(mktemp "$gate_home/listed.XXXXXX")
trap 'gate_here_clear; rm -f "$listed"' EXIT
# exec replaces this shell, so its EXIT trap would never run: the list
# goes first. host-gate is given the commit judged here.
hand_on() {
  rm -f "$listed"
  trap - EXIT
  exec bash "$here/host-gate.sh" "$asked_id"
}
base=$(stored -c core.commitGraph=false merge-base "$main_id" "$head_id")
stored -c core.commitGraph=false diff -z --name-only --no-renames "$base" "$head_id" > "$listed"
mapfile -d '' -t changed < "$listed"
if [[ ${#changed[@]} == 0 ]]; then
  echo "lent-check-gate: $sha changes nothing beside $base, so there is nothing to check"
  hand_on
fi

# A keeper keeps a run by the commit asked, made at the repository's
# top. Where the gate reads the package from a folder no such run is the
# folder's: only a room's own run here counts, and off a room there is
# none to make.
if [[ -n $GATE_FOLDER ]] && ! gate_on_room; then
  echo "lent-check-gate: off a cloud room only a check a keeper kept could pass $asked, and one would be of the repository's top, not of $GATE_FOLDER, where the package is, so none is taken as passed." >&2
  echo "Ask through the whole gate, which has a cloud room judge it: bash $whole $asked_id" >&2
  exit 1
fi

# shellcheck source=lent-check-words.sh
source "$here/lent-check-words.sh"
lent_check_words "$base"
wanted=$(lent_check_ran)

why=""
clear="No lent builder runs that check any more. Ask from a harness checkout through the whole gate, which has a cloud room judge it: bash $whole $asked"
# Who mends nix-offload's keeper and lenders when they are out.
mends="An outage of nix-offload's keeper or its lenders holds every harness merge until 80ECO2 mends it"
# With a folder named no keeper is asked, whatever this room's
# nix-offload would answer, and the check runs here.
ran=""
kept=$NO_KEEPER
if [[ -z $GATE_FOLDER ]]; then
  set +e
  ran=$(nix-offload passed ran "$asked_id")
  kept=$?
  set -e
fi
if [[ $kept == "$NO_KEEPER" ]] && gate_on_room; then
  # The run finds its tools here, so it takes none of its own.
  gate_tools_here
  said=$gate_said/$asked_id.lent-check.log
  echo "lent-check-gate: this room runs no keeper, so the check runs here at $sha against $base"
  set +e
  gate_here "$said" ${gate_tools[@]+"${gate_tools[@]}"} \
    env LENT_CHECK_INSIDE=1 bash scripts/lent-check-run.sh "$base"
  ended=$?
  set -e
  if [[ $ended == 0 ]]; then
    echo "lent-check-gate: the check passed here at $sha against $base"
    hand_on
  fi
  gate_here_said "$said" >&2
  echo "lent-check-gate: the check run here at $sha against $base ended $ended, so it doesn't merge." >&2
  echo "All it said is in $said." >&2
  exit 1
elif [[ $kept == "$NO_KEEPER" ]]; then
  why="this machine runs no nix-offload keeper, so no check can be taken as passed"
  clear="Merge it from a machine that runs one, or from a cloud room, where the gate runs the check itself. $mends"
elif [[ $kept != 0 ]]; then
  why="nix-offload couldn't say what passed at $sha (it exited $kept)"
  clear="$clear. $mends"
elif [[ -z $ran ]]; then
  why="nothing checked it at $sha and passed"
elif grep -qF -- "$wanted" <<< "$ran"; then
  echo "lent-check-gate: the check passed at $sha against $base"
  hand_on
else
  why="what passed at $sha isn't the check against $base with this machine's bash"
fi

echo "lent-check-gate: $sha changes ${#changed[@]} path(s), such as $(printf '%q' "${changed[0]}" | shown), and $why." >&2
echo "$clear." >&2
exit 1
