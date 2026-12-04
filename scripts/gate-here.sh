# shellcheck shell=bash
# How a merge gate runs a check itself, where it stands, on a cloud room.
# lent-check-gate.sh and host-gate.sh source it after gate-objects.sh,
# whose store, gate_home and head_id it reads.
#
# Both gates took only a run nix-offload's keeper kept, made on a lent
# builder, so that nothing heavy ran on optimus and no session could
# forge a pass. A cloud room runs no keeper and borrows no builder, and
# on 4 December every seat but two moved to one (Joel, 11:14: "EVERY
# CLOUD NODE SHOULD BE ABLE TO DO EVERYTHING!"). There both gates
# refused every harness change, and three merged that morning on the
# gate's steps run by hand (#2805, #2806 and joel.gerber.pi #335).
#
# So where the machine runs no keeper and is a room, a gate runs its
# check there, each time it is asked: in a checkout of its own, cut from
# the gate's store of hashed objects at the very commit, never the
# session's checkout, whose files and objects a session can write. No
# pass is kept, so a merge asked again runs its check again, and there is
# no record to forge. A room's sessions run as the account the gate runs
# as, so one could still reach into a run under way: a room is its
# lane's own, and what a session there may reach is the room bar's to
# keep, not this gate's. Any other machine with no keeper is refused as
# before, a Mac among them, since a check is minutes of every core,
# which a person's own machine doesn't give.

# How the gcp-provider names each cloud room it seats, as spawn-held.ts's
# ROOM_MACHINE_PREFIX has it.
GATE_ROOM_PREFIX=v2s-gcp-provider-

# Where a run here keeps what it said, a file for each commit and check.
gate_said=$gate_home/here

# Whether this machine is a cloud room, by the name it goes by.
gate_on_room() {
  local name
  name=$(hostname 2> /dev/null) || return 1
  [[ $name == "$GATE_ROOM_PREFIX"* ]]
}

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

# gate_here LOG WORDS...: runs WORDS in a checkout of head_id cut from
# the gate's store, all they say to LOG, and answers their exit; 70 when
# the checkout couldn't be cut, which LOG then says. The checkout names
# the session's origin as its own, as a clone would, and goes once the
# run ends. The run's temporary files go under /tmp in a folder of its
# own: the tests open Unix sockets under theirs, and under a quest's,
# which a session's TMPDIR is, their paths pass what a socket's may be,
# which failed 8 to 11 test files of main itself on a room. The run reads
# nothing the gate was handed: a bash started with `-c` whose input is
# a socket, as a program's often is, takes itself for a remote shell and
# reads the machine's bashrc, which on NixOS sets PATH anew.
gate_here() {
  local log=$1
  shift
  local tree scratch url status=0
  mkdir -p "$gate_said"
  tree=$(mktemp -d "$gate_home/tree.XXXXXX")
  scratch=$(mktemp -d /tmp/gate.XXXXXX)
  url=$(git remote get-url origin)
  if ! {
    clean git init -q "$tree" &&
      clean git -C "$tree" remote add origin "$url" &&
      clean git -C "$tree" fetch -q --no-tags --no-write-fetch-head "$gate_store" \
        "+refs/gate/commits/$head_id:refs/gate/head" &&
      clean git -C "$tree" checkout -q --detach "$head_id"
  } > "$log" 2>&1; then
    rm -rf "$tree" "$scratch"
    return 70
  fi
  (cd "$tree" && TMPDIR=$scratch "$@") < /dev/null > "$log" 2>&1 || status=$?
  # A test can leave a folder it took its own write bit from.
  chmod -R u+w "$tree" "$scratch" 2> /dev/null || true
  rm -rf "$tree" "$scratch"
  return "$status"
}

# The end of what a run here said, as it may reach the terminal.
gate_here_said() {
  tail -n 40 "$1" | shown
}
