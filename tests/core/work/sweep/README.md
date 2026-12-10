# Sweep Tests

The tests of the sweep that takes back ended sessions' trees
(`lib/core/work/sweep.ts` and the modules beside it), each against a real
repository and real tree records: the trees it takes and keeps, the claims
quests hold on them, the idle snapshots open sessions hold, the worktrees
open sessions left clean and pushed a day, whose branches stay for them
(`sweep-idle-worktree.test.ts`), those it kept and passes over until
what kept them moves (`sweep-idle-kept.test.ts`), and the branches
origin's trunk already has. How the sweep chooses which idle snapshots to
judge, and when it stops, is tested against git's answers made up, in
`sweep-idle-choosing.test.ts`. Which trees it asks git's status of, and
how many at once, is in `sweep-status.test.ts`; the trees whose index
is too large to read, and the minutes a run asks and judges for from
its turn, are in `sweep-light.test.ts`. The turns it gives the
other providers' trees, never judged first, then judged longest ago, are
in `sweep-others-turns.test.ts`, the keep of one remembered after a
slow judging, and asked nothing again while its tree reads the same,
in `sweep-others-slow.test.ts`, and the turns it gives ended sessions'
worktrees, the trees the run before left first across every
repository, are in `sweep-ended-turns.test.ts`; the file both keep
their turns in is tested in `sweep-turns.test.ts`. A claimed tree the
node says lesser, weighed by a sign of its session having left, is in
`sweep-node-lesser.test.ts`. Which kinds of refusal kept the trees
pi's git wouldn't run in, as the log's line says them, is in
`sweep-refused.test.ts`. The trees kept for work only they held, which
a paced runner puts aside whole and takes, and the ones it keeps all
the same, are in `sweep-put-aside.test.ts`. A tree whose holder's
record names no pid namespace, kept and counted by a sweep outside the
machine's first, is in `sweep-untold-holder.test.ts`. What they stand on is in
`../support/`.
