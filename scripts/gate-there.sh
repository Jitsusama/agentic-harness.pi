#!/usr/bin/env bash
# Has a cloud room judge a commit for the merge gate, from a machine
# that is none. merge-gate.sh hands it the head's full commit wherever
# it doesn't stand on a room, and lent-check.sh the commit checked out;
# run alone, from a checkout of the harness, it takes the same:
#
#   bash scripts/gate-there.sh SHA
#
# Until 5 December the gate on optimus took only a check nix-offload's
# keeper kept of a run on a lent builder, so every harness change
# checked from optimus asked the lender for a builder: one did at
# 01:30Z that day, got none, and its checks were then run on optimus
# (K205V7). Joel, 4 December: "WE SHOULD NOT HAVE BUILDERS ANYMORE! ...
# EVERY CLOUD NODE SHOULD BE ABLE TO DO EVERYTHING!" A room already runs
# the whole gate itself (gate-here.sh). So a machine that is no room
# asks its node to run that gate on one, with `mycelium run --need
# cloud`, and takes the room's answer as the gate's own. Nothing is
# built, checked or borrowed here, and no lender is asked.
#
# The room is sent gate-there-run.sh's text as this install has it, the
# origin's address and the commit, and nothing of the checkout: it
# takes the commit from origin by its id and runs main's own gate on
# it. So only a commit origin holds can be judged, which a change put up
# for review is. No pass is kept: a merge asked again is judged again,
# and there is no kept pass to forge.
#
# What it holds against a session is what a room's own gate holds
# (gate-here.sh): the node runs it on a room as the account every lane
# there runs as, so it is as strong as the room's own bar and no
# stronger, where the keeper's record was one no fenced session could
# write. ISXEG8 keeps that risk; closing it is the room's fence, not
# this script.
#
# A room's gate takes minutes (about 7 for a small change on 4
# December, 15 where test:host runs), so this machine's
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
# Where a session on such a machine merges instead, said with each refusal.
road="Merge it from a session on a cloud room, where the gate runs its checks itself"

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
if ! origin=$(git remote get-url origin 2> /dev/null); then
  echo "gate-there: $PWD has no origin, so no room can be told where $sha is. Run it from a checkout of the harness." >&2
  exit 1
fi
# A room signs in to no forge, so it reads origin over HTTPS, whatever
# way this checkout reaches it.
case $origin in
  git@*:*)
    at=${origin#git@}
    url=https://${at%%:*}/${at#*:}
    ;;
  ssh://git@*) url=https://${origin#ssh://git@} ;;
  *) url=$origin ;;
esac
# One plain word, so nothing in an address a checkout's config names is
# read by a shell on the way.
if [[ ! $url =~ ^https://[A-Za-z0-9._/-]+$ ]]; then
  printf '%s\n' "gate-there: origin, $origin, isn't an address a room can read over HTTPS, so none is asked to judge $sha. $road." | shown >&2
  exit 1
fi
if ! command -v mycelium > /dev/null; then
  echo "gate-there: this machine is no cloud room and has no mycelium to ask one with, so nothing can judge $sha. $road." >&2
  exit 1
fi

program=$(< "$here/gate-there-run.sh")
# All of it to stderr, the room's words too: review_offer merge gives a
# refusal's reason from stderr where it holds anything, and the reason
# is what the room's gate said.
echo "gate-there: this machine is no cloud room, so one judges $sha from $url" >&2
set +e
mycelium --realm "${MYCELIUM_REALM:-work}" run --need cloud --lasts "$GATE_THERE_LASTS" \
  --folder /tmp -- bash -c "$program" gate-there-run "$url" "$sha" < /dev/null 2>&1 | shown >&2
status=${PIPESTATUS[0]}
set -e
if [[ $status == 0 ]]; then
  echo "gate-there: a room's gate passed $sha" >&2
  exit 0
fi
if [[ $status == "$COULD_NOT_RUN" ]]; then
  echo "gate-there: the node could run nothing on a room (mycelium run ended $status), so nothing judged $sha." >&2
  echo "Ask again once a room stands. $road." >&2
  exit 1
fi
echo "gate-there: a room's gate ended $status at $sha, so it doesn't merge. What it said is above." >&2
exit 1
