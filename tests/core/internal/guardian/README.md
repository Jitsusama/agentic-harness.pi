# Guardian Tests

The tests of the gates and readers under `lib/core/internal/guardian/`:
the production cloud gate and what it reads a command by (its words,
its scripts, its requests, and curl's and wget's own options), and the
commit, history, prose and redirect gates.

Many entries because they mirror `lib/core/internal/guardian/`, a file
for each reader or gate there, and a reader whose cases part by what
they measure has a file for each part: a subfolder here would no longer
mirror the one it tests.
