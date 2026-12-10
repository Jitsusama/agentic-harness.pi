# Carry Test Helpers

What the carry tests share: two homes, one per machine, a bare origin
outside both, and clones of it with commits no remote has, changes never
committed and files never added, all through real git.

- `machines.ts`: the homes, the origin, its clones and commits.
- `arriving.ts`: a session carried into a handover and arrived on the
  other machine, for the tests of arriving.
- `resting.ts`: a quest resting on a machine and its carry, for the
  tests of what `pi-carry` carries once its sessions have carried
  their own.
- `room.ts`: a room to arrive on, with the trees its sessions share,
  its store of the origin and its folder for arriving trees; origin is
  moved away while an arrival there runs, so anything asked of it
  fails.
- `room-carry.ts`: a tree seated on such a room, its origin's
  branches moved elsewhere, and its carry away, for the tests of what
  a carry from a room brings and names.
