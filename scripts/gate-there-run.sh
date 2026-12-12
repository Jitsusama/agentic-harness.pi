#!/usr/bin/env bash
# What a cloud room runs to judge a commit for a machine that is none.
# gate-there.sh sends this file's text there as the program of a
# `bash -c`, with the harness's address, the commit and, where the
# asking machine has one, the runtime its hosts are proven on, so a room
# needs no harness of its own to run it:
#
#   bash scripts/gate-there-run.sh URL SHA [RUNTIME [FOLDER]]
#
# FOLDER is the folder of that repository the package is in, sent only
# where the asking gate reads it from one (GATE_FOLDER in
# gate-objects.sh); RUNTIME is then `-` where there is none to name.
# The package is installed, and the gate run, from that folder, and
# main's gate is taken from main's copy of it.
#
# In a folder of its own under /tmp it checks the commit out from URL,
# installs its dependencies with none of their scripts run, as the gate
# needs only the Biome the commit pins there, and runs merge-gate.sh on
# it. The gate that runs is main's, laid out apart from the checkout
# once the install is done, never the commit's own: a head that rewrote
# the gate would otherwise pass itself. Main's gate decides what runs
# and judges Biome and the counts itself; the check and test:host it
# then runs are the commit's own files, run as this account, as on any
# room, so it holds what a room's own gate holds and no more
# (gate-here.sh). The gate fetches the commit again into its own store,
# by its id, and judges only that. A commit origin doesn't hold can't be
# judged, so the branch is pushed first.
#
# The folder goes as this ends, however it ends, with all the run said
# into it, so a refusal ends on what failed. One a killed run left is
# swept by a later run, three hours on. Under /tmp, since the tests the
# gate runs open Unix sockets under their temporary folder, and a longer
# path passes what a socket's may be.
set -euo pipefail

url=${1:?gate-there-run.sh URL SHA [RUNTIME [FOLDER]]}
sha=${2:?gate-there-run.sh URL SHA [RUNTIME [FOLDER]]}
runtime=${3:-}
folder=${4:-}
[[ $runtime != - ]] || runtime=""
# Plain names only, so it is a folder inside the checkout and no option
# to what reads it.
if [[ -n $folder && ! $folder =~ ^[A-Za-z0-9_][A-Za-z0-9._-]*(/[A-Za-z0-9_][A-Za-z0-9._-]*)*$ ]]; then
  echo "gate-there-run: $folder names no folder of a repository, so nothing judged $sha." >&2
  exit 1
fi
# The words it was started with, for starting itself again.
words=("$url" "$sha")
[[ -z $runtime ]] || words+=("$runtime")
[[ -z $folder ]] || words=("$url" "$sha" "${runtime:--}" "$folder")

# Only on a cloud room, by the name gate-room.sh knows one by, said
# before anything is fetched or installed: a run the node placed
# elsewhere judges nothing, and a person's machine checks nothing.
name=$(hostname 2> /dev/null || echo a machine with no name)
if [[ $name != v2s-gcp-provider-* ]]; then
  echo "gate-there-run: the node ran this on $name, which is no cloud room, so nothing judged $sha." >&2
  exit 1
fi

# The room's door for heavy starts, where the room has one (pick-room,
# laid on a room by hand, so not on every one): a run goes through it
# saying its cores and starts only where they fit, or is turned away
# with 75. A gate runs four unit files at once, or as many host files
# as vitest.config.ts lets a machine of 64 cores or more run
# (MOST_PROCESS_WORKERS), so it says sixteen; a smaller room runs eight
# and is asked for more than it uses, which errs towards a gate that
# waits. tests/package/suites/lanes-run-in-one-vitest.test.ts holds
# the two figures together. Asked first, starting nothing,
# so a full room answers before anything is fetched or brought; and
# the gate is then started through it, since the room may have filled
# meanwhile. A room with no door runs the gate as before.
#
# This program ends 75 only where nothing judged the commit and a later
# asking may: turned away, or a door that ended any other way without
# starting the gate, which is no word on the commit either. The asking
# machine asks again on it (gate-there.sh), so a gate's own 75 ends 1
# below. GATE_THERE_DOOR names another door only for a test's stand-in.
GATE_CORES=16
TURNED_AWAY=75
door=${GATE_THERE_DOOR:-/world/trees/.room/bin/pick-room}
through=0
[[ ! -x $door ]] || through=1
# Ends as a room that judged nothing, the door having ended `$1`.
unjudged() {
  if (($1 == TURNED_AWAY)); then
    echo "gate-there-run: $name has no $GATE_CORES cores free for a gate now, as its door said, so nothing judged $sha." >&2
  else
    echo "gate-there-run: the door of $name ended $1 and started no gate, so nothing judged $sha." >&2
  fi
  exit "$TURNED_AWAY"
}
if [[ -z ${GATE_THERE_INSIDE:-} ]] && ((through)); then
  fits=0
  "$door" --cores "$GATE_CORES" --check >&2 || fits=$?
  ((fits == 0)) || unjudged "$fits"
fi

# node, pnpm and gcc as a room's kit has them, else nixpkgs' own with
# its git, as gate-here.sh takes them for a run on a room. It starts
# itself again among them as it was started: from its text, as
# gate-there.sh sends it, or from its file.
if [[ -z ${GATE_THERE_INSIDE:-} ]] &&
  ! { command -v node > /dev/null && command -v pnpm > /dev/null && command -v gcc > /dev/null; }; then
  again=(bash "$0")
  if [[ -n ${BASH_EXECUTION_STRING:-} ]]; then
    again=(bash -c "$BASH_EXECUTION_STRING" "$0")
  fi
  GATE_THERE_INSIDE=1 exec nix shell --option tarball-ttl 86400 \
    nixpkgs#nodejs_24 nixpkgs#pnpm nixpkgs#gcc nixpkgs#git -c "${again[@]}" "${words[@]}"
fi

echo "gate-there-run: judging $sha on $name"
# What a run killed outright left, three hours on, as gate-here.sh
# sweeps its own.
find /tmp -maxdepth 1 -name 'gate-there.*' -user "$(id -u)" -mmin +180 \
  -exec chmod -R u+w {} + -exec rm -rf {} + 2> /dev/null || true
tree=$(mktemp -d /tmp/gate-there.XXXXXX)
# A test can leave a folder it took its own write bit from.
trap 'chmod -R u+w "$tree" 2> /dev/null || true; rm -rf "$tree"' EXIT
git init -q "$tree/head"
cd "$tree/head"
git remote add origin "$url"
if ! git fetch -q --no-tags origin main; then
  echo "gate-there-run: $url gave no main to take the gate from, so nothing judged $sha." >&2
  exit 1
fi
main=$(git rev-parse FETCH_HEAD)
if ! git fetch -q --no-tags origin "$sha"; then
  echo "gate-there-run: $url holds no commit $sha, so nothing judged it. Push its branch, then ask again." >&2
  exit 1
fi
git checkout -q --detach "$sha"
# The package's top, which the gate runs from, and main's own, which
# the gate is taken from.
from=$main
if [[ -n $folder ]]; then
  from=$main:$folder
  if ! git cat-file -e "$main:$folder/scripts/merge-gate.sh" 2> /dev/null; then
    echo "gate-there-run: main's $main holds no gate under $folder, the folder the asking machine's gate reads the package from, so nothing judged $sha. That is the gate's to mend, not the branch's." >&2
    exit 1
  fi
  # Asked of the commit's own entry, as the gate asks (folder_of in
  # gate-objects.sh): a link or a submodule there, or part-way down to
  # it, is no folder, though the checkout shows one.
  if [[ $(git ls-tree --format='%(objectmode)' "$sha" -- "$folder") != 040000 ]]; then
    echo "gate-there-run: $sha holds no folder $folder, where the package is on main, so nothing judged it. Rebase the branch on origin/main, push, then ask again." >&2
    exit 1
  fi
  cd "$tree/head/$folder"
elif ! git cat-file -e "$main:scripts/merge-gate.sh" 2> /dev/null; then
  # This program is the asking machine's own text, sent as it was when
  # that machine's harness was built, so once main keeps the package in
  # a folder a machine behind it sends none.
  echo "gate-there-run: main's $main holds no gate at the repository's top, and the asking machine's gate names no folder to find it in, so nothing judged $sha. That machine's harness is older than main: update it, or ask from a checkout of the branch rebased on origin/main." >&2
  exit 1
fi
# None of the commit's own scripts run here: the gate's own checkout
# installs again for the check, where they may.
if ! pnpm install --frozen-lockfile --ignore-scripts > "$tree/install.log" 2>&1; then
  tail -n 20 "$tree/install.log" >&2
  echo "gate-there-run: the dependencies of $sha didn't install, so nothing judged it." >&2
  exit 1
fi
mkdir "$tree/gate"
git -C "$tree/head" archive "$from" scripts | tar -x -C "$tree/gate"
# The runtime a change pi hosts run is tested on: the asking machine's,
# brought here when this room holds none of it. One that can't be had is
# left unnamed, and host-gate.sh then refuses such a change, saying so.
if [[ $runtime =~ ^/nix/store/[a-z0-9]{32}-[A-Za-z0-9._+-]+$ ]]; then
  if [[ -e $runtime ]] || nix-store -r "$runtime" > "$tree/runtime.log" 2>&1; then
    export PI_HOST_RUNTIME=$runtime
  else
    # What Nix said, so a room whose fence lets no door to Nix through
    # (Landlock's "Permission denied", or no socket at all) reads apart
    # from a path no cache it reads holds.
    tail -n 5 "$tree/runtime.log" >&2
    echo "gate-there-run: this room couldn't bring $runtime, so a change pi hosts run can't be tested here. Where Nix said it couldn't connect, the room's launcher laid a fence with no door to Nix, as a strict run's is unless the launcher asks for one: ask again, and a room whose launcher does may take it." >&2
  fi
fi
# The gate keeps its store and its checkouts under pi's state folder,
# which the fence the node runs this in keeps read-only: the first run
# asked from the desktop ended there, on 5 December. So its state is this
# run's own, in the folder that goes with it; nothing of it is read by
# a later run, since a room keeps no pass.
#
# GATE_THERE_JUDGING is said to the gate, so one that finds itself on no
# room after all refuses rather than asks for a room again, and again
# from there.
gate=(bash "$tree/gate/scripts/merge-gate.sh" "$sha")
if ((through)); then
  # The gate says that it started, in a file of this run's own, so a
  # door that ends without running it, whatever it ends with, 0 too,
  # never reads as the gate's word.
  starts=": > \"\$1\"; shift; exec \"\$@\""
  gate=("$door" --cores "$GATE_CORES" --name "gate-there-${sha:0:12}" --
    bash -c "$starts" gate-there-started "$tree/started" "${gate[@]}")
fi
ended=0
XDG_STATE_HOME="$tree/state" GATE_THERE_JUDGING=1 "${gate[@]}" || ended=$?
if ((through)) && [[ ! -e $tree/started ]]; then
  unjudged "$ended"
fi
if ((ended == 0)); then
  echo "gate-there-run: main's gate passed $sha"
  exit 0
fi
# What the checks said goes with the folder, so what failed is said
# last, where a refused merge shows it: each test that failed, and how
# the check ended.
for log in "$tree"/state/pi/agentic-harness.pi/merge-gate/here/*.log; do
  [[ -e $log ]] || continue
  echo "gate-there-run: from $(basename "$log"):" >&2
  grep -E '^ FAIL |^lent-check-run: |^host-gate: |^ +Tests ' "$log" | sort -u | tail -n 15 | cut -c1-220 >&2 || true
done
echo "gate-there-run: main's gate ended $ended at $sha" >&2
# 75 is this program's word for a room that judged nothing.
((ended != TURNED_AWAY)) || ended=1
exit "$ended"
