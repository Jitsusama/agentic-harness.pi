# Work Integration

Somewhere to work, and knowing what is in it.

Reviewing a change and working on one are different jobs. The
review tools answer the first; this answers the second. It hosts
the tree provider registry for a session, ships the plain-git
provider, and exposes one tool.

## The Tool

`work` takes an action, and defaults to listing what is held.

| Action | What it does |
|---|---|
| `tree` | Cut a worktree, checked out at a branch |
| `snapshot` | Pin a snapshot at a commit, optionally sparse |
| `trees` | List the trees this session holds |
| `release` | Give a tree back |
| `status` | What has changed inside a tree |
| `record` | Stage and commit the work in a tree |
| `branch` | Make a branch in a tree and check it out |
| `carry` | Bundle what a tree couldn't push, with this session, for the share to take home |

A worktree is checked out at a branch and is yours alone. A
snapshot is pinned to a commit and may be shared with another
reader, because reading does not disturb a reader. Ask for the one
that matches what you are about to do, and always say what it is
for: the purpose names the tree, which is how it is recognised
later and how a second caller avoids cutting a duplicate.

What starts from a remote's branch starts from where the remote
has it now, not where the checkout last fetched it: a new branch
made by `branch` from `origin/main`, a tree cut on a new branch
(from its base, or the remote's default branch), and a `rebase`
onto `origin/main`. Each fetches that one branch first, and the
answer names the commit it starts at. Trees cut from a checkout
that had not fetched since a merge came out a merge behind, and
were built and checked on a main that was gone. A fetch that
fails leaves the start as it was and, for `branch` and `rebase`,
says why.

Asked for a branch the tree is already on, as `tree` made it, from a
remote's branch, `branch` moves it up to the fresh start by a fast
forward, when every commit on it is in that start. Staged and unstaged
changes come along, and one the start would overwrite stops the move
with nothing changed. A start that isn't a remote's branch moves
nothing. On 19
November a World tree's branch, made at a stale main, could never
reach the fresh one, since git refused a branch that already existed.
A branch with commits of its own is left where it is, and the answer
says to rebase.

A `rebase` replays only the branch's own commits. When it can, it
judges them by the remote's trunk, fetched first unless it was
fetched lately. A commit that is already on trunk stays there, and
the answer counts the commits it left off rather than carrying them
as the branch's own. Early on 23 November a core.nix branch with no
commits of its own, sitting on a merge trunk held, was rebased onto
a base that held only copies of that merge's commits. It came back
with 8 commits replayed on top, undoing trunk's later edits to 8
files. A base
the branch already holds answers that there is nothing to replay.
A base git doesn't know is named before anything else is asked.
When git can't say which commits are trunk's, the rebase is
refused and nothing is replayed. With no remote trunk to judge
by, every commit the base lacks is replayed, and the answer says
so. `restack` still replays each branch as git does; it isn't
judged by trunk.

The tool is marked sequential, so pi runs any batch holding a
`work` call one call at a time, in the order written. Side by side,
a resume once read the tree before the `git add` written ahead of
it, and a branch before the `git revert --abort` ahead of it, and
each reported a halt or failure that was gone by the time anyone
looked. A batch with no `work` call in it still runs side by side.

## A Cargo Tree Starts Warm

A fresh worktree of a Rust workspace has no `target/`, so its
first build compiles every registry crate again and writes
another full copy of them. With several agents each cutting a
tree of the same workspace, that is what fills a disk. So when
`tree` cuts a cargo workspace with no `target/`, it clones the
`target/` of the tree beside it (or the checkout it was cut from)
that built most recently, from the same repository.

The clone is copy-on-write or nothing: `clonefile(2)` on macOS,
which fails rather than falling back to a copy the way `cp -c`
does, and `cp --reflink=always` on Linux. It costs no space until
one side writes. Cargo reuses the registry crates, whose
fingerprints name the registry and not the tree. The workspace's
own packages would not be safe to reuse: cargo hashes a path
package by its place in the workspace, so a sibling's build of the
same member looks fresh here. So every fingerprint of a package
that either tree's `Cargo.lock` records without a source is
removed, and those rebuild. Only the profiles are cloned, without
`incremental/`, the lock or the uplifted binaries. The clone runs
under cargo's lock on the sibling's profiles, skips a sibling
that is mid-build, and is staged beside `target/` and moved into
place, so a failure leaves nothing behind.

On a 58 GiB walgit-rs target the clone took 1.3 seconds and
18 MiB. The first `cargo test -p walgit-wal --no-run` afterwards
compiled 30 packages in 32 seconds: the workspace's own crates,
and the gix family above its `gix-hash` patched from a path.

## A Tree It Cut Is Trusted

A pi started in a tree the work tool cut, or a folder inside one,
is trusted without pi's folder-trust prompt: this extension answers
pi's `project_trust` yes for any folder its records name, for that
process only, so no decision is saved for a tree that goes. On
2026-11-07 three spawned sessions sat at that prompt in agent-cut
trees until their orchestrator answered it by hand, and Joel ruled
the next morning that such trees are trusted by default. Every
other folder asks as pi always has.

One kind of tree is answered no instead (`tree-trust.ts`): one whose
own `.pi` holds code, in a pi that isn't a host. A fenced command
can write an agent's tree, and a carry can bring one from another
machine, and a yes makes pi run what the tree's `.pi` holds outside
the fence: its extensions, MCP servers and packages, and the
programs its settings name (`lib/internal/fence/folder-code.ts`,
the list a host pins by). A host loads such code only as the person
allowed it; a plain pi has no pins, so it loads none of the folder's
own, its skills, prompts and settings included, since pi trusts a
folder whole or not at all. The session starts and works as any
other, and is told once which entries held the code and that
starting pi there with `--approve` loads them. The no holds for
that process alone and whatever pi's trust store says of the
folder: pi saves a yes of its own for a folder it reloads in, and
nobody was asked about a tree an agent cut. What it gives the
person: code written into an agent's tree, by a carry or by a
fenced session, isn't run outside the fence at the next plain
start there.

The no doesn't rest on the record alone. A carry puts a tree
among the broker's and writes no record of it, and records that
can't be read name no tree, so a folder among the broker's trees
whose `.pi` holds code is answered no whether or not a record
names it. The yes does rest on it: a folder nothing says an agent
cut, holding no code, is pi's to decide as ever.

That is the start alone, and three things stay open. A folder
answered yes, or one holding nothing pi asks trust for, is trusted
for that process, so code written there afterwards loads at that
pi's next reload, which the session's own model can ask for. Code
written between the answer and pi's reading of the folder loads at
the start. And a tree a carry puts in a checkout under home, not
among the broker's trees, is judged by pi's trust store alone.
Words are loaded on a yes as they always were, the system prompt
files included.

## A Tree Comes With Its Repo's Rules

pi loads AGENTS.md only from the folder a session starts in and
its parents, so a session started in home, or in one repo, that
cuts a tree in another works without that repo's rules. On
2026-11-03 seventeen sessions started in home, builders among
them, and none read core.nix's test pyramid. So `tree` and
`snapshot` (and `quest tree-add` and `tree-adopt`) say the tree's
rules after the tree, when pi loaded none from that repo at the
session's start, once a repo a session. A repo is known by its git
common directory, so every worktree of a checkout is one repo;
rules pi loaded with the same text count as loaded too. A World
tree's rules are read from its one checkout below, `src/`. Rules
up to 16 KB are said whole, as pi would have put them in the
system prompt; past that, as one repo's 422 KB file is, the answer
names the file and asks for it read. The answer adds to what the
model was sent and edits none of it.

## Why a Provider Registry

The plain-git provider cuts a `git worktree` and is right for
almost every repo. It is not right for a repository whose own
tooling knows how to cut a tree from it, and World is that case:
`dev tree` understands sparse zones that a plain worktree of the
whole thing would not.

So providers register over the event bus rather than by importing
the registry, and a specialised one lives in whatever package
owns that knowledge. Selection is by specificity, most specific
first, and it never silently defaults: an unclear choice is
refused with the candidates named.

The handshake runs both ways, as the review substrate's does. This
extension emits `work:ready:v1` when its registry is live and
answers `work:request:v1` for anything that loaded later, because
the bus does not replay and load order between extensions is
nobody's choice.

## Heavy Git Waits Its Turn

The plain-git provider runs git itself rather than through the
bash tool, so its pushes and fetches of World went past the
machine's queue: no walk's slot, no shared slice, and the LFS scan
the queue leaves out of a push that holds no LFS file. From 5
November to the morning of the 6th, 9 of its 16 pushes of World
were stopped by its ten-minute clock, while the queue's that
morning took a median of 29 seconds. Each command it runs is now read as the bash
tool's would be, and one the queue takes runs as the queue's shell,
on a five-hour clock that counts the wait
(`lib/internal/priority/queued-exec.ts`). Everything else runs as
it did.

The push runs through that same git. Until 20 November it ran on
the ten-minute clock of its own, so it never reached the queue, and
that clock counted the wait at World's push gate, a hook that holds
a push for up to 30 minutes while another runs. Five pushes queued
at the gate behind one that hung for 25 minutes timed out before
their turn came. A push the queue doesn't take now runs on a clock
that stands still from the gate's line saying it waits its turn to
the line saying its turn came, with 35 minutes for all its waits
together (`lib/core/exec/clock.ts`). Only a line that starts with
the gate's name and says `this one waits its turn` holds it, so a
remote's `remote: ` line holds none, and only a git run in a World
tree is read for it, so another remote's ssh banner can't stretch a
hung push's clock. While it waits, the call's row says so, and a
clock that runs out says how long the push ran and how long it
waited, each apart. The tests pin the gate's words as this package
reads them, not as the gate says them, so a gate release that
rewords that phrase needs `WORLD_PUSH_TURN` read again.

This git is held to the folders it may run in (`tree-git.ts`)
before the queue takes it, since the queue runs it as a shell line
the guard would let by: a queued push of a tree whose `.git` a
sandboxed command pointed elsewhere is refused, not run.

A branch, push, rebase, resume, restack or sync still running after a
minute moves to a job of kind `work`, as a long bash command does,
since on 11 November 21 such calls held their turn, the longest 301
seconds, while the person's typed lines waited. A branch joined them
on 19 November, when its fetch of World's main held a turn for two
minutes. Its result arrives as a message
of its own. A record never moves: its gate can wait on the person, and
a panel left open behind a job would answer nobody.

A checkout's fetches follow the package config's `work` section, keyed
by the checkout's git folder (`lib/core/work/fetch-rules.ts`):

```json
{
  "sections": {
    "work": {
      "fetches": {
        "/home/someone/world/git": {
          "prefetched": true,
          "through": "a-call-is-on && exit 75; exec world-push-turn 1 \"${PI_QUEST:-work}\" --"
        }
      }
    }
  }
}
```

With `prefetched`, a fetch of a remote's branch moves its tracking ref
forward to what `refs/prefetch/remotes/` holds, and a fetch naming no
ref is answered by the prefetch, so none reaches the remote. A ref
already ahead stays. A fetch the prefetch can't answer runs behind
`through`, given git and its words as `"$@"`, inside the guard and the
queue: one of a commit by its id, of a branch the prefetch lacks or
that a force push moved off the ref's line, of a remote nothing was
prefetched of, with an option other than `--quiet`, `--no-tags` or
`--no-write-fetch-head`, or one whose move git refused. A tree, a
branch, a rebase and a sync fetch through this git too, not only a
snapshot. On 24 November two snapshots of World each fetched 5.4 GB at
once outside every turn. A checkout the section doesn't name fetches as
it always did, since git's maintenance writes `refs/prefetch` in
repositories nobody promises to keep fetched. The folder is matched as
written or through its links.

The prefetch doesn't run during a call, so an answered start can be
that far behind origin; the move isn't logged as a fetch, so a start
that trusts a recent fetch asks again rather than trust a prefetch of
unknown age. A short id merged since the last prefetch isn't found, and
the refusal says to give its full id. A branch's or a replay's fetch
runs on its three-minute clock in the queue too, waits for a turn
included, and past it starts from what it has.

## A Push Runs Its Checkout's Push Check

In the week to 27 November a check failing was found only at the
gate on 10 changes, each a push, a wait for the gate and a push
again, since nothing ran before `push`. A checkout the `work`
section names in `pushChecks`, keyed as `fetches` is, has its check
run in the tree before each push (`lib/core/work/push-checks.ts`):

```json
{
  "sections": {
    "work": {
      "pushChecks": {
        "/home/someone/src/repo/.git": {
          "run": "bash tools/fast-rules.sh",
          "seconds": 300
        }
      }
    }
  }
}
```

`run` is shell text bash runs in the tree. `seconds` is how long it
may run, 300 when left out and at most 900; a check past it is
stopped. A check that exits other than 0, or runs past its time,
refuses the push and pushes nothing, saying which check, how it
ended, the line that runs it again (`cd <tree> && <run>`) and its
last 40 lines, stdout then stderr. One that passes pushes as before,
and the answer says it passed. A push the remote's ref, as the tree
last fetched it, already holds runs no check, so a push with nothing
new stays free. There is no switch to skip it: take the entry out to
stop it. An entry written wrong is left out, and that checkout
pushes as it always did. The folder is matched as written or
through its links, as a fetch rule's is.

The check runs at once, not in the machine's queue, and stops with
the work call that runs it. It waited for a turn from #2575 until 1
December, when the only check configured on any machine was a Mac's
clippy, which lowers its own priority to 19 and so yields by itself;
the desktop names none, and the queue had never taken one.

## A Push Goes by Its Checkout's Road

Some machines hold a checkout whose remote takes no push from them,
or takes one only at a cost the machine can't bear, and hand their
commits to a machine that pushes, by a command the machine's keeper
wrote. `push` knew none of that and went straight to git, so that
command was known only to sessions somebody had told. A checkout
the `work` section names in `pushRoads`, keyed as `pushChecks` is,
has its push carried by its road (`lib/core/work/push-road.ts`):

```json
{
  "sections": {
    "work": {
      "pushRoads": {
        "/home/someone/src/repo/.git": {
          "run": "/home/someone/.local/state/rooms/carry-push",
          "seconds": 300
        }
      }
    }
  }
}
```

`run` is shell text; bash runs it in the tree with the tree's path
and the branch as the last two words of its last command. It runs
outside any fence, so name a program no fenced command can write:
one in the store, or one under `~/.local/state/rooms`, which the
fence keeps read-only for this (`lib/internal/fence/fence-home.ts`).
That holds where the folder and the two above it are folders: laid
as a link it is not kept, and every fenced command loses its writes
to the home's state. It holds for fences laid by code that has the
entry, so a fenced session started before keeps writing there until
it restarts.
`seconds` is as a push check's: 300 when left out, at most 900. A
replace
hands the road the commit this tree last saw the remote hold, in
`PI_PUSH_OLD`, and any other push runs it with that unset, so a
road replaces nothing it was given no lease for. `PI_PUSH_COMMIT`
holds the commit the push is of and `PI_PUSH_REMOTE` the remote it
is for: a road that finds the branch at another commit, or carries
to one remote only and is asked for another, ends as failed rather
than carry what wasn't asked.

The road answers by how it exits:

- 0: the remote holds the branch at the tree's commit.
- 10: the remote refused the push. Where the remote is then read
  to lack the commit, what the road said on stdout is said as the
  refusal, and git is not tried, since it would be refused the same.
  A road that can't replace under a lease ends as failed for a
  replace, not with 10, so git's own lease is tried.
- anything else, or past its seconds: the road itself failed.

The remote is asked what it holds before the road runs and after.
Before, so a push with nothing new says so and runs no road. After,
since how the road ended and what the remote holds are two facts: a
road cut off once the remote had answered has pushed, and one that
says it pushed while the remote reads another commit has not, and
a 10 is believed only once the remote was read back and doesn't
hold the commit. Where the remote can't be read back, a road that
exited 0 is taken at its word, and one that exited 10 has failed, so
git tries: a carrier's tool can end 10 for a fault of its own, and
a refusal ends the push. What it said on stdout is still said
first, as the remote's words would be. The read is `ls-remote` of
the one ref by protocol 2, which reads nothing of the store; it
asks the remote's fetch side, so a checkout that pushes where it
doesn't fetch from is read wrongly.

A road carries a push and never stands in its way. Where it fails
and the remote doesn't hold the commit, git's own push is tried,
and the answer says that git pushed and why the road didn't; where
git is refused too, the refusal says both. The same is said where
the config, or an entry of its roads, can't be read and no road is
known for the checkout: an entry written wrong was once dropped
with no word. The push check, where the checkout names one, runs
first as before, and a check that fails asks no road. The upstream
and the tracking ref are written as after a push of git's. There is
no switch to skip it: take the entry out to stop it.

A fenced session's push takes no road, and git pushes as before,
said in the answer. The road is the config's command, but it runs
git of its own in the tree, and the tree's git settings are the
fenced session's commands' to write; pi's own git there is held to
rules a road's is not. After a road that failed, a replace names
the lease read before the road ran, since a bare lease is read when
git runs and would take in what arrived meanwhile. Where the tree
held no record to read one from, the lease names the branch as
absent: a first push asked with replace goes, and a branch the
remote holds that this tree never saw is not replaced. That holds
for a road that was never taken as for one that ran.
The withhold goes by the session that pushes, not by who wrote the
tree's git settings: an unfenced session pushing a tree a fenced
one wrote in still takes the road, as its push check still runs.

A `git push` typed as a command in a checkout with a road is
refused once before git starts (`typed-push.ts`, the `road-push`
guard). A road is named where git's own push is refused by the
remote or costs what the road spares: at one such checkout a plain
push, dry or not, read 38 to 49 GB of its object store cold before
it sent a thing. The refusal names the git folder the push was read
in, `work push` for a held tree's branch, and `git ls-remote` for
reading what the remote holds. The same call made again runs, since
`work push` carries no delete, tag, other name or remote, nor a
checkout no tree holds, and the reading of where a push runs errs
toward the road's checkout. The road's command is not named to run
by hand: so run, it gets neither the push check nor what a road is
run with. The checkout is read from the files, by the folder each
step of the command runs in and the folders really above it. A
push in a checkout the config names no road for goes as it did,
and so does every push where the config can't be read. A fenced
session's typed push is never refused, since its `work push` takes
no road either. Take the entry out, or turn the guard off, to stop
it; set the guard to `block` to refuse every time.

A road's entry may hold `says`, a sentence of the road's own that
the refusal passes on in either mode, after what `work push` does
not carry: the harness knows nothing of the machine, such as where
those pushes are to go from. It is said on one plain line of
whole characters, its first 300 at most, with no control
character or turn of direction. One that is no text, or is cut,
is said so in that checkout's refusal alone: the road still
carries, and no other checkout's push hears of it. A sentence
belongs to the entry it was written in, so a folder spelled twice
says only what the entry that is its road holds.

## Trees It Did Not Cut

A quest cuts its own trees and records them in its own front
matter, and this broker never sees them. Naming one, by its path
or a path inside it, used to answer that no such tree was held,
so work in quest trees fell back to raw git. The tool now asks
`work:tree-claims:v1` who holds the path, the same question `tidy`
and `reclaim` ask, and acts on the deepest claimed tree that
contains it. It keeps no record of such a tree, and `release`
refuses it with `quest tree-release` as the way back: one owner,
one removal path.

A claim may name a folder that holds its checkout rather than the
checkout: a World tree is cut as a folder with its checkout in
`src/`, the quest lists the folder, and git lists the checkout. So
`tidy` and `reclaim` keep the worktrees inside a claimed or recorded
folder that git lists as no tree of the repository, down to the first:
a tree cut under one of those, or under a claimed checkout, is a tree
of its own. On 4 December they compared path for path, and a reclaim
took three live quests' World trees, clean and pushed, leaving their
sessions in empty folders. Git's list says which held paths are
trees, never a `.git` on the disk, so a `git init` run in a held
folder switches nothing off. A folder whose record names no owner
puts the tree inside it to a person, as its own record would. The
unattended sweep reads a claim on another provider's tree and on an
idle tree wider, holding what lies inside or around it, since it
takes with nobody watching; a person's reclaim that held as widely
would keep every finished tree under a claimed main checkout for
good. A held folder that is another repository's checkout, or one
above many trees, holds the first trees under it all the same,
which errs toward keeping.

A tree standing where the broker cuts them that git won't read
is stranded: one cut from a clone the fence doesn't guard, or
whose git folder is gone. No checkout's git lists one cut from
such a clone, and every cut at its name died on git's bare
`already exists`, as a snapshot a host restart left on 20
November did. Release can't run git there either, so a session
releasing one in the work tool's own trees folder has it set
aside whole, as reclaim sets one, without reading it. Unlike
reclaim, release doesn't ask whether a process still works in it:
the release is the session's own word that it's done. While
another session holds it too, it stays where it is for that one,
and only this session's hold goes; one whose git entry is locked
by hand stays, as reclaim leaves it. A tree outside that folder
is left to whatever cut it.
Cutting at its name now refuses, naming the tree and the way out
that fits it. `tidy` lists each one no running session
holds, counted apart from the checkout's own trees, and
`reclaim` moves it aside whole to `work/stranded/`, since git
can't say whether it holds work. They are asked about again,
once for all, just before they move, and one with a record moves
only under that record's lock, as the sweep takes a tree. One a
process works in, one git has marked locked within the hour, and
one whose `.git` is under ten minutes old, as a cut still running
may be, stays; where the machine can't say what works in a
folder, every one stays (`lib/core/work/stranded.ts`). The
guard's own words for its refusal are never said back, since a
fenced command can choose the path in them. A tree set aside
keeps its `.git` as `.git-was`, parted from git's entry, which a
tree cut again at its name takes back. Cutting again from the
clone that cut a tree set aside forgets git's entry for that one
gone folder, a lock on it included once it is an hour old, and
tries once more; the clone's other entries stay for git's prune.
A lock `git worktree lock` left, or a cut killed before git was
told English, is never forgotten, so reclaim leaves that tree
where it is until it is unlocked from the clone that cut it. Nothing here
runs git in a tree set aside, nor should a person: a command in
the sandbox may have written the settings and hooks git, or a
repository inside it, would run.

## Trees Whose Sessions Have Ended

When a session starts in a pi host, the records of the trees it holds
are made to name the process it runs in now. After a host restart they named the
old one, and the disk guard, which judges a tree by its owners, took
the node_modules of a tree a resumed session was working in.

Three minutes after a session starts, and every hour after, it
takes back the git worktrees whose recorded sessions have all
ended, by `reclaim`'s rules: clean, and merged into trunk or,
detached, at a commit some ref holds. On 26 October, 185 such trees
sat on one machine, 48 of them reclaimable. In the outside runner, a
clean tree on a branch also goes when its HEAD is the head of a pull
request GitHub merged into trunk, read once a repository from the
newest thousand, since a squash merge leaves trunk without the
branch's commits and GitHub then deletes the branch: on 25 November
one machine kept 169 trees as squash merges or only copies, and 448
worktrees sat at such a head. Under the tree's record lock, just
before the move, who works there is asked again and HEAD and branch
are read again; each such take but the first waits the runner's
pause, and the branch stays. A repository gh can't list is named in
the log line's `unlisted`, and its trees kept as before. Hosts list
nothing, as the listing goes over the network with the lock held. A
snapshot also goes
when it is clean and its HEAD never left the commit its record says
it was cut at, whatever holds that commit: on 18 November one
machine kept 746 ended snapshots, 25 GiB, most at a pull request's
head from before a rebase. Its HEAD's reflog must name only that
commit, since a commit made there and then left is held by that
reflog alone. Files the commit under review tells git to ignore go
with it, as build output does. It looks again under the tree's
record lock before acting, so a session that took the tree up since
is seen. Under that lock it only moves the tree aside and forgets
its record; the removal comes after. A lock another process holds
past the wait keeps that tree alone, saying so, and the log line
names up to ten such trees with their lock and pid, rather than end
the run: on 22 November a live session holding a snapshot's record
lock past 10 s on a loaded machine failed a whole run 40 minutes in,
and it logged none of what it took. The move is a rename that points
git's own folder for the tree at its new place, as git's move does, so pi's
guarded git still runs there and a tree cut at the old place gets a
folder of its own. The removal takes the tree and that folder, after
the checks git's remove makes: not locked, no submodule, nothing
`git status` lists, untracked files included. The folder must be one
of the repository's own, since a tree's `.git` file is anybody's to
write who ran in it.
Git's move and remove read every worktree the repository has, which
with 2,061 cost 29 s and 19 s a take, so a run took 20 of 1,800.
Dropping a merged branch with `git branch -D` still reads them all,
but that cost 0.27 s with 1,130, and detached snapshots, most of
what a sweep takes, have no branch to drop.
A tree whose sessions all read as ended here is still kept where the
machine's node says one of them stands: it runs, is parked, or was
carried to another machine, where it lives on though no process here
is its own. The node is asked once a run, before any record's lock
is taken, by its own reader over the folder of tree records: at the
worker socket the machine lays for each realm's node, and where it
lays none, at the node's own. A session the node says nothing of
keeps a tree only where this machine's side of a quest's handover
holds a done file of its carry that reads as one and it hasn't come
back whole since; a file that is only a name marks nothing, nor does
another machine's side. A tree kept this way is left whole for that
run, out of the idle rules below too, since those can take a tree
the ended rules keep. The node's word only ever keeps: a reader that
is missing, too old to know the ask, refuses, runs past twenty
seconds or answers what isn't read here changes nothing, an answer
is taken whole or not at all, and the trees are judged as before.
The log line's `node` counts the trees kept, as `runs`, `parked`,
`carried` and `marked`, those left to the old rules as
`unknownAsBefore`, and in `unread` why a reader wasn't read, down to
the line and word of an answer. `tidy` and `reclaim` keep by the
same word and say nothing of an unread node.
A tree a live quest claims until spent stayed for as long as the
quest lived where its branch was on no remote, though every session
it was cut for had ended. The node's reader says a record `free`
once each session it names ended there a day ago, and such a tree
now loses one keep among the ended trees and no other: the one that
held a claimed tree on a branch no remote holds. That road reads the
tree again just before it goes, for a stash made on its branch, a
commit only its own history holds and a file git's status hides, and
its branch stays in the checkout. No other keep is lifted for a tree
taken outright: a claimed tree a stash was made on stays, and so
does a detached one at a commit no remote holds or with one only its
history holds, until its work is put aside as said further on. It
is counted spent only where every record of that tree, of one around
it and of one within it reads `free`, each of its sessions an end the
node watched leave (by `own`, `seen` and `leaving`, those three), and
the sessions named are the ones its records here name. That is
judged again under the record's lock as it goes, each link followed
anew, and a read that fails there keeps the tree. The word must also
have been asked for as one that frees must be. Its reader is the one
the system's own profile holds, which only the machine's owner lays;
one found by the search path still keeps trees and frees none. Where
the machine's folder of worker sockets lists any, every one listed
is asked and no other, that folder its owner's alone to write; where
it lists none, only sockets in the folder of this session's
realm's node's socket or of home's are asked, a machine in two
realms having a node for each there; that folder must be its
owner's alone to write and no link, each socket a socket and no
link, and only on Linux, where the fence leaves a command nowhere
to serve a socket in a node's place. Every node must answer whole,
so a socket file a dead node left in that folder fails its read and
nothing is spent until it is gone. A machine in two realms was
never whole before its second node's socket counted as its own, so
the first sweep there on the code that counts it is the first to
put claimed trees' work aside and to tell their providers those
sessions ended, whatever `nodeWordFrees` says: read that run's line
before the next. A session started before keeps the old rule until
it starts again.
Otherwise nothing is spent that run, and the log line's
`node.unfreed` says why. A node the system's own reader couldn't
read, while it read another, may hold a session the others watched
leave, brought back under its realm, so it keeps every such tree;
`node.blind` then says, on each run that asks the nodes, which
realm's node wasn't read, the reader's words why, and how many
claimed trees waited on it: those the nodes read say spent, and
those they say nothing of, which only it could speak for. Where
something else stood in the way it says that in the count's place,
and where no node was read it says no count. What the nodes read
said is only counted from, and spends no tree. `node.spent` counts
the trees so judged,
and `node.unspent` counts the rest by what stood in the way, as "the
node says kept of a record of it". A record the node says `lesser`
rests on an end it didn't watch leave, which may hide a session a
carry started elsewhere, so such a tree is weighed here rather than
counted spent by the word. Its line must name the records it is
lesser by, sixteen at most and all of them, each one line of the
same answer that the node itself says `lesser`, or `kept` only as
`shared` by a record beside it, and whose sessions ended by the
node's rules; a named record's own names are never followed. A line
whose names or whose word of more can't be read keeps its own tree
and no other. Then no session of any of them may show a sign of
having left this machine alive, read in the handovers this machine
holds (`lib/internal/carry/left-unseen.ts`): every quest that lists
the tree must hold a handover here that reads, no quest's handover
here may hold a file named for the session, none may be reached
through a link, and no carry may be staged or left half staged
here. The quests that list a tree are named only by a walk that
read every quest; one that left a quest out names none, and the
tree stays. This machine's name is read strictly, the hostname
standing in only where its node recorded none. The first pass reads
the handovers once for every tree, and each is read afresh as its
tree goes, since a carry may begin after the sweep's first look. It
is needed and is no proof. A quest that never carried holds no
handover here, which can't be told from one cleared away, so its
lesser trees stay, as does one whose node names more records than
are read or, from an older reader, none. A handover's files are the
quest's own to write, so a command of its own may remove one, or
leave an empty folder that reads as a handover; a session that came
back keeps its tree by the file it left; a quest sealed here loses
its scratch folder, its handover with it; and a carry between its
staging and its first file shows nothing, as for a tree said free.
What kept a tree names no quest and no path, since the log counts
trees by it. A record of a leaving that a quest's command can't
write is the cure for those, and is not built yet. Last, the
machine's owner must
have switched the word on to free, as `"nodeWordFrees": true` in the
package config's `work` section. A node says it watched a session
leave, and a build of it older than its fix for a look that read
nothing says so of a leaving it never saw; no answer says which
build a node runs, so the config does. It is off unless written, the
word then taking no tree outright, and it is read
only where all else is sound, so a machine with it off still says in
`unfreed` what else stands in the way. The first runs on a machine
are worth reading for those three before it is turned on. The
switch guards the outright take alone: with it off, a claimed tree's
work still goes aside under a ref by the nodes' whole word, as said
further on, and no setting stops that. The switch
is read from `~/.config/pi/agentic-harness.pi/config.json` alone,
which the fence keeps read-only to every command, and never from
where `XDG_CONFIG_HOME` points; `unfreed` names that file. The fence
keeps the home folder's `.config` and not where a link in it leads,
so the file must truly lie under it: a home whose `.config`, or
whose config file, is a link into another folder reads as off. So
does a machine whose settings live under a config home elsewhere,
where turning the switch off in the file pi names does nothing and
a `true` in the home folder's own still switches it on. Only this
switch is read so: the `work` section's other settings, its push
checks among them, are still read by the config home.
`tidy` and `reclaim` read a quest's claim as before.
A tree claimed
over `work:tree-claims:v1` for good, one whose record names nobody,
and one the broker never cut are left alone; one claimed only until
spent goes by the rules above once its sessions end, and by the idle
rules below only as they say. The outside runner alone also
finishes up to ten removals a run that stopped part way: folders named
as cut trees with no `.git` at their top or just below, which no record
or claim names, reaches into or holds from above, untouched for a day
in their top two levels, and in which nothing works just before each
is moved. A taken tree's branch stays,
unless origin's trunk holds every commit on it, as on release; a
branch kept for a live session's taken worktree stays regardless,
as below.
One sweep runs at a time on a machine, and none starts within 90
minutes of one ending, a session's or the outside runner's, told by
`sweep.lock.ended` beside the lock: each session sweeps on its own
timer, and on 18 November about 120 of them kept one sweep or
another running without a break. It was 20 minutes, and none for
the outside runner, until 8 December, when one session walked 532
trees for fifteen minutes, took none, and walked them again 48
minutes after. The outside runner so sweeps at every second of its
hourly runs where a sweep ends within half an hour, and says in its
journal when it rested. It rests after none once no sweep of its own
has reached its end in two hours, since a session that still sweeps
leaves the same mark and only the runner finishes the removals a
sweep stopped at; nor does a run by hand. A sweep that stood down
before it began leaves no such mark, and each looks at the mark
again once it holds the lock, so one that ended since its first
look, or that it waited on, rests it. The
outside runner alone waits up to half an hour, looking every ten
seconds, for another sweep to end, where a host's sweep stands down
at once: on 25 November its 09:00 and 10:00 runs stood down in about
20 s, so the removals only it finishes waited. Its line says how long
it waited in `waitedMs`. Each
sweep writes a JSON line to `sweep.log` in the work state folder,
but for one that rested. One that found another running says so,
as the sign of a sweep that holds the lock and never ends. The
outside runner says each such sweep in its unit's journal too, in
one line of counts, as `pi-sweep: sweep ran in 4812 s: took 85
trees, kept 429 (211 because ...), left 120 idle unjudged`: on 5
December its journal held nothing of runs 80 minutes long. The line
says how long it waited its turn, where it did, and that its moment
stopped it with what that left, so a run cut short doesn't read as
one that finished.
The log's line counts the commonest reasons trees were kept in
`keptFor`. A tree pi's git wouldn't run in is one reason there
whatever the refusal, so `keptForGit` says which kinds of refusal
kept them, each with how many trees and the first of them
(`sweep-refused.ts`). A kind is said in the guard's fixed words
that name no folder, as the tree listing says it: a refusal's own
words name the tree's repository, which a sandboxed command can
choose by writing the tree's `.git` file. A refusal of no kind
kept, or of a repository above the tree, is counted as another
kind without its words, and the first tree of it can be asked. On
9 December a run kept 27 trees for that one reason, and nothing
written said whether a `.git` was a link, a repository stood
unguarded or a folder held no `.git`. A tree whose repository is
gone is refused too, and is counted as gone, not here.
`othersFirstSlowest` names the tree whose turn took longest in the
other providers' share before the idle phase, and how long: the
same run's share took 110 s against a bound of 60, and nothing said
which tree's take held it. The turns add up to the share, and the
pass after the idle phase is not timed, as it is not what overran.
The line only says so: a take begun still runs to its end, and a
run that fails, or a take that never ends, leaves no such line.
A run that gives the other providers' trees a share before the idle
phase lets that share and the ended worktrees take turns going
first, run by run, by a file beside the lock (`share-led.json`,
`sweep-turns.ts`): on 9 December a run at home kept 267 ended
worktrees, left 70 unjudged and spent its five minutes there, so the
other providers' share got none and 232 of their folders stood, as
in the runs before it. `ledBy` on the line says which went first,
and `stepsMs` how long each step before the idle phase took: reading
what is held, listing each repository, the orphans, the removals a
run left stopped, readying and listing what the shares judge
(`readied`), the ended worktrees, the branches they settled and
asking the holders again (`heldAgain`). The other providers' share
says its own time in `othersFirstMs`, and with it the steps add up
to what the run spent reaching the idle phase, whichever share led.
The file is written as the run chooses, so a run killed in its first
share still gives the next the other; a run whose moment was over
before either share writes nothing, so its leader leads again. A
file that can't be written leaves the same share leading run after
run, and each such line says why in `ledUnwritten`. Where another
sweep takes the lock in a leading share of the other providers'
trees, the ended worktrees are not walked and are counted in
`endedLeft`. It orders the judging and no more: it takes no tree a
run would have kept. One of the other providers' trees kept after
a judging of twenty seconds or more is remembered in
`others-kept.json`, beside the lock, at its last use and its last
move (`sweep-slow-keeps.ts`): a later run asks it nothing while
those read the same, for a day at most, keeps it for the same
reason, and `othersStood` on the line says how many. On 10 December
a run's whole share went on one tree's status running out its
minute, which the next run to reach it would have read again. Only
a keep is remembered, so a tree since spent waits out the day or
its next move; a quick judging, and one that threw, is asked every
run. A branch trunk holds, settled, can go one run
sooner where the other providers' tree that had it out went first.
A provider's call that hangs in a leading share costs the ended
worktrees that run, where it cost them nothing before; `ledBy`,
`othersFirstMs` and `othersFirstSlowest` say so. A host's own
sweeps give no such share, so they write no file and say no
`ledBy`; `stepsMs` is on every run's line.
Every run that reaches its idle phase times what follows it under
the lock: `afterIdleMs` is the pass over the other providers' trees
a share left, and `rootsMs` the idle roots dropped after it. On 11
December a run at home spent 49.8 s there that no figure held.
Where the machine keeps count of what a run reads off disk, the line
says it by step and share in `readMb` too: each step of `stepsMs`,
what came before the run's turn (`before`), the other providers'
share (`othersFirst`), the idle phase (`idle`), that pass
(`afterIdle`), the roots (`roots`) and the count at the node
(`counts`, only where one was made, and timed in
`node.unknownHereMs`). That run read 4085 MB in no step its tally
named, since that counts around git's commands alone. The count
takes in every program the run starts, a provider's own among them.
It is read once a step and acted on nowhere, and what the program
read before the sweep began is in none of them. A step whose
reading is missed says none, and its reads are said with the next
step's; a count at the node cut off at its bound reads on after
it, in no figure. A run that fails says on its `failed` line the
steps it timed and what each had read, with what it read since
the last of them as `faulted`.
A sweep stands down for an act the machine has armed, a switch to a
new build or a node's take of one, which waits on a quiet disk: on 6
December a switch waited twice in one evening on a pass. Whoever arms
the act lays a file named armed in the integration folder under the
user's runtime folder, or where `PI_SWEEP_ARMED` names, and it counts
for two hours from its writing. A sweep asks before every take and
before each tree's status, and
once the file stands takes and asks nothing more (a run past its
moment alone asks on, to save what it remembers): it ends logged and stamped,
its line saying `stood down for an armed switch` with the file's why
and what that left for the next run, each tree it left kept for that
reason. A run that wins its turn under one does nothing at all. One
that stood down part way saves what it learnt of the trees it asked,
the rest carried over from the file as it then stands, and rests the
machine ten minutes, not the whole rest: it left most trees, and a
call must not cost them two hours. The outside
runner doesn't start under one, says so in its journal, and leaves no
stamp. Whoever lays the file takes it away once the act is live or
stood down; a file dated more than a minute ahead counts for nothing,
and only a plain file of a line's length is read for its why.

A sweep stands down for a call the person is on too, as
`a-call-is-on --here` says: on 8 December one read 53.8 GB off the
disk in 33 minutes, through one call and into the next, having looked
at the machine once before it began. The outside runner asks before
it begins and every five seconds while it runs
(`lib/internal/calls/watch.ts`), so a call begun since stands it down
at its next tree, saying `stood down for a call the person is on`.
Where the program can't be asked, or gives no answer in five
seconds, the runner says so once a run and sweeps, and a session's
sweep logs it as `callUnasked`.
Every phase asks before each tree: the ended trees, those whose
repository is gone, removals an earlier run was stopped in, the idle
trees and the other providers'. So a run that has stood down, for a
call or an armed act, begins on no tree after the one it was on: a
judgement or a take begun runs to its end, since a take cut off part
way would have a tree to put back.

A run is short. It asks ended trees their status for two minutes,
counted while it asks, and judges and takes for five from when its
turn came (`sweep-call.ts`); a take or a provider's call begun by
then runs to its end, and the rest is kept for the next run, which
begins with it: when each ended tree was last judged is kept in
`ended-judged.json` beside the lock, and a run asks and judges first
the trees never judged or left by the run before, then those judged
longest ago, in one order across every repository. Git is asked a
repository at a time, so that order is cut into slices, the first
tree alone and each slice twice the last, and a slice's trees are
asked repository by repository: a repository that gains a new tree
each run no longer goes first and spends the asking on trees judged a
run before. Each slice is judged before the next is asked, so a run
too short for every tree takes what it asked first. So every tree is judged within as few runs as hold them
all, where a start drawn by chance alone, as it was, gave each a run
only by chance: on 8 December two runs judged 199 and then 156 of
about 300 trees. Chance still orders the trees judged equally long
ago. The turns are written as each repository's share of a slice
ends, so a run its unit stops keeps what it judged. They only order
a run, so one remembered wrong costs a tree a later run and never
lets one go.
Before each tree the outside runner waits while the disk stalls, half
a minute at most, and it says each tree in its journal as
`pi-sweep: asked PATH: clean, in 84 ms`.

No sweep asks git anything that reads an index past 64 MiB
(`lib/core/work/sweep-light.ts`). Git reads a tree's whole index to
answer a status, however little of the tree is checked out, and most
of that day's reading was one repository's index, 546 MB a tree,
about a hundred times over. Such a tree is found by the size of its
index file and any shared index beside it, a stat or two, kept, and
said as `passed over PATH: its index
is 546 MB, more than a sweep reads to judge one tree, so it is kept
unjudged`. It is taken by whatever takes trees by their claims
alone, never by a sweep that would have to read it. A tree whose
`.git` or index is no plain file, a link or a pipe or a git file
longer than its one line, is kept the same way, since where its
index lies can't be read without trusting what ran in the tree.
No session sweeps where the outside runner starts. At each start,
before it finds whether it may sweep, the runner writes
`sweep.lock.sweeper` beside the lock, naming the providers it
loaded, and a session whose providers are all named there stands its
own sweeps down while that file is under a week old, whatever the run
then did. Until 8 December only a stamp stood sessions down, left by
a run that reached its end and two hours long: that night a switch
stood armed for most of an hour, each run stood down for it, and a
session swept on its own thread for 14 minutes, a provider's reads
taking 4 to 9.7 GiB each, with a person at the keys. A runner that
starts and can't sweep says so in its unit's state, and nothing
sweeps in its place until that is mended: the first session to stand
down for it once a day has passed with no outside run reaching its
end writes one line to `sweep.log`, `unsweptOutside`, with when the
last did, and one a day after. A timer taken away hands sweeping back
to the sessions within the week, and removing `sweep.lock.sweeper`
does at once; the week is by the wall clock, so a machine off for
longer wakes to a session's sweep. A session with a provider the
runner doesn't load sweeps as before, and a module the runner passed
over once keeps its providers in the word, which only a run that
loads all it is given without them takes out. A runner that finds it
can't work in the place at all (git won't run, or it can't see every
process) takes its word back and says nothing, as does one run by
hand with `PI_SWEEP_BY_HAND` set to anything but `0`. A run by hand
is one a person asked for, so it rests after no sweep and, where it
can stand down, is not held to a run's five minutes of judging or
two of asking (`sweepMinutes`, `sweep-call.ts`): it judges until
its trees are judged or its runner's 80 minutes end, and gives the
other providers' trees twenty minutes before its idle phase where a
timer's run gives one, so one run can take a backlog that the
timer's runs take a slice at a time. Its idle phase is still 200
takes and half an hour at most. It still stands down for a call or
an armed act, waits out a stalled disk between trees and pauses
between takes. A run by hand that can't ask whether its person is
on a call, or has no place to look for an armed act
(`PI_SWEEP_ARMED` or `XDG_RUNTIME_DIR`), keeps a run's minutes and
says so: both looks fail open, and the minutes were then all that
ended a run, as on 8 December one read through two calls. Past its
80 minutes a run still asks the trees left in its listing their
status, and a call or an armed act begun then ends that asking.
It says where its reads went, by step, only where its cgroup holds
it alone, as a unit's does that starts it by hand to take a
backlog: every process the kernel lists there is the runner, one
that started it or one it started, and no cgroup lies below. From
a shell, whose cgroup holds whatever else the login runs, it
counts no reads and says once why. It looks again at its end, and
where the cgroup then holds more it says so after its reads, which
may count another program's; what came and went between the two
looks is not seen.
Left as they are: a run by hand that a call stands down part way
leaves the timer's runs their whole rest, so whoever started it
starts it again; one killed part way loses the statuses it read,
which the next run reads again; and it runs under none of its
unit's limits unless whoever starts it gives it a scope that has
them.
Each tree in its `taken` says `why`, given where it was taken and
saying only what that rule read: that every session its record named
had ended and what holds its commits, which provider judged it, that
a removal of it had stopped part way, that it sat unused in a live
session, that its clone was gone, or that its folder was already gone
when its release failed. A snapshot taken at a commit no
branch or tag holds names the commit. On 5 December a line named
three worktrees by path alone, which read as a loss until the source
was read.

A sweep asks git's status only of the trees it could take, one at a
time, never of the other worktrees beside them: on 25 November it
asked about 2,000 an hour, eight at once, while Joel's browser
waited on the disk. A tree git said was dirty, whose HEAD, branch,
index and top folder are as they were at the last sweep, is answered
from what git said then, kept in `sweep-status.json` beside the log,
for at most a day. An edit, or a file added or removed below the top
folder, changes none of those, so a remembered answer can be stale,
and only a dirty one is kept: it can keep a tree a day longer, never
offer one. A tree that reads clean is asked each sweep, so no take
begins on a stale answer. Only a sweep that ran saves, never one that
rested or found another running, and it keeps, for the rest of its
day, what an earlier sweep learnt of a tree it didn't reach, since a
run asks for two minutes and the next begins with what it left.

An ended tree kept for holding more than a branch no remote holds, or
for sitting at a commit no branch or tag holds, is remembered in
`ended-kept.json`, beside the lock, at the stamp an idle tree's keep
is remembered at below. A later run passes the first over once its
status is read, since a landed head or a remote coming to hold it may
still take it, and the second with its status unasked, each while
its stamp reads the same, for a week at most. `endedStood` says how
many a run passed over, and its journal names each one it passed
over unasked, with why. A ref other than origin's trunk coming to
hold such a commit shows in no stamp, so that tree goes once its
verdict lapses; removing its entry, or the file, has the next run
judge it again. One kept for its changes is not remembered here,
as the statuses above already answer it without git, nor is a keep
made while git didn't answer, or of a tree whose record can't say
when it was last used.

In the outside runner, a tree kept for work only it holds has that
work put aside whole and then goes (`sweep-put-aside.ts`): one with
uncommitted changes, one at a commit no branch or tag holds, and one
holding more than a branch no remote holds. On 9 December one machine
kept 39 trees for those three reasons, about 45 MB each, with its disk
past its person's line. Once the tree is moved aside under its
record's lock, git stages all it holds by its own index, ignored
files that no build makes again included, and writes it as a commit
under `refs/pi-aside/` in the tree's repository. A commit beside it
keeps what was staged apart from what was not, and each commit only
the tree's reflog held is made a parent. The tree's entry in `taken`
names the ref as `aside` and the checkout whose repository holds it
as `asideIn`. The sweep tells whoever listed the tree both, and a
quest that listed it journals them, a finished quest too, since its
listing goes with the tree and no quest reads the sweep's log. A tree
whose leftovers then wouldn't go is refused, and its entry names both
the same way, so its quest is told as well. The ref's commit says the
git commands
that bring the tree back as it stood, each word quoted for a shell:
cut it at the commit it stood at, write its files, stage what was
staged, then stand it on its branch, which stays. Where the tree
can't then be removed, its refusal names the ref that holds its work.
What is held is every file, so a secret git ignored is now an object
in the repository's store, shared by every worktree of it, and a
push that mirrors every ref carries `refs/pi-aside/` with it.
Never a tree nothing recorded the cutting of, and only once its HEAD
has stood still a day. A tree a quest claims goes this way only once
its claim is spent: claimed until spent, with every record of it
read `free` by the nodes' whole word, by the rules above for a claim
counted spent, and with nothing weighed, so a tree a node says
`lesser` of stays. The switch for a word that frees is not read for
this. It guards a tree taken outright, and this one comes back whole
from its ref where the word was wrong. Such a tree goes where the
claim alone kept it too, for a branch or a commit no remote holds,
its branch staying. One a stash was made on stays whatever else it
holds, since a stash lives in no tree and the ref would hold none
of it. The tree's records are read again under their lock against
what the nodes said, and one whose records name another session by
then is kept, saying its claim no longer reads as spent. The ref's
commit names the quests that claimed it and the word their claim
was counted spent by, its entry in `taken` names them as
`claimedBy` where the claims name any, and the log line's
`node.asideClaimSpent` counts such trees apart from `node.spent`.
Its `node.asideUnspent` counts, by reason, the claimed trees the
whole word counted unspent, as `node.unspent` does for the word
that frees; a run that paces no removals judges none and says
neither. A tree kept for such
work that a run does not put aside says every reason after its
keep, a keep a spent claim alone made among them: the run paces no
removals, as one inside a session's host doesn't; a quest claimed it
and its claim is not spent; a stash was made on it; nothing
recorded its cutting; git didn't read a snapshot's reflog; or its
HEAD is not known to have stood still a day. A run remembers the
keep alone, so a later run that may put the work aside does. A tree
whose work
can't be held whole is put back as it was, its index byte for byte,
and kept saying both reasons: a rebase, merge, pick, revert or
bisect part way; a submodule or a repository inside it; a file git
was told to assume unchanged; a file on disk its sparse checkout
leaves out; more than 256 MiB of untracked and ignored files; a
reflog of more than 2,000 commits; a git that failed at any step, a
reflog it could not read among them; or a file or the index changed
within the day. Neither that last nor a keep made while git gave no
answer is remembered in `ended-kept.json`, so the next run asks
again. A file below a folder git ignores whole is read by its own
time, not the folder's.

A node says `free` only of a session it watched end, so a claimed
tree whose every session it says nothing of stays for a claim no
word will ever spend. A run that paces its removals counts such
trees by what this machine itself holds of their sessions, and no
more (`lib/core/work/unknown-here.ts`): the log line's
`node.unknownHere` says, by reason, how many a run that went by
those signs would put aside and how many stay. No tree goes by it,
no keep changes and nothing is put aside. Only a tree every line of
every record of it, around it or within it says nothing of is
asked of. The signs are read as the run ends, after its lock is
given back and for twenty seconds at most, so they spend none of
its judging; `node.unknownHereMs` says what they took, and
`node.unknownHereFault` what a sign that threw said. A run that
stood down reads none. A session counts as ended only where it is
on no mesh, somebody closed it, no park marker names it and every
log named for it was last written over seven days ago; a log, a
folder of logs or the park markers not read whole keep it, as a
link among them does. A tree whose sessions ended so stays where
whatever weighs a carry says a session may have left alive, in
that look's own words, where a process works in it, or where its
quests let idle rules take other trees and not it. Where the claims
let idle rules take no tree at all every such tree stays for that,
with no sign read, and one the run took is said as gone. The rest
are counted by the keep the run made: `would be put aside` where the
claim alone keeps the work, `another guard keeps its work` where a
stash, an unrecorded cut or a HEAD moved within the day would, and
`its claim is not what keeps it` otherwise. A count is of one
run's trees, so two runs' counts can't be added. A conversation
that rolled over lives on under a new session, and a record still
naming only the old one reads as ended after a week: no rule may
go by these signs until that is read.

While a tree's work is being put aside the sweep keeps a note of it
beside its lock (`aside-going.json`, `sweep-aside-going.ts`): the
tree is under another name, its record forgotten and its index part
way to holding every file, the index as it was copied beside it as
`index.before-aside`. A run that ends there leaves all three, so the
next run reads the note before it judges anything and puts the
index, the tree and the record back, saying the tree as kept. A
copy of the index found with no note keeps the tree, never written
over.

Left as they are: nothing removes a ref under `refs/pi-aside/`, so
each stays until someone deletes it; a session that later resumes
on a tree taken so is not told the ref; and a host's own sweep,
which paces nothing, keeps such trees as before.

A session that joins a snapshot as a sweep takes it finds it gone
once its own claim is written, and cuts it afresh.

A holder whose record names no pid namespace is ended only by a
sweep in the machine's first pid namespace. An older version of
this code wrote such records, and a sweep in a nested namespace
(a seat with a process table of its own) sees no process of any
other seat, so it read every one of them as ended: from inside one
seat, 408 of 500 worktree records and 13 of 16 of another
provider's trees read so, their holders running beside it. Such a
sweep now keeps those trees whole, judged by neither the ended
rules nor the idle ones, which take what the ended rules keep; and
tidy and reclaim there keep them too. So does a reader that lists
namespaces and can't read its own, which may be such a seat. Its
log line counts them in `heldUntold`, and in `heldUnseen` the
trees it kept with no holder seen running for another reason:
from a seat, mostly a holder whose record names another seat's
namespace, and else that the machine's processes couldn't be read
well enough to end one. A tree a record with a holder seen
running keeps, or something in use, is in neither. The outside
runner's journal line says both. Left as it was: what a session
asks of a tree by name (taking one up, releasing it, marking or
re-owning it) still ends such a holder, since refusing would bar
a seat from every worktree an older version filed; so a release
inside one seat can still remove a shared snapshot that such a
holder in another seat reads, and a session re-owning its trees
still drops such a holder from a record it shares. A half-removed
tree such a holder joined is kept and counted in neither.

A snapshot a session still open holds goes too, once nothing has
used it for four hours: clean, with no untracked file, at its pin,
not locked and holding no submodules. Its use is the latest of its
record's own file, which every ask rewrites on any version of this
code, the record's date, git's HEAD, index and log, and the folder.
A claimed snapshot, or one a process works in, runs from or holds a
file open in, is kept. That reading comes from `/proc`, before
choosing and again for each under its record's lock, and only from
the machine's own process namespace; where it can't be read, or a
process's files can't for a reason other than permission, nothing is
taken, and the sweep's line says why in `idleUnjudged`. A reader that
opens files by path and keeps none open leaves no sign, so four hours
is its protection. At most 20 go a sweep, oldest first, each logged
with its sessions and commit; the sweep outside the hosts takes up to
200, each judged only once the one before is taken, pausing 2 seconds
between takes, and up to 30 more while the disk's ten-second full
stall stays past 1.4%, and starts judging no more past its first 20
once 30 minutes have gone since it reached them, the ended trees
before them not counted. A run its count or time stops gives in `idleLeft` how
many it left unjudged, those seen busy aside, though judging may
refuse some of them, and every run that reaches them gives in `idleMs`
how long they took, its census of processes, its pauses and the dating
of every live snapshot included.

A snapshot another provider cut, as World's are, goes from a session
still open too, once nobody has asked for it for a day: a session that
stays open for weeks otherwise keeps every one it ever asked for (one
held 2,100 of a Mac's 2,601 on 5 December, the disk 96% full). Only a
snapshot pinned to a commit, unclaimed, with no process working in it,
whose provider is loaded and says it loses nothing by going, as it
says of an ended session's. Its use is read as a git snapshot's is,
the latest any record of its folder shows. Its records
are marked going before its provider removes it, since that removal
outlasts what a record's lock may be held for, so a session asking
meanwhile waits and cuts afresh; one asked for since the sweep looked
is left unmarked. A removal that fails leaves its record saying a
removal stopped, as an ended tree's does, so whoever asks for it next
finishes the removal and cuts it afresh, and the run takes no more of
them. One its provider keeps is logged with why and remembered in
`provided-kept.json`, beside the lock, at the use it was judged at; a
later run passes it over unasked while that reads the same, for a week
at most, and `idleProvidedStood` says how many. They go last, oldest
first, with a share of their own as large as the others' together,
and `idleProvidedLeft` says how many a run left.

A worktree a session still open holds goes too, once nothing has used
it for a day, by the same signs of use and the same reading of
processes, and only with nothing found only there: on a branch, its
head on a remote-tracking branch, no change, untracked file or ignored
file beyond what builds make again (ignored links, as Nix's `result`,
and ignored folders builds name, as `node_modules/` and `target/`; any
other ignored folder, as `.worktrees/`, may hold work), no file marked
skip-worktree or assume-unchanged, no stash on its branch, no commit
only its HEAD's reflog holds, not locked and no submodules. One a
holder claims stays, unless it claims it only until spent and some
holder names it in `idleMayTake`, one list for them all: a live quest
names there each tree it lists on this machine in a known repository
but that repository's last whose folder stands, and never one any
live quest keeps, so the tree its session reopens in stays. The
holders are asked again as the idle phase begins, since a tree they
kept may have gone since they chose, and the rules take only what
both answers name; an ask that fails lets them take none. A list of
claims, which can't be asked again, lets none go once the run took or
refused a tree it kept. Once any tree the holders kept goes during
the idle phase, the rest of the run takes none they let go. A taken tree leaves its
quest's list, but its branch's alias stays while the branch does, so
a change on that branch still finds the quest, and goes once a sweep
deletes the branch. One whose record names no
session stays, as nothing could tell or keep its
branch for it. Worktrees go first, with half the share, so a backlog
of snapshots never starves them, and `idleWorktreesLeft` says how many
a run left. One a run judged and kept is remembered in `idle-kept.json`,
beside the lock, at a stamp of what its keeping rested on: its last use,
which its git or folder moving changes, its branch on origin, its lock,
its checkout's stash log, and whether origin's trunk (its HEAD, else
`main`) holds its head. A later run passes it over unjudged while that
stamp reads the same, for a week at most, and `idleStood` says how many
it passed over: on 1 December three runs in a row spent their half hour
judging the same oldest kept trees again and took none. A keep git
didn't answer for, a read past its clock or never started, isn't
remembered. The file is written as verdicts are made, at most every
half minute, and only while the run still holds the lock.
Before one goes a note in `kept-branches/`, beside the lock, keeps its
branch at its head while any session it names lives, written aside and
renamed in, and taken back if the tree stays where it was; a second
take of the branch adds its sessions. Under the record's lock all of
it is read again, branch and head included. The work tool's listing
names each branch taken from the session first, at its head, until
that branch is checked out at its path again, when its note goes too;
asking for the branch checks out the same branch and head.
`idleMs` is awake time, which stops while the machine sleeps, and the
line's `ms` is wall time. Without a suspend, `ms` less `idleMs` is the
rest of the run: before the idle snapshots, the claims, the census of
trees in use, the ended trees, the stopped removals and the
settled-branch search, and after them, the other providers' trees and
the dev shells' roots; across a
suspend, it isn't even that. A session that asks for one again gets
it cut afresh, with a line in `sweep.log` saying why.

A tree cut from a clone in a quest's scratch folder outlives the
clone, which goes when the quest concludes or retires, and git can
no longer read it. Once that quest has finished and the tree's
sessions have ended, its folder goes too. A tree whose repository
went any other way is kept.

A tree another provider cut, such as a World dev tree, goes through
that provider's own release, and only once the provider says nothing
would be lost. While it is removed, its record names the sweeping
session, so no other session is handed it. One a live quest lists
stays for as long as the quest is live, unless every record of it
says it is a snapshot pinned to a commit: a snapshot is cut again for
the asking, and a quest lists every one a review round of its cut,
which alone kept 131 of one machine's 140 World snapshots on 6
December. Such a one goes only once who works in it has been read
again, and its quest then lists it no more. A tree whose provider
can't judge it is kept, and so is a shareable one asked for within a
day. So is one that moved within a day, its HEAD or, with no git, its
folder, and its provider isn't asked: on 13 November a World tree, clean on its branch, was taken
while the session working on it stood in another folder.

The hourly run ends with the stores it doesn't sweep as trees
(`sweep-stores.ts`), at every run but one stood down for a quiet
disk. First the host engine's folders: it marks each one no roster
holds with the moment it was first seen so, and removes the ones
long let go, a bounded pass at a time
(`lib/core/session/engine-pass.ts`). A pass frees two gibibytes at
most and rides only in a run begun 06:00Z to 10:00Z or while the
person's word says away, 55 minutes or more after the last, never
beside an armed act, under a call or within three minutes of a
switch or an install (`lib/core/session/engine-pass-when.ts`). A
folder goes only once it was seen unheld seven days and nothing
wrote in it for seven; a key's first sighting dates what stood
there at its last write. The run says what the pass took and each
kind it left, or why it took none.

One kind is left at any age. Before a folder is moved aside its
store, `durable.sqlite`, is read
(`lib/core/session/engine-holding.ts`), and the folder stays where
the store holds a task that has not ended or an input that has
not settled, or where that can't be told: a store that won't open
or gives no answer in five seconds, one without those tables, one
with anything beside it but its log and its shared-memory file
together. It fails closed: a task or an input in a state this
code has never heard of counts as held. The read makes no file
and moves no date a pass goes by. The run's line ends «store
still holding work N (B bytes); store that can't be read N (B
bytes), the first KEY/ID: WHY», the why being the first such
folder's, in one line, and names each folder left for an input,
as «left for an input still queued: KEY/ID», twelve at most and
the count of the rest. These are counts of the folders the pass
reached before it stopped, not of every store on the disk.
Nothing takes these: whoever keeps the machine reads that line
and decides, and a folder that should go is removed by hand, its
host stopped. A folder with no store at all, or one never
written, holds nothing an engine would take up and goes by its
age; the line counts those it took, as «of those taken, with no
store K», so a store that went missing shows.

To hold every pass off on a machine, lay a file named
`engine-pass-held` in the package's state folder, beside
`host-engine`: `~/.local/state/pi/agentic-harness.pi/engine-pass-held`
unless `XDG_STATE_HOME` moves the state. While anything stands at
that name no folder is taken at any hour, away or not, and no pass
is stamped; the run's line reads «engine folders: none taken this
run: held by FILE, until that file is removed», FILE being the
file's whole path. That line in the next run's journal is how to
know the hold is read: a file laid at another name, or under
another state folder than the one the sweeping pi reads, holds
nothing and no line says so. Where the file's name can't be looked
at, the line says that and the fault in place of «held by», and
none is taken either.

Last the run counts quests' scratch folders and takes none
(`lib/internal/quest/workspace/scratch-count.ts`). A quest's
scratch goes only at its conclude or retire, so one made again
after, or left by a quest that ended before that was so, stands
until someone asks. The line reads «quests' scratch folders under
ROOT, counted and not weighed: N of M; of a quest concluded or
retired N (W top a week quiet, C a checkout within three
folders)», then the same three counts «of a quest under way», «of
no quest read» and «quests not read whole», and ends «not a
quest's folder K; would not list K; not reached in time K». M is
every quest's folder that stands, N those it looked at, so an
hour its half minute cut short never reads as scratch gone. ROOT
is the folder it looked in, so a sweeper reading another than the
sessions write shows; where that folder is not there or won't
list, the line says so and gives no count.

Each count is a floor. Top a week quiet: neither the folder nor
anything lying directly in it was written in seven days, which
says nothing of a clone worked in deeper. A checkout within three
folders: a git folder lies in it or up to three folders below,
whose work may be on no remote; one deeper is not seen. A folder
whose look stopped short, at two thousand folders listed, at the
half minute or at a folder that won't list, is counted «not
looked through», never as holding none. The statuses come from
the quests the sweep read for its claims
(`questStatusesAt` in the quest extension), and where those
can't all be read every folder stands under «quests not read
whole», since a quest left out would read as nobody's. An entry
named with a dot is the machine's own, as where carries stage,
and is counted nowhere. No folder is weighed: the spend tool's
disk report does that on asking.

A run reads the hold once, as it sights, and goes by that reading:
a file removed a moment later ends the hold at the next run, not
this one. A hold laid after that reading is read again by the pass
before it begins, before each key it walks and before each folder
it takes, so a pass under way stops there; its line then ends its
count with «stopped by the hold at FILE», or with «stopped, since
whether the hold's file FILE stands can't be read» and the fault,
and its stamp says it was stopped by a hold. What a cut-off pass
left in a key is settled once the key is begun on, with no reading
between two of them.

Under the hold a host key never sighted before is left unsighted
where no pass has yet stamped, so its first sighting, which dates
what stood there at its last write, is whole for the first run
after the file is removed. A key sighted before the hold goes on
being marked under it, as does every key once a pass has stamped.
Removing the file is all that ends the hold: the next run sights
again, with no restart, and the first run after it that may carry
a pass takes what was then quiet over seven days. That is the run
to watch, so remove the file in the pass's hours or while away;
removed at another moment, the taking run is the first one in
those hours.

A folder's last write is the latest of its own date and its
files', but for a store's shared-memory file and an empty log:
reading a store in place dates those anew and writes no word. The
folder's own date always counts, since it is the one trace of a
host that held the conversation between two sightings and wrote
nothing. So a read that makes those files, as a read-only open of
a store with neither does, still reads as a write: read such a
store immutable. The count below reads it the same way.

Then it says two things and removes nothing by them. One is what
the host engine's folders hold, counted. The other is what each
bounded pass last took, read from its stamp: the engine's folders
by the pass above, and review rounds, fleet runs, tool results and
compiled code, each aged by a pass that runs in whichever pi starts
next, which has no journal, so what a pass took stood only in its
stamp until this line. It says when the pass began, how long it
ran, what it counted and whether it stopped full; a store with no
stamp or one that can't be read is said as that. Each count is
said under words this file gives for that store, since `folders`
is folders read for
tool results and folders removed for compiled code, and a count the
file doesn't name for a store is not said. A stamp holds one pass:
the next pass's start writes over it, so a pass with no end may be
running now, and what a pass took can go unsaid where another began
before the hour's run.

## Dev-Shell Roots Nobody Uses

Entering a tree with direnv roots its flake's dev shell and every
flake input under `.direnv`, and a `nix build` there leaves a
`result` link; each keeps its store paths, and with `keep-outputs`
what built them, from the collector for as long as the tree
stands. On 10 November 1,364 of the desktop's GC roots sat in work
trees. So each sweep, held or not, drops a recorded tree's roots
once none was touched in three days and no process stands in it:
nix-direnv's flake inputs and profiles with their `.rc` files, and
the `result` links naming a store path. nix-direnv touches its
roots on every entry, so their age is when the tree was last
entered, and direnv builds the shell again on the next one. The
sweep's log line names each tree and how many went. `tidy` lists
the trees beside a checkout by the roots they hold, saying which
the next sweep drops, and `release` takes them with the tree, since
git removes the ignored `.direnv` with it.

## What Stands on Origin

A merge and a close by the review tools end the branch they
settled, and the sweep reads no remote. So a branch pushed and
never proposed, and a draft nobody closed, stood on origin for
good, and no listing of a checkout showed them: on 11 December
2026 one repository held 136 besides its trunk, 104 of them a week
or more old.

`tidy` now says them, in its answer's closing words, which a cut
list never loses: how many stand besides trunk, counted by what
became of each one's change (under an open change, and how many of
those are drafts; proposed by none; merged into another branch;
closed unmerged; merged; with more changes than its host listed),
with the tips over a week old counted apart. Each is a record
under the answer's handle, named `origin/NAME`, holding the tip it
was judged at.

The census errs toward keeping. Only a change merged into trunk at
the branch's tip lets it go. One closed at its tip is a person's
call, since whoever opened a change may close it; so is a branch a
week old that nothing proposes, or whose change merged into a
branch that is not trunk. One under an open change or under a week
old is kept, and so is one with more changes than the twenty its
host lists, which is judged by none of them. A change that settled
at an earlier tip settles nothing, since the branch has moved on.
An age is the tip's, as its committer wrote it.

Trunk is the branch its host calls the default and the one `tidy`
was asked of, said bare or as origin's: both are left out, and a
merge into either counts. So a tidy asked of another name never
judges the real trunk.

It is one listing, asked of the host by name through `gh`
(`lib/core/work/standing-branches.ts`) under a clock of twenty
seconds, and it takes nothing: no branch is ended here, and
`git branch -d` reaches none of origin's, which the answer says.
An origin on another forge is asked nothing and said nothing of; a
listing that fails or runs past its clock, or holds a line that
names no branch, a change it can't read or two trunks, is said in
a line and trusted for nothing, and the rest of the answer stands.
A branch's name is said as origin holds it.

## Carrying a Quest to Another Machine

Joel, 2026-11-07: "how do i take over work from one personal
laptop to another?" `mycelium carry <quest> --to <machine>` does
it, and the harness does the half only it knows how to: what each
session holds, and putting it back on the other side.

Each of the quest's sessions with a pi running or parked is steered
to `carry` ([A Steer's Acts](../mesh-workflow/notes/steer-acts.md) says how
it takes that). The
rest goes by `pi-carry`, which mycelium runs once those have
carried:

```sh
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/pi-carry.ts <quest> --to <machine>
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/pi-carry.ts arrive <quest> --from <machine> --session <id>
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/pi-carry.ts settle <quest> --session <id>
```

The first carries the quest's sessions nobody closed that no pi
runs, each with the trees the broker's records say it holds,
leaving out any a later session continued (another log names its
log as the parent) or whose pi died before a turn of its own. It
then carries every tree of the quest no done file names yet (those its
README lists here, and those the broker cut for any of its
sessions) under a done file named for the quest. It prints a JSON
line a tree and ends with `{"kind": "done", "files": [...]}`.

Everything goes in the quest's scratch, under
`handover/<this machine>/`, the machine named by its hostname's
short form as mycelium names it (the `carry` action writes there
too). Each session writes `<session id>.done.json` last, whole,
once every file it names is in place:

```json
{
  "session": "<id>", "quest": "<quest>", "cwd": "~/src/app",
  "title": "...", "sessionFile": "<its file, beside it>",
  "trees": [{"path": "~/src/app", "origin": "<url>", "branch": "topic",
             "head": "<commit>", "bundle": "<file>", "needs": [...],
             "patch": "<file>"}],
  "fence": "none" | "fence" | "strict",
  "notes": [{"text": "...", "tags": [...], "source": "..."}],
  "at": "2026-12-07T12:00:00.124Z"
}
```

A session's file goes as it is up to 64 MiB and gzipped past that,
named with `.gz`, which arriving unzips. Every file but the done
file is held to the 512 MiB mycelium's share takes, a log's gzip
included, and a log longer than the 2 GiB an arrival unzips one to
is refused where it leaves. A carry refused so writes no done file,
and its session stays. Until a log is whole on the other machine
its session runs on neither, so a long log is a long wait.

Paths are within home, since the other machine's home is
elsewhere. `bundle` holds the commits no remote has and is absent
when a remote has them all; `needs` names what a remote holds that
the tree needs first, each commit with the remote branch it was on
(with no bundle, the head itself). A carry from one cloud room to
another also bundles what a remote has and the room's store lacks,
since the room it arrives on makes the tree from its own store, and
asks origin only for a branch that store lacks a needed commit of,
which the store then fetches once (a carry to any other machine is
as before,
since that machine fetches what the bundle left out): a branch
pushed since the store's image goes in the bundle, which then needs
only commits the store holds. On a room the store, not the tree,
says which branch a needed commit was on, with or without such a
bundle: the branch the store itself is on where that holds it,
since a tree is cut from it and arrives needing its view of it;
else a store branch standing at the commit; else the first of the
store's that holds it, by name, which may never have stood there.
The store's own branch holds every commit merged into it, so where
it has moved past the commit and another branch stands there, it is
named only if the commit is on its own line of first parents:
else the tree was cut from the branch standing there, and that one
is named. Only a branch of a name the tree views, or the store's
own, is named. Where no such store branch holds it, a branch of
`origin` in the tree that does: one standing at the commit, else
the first by name, however that tree's git is set to list them.
Another remote's is named only where origin holds none of it,
since a tree arriving with `origin` alone could not fetch it. Where
git can't count a branch's line, the store's own is named. It
takes the leaving room's store for the other's, so a room whose
store is behind still refuses the tree until its store has caught
up. `patch` holds
every change never committed, untracked files included, made
from a copy of the tree's
index so the tree's own index and files are never touched, and is
absent when it was clean. In a sparse checkout it takes what stands
outside the patterns too, an edit to a tracked file there and a
file never added, which a plain `git add` passes over or refuses
(`--sparse`); that needs git 2.36, the first to look for a file it
is told to skip; under 2.35 the edit stays behind and its tree is
kept. By git's release notes, not run here: 2.34 knows no
`ls-files --sparse`, so a settle there keeps every tree, and an
older git knows no `add --sparse`, so no tree's changes are taken
and each is refused.
An edit to a file git is told to assume unchanged goes too, since
git is had to look at each such file once more before the add, on
one thread and asking no file monitor, either of which would vouch
for the file unread in a tree of a thousand files or more; one so
marked and then removed is not seen, and its removal stays behind.
It
can't take a file whose index entry says to skip it though it
stands, where no sparse checkout has git look for it: one a person
marked by hand in a tree that isn't sparse, or one in a tree whose
git is told to expect files outside the patterns
(`sparse.expectFilesOutsideOfPatterns`), which a carry on a cloud
room tells its own git for a tree whose sparse index keeps folders
closed. Git shows no change to one, the carry says nothing of it,
and letting the tree go keeps it and names the file. A tree on no
branch, or one gone
from the machine, is passed over, its files left where they are; one
git can't read as a tree of its own is refused; the rest still go.
A tree whose own settings name another folder as its work tree
(`core.worktree`) is refused too, before anything of it is read,
and kept where it is when let go, since git would take that
folder's files as the tree's; the git that takes a tree's changes
is told its work tree besides (`own-top.ts`).
On a cloud room, where a fenced command writes a tree's own git
settings and the carry's git runs outside every fence, each git a
carry runs in a tree is given that tree's own settings put aside
first, read as that git is asked for (`room-git.ts`, by
`own-settings.ts`): a filesystem monitor, hooks, a pager and the
like are the machine's or git's own, and a tree whose settings name
a program that can't be put aside, as a clean filter or a textconv
driver is, has no git run in it but the ones that ask only where
its head or top stands, in the words a carry asks them today, and
is refused, naming the setting to
unset, since taking its changes without the filter would carry
other changes than it holds; on no branch it is passed over as on
any machine. A fenced command there can make a
repository inside a tree too, with settings of its own, and name
its folder in the tree's index, where git starts as it reads the
tree: so each git is also told to enter no repository inside its
tree, and to say one that changed in a line whatever the tree's
`diff.submodule` says, and what such a folder holds stays behind,
which no carry takes. The folders are listed from the index that
git reads, the copy the changes are taken on included, found as
git finds it from the tree's `.git`, by a git told to fetch
nothing: with no setting put aside, one that opened a closed
folder fetched its tree by the transport the settings name. An
index that git couldn't list whole for that is one that can't be
listed, since the git after it fetches the tree and would enter a
repository the listing left out; a plain git that reads the index
whole cures it. A tree
is refused for one only
where its index can't be listed for them or a folder its sparse
index keeps closed stands in it. A tree any of whose gits wasn't
run is refused in the words of
the first, since a commit count that wasn't run would read as no
commits to bundle. Letting a carried tree go there (`pi-carry
settle`) reads it with the same git, and then removes it with a
git that isn't. This stops a setting laid and left, and doesn't
end what a fenced command chooses: a setting written between that
reading and the git it is for is not seen, nor a folder named in
the tree's own index between its listing and a git that reads it,
so a command that keeps writing either can win that turn, and one
that watches the tree's git folder, or lays a named pipe where git
reads its head, can choose it. Such a pipe holds each reading on
the caller's thread until its time runs out. Where a tree keeps a
split index, git reads all but the latest changes from the shared
index in the tree's own git folder, whatever copy it is given.
Only programs are put aside: a tree's `core.worktree` still names
the folder an `add` reads. A git that meets an object the tree
lacks still fetches it from the remote the tree names, by the
machine's own transport. Off a
room the carry's
git runs as before: the fence there keeps a repository's settings
read-only, and nothing keeps that git out of a repository inside a
tree.
A tree every record of its folder names a snapshot pinned at a
commit, whose `.git` names its entry in a checkout that is gone
and that git therefore reads no tree in, is passed over with
why: nothing of it could go, and one such snapshot kept every
other tree of its quest from going on 8 December. That the
checkout is gone is read from the disk, since git gives up the
same way for a config it can't parse or a folder it doesn't
trust; and a git that was stopped or never started still
refuses the tree. Only the checkout's own folder being gone
counts: an entry pruned from a checkout that stands is refused
as before, since that checkout may hold a branch the snapshot
was put on. A checkout that was renamed, or whose volume is not
mounted, reads as gone, so the why names the checkout it looked
for. A snapshot git can read is carried or refused as any tree:
one put on a branch may hold commits nothing else has. One its
owner's earlier done file names a bundle or a patch of is
refused too, naming that done file and what ends it: a carry
takes its owner's earlier done file out with what it names, and
that may be the last copy of the snapshot's work on the machine.
For the same reason no carry places anything while its owner's
earlier done file names work of a pinned snapshot git reads no
tree in, whichever carry tried the tree or none: a session's own
carry is then refused whole, and the quest's holds its trees
back, each before anything is staged where no tree it carries is
the snapshot; one that carries the snapshot stages first. Git is
what says so, asked of each such snapshot whether the carry
takes it or not, since the tree's `.git` is read here less
exactly than git reads it and a disk that can't say whether the
checkout stands says nothing of the work: one git reads holds
no carry, whatever its `.git` reads as here. Only a tree read
at the snapshot itself counts: git walks up from a folder that
holds none, and a tree above it is no tree of the snapshot's. A
git that was stopped, or never started, read nothing, so the
hold stands and its why says only to carry again. Every such
snapshot is named in the one refusal, once, however often the
done file names it. The why names the done file and the
way on, in two parts. A checkout that only moved, or isn't
mounted, is put back where it was, which loses nothing: git
reads the snapshot again. Otherwise, once the earlier carry has
arrived or its work is fetched from beside that file, a person
removes the snapshot's folder by hand, since the work tool's
release runs git in the tree and so never lets such a snapshot
go; that drops anything changed in the folder since that carry,
and the why says it is a person's to do, since an ordered carry
hands its refusal to the session as a turn. Nothing here tells
that the earlier carry arrived, so the hold stands until one of
the two is done. A folder made again at the checkout's path, as
by a fresh clone, is not the checkout: git still reads no tree
in the snapshot, so the hold stands, as it does where the disk
can't say whether the checkout is there, and the why then says
the checkout isn't known to be gone and to mend what keeps git
from reading the snapshot, or else that a person removes its
folder. The checkout's path, and the path of a tree git reads
above the snapshot, are each said in quotes, bounded, with any
quote in them made plain: the snapshot's own files choose both.
Another
owner's carry leaves the snapshot, since it takes nothing of
that done file out. A done file that can't be read names no
work, read once for the carry: one that can't be read at that
moment and can as the carry places is taken out with what it
names. A done file lies where a fenced command can write one, so
such a command can have a carry held and its why name a snapshot
of its choosing as the folder for a person to remove; the why
names the done file that says so. A snapshot whose folder is gone, or that the records
no longer pin, is weighed no more, so the next carry of its
owner takes its earlier bundle out as it does any tree's it no
longer holds. That holds as far as the carry knows its
snapshots: a session that let one go and whose process doesn't
list it as pinned places as it did before this. A session
carrying itself learns which are snapshots from the listing its
process already keeps: one whose record that listing doesn't
hold yet, as one cut by another process a moment before or
listed by code from before this, is still refused, and a
worktree record another process filed for the folder since is
not weighed. To a room the ask comes first, and judges where
the tree lies: a dead snapshot outside the places a room takes
is refused there for its place, before any of this is reached.
Where no screen takes it, having none or throwing as it is
told, and always in a host, whose screen may have nobody at it,
what stayed is said on standard error: a line a tree, each
naming the carry and its session.
`fence` is how the session's commands were fenced (its
`PI_SANDBOX`), and `notes` are its quest's remembered facts,
which live in each machine's own memory store; older harnesses
leave both out. `at` is when the file was written, by its
writer's clock, for the node that ordered a carry to tell this
carry's done file from an earlier one's; an ordered carry says no
time before its order's steer's millisecond plus one. Nothing in
the harness reads it, and older harnesses leave it out.
`harness` names the harness the session runs (`ran`) and the one
its machine has in its place (`laid`), and is written only where
the two differ by name: on an install whose `current` has moved,
as inside the bar it gives a session to reload, and on a room,
whose seat only a start made again moves. Which of the two is
the newer isn't read. The session is told both in its
conversation before that is carried, and a host's journal is
told on one line; both are written before the carry goes, so
they say a carry is made by it, not that it went. Nothing in
the harness reads the field. The quest's own done file holds
trees and `at` only.

`pi-carry arrive` runs on the machine the quest went to, before
`pi --session <id>`. It waits up to ten minutes for the done file,
since the share may land late, saying `{"kind": "waiting", ...}`
each half minute. The files the done file names are given ten
minutes at the least, and where its `sizes` (bytes by file name,
which a newer harness writes) says how much is still to come, five
minutes and a minute for each MiB of it, counted from the last file
that came. It never waits past four hours, or past the time all it
lacked at first was given where that is longer (a file of 512 MiB,
the largest a share takes, is given 517 minutes), and no size is
given longer than 4 GiB would be, the most a shared folder holds;
the waiting line then carries `owed`, those bytes. A look that can't read a done file it read
before goes on by what that one named for a minute, and after
that as an arrival with no done file. Then each tree is
cloned where nothing is, or fetched where it stands with that
origin and nothing changed, given what it needs from the remotes
named, the bundle's commits, its branch at its head and its patch.
A patch that changes a file the sparse checkout leaves out is
applied through the index, which is then put back as the head has
it, since a plain apply refuses the whole patch for the file not
being there; a file the patch removes there is then unmarked, so
git shows it removed rather than left out. One line each, `{"kind": "tree", "path",
"branch", "did": "cloned" | "fetched" | "refused", "why"?}`. A
folder with another origin or changes of its own, or a branch
holding commits the carried one lacks, is refused, never written
over; a tree that already stands as carried is left as it is. On a
room, where a tree placed in the trees its sessions share is made
from the room's store and never written into, the tree its session
left at that place before, behind what it is carried back with,
makes way whole: it is renamed into `.pi-work/.returned` in those
trees, the carried one takes its place, the line names where it is
kept in `earlier`, a refused line too where the carried one then
couldn't be made, and a line that found another arrival's carried
tree there once the earlier one was aside; the session is told by
a steer, written as that tree came, before the records are asked
of it, and tried again as the arrival ends, so only an arrival
killed within the call that moved it tells nobody: its retry
finds the carried tree standing, or, killed before that one was
put there, an empty place it makes a tree at with no word of the
one put aside, which lies in the room's folder for those under its
place's name.
Only a tree the broker's records say a carry made and this session
alone holds, with no process and no hosted conversation working in
it and no pi here running the session by now, is put aside, so no
tree is moved from under another session or from under the session
itself; any other is refused where it stands, saying which of those
it failed. Every record of the folder is read, however it spells
the path: one must say a carry made it, and none may name another
session. That record also says, in `arrived`, which folder the
arrival made, by the disk's number for it and when it was made,
looked at before it was put in place, and the last twenty carries
that arrived in it, each by its done file's `at`. Every write of
the record keeps what it says of that as read under its lock, so a
session that takes the record up from an older copy writes none of
it back. The folder that stands there must be that one, since a path
outlives what stood at it, and the arriving carry must not be among
those, since a carry started again after the session worked in its
tree would move that work aside; a done file that says no `at`
puts nothing aside.
A tree the room's own work tool cut has no carry's record, since
its session left the room with it and comes back to it. It is put
aside too, by the same rule of who holds it and what works in it,
where the carried tree builds on it: it stands on the carried
branch at a commit the carried head has behind it, which git says
in the carried clone and never in the tree that stands there. One
committed in since it left, on another branch or none, or come
back to with nothing committed since, stays, so a first return
with only unsaved edits is still refused on the room that cut its
tree. Once it has come back, the folder that stands there is one
an arrival made, and the work tool's own record is told so as a
carry's is: which folder, and each carry that came to it. From
then on it is judged as any tree an arrival made, by the record
and never by what git says of it: a carry that came before moves
nothing, however the branch was wound back since, and a later
return with only unsaved edits has it put aside. The record stays
the work tool's, under the key it cut the tree by, though what
stands there by then is a repository of its own.
An arrival told nothing of whether a pi runs
the session, or whose session record can't be read, names no
process or names one this machine can't ask of, counts one as
running, and so does one a host's roster keeps. The roster is asked
only of a session whose record stands here: one with no record
counts as not running, whatever a roster keeps. An arrival killed
between putting its tree in place and its record leaves a record
that names the folder put aside. Where that record is a carry's
own, the session's next return there is refused until a person
moves the tree out. Where it is the work tool's, of a tree it
cut, and no carry's record names the place, the word says
nothing of the folder that stands and the tree is judged as
before any arrival, by what the carried tree builds on: the
session has its way back, and a carry the record lists still
moves nothing. It costs that a return with only unsaved edits is
refused there, and that a folder made again at the place since
reads as that stale word does: on the carried branch at a commit
the carried tree builds on, it is put aside as the session's
own, kept whole. A tree an arrival made before arrivals wrote such records
stays where it stands until a person moves it out of the place.
The records read are this account's own, so a room whose
sessions keep separate state folders judges by less than that; a
second session a node seated in the same folder is seen only while
a process of it works there; and a record goes on naming a session
that was since carried on from here.
Only the folder that was judged is left put aside: it is known by
the disk's own number for it and when it was made, what the rename
moved is looked at again, and a folder that took the place in
between is moved back and the place looked at once more before the
arrival is refused. Where it couldn't be moved back, the line names
where it lies in `stranded`, never in `earlier`, and the session is
told in words of its own that a folder which isn't its tree was
moved, to tell the person. Where the machine says no making time
for a folder and gives the time it last changed instead, a folder
moved reads as another, so each return there is put back and
refused, and nothing is lost.
Both renames of the tree put aside go through the folder its place
lies in, opened before the first and held open, never by that
folder's name: a link put above the place between the look and a
rename sends neither wherever it leads, and where the folder is a
link as it is opened nothing is moved. A folder moved back goes
into the folder it came out of, and the line says where that lies
by then where it isn't where it was. Only Linux names an open
folder as a path; elsewhere the renames go by name, and on Linux a
process that can't name its open files holds no folder, so nothing
is moved. The rename that puts the carried tree in its place goes
through that folder held the same way. A tree whose place came to
lead elsewhere as it was put in, or whose folder was moved from
there, is removed in that folder, by a removal started in it and
told the tree's name alone, never by its place's name, which would
remove whatever that leads to by then; the arrival is refused. It
isn't moved back to where arrivals make their clones, which no
fenced command reaches: what stands under its name in that folder
by then may be a folder a fenced command put there, and that is
what goes, the clone lying on under whatever name it was given.
For the moment the place stands empty between the two renames, a
reading of the records by another process drops the record of a
tree whose folder is gone, as it does one removed by hand, and the
carries that record kept go with it.
Nothing removes a tree put aside, and one put
aside carries no name of whose it was beyond its place and time, so
each such return costs the room one more checkout's files until
someone takes them out. An older carried tree isn't told from a
newer one standing there, so a session carried back with less than
it left, by a carry that hasn't arrived there, has the tree with
more put aside, whole. Each tree an
arrival made is written down in the broker's records as held by the
session, as the work tool writes one a session takes up but naming
no process, so a carry onward from here takes it; a tree with a
record keeps it and gains the session. Its record is filed under
`carried-`, its place and a print of its path, never under the name
the work tool gives a tree it cuts there: a folder's name is a done
file's word, and the tool hands whatever stands in a record under
its own name to the next session that asks for that tree. The key
spells out no more than the end of a long place, so its file's name
fits a disk's, and carries enough of the print that no done file
can be written whose tree takes another's key. So the work tool
finds no record of its own for a carried tree. Asked for the branch
one stands on among its own trees, it reads the folder as it does
any left there with no record: a git tree on that branch is handed
over as already cut, and filed under the tool's own name beside the
carry's record; anything else is refused, saying a folder stands at
the place. The
carry onward reads such a tree, as it does any room tree its
session holds, with the tree's own settings put aside (above),
since on a room a fenced command may have written them. Where two
records spell one folder two ways, as the carry's under home and
the tool's own as home's link leads, a carry takes the folder once,
under home, as a done file names a tree and where a room takes one
(`lib/internal/carry/held-once.ts`): each spelling taken for a tree
refused a carry to another room before it began, and named the
folder twice to a desk. A tree the room's own tool cut in its
shared trees has the second spelling alone, so a carry spells it
under home itself, as that link reaches it: named where it lies on
the room's disk, no session holding one could be carried to
another room. A done file written so names a pinned snapshot under
home too, which code from before this doesn't weigh as that
snapshot's last copy: so where this is undone, let each handover a
room wrote since arrive, or be fetched, first. A carried tree is
filed as cut by
`carried`, a worktree cut from a checkout here too, which no sweep
and no release takes, and which never reads as a tree an agent cut
when a folder's trust is weighed. `release` refuses one in a line
of its own, whether git runs in it or not: its record is what the
session's return finds the tree by, and that costs a move by hand
once the session is done there, the record going when its folder
has. It refuses by any name: a folder the tool has since filed
under its own name too is still a carry's while any record of it,
by the path as written or as followed, says so. A sweep holds to
the same: a worktree its open session left idle a day is passed
over where another provider's record names its folder too, by the
folder as the disk has it, so such a folder stands however long
unused; before, the tool's own record of it let the folder go, and
the carry's record with it. It is kept apart
so because what it holds came from another
machine, and it may be the person's own checkout. Code from before
these records reads one as a tree an agent cut, so where this is
undone, remove each record whose `providerId` is `carried` from
the work tool's records folder first; and a pi that started before
this reads one so until it is started again, so a machine's pi and
hosts are started again before an arrival runs there. A tree that stood
here before the arrival gets no record, since a done file can name
any, and that holds for one an arrival made and was killed before
writing down. Where the record isn't written the tree still
arrives, and its line says so in `unheld`; the session that arrived
is steered by each such arrival, as the machine's `pi-carry`, with
up to five such trees in quotes and why, to push what it commits
there before it is carried on; the rest are in the arrival's
record. No later arrival writes that record, so a carry onward
leaves such a tree behind. Trees carried under the quest's own id
get none. Each
note the memory store here lacks for the quest, judged by its text,
is added, so arriving twice adds nothing. The session's file is
placed where pi finds it from its folder here, by that folder's real
path, as pi reads it however the node's shell entered it, over any
older copy, and it ends with `{"kind": "sessions", "sessions":
[{"id", "cwd"}], "fence"}`, the fence naming what the session ran
under; the node starts pi under that one, never another. It exits 1
when a tree was refused, the notes couldn't be added or nothing
came, so nothing starts half arrived, and 64 when it was asked
wrongly.

A tree is cloned from a twin, a repository near where it goes with
the same origin that is neither shallow nor partial, with
`--shared`, so it borrows the twin's objects and writes nothing
into it; its origin is then set to the carried one, and what it
needs comes from there one branch at a time. Only with no twin is
the origin cloned whole. A tree cloned here takes the sparse
checkout it left in. Each arrival writes every line it said, and
whether it came whole, to `arrivals/<session>.json` in the quest's
scratch, since a held start's output ends with its hold. One that
isn't whole also leaves `<session>.arrival.json` beside the done
file (`{"session", "at", "whole": false, "why", "lacking",
"again"}`: each tree refused and the last failure said, the files
still lacking by name, and what a hand types to try it again, on
the machine it arrived on and as one who sees the folders its
sessions see), for the machine the session left; one that came
whole takes it away. It starts no pi, so until those words are
typed the session stands nowhere. `again` is left out where the
quest, the machine or the session isn't a plain name, since it is
typed into a shell. Neither is done through a handover that is a
link.

`pi-carry settle` lets the old place go, on the machine the session
left. The node runs it once the arrival is confirmed and the carry
has passed the launcher's Carried day, so a Carry Back within the day
finds its trees whole. Each worktree the done file names goes, by
`git worktree remove`, which keeps its branch, only when it is on the
branch carried, at the commit carried, with uncommitted changes byte
for byte the patch that went; files git ignores go with it, as the
carry left them out. A tree holding a file git is told to pass
over, its index entry saying to skip it though it stands, is kept
and the file named, since no patch says what was written there and
removing the tree would delete it; so is one marked that way by
hand and never edited. None is looked for in a sparse checkout
whose git looks itself (git 2.36 or later, not told to expect
files outside the patterns), and a file only assumed unchanged
keeps no tree, its edit having gone with the carry. One holding
anything since keeps every tree,
named with why, as does one a live session holds by the broker's
record or any process works inside, since a quest's sessions share
its trees, and a pi running the session here again. A tree let go
leaves the broker's records too. A
checkout of its own stays, being the person's. One line a tree,
`{"kind": "tree", "path", "did": "let go" | "gone" | "stays" |
"kept", "why"?}`, then `{"kind": "settled", "session", "let"}`. It
exits 1 when it kept them, and settling again finds each tree gone
and settles.

## What It Will Not Do

**It will not clone.** A repo known only by remote is refused,
with the missing checkout named. Cloning World takes ten minutes
and nobody asked for it, so a dead end that names its input beats
a surprise that spends the time.

**It will not discard your work.** `release` reads the tree first
and refuses while anything is uncommitted, using the same sentence
that guards a repoint. An untracked file counts: overwriting a
modified file is bad and recoverable, and overwriting an untracked
one is neither. A tree git won't run in can't be read, so it is
set aside whole with everything in it rather than removed, unless
something still works in it or holds a file open there, when it
stays held, as reclaim keeps one; where the machine can't say, it
moves and the answer says so. Its
branch stays, but git's entry for it, with its index and HEAD, goes
when the clone that cut it next cuts that name, or at `git worktree
prune` there. A snapshot was on no branch, so whatever was committed
in it hangs only from that entry's HEAD: give it a branch from the
clone before then. A tree whose `.git` became a repository of its
own, or a link to one inside the tree, keeps what was committed
there only in what was set aside, and the answer says so. Run no git in what was
set aside: a command in the sandbox may have written the settings and
hooks git would run. One whose `.git` names a worktree's git folder
whose repository isn't there, as when its checkout moved, stays and
is refused, since `git worktree repair`, run from that checkout, can
mend it where it is.

**It will not keep a branch trunk already has.** Releasing or
reclaiming a tree deletes its branch, and the `[branch]` section a
push wrote, when every commit on it is on the remote's trunk as last
fetched, since trunk then holds all of it. A branch with any commit
trunk lacks, pushed or not, stays, and so does one another checkout
has out. On 19 November core.nix's checkout held 5,734 local
branches and 518 KB of config from released trees, read by every git
command there, the host's presence publish among them. A branch
whose tree went before it merged goes later, when a sweep finds
trunk holding it, no tree on it and its reflog unmoved for a day.
One another branch is stacked on, or with no reflog, stays. A sweep
takes at most 500 a checkout, the next the rest, and its line names
each that went with its commit, under `branches`, so
`git branch <name> <commit>` puts one back.

**It will not record nothing.** `record` reads the tree first and
refuses when it is clean. Committing nothing succeeds at the git
level and leaves the caller believing work was saved, which is the
worst kind of success.

**It will not accept a branch name git would take but nothing else
should.** A branch called `-rf` is a valid ref and a flag to every
command that later receives it, so names are checked before git is
called rather than after, and they are refused rather than
corrected. Quietly renaming somebody's branch is worse than
declining to make it.

## What Is Not Here Yet

Stacks. `gs` tracks a stack in a way plain git cannot be asked
about, so that is a facet rather than more actions on this one.
