# shellcheck shell=bash
# How a merge gate runs a check itself, where it stands, on a cloud room.
# lent-check-gate.sh and host-gate.sh source it after gate-objects.sh,
# whose store, gate_home and head_id it reads.
#
# Both gates took only a run nix-offload's keeper kept, made on a lent
# builder, so that nothing heavy ran on the desktop and no session could
# forge a pass. A cloud room runs no keeper and borrows no builder, and
# on 4 December every seat but two moved to one (Joel, 11:14: "EVERY
# CLOUD NODE SHOULD BE ABLE TO DO EVERYTHING!"). There both gates
# refused every harness change, and three merged that morning on the
# gate's steps run by hand (#2805, #2806 and the work pi package's #335).
#
# So where the machine runs no keeper and is a room, a gate runs its
# check there, each time it is asked: in a checkout of its own, cut from
# the gate's store of hashed objects at the very commit, never the
# session's checkout, whose files and objects a session can write. No
# pass is kept, so a merge asked again runs its check again, and there is
# no kept pass to forge.
#
# That is all it holds against a session. On a room today a session
# runs as the account the gate runs as with no fence between them (4
# December: a lane's shell wrote ~/.local/state/pi and /tmp alike), so
# one can write the gate's store and reach into a run under way, and the
# head's own code runs here as that account, where a lender ran it
# apart. A check run here is as strong as the room's own bar, which is
# the room's to keep, not this gate's: once rooms are fenced as the
# desktop is, the run needs a fence of its own and a scratch no session
# writes (council 000006 on #2811, F17 and F18). Any other machine runs
# no check: merge-gate.sh has a room judge the commit for it
# (gate-there.sh), since a check is minutes of every core, which a
# person's own machine doesn't give. Either gate run alone on such a
# machine still refuses, as before.

# Which machine is a room, as gate-there.sh reads it too.
# shellcheck source=gate-room.sh
source "$(dirname "${BASH_SOURCE[0]}")/gate-room.sh"

# Where a run here keeps what it said, a file for each commit and check.
gate_said=$gate_home/here

# Fills the array `gate_tools` with the words a run here goes after, so
# it finds node, pnpm and gcc: none where the room has all three, as a
# room's kit does, else nixpkgs' own with its git, as a lender's run
# takes them.
gate_tools_here() {
  gate_tools=()
  if command -v node > /dev/null && command -v pnpm > /dev/null && command -v gcc > /dev/null; then
    return 0
  fi
  gate_tools=(nix shell --option tarball-ttl 86400
    nixpkgs#nodejs_24 nixpkgs#pnpm nixpkgs#gcc nixpkgs#git -c)
}

# How long a run's checkout and scratch may lie before another run takes
# them for left behind: past twice the 90 minutes a room's gate is given.
GATE_LEFT_AFTER_MINUTES=180

# The checkout and scratch of the run under way, for gate_here_clear.
gate_here_tree=""
gate_here_scratch=""

# Removes the run's checkout and scratch, if it has any. The gates call
# it from their EXIT trap, so a run that is stopped (Escape, or the
# gate's minutes running out) leaves neither: bash runs that trap when a
# signal ends it, though not when it is killed outright.
gate_here_clear() {
  local each
  for each in "$gate_here_tree" "$gate_here_scratch"; do
    [[ -n $each ]] || continue
    # A test can leave a folder it took its own write bit from.
    chmod -R u+w "$each" 2> /dev/null || true
    rm -rf "$each"
  done
  gate_here_tree=""
  gate_here_scratch=""
}

# Removes what a run killed outright left: each checkout under the
# gate's home and each scratch under /tmp older than
# GATE_LEFT_AFTER_MINUTES, which no run under way is.
gate_here_sweep() {
  local each
  command -v find > /dev/null || return 0
  while IFS= read -r -d '' each; do
    chmod -R u+w "$each" 2> /dev/null || true
    rm -rf "$each" 2> /dev/null || true
  done < <(find "$gate_home" /tmp -maxdepth 1 -user "$(id -u)" \
    \( -path "$gate_home/tree.*" -o -path '/tmp/gate.*' \) \
    -mmin "+$GATE_LEFT_AFTER_MINUTES" -print0 2> /dev/null)
}

# gate_here LOG WORDS...: runs WORDS in a checkout of head_id cut from
# the gate's store, all they say to LOG, and answers their exit; 70 when
# the checkout or its scratch couldn't be made, which LOG then says. The
# checkout names the session's origin as its own, as a clone would, and
# goes once the run ends. Where the gate reads the package from a folder
# (GATE_FOLDER), head_id is a commit the gate made of it, which no ref
# names, so the checkout takes it by its id and holds the package as its
# top. The run is handed no GIT_ variable the gate
# was, so its git reads the checkout and nothing a variable names. The run's temporary files go under /tmp in a folder of its
# own: the tests open Unix sockets under theirs, and under a quest's,
# which a session's TMPDIR is, their paths pass what a socket's may be,
# which failed 8 to 11 test files of main itself on a room. The run reads
# nothing the gate was handed: a bash started with `-c` whose input is
# a socket, as a program's often is, takes itself for a remote shell and
# reads the machine's bashrc, which on NixOS sets PATH anew.
gate_here() {
  local log=$1
  shift
  local tree scratch url status=0 from=refs/gate/commits/$head_id
  [[ -z $GATE_FOLDER ]] || from=$head_id
  mkdir -p "$gate_said"
  gate_here_sweep
  if ! tree=$(mktemp -d "$gate_home/tree.XXXXXX" 2> "$log"); then
    return 70
  fi
  gate_here_tree=$tree
  if ! scratch=$(mktemp -d /tmp/gate.XXXXXX 2> "$log"); then
    gate_here_clear
    return 70
  fi
  gate_here_scratch=$scratch
  url=$(git remote get-url origin)
  if ! {
    clean git init -q "$tree" &&
      clean git -C "$tree" remote add origin "$url" &&
      clean git -C "$tree" fetch -q --no-tags --no-write-fetch-head "$gate_store" \
        "+$from:refs/gate/head" &&
      clean git -C "$tree" checkout -q --detach "$head_id"
  } > "$log" 2>&1; then
    gate_here_clear
    return 70
  fi
  (cd "$tree" && env ${inherited[@]+"${inherited[@]}"} TMPDIR="$scratch" "$@") \
    < /dev/null > "$log" 2>&1 || status=$?
  gate_here_clear
  return "$status"
}

# How many cases asked twice a gate names before it stops.
GATE_TWICE_NAMED=20

# The cases a run of test:host here asked twice and passed the second
# time, as its reporter named them in $1 (tests/host/end-to-end/support/
# every-case-ran.mts): the reporter's line, said as host-gate's own, and
# the names under it, or nothing. A timing case off its head no longer
# costs a whole gate run again, so the gate's own lines are where it is
# seen and counted.
gate_here_twice() {
  awk -v most="$GATE_TWICE_NAMED" '
    /^pnpm test:host asked [0-9]+ case\(s\) twice, / {
      sub(/^pnpm /, "host-gate: ")
      naming = 1
      named = 0
      print
      next
    }
    naming && /^  [^ ]/ {
      if (named++ < most) print
      next
    }
    { naming = 0 }
  ' "$1" | shown
}

# The end of what a run here said, as it may reach the terminal.
gate_here_said() {
  tail -n 40 "$1" | shown
}
