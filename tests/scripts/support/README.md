# Script Test Helpers

What the tests of a script share across their files: check-there.sh's
cases, kept in one place so each lock tool's turns can run in a file of
its own, side by side, and the machines pi-carry is run on, with the
script run under one's environment (`carry-machines.ts`). And the
merge gates' machines: a cloud room a gate judges on
(`room-gates.ts`), a machine that asks a room with the program a room
is sent (`gate-there.ts`), the gates' scripts with their word for
the package's folder as a test needs it (`gate-folder.ts`), and what
merge-gate.sh judges a change against on a main, with the tools it
looks for installed (`merge-gate-fixture.ts`).
