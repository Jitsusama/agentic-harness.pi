#!/usr/bin/env bash
# The harness's merge gate for what pi hosts load. merge-gate.sh, the
# `review.merge.gates` entry for github:Jitsusama/agentic-harness.pi that
# review_offer merge runs, hands it the head's full commit once Biome has
# passed; run alone, it takes the same:
#
#   bash ~/.local/share/pi-packages/github.com/Jitsusama/agentic-harness.pi/current/scripts/host-gate.sh SHA
#
# A change that touches nothing a host runs merges as before. One that does
# merges only once scripts/host-test-there.sh has run the whole of
# `pnpm test:host` at that very commit, on the runtime the hosts are proven
# on, and every case passed. pnpm check can't stand in: it skips the host
# cases wherever no runtime is installed. The gate only reads what
# nix-offload's keeper kept of that run (`nix-offload passed ran SHA`),
# since review_offer gives a gate five minutes and a run takes longer. Only
# the keeper writes that record, so a fenced session can't forge one, and
# only a kept run whose words are exactly the ones host-test-words.sh makes
# here, from this machine's tools now or from a system generation that
# was current at some time in the last EARLIER_HOURS, counts: the keeper keeps any
# program that passed, true included. A refusal says the command that
# clears it.
#
# A cloud room runs no keeper and borrows no builder, so there the gate
# runs the whole of `pnpm test:host` itself at the commit, in a checkout
# it cuts from its own store, each time it is asked (gate-here.sh says
# why, and what it doesn't guard). A room runs no hosts either, so it has
# no runtime until one is named: PI_HOST_RUNTIME, or the link, set to
# the runtime the desktop's hosts are proven on, which
# `nix-store -r STORE-PATH` brings from the builds the desktop shares.
# Whoever names it answers for its being that one. With eight files at
# once the suite took about 20 minutes of a room on 4 December, and
# with sixteen about nine of a room of 88 cores on 9 December, so a
# room's `review.merge.gates` entry names its time.
set -euo pipefail

# The changed paths are read whole with mapfile -d, which came in bash 4.4;
# macOS's own bash is 3.2, and there it would fail on the list.
if ((BASH_VERSINFO[0] < 4 || (BASH_VERSINFO[0] == 4 && BASH_VERSINFO[1] < 4))); then
  echo "host-gate: bash $BASH_VERSION can't read the changed paths whole, which needs bash 4.4." >&2
  echo "Run it with a newer bash, as the dev shell's, then merge again." >&2
  exit 1
fi

sha=${1:?Name the commit to merge: host-gate.sh SHA}
# The runner beside this gate, the install's when the install runs it: a
# branch's own copy can predate the runner the gate's records come from.
runner="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/host-test-there.sh"
state=${XDG_STATE_HOME:-$HOME/.local/state}
# What nix-offload says when this machine runs no keeper.
NO_KEEPER=69
# How far back a system generation's tools still count. A run sends the
# tools the machine had as it started, and a switch while it runs, or
# before its merge, moves them on: at 11:26 on 15 November that voided four
# hour-long runs of commits nothing had changed. A run on any generation
# current at some time in these hours counts, since each was its real set
# of tools; the runtime the hosts are proven on must still match. The
# generations are taken in number order, which a rollback breaks: after
# one, the gate can take tools a rollback replaced, as main's rule did.
EARLIER_HOURS=12
# Where the machine's system generations are, each a system-N-link. Only
# root can add one there, so a generation's tools are ones the machine
# really switched to; its per-user tools are read from the generation's
# own closure, never from the account's profiles, which any agent of the
# account could write, and its age is the link's own (ISXEG8, 15
# November). A folder this account could write is taken as none.
generations=${HOST_GATE_GENERATIONS:-/nix/var/nix/profiles}

# What a host runs, and what decides how test:host runs it: the host
# program and the stripped-source cache it starts first, the launcher's
# spawn decider, its screens and the session seam its conversations go
# through, the host tests themselves, and the lockfile, config and setup
# they run under: the process lane's setup files and its global setup, with everything those import, the scripts'
# loader and the keyring's stand-in among it, never the unit lane's alone:
# of the keyring, only its store and what picks one, not the tokens
# Google's and Slack's sign-ins keep. host-gate.test.ts reads that setup
# from the config, so a file it comes to load fails there until it is
# here. A test helper outside tests/host that every lane shares, as
# tests/support/until.ts, and what the spawn decider imports from the
# library every extension does, as lib/internal/paths.ts, are left to
# pnpm check by this pattern: it holds what decides how test:host runs,
# and what the host's program itself loads is counted further down, by
# the host's own walk. lib/internal/record.ts is counted, though: the host
# suite's reporter reads the runtime's proof through host/service/proof.ts,
# which imports it, so it shapes how test:host judges its own run. So
# are the two modules that say which pid namespace a process is in, which
# the setup pins for every case in the lane.
hosted='^(host/|lib/ui/|lib/core/session/|lib/core/viewer/|lib/internal/record\.ts$|lib/core/internal/keyring/(secrets\.ts|store\.ts|keychain\.ts|secret-service\.ts|secret-service-call\.mjs)$|tests/host/|tests/setup/(pi-install|xdg-sandbox|held-session|temp-root|scripts-as-text|pid-namespace)\.ts$|lib/internal/process/(pid-namespace|process-global)\.ts$|tests/support/memory-secret-store\.ts$|lib/internal/stripped-source(-start|-sweep|-comments)?\.mjs$|scripts/pi-host|scripts/host-|scripts/spawn-decide\.ts$|package\.json$|pnpm-lock\.yaml$|vitest\.config\.ts$)'
# Every extension, since a host loads every one and its parity cases
# compare what each one's hooks leave in a hosted conversation with what
# they leave in pi; and the libraries under the extensions whose tools
# and turns the host cases drive: background jobs, the mesh, subagents,
# sessions, reloads and quests. #1441 changed subagent-workflow and
# merged with no run, breaking 3 cases. Until 7 December only nine
# extensions counted, the rest left to pnpm check's load check, which
# proves they load: that day a change to another one's input hook
# passed it, and the hook threw in a real host on every prompt sent
# over RPC, failing five parity cases once they were run by hand.
# A library only extensions load is still left to pnpm check, unless
# the host's own walk reaches it, further down.
driven='^(extensions/|lib/(mesh|jobs|subagent)/|lib/internal/(session|reload|quest)/)'
# A folder's README, which says what the folder holds for a person and
# which nothing a host runs reads. Counting one asked a whole run, over an
# hour on a lender, of a change to prose alone: #1973 and #2002 on 22
# November each waited on one for a README line. Any other markdown still
# counts, since a host could read it.
prose='(^|/)README\.md$'

# What changed is read from the gate's own store of hashed objects, which
# gate-objects.sh fetches main and the head into, never from the checkout,
# whose forged objects, replacements, grafts, commit-graph or origin/main
# could each make the head read as main, so that nothing reads as changed.
# Parents are read from the commits, never a commit-graph, since a graph
# is never checked against the commits it names.
# shellcheck source=gate-objects.sh
source "$(dirname "${BASH_SOURCE[0]}")/gate-objects.sh"
# shellcheck source=gate-here.sh
source "$(dirname "${BASH_SOURCE[0]}")/gate-here.sh"
gate_objects host-gate "$sha"
# The commit as it was named, for a command a refusal prints, and as a
# line says it: with the folder's own commit after it where the gate
# reads the package from a folder.
asked=$sha
sha+=$(gate_as)
# The list is kept beside the store rather than under TMPDIR: a session's
# TMPDIR is its quest's, which any fenced session on the quest can write,
# so one could empty the list between the diff and the read, and hosted
# code would read as untouched.
listed=$(mktemp "$gate_home/listed.XXXXXX")
trap 'gate_here_clear; rm -f "$listed"' EXIT
base=$(stored -c core.commitGraph=false merge-base "$main_id" "$head_id")
# The diff is its own step, so a diff that fails stops the gate rather
# than passing as a change that touches nothing. A rename is listed as
# the path it left and the path it took, so hosted code moved to a README
# still counts by the path it left. Paths are read whole with -z, since
# git quotes an odd name without it, and a quoted name opens with a quote
# that none of the patterns below match, so hosted code named oddly would
# skip the run. Each is matched whole, so a newline in one can't split it
# into a README and a path that isn't hosted.
stored -c core.commitGraph=false diff -z --name-only --no-renames "$base" "$head_id" > "$listed"
mapfile -d '' -t changed < "$listed"
touched=()
for path in ${changed[@]+"${changed[@]}"}; do
  if [[ $path =~ $hosted || $path =~ $driven ]] && [[ ! $path =~ $prose ]]; then
    touched+=("$path")
  fi
done

# The patterns above name folders, and a host's program reaches past
# them: on 5 December it loaded 205 modules they don't match, among them
# lib/internal/priority, so #2856 and #2859 merged with no run and every
# host restarted onto code no host case had run. So where no pattern
# matched, the gate asks what the host's program reaches, by the walk a
# running host fingerprints to know it must restart (host-reach.ts
# beside this gate, never the head's copy): a changed path among those
# modules is the host's too.
#
# Main is walked, not the head and not the base the head was cut from.
# Once merged, the host's program is main's wherever the head changed
# nothing, so the first module on any chain of imports that the head
# changed is one main's host already loads, and it counts. The base
# would miss a module main's host came to load after the branch was
# cut. Main's tree is written out by an index of the gate's own, from
# the gate's store, with no attributes read, as merge-gate.sh writes
# the files it judges: git archive would leave out what an
# export-ignore names. A walk that fails, or that names no host
# program, counts every change as the host's, since nothing then says
# one isn't.
unwalked=""
if [[ ${#touched[@]} == 0 && ${#changed[@]} != 0 ]]; then
  # What a gate killed outright left of its walk, three hours on.
  find "$gate_home" -maxdepth 1 -name 'walked.*' -mmin +180 \
    -exec rm -rf {} + 2> /dev/null || true
  walked=$(mktemp -d "$gate_home/walked.XXXXXX")
  trap 'gate_here_clear; rm -rf "$listed" "$walked"' EXIT
  mkdir "$walked/tree"
  : > "$walked/said"
  walking() {
    clean GIT_ATTR_SOURCE=4b825dc642cb6eb9a060e54bf8d69288fbee4904 GIT_ATTR_NOSYSTEM=1 \
      GIT_INDEX_FILE="$walked/index" \
      git --git-dir="$gate_store" --work-tree="$walked/tree" -c core.hooksPath=/dev/null \
      -c core.attributesFile=/dev/null -c core.commitGraph=false -c core.symlinks=false "$@"
  }
  declare -A reached=()
  if walking read-tree "$main_id" 2>> "$walked/said" &&
    walking checkout-index -a --prefix="$walked/tree/" 2>> "$walked/said" &&
    node "$(dirname "${BASH_SOURCE[0]}")/host-reach.ts" "$walked/tree" > "$walked/reached" 2>> "$walked/said"; then
    mapfile -d '' -t modules < "$walked/reached"
    for path in ${modules[@]+"${modules[@]}"}; do reached[$path]=1; done
    # The walk names the host's program first of all, so one that names
    # none didn't run: a node from before 24.2 loads the script and runs
    # nothing of it.
    if [[ -z ${reached[scripts/pi-host.ts]+x} ]]; then
      unwalked="the walk named no host program; it needs node 24.2 or later"
    fi
  else
    unwalked=$(shown < "$walked/said" | tail -n 3)
    [[ -n $unwalked ]] || unwalked="the walk failed and said nothing"
  fi
  if [[ -n $unwalked ]]; then
    touched=("${changed[@]}")
  else
    for path in "${changed[@]}"; do
      if [[ -n ${reached[$path]+x} ]]; then touched+=("$path"); fi
    done
  fi
fi
if [[ -n $unwalked ]]; then
  echo "host-gate: what a host's program reaches on main couldn't be walked, so every change counts as the host's: $unwalked" >&2
  echo "The walk needs git and node 24.2 or later where the gate runs; once it runs, a change no host loads needs no run of test:host." >&2
fi
if [[ ${#touched[@]} == 0 ]]; then
  echo "host-gate: $sha touches nothing pi hosts run, so test:host isn't needed"
  exit 0
fi

# A keeper's run is made at the repository's top, so where the gate
# reads the package from a folder none is the folder's, as
# lent-check-gate.sh says: only a room's own run here counts, and off a
# room there is none to make.
if [[ -n $GATE_FOLDER ]] && ! gate_on_room; then
  echo "host-gate: off a cloud room only a run of test:host a keeper kept could pass $asked, and one would be of the repository's top, not of $GATE_FOLDER, where the package is, so none is taken as passed." >&2
  echo "Ask through the whole gate, which has a cloud room judge it: bash $(dirname "$runner")/merge-gate.sh $asked_id" >&2
  exit 1
fi

# A runtime link that names nothing would compare every run against a
# path no run was on, refusing each with a reason that hides the cause.
# It is read only here, past the change that needs no run, so a machine
# that runs no hosts, a Mac, can still merge one. readlink -f, then a
# test that the path is there, since macOS's readlink has no -e.
runtime_link=${PI_HOST_RUNTIME:-$state/pi-host/runtime}
if ! runtime=$(readlink -f "$runtime_link") || [[ ! -e $runtime ]]; then
	echo "host-gate: the hosts' runtime link $runtime_link names nothing; switch the machine, or set PI_HOST_RUNTIME to the runtime the hosts are proven on" >&2
	if gate_on_room; then
		echo "A room runs no hosts, so it holds that runtime only once it is brought: nix-store -r STORE-PATH, with the path the desktop's hosts run, then name it in PI_HOST_RUNTIME where pi starts, or link $runtime_link to it." >&2
	fi
	exit 1
fi

# The keeper keeps a run by the commit it ran at, so it's asked by the
# commit, whatever name the head was given by. With a folder named no
# keeper is asked, whatever this room's nix-offload would answer, and
# the run is made here.
ran=""
kept=$NO_KEEPER
if [[ -z $GATE_FOLDER ]]; then
  set +e
  ran=$(nix-offload passed ran "$asked_id")
  kept=$?
  set -e
fi
if [[ $kept == "$NO_KEEPER" ]] && gate_on_room; then
  # mycelium's client for the attach cases, as the room has it; fd, rg
  # and script(1) are found on the PATH the gate was started with.
  if ! attach=$(command -v mycelium); then
    echo "host-gate: this room has no mycelium on its PATH, which test:host's attach cases run, so it can't run here at $sha." >&2
    exit 1
  fi
  # A room's own may be a wrapper script that picks the build to run.
  # The attach cases read their client's bytes for what it can do, and
  # a script holds none of it, so they're handed the build behind it,
  # as the wrapper picks: the one the node published, then the image's,
  # which the wrapper names in its first row that opens `own=`, as a
  # room's image writes it. A build is a file this account can read and
  # run that is no script itself; a folder can be "run" too. The file
  # that names the published one is trusted no further than the PATH
  # is, which names the wrapper and is this account's to set.
  if [[ $(head -c 2 "$attach" 2> /dev/null) == "#!" ]]; then
    wrapper=$attach
    published=$(cat "${HOST_GATE_PUBLISHED:-/run/mycelium-taken/build}" 2> /dev/null) || published=
    image=$(sed -n 's/^own=//p' "$wrapper" 2> /dev/null | head -n 1)
    for each in "${published:+$published/bin/mycelium}" "$image"; do
      if [[ -f $each && -r $each && -x $each && $(head -c 2 "$each" 2> /dev/null) != "#!" ]]; then
        attach=$each
        break
      fi
    done
    if [[ $attach == "$wrapper" ]]; then
      echo "host-gate: this room's mycelium, $wrapper, is a wrapper that names no build this account can run, so test:host's attach cases run it as it is, and say what it lacks." >&2
    else
      echo "host-gate: this room's mycelium, $wrapper, is a wrapper, so test:host's attach cases run the build behind it, $attach"
    fi
  fi
  # As host-run.sh runs it on a lender: a file for each two cores, which
  # vitest.config.ts caps.
  cores=$(nproc 2> /dev/null || echo 2)
  gate_tools_here
  said=$gate_said/$asked_id.test-host.log
  echo "host-gate: this room runs no keeper, so test:host runs here at $sha on $runtime"
  set +e
  gate_here "$said" ${gate_tools[@]+"${gate_tools[@]}"} \
    env PI_HOST_RUNTIME="$runtime" MYCELIUM_BIN="$attach" PI_HOST_ASKS_TWICE=1 \
    PI_HOST_WORKERS="${PI_HOST_WORKERS:-$((cores / 2 > 0 ? cores / 2 : 1))}" \
    bash -c '{ pnpm install --frozen-lockfile > /dev/null 2>&1 || pnpm install --frozen-lockfile; } && exec pnpm test:host'
  ended=$?
  set -e
  if [[ $ended == 0 ]]; then
    echo "host-gate: test:host passed here at $sha on $runtime"
    gate_here_twice "$said" "$sha" || true
    exit 0
  fi
  gate_here_failed "$said" >&2
  gate_here_twice "$said" "$sha" >&2 || true
  echo "host-gate: $sha changes ${#touched[@]} path(s) pi hosts run, such as $(printf '%q' "${touched[0]}" | shown), and test:host run here on $runtime ended $ended, so it doesn't merge." >&2
  echo "All it said is in $said." >&2
  exit 1
fi

# shellcheck source=host-test-words.sh
source "$(dirname "${BASH_SOURCE[0]}")/host-test-words.sh"
host_test_words "$runtime"
wanted=$(host_test_ran)

# The generations this machine ran on at any time in the window, newest
# first: each made in it, and the newest made before it, which was still
# current as the window opened. A generation counts until it's replaced,
# not from when it was made: at 01:49 on 30 November a switch replaced one
# made 14 hours before, and a run that passed on it read as stale.
current_in_window() {
  [[ -n $generations ]] || return 0
  local link
  while read -r link; do
    echo "$link"
    if [[ -z $(find "$link" -maxdepth 0 -newermt "-$EARLIER_HOURS hours" 2> /dev/null) ]]; then
      return 0
    fi
  done < <(find "$generations" -maxdepth 1 -name 'system-*-link' 2> /dev/null |
    awk -F'system-' '{ n = $NF; sub(/-link$/, "", n); print n "\t" $0 }' | sort -nr | cut -f2-)
}

why=""
clear="Clear it from a harness checkout of $asked: bash $runner, or inside the agent fence the command it prints"
if [[ $kept == "$NO_KEEPER" ]]; then
  why="this machine runs no nix-offload keeper, so no run of test:host can be taken as passed"
  clear="Merge it from a machine that runs one, or from a cloud room, where the gate runs test:host itself"
elif [[ $kept != 0 ]]; then
  why="nix-offload couldn't say what passed at $sha (it exited $kept)"
elif [[ -z $ran ]]; then
  why="nothing ran test:host at $sha and passed"
elif grep -qF -- "$wanted" <<< "$ran"; then
  echo "host-gate: test:host passed at $sha on $runtime"
  exit 0
else
  # The newest first, so the answer names the latest set that matched.
  if [[ -w $generations ]]; then generations=""; fi
  while read -r link; do
    profiles="$link/etc/profiles/per-user/${USER:-}/bin:$link/sw/bin"
    HOST_TEST_PROFILES=$profiles host_test_words "$runtime" 2> /dev/null || continue
    if grep -qF -- "$(host_test_ran)" <<< "$ran"; then
      number=${link##*/system-}
      echo "host-gate: test:host passed at $sha on $runtime, on the tools of this machine's system generation ${number%-link}"
      exit 0
    fi
  done < <(current_in_window)
  why="what passed at $sha isn't test:host on the proven $runtime with this machine's tools, now or in the last $EARLIER_HOURS hours"
fi

# The path is the head's to name, so it's quoted as bash would, and no
# newline or terminal escape in it reaches the screen raw; shown takes
# the bidi characters, which printf %q leaves.
echo "host-gate: $sha changes ${#touched[@]} path(s) pi hosts run, such as $(printf '%q' "${touched[0]}" | shown), and $why." >&2
echo "$clear." >&2
exit 1
