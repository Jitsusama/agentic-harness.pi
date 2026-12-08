# shellcheck shell=bash
# Whether a merge gate stands on a cloud room. gate-here.sh and
# gate-there.sh source it: on a room a gate runs its checks itself
# (gate-here.sh), and anywhere else it has a room judge the commit
# (gate-there.sh), so the two never disagree on which machine is one.

# How the gcp-provider names each cloud room it seats, as
# lib/internal/away/room.ts's ROOM_MACHINE_PREFIX has it.
GATE_ROOM_PREFIX=v2s-gcp-provider-

# Whether this machine is a cloud room, by the name it goes by.
gate_on_room() {
  local name
  name=$(hostname 2> /dev/null) || return 1
  [[ $name == "$GATE_ROOM_PREFIX"* ]]
}
