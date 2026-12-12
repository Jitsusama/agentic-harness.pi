# Testing

How the checks run and why they are shaped as they are.
[AGENTS.md](../AGENTS.md) keeps the commands and the traps worth
knowing before running anything.

## Typecheck

`tsc --noEmit` runs in `pnpm check` over the whole project: every
extension, every library, every test, the scripts and the
root config files.

```sh
pnpm typecheck
```

This used to cover a handful of directories, because the
older extensions carried type debt that predated tsc being
wired in at all. That debt is gone: the project reports
nothing, so the scope is everything and the narrow config
has been deleted.

Keep it that way. A single failing file is worth fixing on
the spot; the alternative is a second exclusion list, and
that is how the first one started. Note that the scope
includes root files such as `vitest.config.ts`, which sat
outside it and held a real error while the project called
itself clean.

## Sending a Check Elsewhere

On the Linux desktop, `elsewhere` runs a check as you go on whichever
machine mycelium places it, without a push:

```sh
elsewhere where harness-check                   # where mycelium would place it, and why
elsewhere run harness-check -- pnpm typecheck   # or: pnpm exec vitest run <paths>
```

It travels only from a session on a quest, through that quest's
handover; with no quest elsewhere would run it here. On the desktop the
`elsewhere-here` guard refuses, before it starts, a run that would
stay there: one told `--here`, one from a session on no quest, one
mycelium places there now or elsewhere says nothing of, and one whose
command names or changes what elsewhere reads, so where it goes can't
be told. A machine a person
works at checks, builds and tests nothing (Joel, 4 December), and on
5 December a harness check sent this way ran on the desktop for want of
a machine to take it. The refusal names `bash scripts/lent-check.sh`,
which has a cloud room judge a pushed commit, and `--there`, which
elsewhere never makes here. Since core.nix#7934, a run
placed on another machine that can't be sent there is refused rather
than run here, saying "KIND couldn't be sent to MACHINE", why, and
"try --here": exit 69 when mycelium didn't carry it, 75 when the far
machine couldn't take its files, both worth one more try, and 77 or
78, when its files can't be carried or no quest is named, which meet
the same again. Run it from the checkout's top,
since what travels is the folder it runs in: the files git tracks
there, as they lie, so edits not yet committed go too. A new file goes
only once `git add` tracks it. Otherwise it stays behind: code that
needs it fails far as though the code were at fault, code that copes
without it passes having checked less, and a file nothing reaches goes
unchecked, a test file not run and a module not typechecked, so the
far run passes without it unless every file named stayed behind. So
look at `git status` before sending, and add the files you mean to
send by name, not with `git add -A`, which would send scratch files
too. Hidden files never travel, tracked or not: `.git`, `.pi/skills`
and `.npmrc` stay here. The far side installs the packages from the
lockfile with its own work toolchain's pnpm.

So keep to a cloud room anything that reads what stays behind:
`tests/package` asks git for its files and reads `.pi/skills`, and
`--changed` asks git what changed, so `pnpm test`, `pnpm test:unit`,
`pnpm test:changed` and `pnpm check` all run there, or through
`bash scripts/lent-check.sh` on a pushed commit. Keep to a room for
Linux too: on the work Mac, every test that runs only on Linux, such
as the fence's, the shell sandbox's and the host's, skips, so a pass
there says nothing of them. The same goes for a test that skips where
a tool it needs is missing, such as verify's npm runs.

A run that fails far, its setup included, ends with that failure
rather than running again here. Run it again on a cloud room: a
failure there too is the code's. One only far is a file left behind,
the far machine, or code that fails only there, as on macOS or in a
flaky test, so read the far failure before deciding which.

An agent's run goes only to a machine that declares a fence for
agents at least as tight as the Linux desktop's, and mycelium places
it only among those: with none to take it, elsewhere would run it on
the desktop, which the guard refuses.
The work Mac is the machine it is meant for, once it declares one.

`pnpm check:there` stays the way to send the whole gate, for a pushed
branch. It goes only to the one host agreed for agents' checks, unless
it is typed at a terminal with no pi, pi spawner, host or mycelium
node among the processes it runs under and no PI_SESSION_ID:
Joel, typing it at his own terminal, may name another, such as the
work Mac. A process it can't read, or a sandbox's own first process,
counts as pi's. It guards against a slip, not an agent set on the Mac.

## Tests

Library code under `lib/` has unit tests written with vitest.
Specs live under `tests/` mirroring the source layout (e.g.
`tests/lib/ui/badge.test.ts` exercises `lib/ui/badge.ts`).
Run the suite with:

```sh
pnpm test            # everything, about 94s
pnpm test:unit       # only the unit project, about 26s
pnpm test:changed    # the tests this branch's changes reach
pnpm test:host       # a real host end to end, on the host's built pi
pnpm test:watch      # re-run on save
pnpm test:coverage   # v8 coverage report
```

`pnpm test:changed` follows the import graph from every file the
branch changed since `origin/main`, whether committed, staged or only
edited, to the tests that import it, across both projects. It is the
check to run before a merge. A new file counts only once git knows it
(`git add -N` is enough), and a change to `package.json`, the
lockfile, the vitest config or a setup file reaches every test, so it
runs them all.

A test that runs a shell script reaches it by path, which the graph
doesn't follow, so it also imports each script it runs
(`import "../../scripts/merge-gate.sh"`); the loader in
`tests/setup/scripts-as-text.ts` makes that import the script's text,
for a `.sh`, a `.bash` or a file with no ending whose shebang names a
shell, and imports in turn each script its code names that is there,
by a path from its own folder or from the root, and each shell script
with no ending beside it that it names as a word; comments name
nothing. A package rule, `tests-import-the-scripts-they-run`, fails a
test that names a script on its own in a string without importing it
itself, one reached through another script it imports not counting; a
script beside the package's code, among the ssh guard's or under
`tests/`, that no test's imports reach; a script naming one beside it
that isn't there to follow, by its own folder as `$(dirname "$0")/`,
`$(dirname -- "$(realpath "$0")")/`, `$(cd "$(dirname "$0")" &&
pwd)/`, its CDPATH-safe form, `${0%/*}/` or `${BASH_SOURCE%/*}/`
spells it, though a name through a variable, as `$here/`, is past it;
and a file pi or node loads with no loader, or anything such a file
imports in turn, that imports a script, since they would read it as
JavaScript. A name built from parts is past the first, so such a test
imports its scripts by hand, as `ssh-guard.test.ts` does the guard's
wrappers, and the second holds it to them. The rule is a package
test, so it runs under a whole `pnpm test` and `pnpm check:there`,
and under `pnpm check` only when a change reaches it. So removing a
script another only follows runs no test under `pnpm check`, since
nothing imports it then; `pnpm check:there` names it gone, when it
was named from beside.
Vite's `?raw` won't do: vitest drops a dependency whose id, query
included, names no file. A `.ts` script a test runs as its own process
is still reached only by what it imports.

`pnpm test:host` is the host's one gate. It runs every host check that
needs a real pi: the end-to-end ones (E1 to E8, the sealed host and the
screens), the engine's and the parity tests (`tests/host/engine`,
`tests/host/parity`), on a pi built with the host's patches, which an ordinary check can't build:
elsewhere they skip, saying how to get one, and here they fail
without one, since no CI runs them; any case that skips under it, for
whatever reason, fails the run, but on a Mac for one written with
`itOnlyOn("linux", ...)`, as the engine's /proc reaps. That is the only
skip let by (`LINUX_ONLY_ON_A_MAC` in `host/service/proof.ts`): merges
are gated on a Linux machine, where every case must run, so
there a case marked as only a Mac's, or any other platform's, fails the
run like any skip, and a proof made on Linux that let any case by is
refused. `tests/package/code/host-cases-skip-only-off-linux.test.ts`
refuses an `itOnlyOn` call naming any platform but Linux. A host's
rollout runs it first;
`tests/host/end-to-end/README.md` says where the pi is found.

A new pi reaches the hosts only through that gate.
`node scripts/host-prove.ts RUNTIME --proof FILE` runs `pnpm test:host`
on a piHostRuntime build, as it stands, from a clean checkout. Only once
every case has passed does it write the runtime's proof and move the
runtime link to it. Where the run goes to a lent builder, as a
derivation with no git, `--report REPORT --harness COMMIT` judges that
run's JSON report the same way and records the commit its source was cut
at. REPORT may instead be the whole saved log of one
`scripts/host-test-there.sh` run, which `scripts/host-run.sh` makes
print its report; the log must name COMMIT and RUNTIME and say the run
exited 0. A realm names the proof beside its pi. core.nix fails
evaluation when the proof names another runtime, and the host program
refuses to start without a proof of its own pi
(`host/service/proof.ts`). The proof names the harness commit that ran,
as a record only: it proves the pi, not the harness.

A harness change reaches the hosts through a gate of its own, since
`pnpm check` skips the host cases wherever no runtime is installed.
`bash scripts/host-test-there.sh` runs the whole of `pnpm test:host` for
the commit checked out on a lent builder, through `nix-offload there
--run`, on the runtime the hosts are proven on. nix-offload's keeper keeps
the pass, with the words that ran, where no session can write, so the
script writes no record of its own. Inside the agent fence, which hides the
builders' key, it prints that call instead, to be run alone, which the
fence lets out. Given test files, it runs only those, which answers for a
branch's own tests but clears no merge. On the lender its files run side
by side, one for each two cores and at most sixteen, or eight on a
machine of fewer than 64 cores (`PI_HOST_WORKERS`,
which `scripts/host-run.sh` sets from the lender's own cores), since
nothing else runs there and each file keeps its host's folders its own;
on a laptop, which sets none,
the process lane stays one file at a time. `scripts/merge-gate.sh` is the harness's
`review.merge.gates` entry. All of it runs on a cloud room. On any
other machine it runs nothing itself: `scripts/gate-there.sh` asks the
node for a room (`mycelium run --need cloud`), which takes the commit
from the harness's own repository, lays main's own `scripts/` apart
from it, and runs that gate on it (`scripts/gate-there-run.sh`), and
the room's answer is the gate's: its exit, and the line it closes on.
Where the room has a door for heavy starts (`pick-room`) the gate
starts through it, saying sixteen cores; a room that turns it away, or
whose door ends without starting the gate, ends the run 75, which
judged nothing, so the asking machine asks again, ten times in all a
minute apart, before it says no room took the gate. A gate that itself
ended 75 ends the run 1. So
a head is pushed before it is judged, and a machine a person works at
checks, builds and borrows nothing (Joel, 4 December: "we should not be
building fuck all on this machine"). Main's gate decides what runs and
judges Biome and the counts itself; the check and `test:host` it then
runs are the head's own files, run as the room's account, so the run
holds what a room's own gate holds, below, and no more. A change pi
hosts run is tested on the runtime the asking machine's hosts are
proven on, which the room brings through its own door to Nix, let
through a strict run only where the room's launcher asks for it
(`pi-fence --kind strict --nix-door`); a room
whose launcher lays a fence with no such door brings nothing, shows
what Nix said, and refuses such a change; asked again, the node may
place it on a room that has one.
`bash scripts/lent-check.sh` asks the same of the commit checked out,
before a merge is. On the room, it first runs Biome's check over every
file the head changes, read from that commit, with the Biome the head pins, so a
change written where Biome can't run (the work Mac's security software
stops it while its wrapper exits 0) can't merge unformatted or unlinted;
a fault already on main refuses nothing new. Next it holds the counts
that only fall: long files and crowded folders that don't say why
(`tests/package/code/every-long-file-says-why.test.ts`), linter
suppressions (`tests/package/code/linters-stay-on.test.ts`) and lines
that name what builds on the package, as core.nix refuses them
(`tests/package/code/names-stay-out.test.ts`), each past a
shrink-only list beside it. Main's copy of each rule runs over the whole
tree a merge of the head with main would make, under a config the gate
writes, and a merged list holding a line or a count main's doesn't is
refused, so a head can neither loosen a rule nor list its own new entry.
The merge is made in a repository of the gate's own, so no config or
attributes of the checkout's or the person's shape it. The tree is each
file's blob, as code-health reads it: no attributes apply, a link is a
file holding its target, and a head tracking a `node_modules` folder is
refused. Nothing imports those rules, so before the
gate held them only a whole `pnpm test` ran them, and by 23 November
35 long files and 5 crowded folders sat past an empty list unrefused. Then it runs
`scripts/lent-check-gate.sh`: a change merges only once
`scripts/lent-check-run.sh` passes at that very commit, the
type check, knip, the tests `vitest run --changed` picks against the
commit the change was cut from, every test under `tests/package`, which
`--changed` reaches only when one changes itself, and the load check.
Before it nothing at merge
ran those, and a change whose last commit came after its `pnpm check`
merged with them unrun at its head. A vitest that fails having started
no test file fails the check at once, whatever the base does: five runs
on 5 December read one that wouldn't start, at the head and the base
alike, as a failure the base shares. A judging's first run gives the
process lane a file for each two cores to run at once
(`PI_HOST_WORKERS`, at most sixteen, or eight on a machine of fewer
than 64 cores, and only a whole number counts),
in a group of its own that never runs beside the unit lane's, since
vitest refuses two lanes of one group that differ in their workers,
and it says on its first lines how many it chose. Until 9 December
that run went
without, the process lane a file at a time, and a change that reached
every test took 51 min 45 s on 192 cores, where the same head's two
lanes run apart took 676 s on 88. Every later run still goes without,
a run of every test again after errors no file is named for among
them, and so does every run at the base, whose config may not hold
that group: what is judged beside the base ran as the base runs.
A test file that fails runs once more, and what
still fails runs at the base too: only a failure the base doesn't share
fails the check, since a change that reaches every test runs main's own
few failures on a lender. What the base doesn't share runs a file at a
time at both, twice, and fails the check only where it failed alone at
the head both times, since a lender other runs share can starve a
timing test even alone. A rule under `tests/package` is the base's only
where it fails the same way, since one case reads every file, and a
change of markdown alone is checked too, since those rules read it.
Errors outside any test, which vitest's report doesn't hold, are
counted in the first run with the test files vitest says they came
from, and one that raised any runs those files again alone (every test,
where vitest names no file) and fails if they come again, unless the
same run at the base raises them as well. Then it runs `scripts/host-gate.sh`: a change that touches nothing a host runs
(`host/`, `lib/ui/`, `lib/core/session/`, `lib/core/viewer/`,
`tests/host/`, the host scripts, `package.json`, the lockfile and the
vitest config, every extension, since a host loads every one and its
parity cases compare what each one's hooks leave in a hosted
conversation with what they leave in pi, and the libraries whose tools
and turns the host cases drive: jobs, mesh, quest, reload, session
and subagent; and, past those folders, any module the host's own
program on main reaches through its imports, by the walk a running host
fingerprints to know it must restart, `scripts/host-reach.ts`; a
folder's README.md under them doesn't count, since nothing a host runs
reads one) merges as before, even from a machine
that runs no hosts; one that does merges only once the whole of
`pnpm test:host` passes at that very commit, so a change to any
extension is merged from a machine whose hosts are proven, or from a
room that holds their runtime. A merge outside
`review_offer`, on GitHub's page,
skips it, as it skips core.nix's `merge-net ready`.

A cloud room runs no keeper and borrows no builder, so there both
gates run their check themselves, each time a merge is asked
(`scripts/gate-here.sh`): `scripts/lent-check-run.sh` against the same
base, then, for a change a host runs, the whole of `pnpm test:host` on
the runtime `PI_HOST_RUNTIME` or the hosts' link names. Each runs in a
checkout the gate cuts from its own store of hashed objects at the very
commit, never the session's, with its temporary files under `/tmp`,
and all it says is kept under the gate's state folder, in `here/`. No
pass is kept, so there is no kept pass to forge and a merge asked
again runs again. That run of `pnpm test:host` asks a failed case once
more, and the gate names and keeps each case that passed only then
(`tests/host/end-to-end/README.md`); a runtime's proof and a lent
builder's run ask each case once. A run that is stopped removes its
checkout and
scratch, and one killed outright has them swept by a later run, three
hours on. That is all it holds against a session: on a room today a
session runs as the account the gate runs as, with no fence between
them, so one can write the gate's store and reach into a run under way,
and the head's own code runs there as that account. A check run on a
room is as strong as the room's own bar. Once rooms are fenced as the
Linux desktop is, the run needs a fence of its own and a scratch no
session can write. The same holds for a run a machine that is no room asks
for, since the node runs it on a room as that account. Both scripts
still take a pass nix-offload's keeper kept where a machine runs one,
which the gate no longer reaches from such a machine and a later
change removes. The runs take minutes, so a
`review.merge.gates` entry names its time, on a room and on a machine
that asks one alike:

```json
{
  "sections": {
    "review": {
      "merge": {
        "gates": {
          "github:Jitsusama/agentic-harness.pi": {
            "command": "bash <the install>/scripts/merge-gate.sh",
            "minutes": 90
          }
        }
      }
    }
  }
}
```

New library modules should ship with tests that assert
**observable behaviour through the public API**, never
internals. A test that would still pass after a legitimate
refactor is a good test. A test that breaks when you rename a
private helper is testing internals.

Extension wiring (`renderCall`, `renderResult`, tool
registration, pi-side gates) is generally not unit-tested
because it depends on pi's runtime context. Exercise that
live via `/reload` in a running pi session, or with
`pi -e ./extensions/some-ext` to load a single extension in
isolation.

**A session runs the extension it loaded at startup.** Editing
a file here does not change the tools in the session you are
editing from, even though this package is installed by path.
So driving a tool is evidence about whatever was loaded, not
about the working tree, and the gap is invisible: the tool
answers normally and answers the old way. This has already
produced a confident bug report against behaviour that had
been fixed hours earlier. Before treating a live tool run as
evidence, call the `reload` tool onto the tree you changed, or
check the claim against the test suite, which always runs the
tree. After `reload`, `/harness` says which code the session
runs, and the footer shows `⇄` while it is a tree.

**A reload re-evaluates a `.ts`, but not a `.mjs`.**
Measured, not inferred: build a jiti the way pi builds one,
with `moduleCache: false`, and import a barrel over a leaf.
Edit a `.ts` leaf and the new value arrives on the next
import. Edit a `.mjs` leaf and the old value comes back, and
an export added to it reads `undefined`. Taken against pi
0.84.1 and the jiti it ships; the routing that produces this
is jiti's business and was not read, so treat the behaviour
as the fact and not the explanation.

That is what killed a council. A constant had been added to
`runpi/journal.mjs` and merged mid-session, the reloaded
`tools/ask.ts` read it, the value was the one from before
the merge, and seven reviewers died on `Cannot read
properties of undefined (reading 'split')` before any of
them spawned. The round left no reviewer directories at all,
which is how a crash in the parent is told from one in a
child.

Three files can do this, and they are the `.mjs` a running
pi imports a value out of: `runpi/journal.mjs`,
`runpi/assistant.mjs` and `runpi/grace.mjs`. Any change to
one under a live session sets it up, whether it arrived by
merge, by rebase or by your own editor. `runpi/watchdog.mjs`
and `runpi/supervisor.mjs` are not on the list, and the
reason is the opposite one: nothing in this process imports
them, because they run in a child that is spawned fresh and
reads them off disk every time. The hazard there is the
mirror image, a parent that reloaded and a child that did
not, disagreeing about a constant they share.

Reads of those three are guarded, so the next occurrence
names itself instead of throwing arithmetic on `undefined`
somewhere downstream: see `runpi/fresh.ts`. The guard cannot
stop the staleness, only the mystery.

The obvious fix is to stop having `.mjs` at all, since node
has stripped types since 22.18 and this package demands
22.19. It was tried, and it cannot be done. Node refuses to
strip types anywhere under a `node_modules` directory, which
is where a consumer install puts this package, and refuses
with `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING` at the
first import. The spawned supervisor would not start at all,
and no test here would say so, because a package installed
by path is outside `node_modules` and strips fine. A council
ran green through the converted script on this machine while
being broken for everybody who installs the package
normally.

So the seam is structural. A module shared between a parent
pi loads through jiti and a child node spawns directly has
to be a `.mjs`, and a `.mjs` is the thing a reload cannot
refresh. Removing the hazard needs a build step, and this
package does not have one on purpose.

**After pi upgrades, restart rather than reload.** A session
pins its subagents to the install it started from, on
purpose: `lib/subagent/install.ts` stashes that snapshot
under a `Symbol.for` key so a reload cannot recapture a
path an upgrade has since deleted. The consequence is that
when the versioned `~/.pi/pkg/pi-<version>` directory does
go, every child dies at startup on a path the parent is
still pointing at, and a reload cannot help, because the
running process is the old one either way. A whole council
was lost to this, a different one from the council above.
The snapshot needs a global key precisely because a reload
does re-evaluate this module, the same re-evaluation the
previous note is about.

`pnpm test` runs everything in about 94 seconds but the browser
tests, which drive a real Chrome in a lane of their own,
`pnpm test:browser`. That lane fails before any test runs where
there is no Chrome, rather than skipping every suite and reporting
a pass that tested nothing.

It was not always this fast, and the reason is worth knowing because
it was not a slow test anywhere. The browser lane ran twice, once in
its own job and once inside `pnpm test`, and it ran one file at a
time because four workers had been observed putting seven browsers on
the machine. Seven was the tell: four workers cannot make seven
browsers unless something else is running them too. The duplication
caused the contention, the contention justified the serial lane, and
the serial lane made the duplication expensive. Removing the
duplication let the lane run four wide, which took it from 275s to
70s and the whole suite from roughly five minutes to 94s, with the
race guard enabled and no race.

The pool cap counts workers, not processes, which matters when a test
spawns one: a supervisor test is node spawning a script spawning a
child. That is how the suite used to drive the load average to 24 on
a twelve-core machine and then starve its own subprocess tests until
they blew a two-minute budget. If you add a test that spawns
something, keep its budget small enough that a starved run says so in
seconds.

Those tests now have their own lane, `process`, listed by name in
`vitest.config.ts` and run one file at a time on one worker, but on a
lender, in its host run and a lent check's first run. Capping
the pool was not enough on its own: a supervisor test competing with
four workers of ordinary tests starves the very child it is watching,
and the failure reads as a reviewer that would not spawn rather than
as a machine that was busy. Two cases failed that way for weeks and
were green whenever anybody ran them alone, which is the signature.
Add a test that spawns node from node to that list; the six there
now are the subagent supervisor's, the reviewer's, the fleet's and
the load check's, not every test that shells out. It costs about 45 seconds, and `pnpm test` runs every
project, this one included.

There is no CI. `pnpm check` runs `pnpm lint`, `pnpm typecheck`,
`pnpm knip` (an unused file, dependency or export fails it), the tests the change touches beside
origin's main, the browser
tests it touches (`pnpm test:browser:changed`), and
`pnpm load-check`, before merging. A change that reaches no
browser test runs none, so only one that does needs a Chrome. The load check installs a copy with production dependencies only, the way pi
installs from git, and loads it through pi with nothing else
loaded; it is the only check that sees a runtime dependency the
install does not hold.

Lint runs Biome through `scripts/lint.ts`, which fails when Biome
was killed or exited 0 without saying it checked any file. Biome's
own node wrapper reads a killed binary as success, and on a Mac in
Santa's lockdown the binary is killed at its start, so `pnpm lint`
once passed there having checked nothing. Lint runs on a Linux
machine.
