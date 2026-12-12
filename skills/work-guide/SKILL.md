---
name: work-guide
description: >
  Get somewhere to work and move the work along with the `work`
  tool: worktrees, snapshots, branches, commits, pushes, rebases
  and stacks. Use when asked for a worktree or branch, to
  commit, push, rebase or restack, or to work on code.
---

# Working on Code

The `work` tool answers two questions: where do I work, and
what happens to the work. Reviewing a change and working on
one are different jobs, and this is the second.

Everything is scoped to a tree. Ask for one first, then every
later verb names it.

## Getting Somewhere to Work

Two kinds of place, and the difference is what the tree is
pinned to rather than how long it lives.

| Ask for | When | Pinned to |
|---|---|---|
| `tree` | You are going to edit | A branch |
| `snapshot` | You are going to read | A commit |

A worktree is exclusive to one stream of work, because two
people editing one directory is not a workflow. A snapshot is
shareable between readers, since nothing is going to change
under them.

Always say what the tree is for. The purpose names it, which
is how it is recognised later and how a second caller avoids
cutting a duplicate of one that already exists.

```
work tree repo:github:Harbour/world branch:main purpose:"fix-410"
work snapshot repo:github:Harbour/world commit:abc1234 purpose:"read-410"
work trees          # what this session holds
work release tree:…  # give one back
```

Never call `git worktree` yourself. A tree cut by hand is one
nothing will clean up, and in the large repository at work the
command is blocked outright.

## Which Tool Cuts the Tree

Two tools can get you a worktree and they are not competing.
The rule is who is going to remember it.

**A quest is loaded: use `quest tree-add`.** The quest records
the tree in its own frontmatter, prunes it on conclude, and
that record is what makes the tree findable next week. `work
tree` records it against this session instead, which is the
wrong lifetime for work a quest owns.

**No quest owns the work: use `work tree`.** Reviewing
somebody else's change, a one-off errand, anything that ends
when the session does.

**Reading rather than editing: use `work snapshot`,** whichever
is true. Quest has no equivalent, because a snapshot is pinned
to a commit and shared between readers rather than owned.

After that the distinction stops mattering. `branch`, `record`,
`push`, `rebase` and every stack verb work on a tree however it
was cut, and quest has none of them. Quest gets you the tree;
this moves the work along inside it. Name a quest's tree by its
path, or any path inside it, as `tree:`; the work tool asks who
holds it rather than keeping a record of its own. The one thing
it will not do there is `release`: the quest gives its trees
back with `quest tree-release`.

**Holding one tree means you can stop naming it.** Every action
but `tree`, `snapshot` and `trees` works on a held tree, and
when exactly one is held it is used without being asked for.
Hold two and it becomes a question, naming both: these actions
commit, push and replay, and there is no statement anywhere of
which of the two you meant. An explicit `tree:` is never
second-guessed, so a typo is reported rather than redirected to
whatever else is open.

**A repo it can only reach by remote is refused.** There has to
be a checkout on disk, and if there is not, the refusal names the
missing path rather than fetching one. That is deliberate: cloning
World takes about ten minutes, and a dead end you can read beats a
command that silently spends the afternoon. Pass `checkout:` when
the repo lives somewhere the provider would not guess.

## Reading Before Writing

```
work trees
work status tree:…
```

`trees` lists what is held, and marks any tree left behind by an
earlier session. Read those before touching them: a tree can
hold work this session knows nothing about, and it is listed at
all because a worktree outlives the process that cut it. That
is the point of a worktree, and the reason `release` is a verb
rather than something a session does on its way out.

Run `status` before anything that moves a tree. An untracked file is
work, and overwriting one cannot be undone, so `release` and
any repoint refuse over uncommitted changes rather than
deciding for you.

## Making a Branch

```
work branch tree:… name:fix-410
work branch tree:… name:fix-410 from:origin/main
```

Without `from`, it starts where the tree already points, which
is usually what you want and occasionally not: check `status`
first if you are not sure where that is.

A remote's branch as `from` is fetched first, that one branch
only, unless it was fetched in the last ten minutes: then the
branch starts where that fetch left it, and the answer says how
old it is. A tree cut from a remote branch works the same way.
Starting a few merges behind is fine, since a rebase before
merging brings the branch level, and it spares a busy machine
several sessions fetching the same main at once. Fetch first
only when you need a commit newer than that. Don't fetch in the
same batch as the branch: the two race, and the branch can land
on the old commit. The answer names the commit the branch starts
at, and says so when the fetch could not be made. `rebase`
always fetches.

## Recording and Publishing

```
work record tree:… subject:"fix(auth): stop double-charging" body:"…"
work push tree:…
```

`record` stages and commits: everything changed, untracked
files included, or only the `paths` you name. A sweep that
would take in build output (`target/`, `node_modules/` and the
like) or more than 500 untracked files is refused before
anything is staged; ignore what is not work, or name the paths,
which is also how to commit such files on purpose.

`push` publishes, and two rules are built in rather than
offered:

- **The first push sets upstream to the branch's own name.**
  A branch without one has to be told its own name every time
  and is eventually told the wrong one, and one cut from
  `origin/main` would otherwise go on tracking main.
- **A replacing push is always a lease.** Pass `replace:true`
  after a rebase and it is refused if the remote moved since
  this tree last fetched, rather than overwriting whatever
  arrived. A refused lease means work landed: fetch, look at
  it, then push again.

A push that changed nothing says so. Do not read that as a
failure, and do not read it as success either: the commit you
expected to publish may never have been made.

A push of a branch to the remote its checkout fetches from needs
nobody's word, away or not: push it, and say what went where.
Never keep one back for the person by your own judgement, and
never end on `Needs you:` or `Blocked:` for one, close on a
question about one, or lay an ask, a `mesh_wait` row or a look
for one. A push that a tool or the remote refuses is done as its
refusal says. A push that replaces what the remote holds, and a
push to trunk, are not this; nor is a merge, a post in the
person's name or a go to production, which are as they were.

## Carrying Work Home

A machine lent for a while, such as a cloud sandbox, is destroyed
with everything on it, and may not be allowed to push where the
work belongs. When its machine says it is leaving and a push is
refused, `work carry tree:NAME` instead:

- It bundles the tree's commits that no remote has, beside a
  note of their branch, and copies this session's file beside a
  note of what Restore needs, into the loaded quest's scratch at
  `handover/<this machine>/`.
- The share carries that folder home wherever the quest is
  shared with `handover` named, as
  `mycelium share QEST-... --scratch handover`.
- A bundle holds only commits, so `record` first: files not
  committed stay behind, named in the answer and the note, rather
  than keeping every commit back with them.
- The session file is copied as it stands, so carry last, after
  writing down what's next, and then stop.

At home, fetch the remote branches the note's `needs` names, then
the branch from the bundle into the quest's tree,
`git fetch <bundle> <branch>:<branch>`.

## Replaying One Branch

```
work rebase tree:… onto:main
```

`onto` is required. A rebase has no sensible default, because
replaying onto the wrong base rewrites every commit on the
branch.

Uncommitted work is refused rather than stashed. Git's own
autostash would hide the problem, and moving somebody's
changes is not a decision to take quietly.

### When It Halts

A conflict is a **halt**, not a failure. The tree is neither
where it was nor where it was going, and the answer names the
commit it stopped on and the paths that disagree.

One kind of conflict never halts: a Markdown file where both
sides only added, at the same place, such as two entries
appended to a history or decision log. The replay keeps both,
what had landed first, and carries on. Where both claimed the
same number (`## 127.`, `D186`), the replayed entry moves to
the next free one, and so do its citations in the commit
being replayed. The answer names each file it settled and
every number it moved. Lines the branch's other commits added
that still cite an old number are named when the replay ends:
fix those in a commit of their own. A conflict that changes a
line already there, or a file already edited by hand, halts
as below.

Two ways out, and no third:

```
work resume tree:…    # once the conflicts are resolved
work abandon tree:…   # put the tree back where it started
```

Resolving a text file is editing it until no conflict marker
is left: `resume` stages each such file itself, so there is no
`git add` to run. A binary file, or one deleted on one side,
has no marker to read that from, so settle it with `git add`
or `git rm`, in a call of its own before the resume. `resume`
refuses while anything is still unmerged.

A resume that halts again names the commit it stopped on; a
new commit is a fresh conflict, not the old one coming back.
It names the base it replays onto as it was given, such as
`origin/main`, with the commit beside it once that ref has
moved. Starting a second replay over a halted one is refused
by name rather than making the state worse.

## Keeping a Stack

A stack is branches each sitting on the one below it. **Git
does not track this**, so it is recorded, in git's own config
under the branch it describes. That means anybody can read it
with `git config`, and git deletes it when the branch goes.

```
work track tree:… name:base-work           # a root, sitting on trunk
work track tree:… name:next-bit onto:base-work
work stack tree:…                          # what sits on what
```

`stack` draws the shape, because a flat list of branch names
has thrown away the only thing that makes it a stack.

### Moving Things Around

```
work reparent tree:… name:next-bit onto:something-else
work reorder tree:… order:["base-work","next-bit"]
work untrack tree:… name:base-work
```

`reorder` takes the order **you** want, lowest first. Nothing
here can work out an order you have not stated: a stack lives
in whatever tracks parentage, and inferring one is a guess
dressed as a fact.

Name every branch above the lowest one you are moving. A
partial order would leave a branch sitting on something that
moved out from under it, which is a broken stack presented as
a finished job, so it is refused instead.

`untrack` moves whatever sat on the branch down onto its
parent, so removing one member does not break the rest.

### The Thing To Understand About Reordering

**A reorder moves the record. Only a restack moves the
commits.** The tool says so every time, and it matters: a
stack whose record and commits disagree looks correct in a
listing and is wrong in the repository.

```
work sync tree:… trunk:main       # the daily one
work restack tree:… trunk:main    # when trunk is already current
```

**Reach for `sync`.** It fetches trunk and then replays onto
where it moved to, and it is one verb because doing half of it
is the mistake: restacking without fetching replays the stack
onto a trunk as stale as the one it was already on, reports
success, and leaves everything exactly as behind as it was. It
says whether trunk actually moved, which is what explains why
anything did or did not need replaying.

`trunk` is required for both, for the same reason `onto` is: a
restack replays every tracked branch, so a guessed base
rewrites all of them onto the wrong thing.

A restack replays in order, roots first, and each branch from
the base it was last aligned at. That boundary is what
separates a branch's own commits from its parent's; without
it every branch is handed copies of everything below it, and
that is the mess that makes people abandon stacks.

It **stops at the first halt** and says what it never reached.
Settle the halt (edit each text file clean), resume, then
restack again to carry on up.
It also puts you back on the branch you started on.

Running it twice is a no-op. If a second run replays anything,
something moved underneath you, and that is worth knowing
rather than shrugging at.

## After Something Lands

`work tidy tree:… trunk:main` says what has been spent: which
local branches trunk already contains, which of those the stack
still lists and so need untracking too, and whether any
tracking refs point at branches the remote has dropped. Left
undone, those accumulate silently until a branch listing stops
being readable.

It removes nothing. That is deliberate twice over. Deleting a
branch is not undoable, and landing is not an instant: a change
handed to a merge queue merges later and from somewhere else,
so the moment you ask to merge is the moment nothing is
cleanable yet. This is the verb you come back to afterwards.

A merge through `review_offer` on GitHub ends its own branch as
it lands, on origin and in the checkout, and says in one line
what became of it. What follows is for the branches that line
says stayed, and for those merged some other way.

```bash
work sync tree:… trunk:main    # trunk, then replay what is left
work tidy tree:… trunk:main    # what has been spent, and what has not
git -C <tree> fetch --prune    # drop refs for branches gone from the remote
git -C <tree> branch -d one two three   # delete the merged locals
```

`-d` rather than `-D`: it refuses a branch that is not merged,
which is the check, not an obstacle. If it refuses, the work is
not where you think it is.

One case is left for you on purpose, and it is the one worth
understanding. A branch whose upstream is gone while trunk does
not contain it is exactly what a squash merge produces: the
work landed as a new commit, so git will not call the branch
merged, and the remote branch went away with the merge. It is
also exactly what losing work looks like. Nothing here can tell
those apart, so it is reported as a decision rather than as a
refusal, and clearing it needs `-D`, which throws the commits
away if you guessed wrong.

## Trees Nobody Owns Any More

`tidy` reports leaked trees beside the spent branches, because
they pile up for a reason branches do not. A worktree outlives
the process that cut it, which is the point of one, and it also
outlives a process killed before it could hand the tree back.
The broker's record goes with the process and the directory
stays, so nothing owns the tree, every verb answers "no held
tree", and git still tracks it. Fifteen accumulated in one repo
over four months this way, every one of them cut by an
extension that no longer exists.

It also lists the trees beside the checkout by the Nix roots
their dev shells hold. Those keep store paths from the collector,
so the hourly sweep drops them from a tree nobody has entered in
three days, and direnv builds the shell again on the next entry.

`work reclaim tree:… trunk:main` takes those back. It is the
one cleanup verb here that acts, and the asymmetry with `tidy`
is the whole point:

```bash
work tidy tree:… trunk:main       # what is spent, branches and trees
work reclaim tree:… trunk:main    # take back the trees nothing holds
```

Deleting a branch destroys the only name a commit had, so
`tidy` refuses to do it. Removing a worktree destroys a
directory and git's bookkeeping for it and **leaves the branch
exactly where it was**, so the commits stay reachable and
cutting a tree at that branch again puts you back. Recoverable
is what earns a verb the right to act.

It removes only what `tidy` offered, and the two ask one
question so they cannot disagree. A tree the broker still holds
is sent back through `release` instead, since the provider that
cut it knows things about taking it down that this does not. A
dirty tree is refused outright rather than offered as a
judgement call: an uncommitted change exists in one place, and
removing the tree ends it. A tree whose branch trunk does not
contain gets both readings named, the same squash-or-lost-work
call the branch path leaves you.

One tree git will not give up does not strand the ones behind
it. Each is reported on its own line, in git's words, and the
sweep carries on.

A tree where the broker cuts them that git won't read, as one
cut from a clone outside `~/src` whose settings the fence doesn't
guard, can't be handed over, released or cut again, and no
checkout's git lists it. A snapshot or tree asked for at its name
is refused, naming it. `tidy` lists every such tree no running
session holds, from whichever checkout it runs in, counted apart
from that checkout's own, and `reclaim` moves each aside whole
beside the trees, deleting nothing, so its name can be cut again.
One something still works in, or cut in the last ten minutes,
stays, and so does every one where the machine can't say what
works in a folder. A refusal that says git marks the tree locked
means another session is cutting it: ask again in a minute. A
lock an hour old is taken as one a killed cut left, which reclaim
may then set aside; one `git worktree lock` left, or a cut
killed before git was told English, stays until it is unlocked
from the clone that cut it, never from a folder the tree's `.git`
names. A tree set aside keeps its
`.git` as `.git-was`: copy out what is wanted rather than joining
it to git again, and run no git in it or in any repository inside
it, whose settings and hooks a sandboxed command may have written.

## Where This Ends and Review Begins

`work` gets a branch into a state worth showing somebody.
Putting it up, changing it, and landing it belong to
`review_offer`; see the review-guide.

One thing crosses the boundary, and it is worth knowing how.
Mutating a branch that is queued to merge ejects it and
everything speculatively batched with it, and re-running the
checks for the rest is measured in hundreds of jobs. That is a
fact only the hosting layer holds, so `work push` **asks**
before it publishes, and anything that knows a reason to stop
objects in its own words.

An objection comes in one of two strengths, and the difference
is which backend you are on:

- **Blocking.** The backend knows the change is queued. The
  push is refused and says what to do first.
- **A caution.** The backend knows it ejects a queued change
  and cannot tell whether this one is queued. Meteorite is
  exactly this: the merge queue is a separate service and the pull
  route carries no posture. The push goes ahead and the caution
  is printed beside the result.

A caution rather than a refusal because blocking on a suspicion
would refuse every push on the backend where the hazard is
worst, and a guard that refuses everything is a guard somebody
turns off. Read it and decide: if you did not queue it, you
have lost one line of reading.

The asking is advisory in two more ways:

- Silence means nobody objected, **not** that it is safe. A
  session with no hosting provider loaded has to be able to
  publish.
- A listener that throws, hangs or is missing does not block
  the push, for the same reason.

So treat an objection as reliable and its absence as unproven.
Where the stakes are high and you have seen nothing,
`review_see change` reads the queue state directly.

## When a Backend Knows Better

These verbs are backed by plain git, which is the general
case. A repository driven by a tool that tracks stacks itself
has a better answer than this one does, and a provider there
supplies its own implementation over the bus rather than
teaching this one a second vocabulary. If a stack looks wrong
and the repository is driven by such a tool, suspect two
records of the same thing before suspecting the replay.
