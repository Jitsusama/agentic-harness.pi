# Script Tests

The tests of the programs under `scripts/`, with the stand-ins some of
them run those programs against: the merge, host and lent-check gates,
the pi host and fence launchers, the host rollout tools, the sensors,
the sweeps and the carry between machines.

Many entries because they mirror `scripts/`, which stays one folder
since each program there is run by its path from outside it, and each
test imports the script it runs by that path: a subfolder here would
no longer mirror the one it tests.
