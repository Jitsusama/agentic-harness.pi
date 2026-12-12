#!/usr/bin/env bash
# Has a cloud room judge a commit for the merge gate, from a machine
# that is none. merge-gate.sh hands it the head's full commit wherever
# it doesn't stand on a room, and lent-check.sh the commit checked out;
# run alone, from a checkout of the harness, it takes the same:
#
#   bash scripts/gate-there.sh SHA
#
# Until 5 December the gate on the desktop took only a check
# nix-offload's keeper kept of a run on a lent builder, so every harness
# change checked from there asked the lender for a builder: one did at
# 01:30Z that day, got none, and its checks were then run on the desktop
# (K205V7). Joel, 4 December: "WE SHOULD NOT HAVE BUILDERS ANYMORE! ...
# EVERY CLOUD NODE SHOULD BE ABLE TO DO EVERYTHING!" A room already runs
# the whole gate itself (gate-here.sh). So a machine that is no room
# asks its node to run that gate on one, with `mycelium run --need
# cloud`, and takes the room's answer as the gate's own. Nothing is
# built, checked or borrowed here, and no lender is asked.
#
# The room is sent gate-there-run.sh's text as this install has it, the
# harness's address and the commit, and nothing of the checkout: it
# takes the commit from there by its id and runs main's own gate on it.
# So only a commit origin holds can be judged, which a change put up
# for review is. The address is the harness's own, named below, never
# the checkout's: a checkout's config is a session's to write, and one
# naming a repository of its own would have the room take main's gate
# from it. No pass is kept: a merge asked again is judged again, and
# there is no kept pass to forge. The room's word counts with its exit:
# a run that ends 0 without the line the program closes on judged
# nothing.
#
# A change pi hosts run is tested on the runtime this machine's hosts
# are proven on, so its path goes too, and the room brings it; a
# machine with no such runtime sends none, and the room's gate then
# refuses such a change, saying so.
#
# What it holds against a session is what a room's own gate holds
# (gate-here.sh): the node runs it on a room as the account every lane
# there runs as, so it is as strong as the room's own bar and no
# stronger, where the keeper's record was one no fenced session could
# write. ISXEG8 keeps that risk; closing it is the room's fence, not
# this script.
#
# A room's gate takes minutes (about 7 for a small change on 4
# December, 16 to 28 where test:host runs), so this machine's
# `review.merge.gates` entry names its time, as a room's does:
# `{ "command": "bash .../scripts/merge-gate.sh", "minutes": 90 }`.
set -euo pipefail

sha=${1:?Name the commit to judge: gate-there.sh SHA}
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shown, for what a room's run says of a head's own files.
# shellcheck source=gate-objects.sh
source "$here/gate-objects.sh"

# How long the room's run may last, said to the node so it is placed on
# no room that leaves sooner: the most a room's gate is given.
GATE_THERE_LASTS=90m
# What `mycelium run` ends with when the command couldn't run at all.
COULD_NOT_RUN=255
# What it ends with when the room it reached took no gate: its cores
# taken, as the room's door said, or a door that could not answer
# (gate-there-run.sh ends 75 for those alone; sysexits' EX_TEMPFAIL,
# which mycelium itself ends a run with that names its cores and finds
# none free). Nothing judged the commit, and a later asking may find a
# room free, so it is asked again: GATE_THERE_ASKS times in all,
# GATE_THERE_ASKS_AFTER seconds apart, about ten minutes of the ninety
# the entry names. Until 6 December a 75 read as a gate that refused
# the commit. The run names no cores to the node yet: on that day one
# room of 49 said its runs in hand, and a node sends a cores run only
# to a room that does (KP0L6A).
TURNED_AWAY=75
GATE_THERE_ASKS=10
GATE_THERE_ASKS_AFTER=60
# Where a session on such a machine merges instead, said with each refusal.
road="Merge it from a session on a cloud room, where the gate runs its checks itself"
# Where the harness is, as a room reads it: over HTTPS, signed in to no
# forge. It is the repository gate-objects.sh's GATE_FOLDER names a
# folder of, so the two turn together.
GATE_ORIGIN=https://github.com/Jitsusama/agentic-harness.pi.git
url=$GATE_ORIGIN

# A run a machine asked a room for that finds itself here was placed on
# no room, and asking again from here would never end.
if [[ -n ${GATE_THERE_JUDGING:-} ]]; then
  echo "gate-there: the node ran this on $(hostname 2> /dev/null || echo a machine with no name), which is no cloud room, so nothing judged $sha. $road." >&2
  exit 1
fi
if [[ ! $sha =~ ^[0-9a-f]{40}$ ]]; then
  printf '%s\n' "gate-there: $sha isn't a commit's full id, so no room is asked to judge it." | shown >&2
  exit 1
fi
realm=${MYCELIUM_REALM:-work}
if [[ ! $realm =~ ^[a-z0-9][a-z0-9-]*$ ]]; then
  printf '%s\n' "gate-there: MYCELIUM_REALM, $realm, isn't a realm's name, so no room is asked to judge $sha." | shown >&2
  exit 1
fi
if ! command -v mycelium > /dev/null; then
  echo "gate-there: this machine is no cloud room and has no mycelium to ask one with, so nothing can judge $sha. $road." >&2
  exit 1
fi
# The runtime this machine's hosts are proven on, as host-gate.sh finds
# it, for the room to test a change pi hosts run on; none where the
# machine has none, or names one outside the store.
runtime=$(readlink -f "${PI_HOST_RUNTIME:-${XDG_STATE_HOME:-$HOME/.local/state}/pi-host/runtime}" 2> /dev/null) || runtime=""
more=()
if [[ $runtime =~ ^/nix/store/[a-z0-9]{32}-[A-Za-z0-9._+-]+$ && -e $runtime ]]; then
  more=("$runtime")
fi
# The folder of origin's repository the package is in, where the gate
# reads it from one (GATE_FOLDER in gate-objects.sh), after the runtime,
# whose place `-` holds where this machine has none to send.
if [[ -n $GATE_FOLDER ]]; then
  more=("${more[0]:--}" "$GATE_FOLDER")
fi

program=$(< "$here/gate-there-run.sh")
# All of it to stderr, the room's words too: review_offer merge gives a
# refusal's reason from stderr where it holds anything, and the reason
# is what the room's gate said.
echo "gate-there: this machine is no cloud room, so one judges $sha from $url" >&2
# Said first, as the gate's clock would otherwise stop it with advice
# that leads through ten, twenty and forty minutes.
echo "gate-there: that takes 7 to 30 minutes, so this machine's review.merge.gates entry for the harness needs \"minutes\": 90" >&2
said=$(mktemp)
trap 'rm -f "$said"' EXIT
asking=1
while true; do
  : > "$said"
  # A line at a time, so what the room says shows as it says it and a
  # run stopped part-way has shown what came before.
  set +e
  mycelium --realm "$realm" run --need cloud --lasts "$GATE_THERE_LASTS" \
    --folder /tmp -- bash -c "$program" gate-there-run "$url" "$sha" ${more[@]+"${more[@]}"} < /dev/null 2>&1 |
    while IFS= read -r line || [[ -n $line ]]; do
      # A link that ends its lines as a terminal does still says the word.
      line=${line%$'\r'}
      printf '%s\n' "$line" >> "$said"
      printf '%s\n' "$line" | shown >&2
    done
  status=${PIPESTATUS[0]}
  set -e
  [[ $status == "$TURNED_AWAY" ]] || break
  if ((asking >= GATE_THERE_ASKS)); then
    echo "gate-there: no room took the gate in $asking askings (mycelium run ended $status each time; what each room said is above), so nothing judged $sha." >&2
    echo "Ask again once a room has cores free. $road." >&2
    exit 1
  fi
  echo "gate-there: the room asked took no gate now (mycelium run ended $status; what it said is above), so nothing has judged $sha yet. Asking again in $GATE_THERE_ASKS_AFTER s: asking $asking of $GATE_THERE_ASKS took none." >&2
  sleep "$GATE_THERE_ASKS_AFTER"
  asking=$((asking + 1))
done
if [[ $status == 0 ]]; then
  if grep -qxF "gate-there-run: main's gate passed $sha" "$said"; then
    echo "gate-there: a room's gate passed $sha" >&2
    exit 0
  fi
  echo "gate-there: the run ended 0 without the room saying its gate passed $sha, so nothing judged it." >&2
  exit 1
fi
if [[ $status == "$COULD_NOT_RUN" ]]; then
  echo "gate-there: the node could run nothing on a room (mycelium run ended $status), so nothing judged $sha." >&2
  echo "Ask again once a room stands. $road." >&2
  exit 1
fi
echo "gate-there: a room's gate ended $status at $sha, so it doesn't merge. What it said is above; the room keeps nothing of the run." >&2
exit 1
