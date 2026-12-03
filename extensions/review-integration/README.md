# Review Integration

Hosts the [review substrate][substrate] for a session:
owns the provider registry, registers the providers this package
ships, and exposes reviewing as tools rather than as shell
commands.

## The Tools

| Tool | For |
|---|---|
| `review` | What the session is working on: attach, detach, next, prev, capabilities |
| `review_see` | Every read: change, diff, checks (with `watch`, waited on in the background), stack, changes, threads, reviews, messages |
| `review_say` | Saying something now: reply, comment, resolve, unresolve, react |
| `review_ask` | Putting the change to other models: council, start, judge, critique, audit, stack, runs, collect, retry, release |
| `review_offer` | Putting work up and moving it along: propose, edit, ready, draft, reviewers, close, reopen, merge |
| `review_draft` | Composing a review, seeing what publishing would do, then publishing or rendering it, and holding the findings you decided to fix rather than say |

Split by intent rather than by subject. The subject is nearly
always the change, so a subject-shaped split (`review_stack`,
`review_thread`) only asked the caller to guess which noun owned
which question. What actually varies is whether you are reading,
saying something now, or composing something to say later.

One tool per intent rather than one per verb. Twenty-five tools
would crowd out everything else in a session; one tool with
twenty-five actions is unreadable in a registry listing.

`review_offer` is the sixth, and the one that makes the set an
arc rather than a reading surface: it puts a branch up as a
change and moves it along to a merge. It asks the provider
whether an intent is possible before it asks the network,
because authoring has no graceful degradation the way an
unanchorable comment does.

## Every Write Asks First

Anything that changes someone else's change opens a confirmation
gate showing what is about to happen. This is what lets the
authoring flows eventually stop leaning on the shell guardians:
the gate lives where the action is, instead of downstream of a
command line that has to be parsed back into intent.

Without a UI the gate approves. A tool running inside a subagent
has nobody to ask.

Each gate belongs to a guard: `review-offer` for proposing,
editing and merging a change, `review-say` for replies, comments
and reactions, and `review-publish` for a drafted review. All
three are approvals that redirect by default, so the write goes
ahead and what the gate would have shown lands in the transcript.
`/guards review block` makes every one of them ask again. See
[guard-policy-workflow](../guard-policy-workflow/README.md).

One renderer draws all of them, in four parts and a fixed order,
so the shape is learned once: where this is going, what it is
answering, what is being sent, and what follows. The payload is
never clipped, because it is the one thing the gate exists to
show, and it is drawn as markdown, because a review body is
written as markdown and every other gate in the package renders
its own that way. Quoted context is clipped, one remark at a
time rather than across the exchange, so a long opening cannot
push the reply that prompted all this off the bottom.

The panel wears the same nameplate as its neighbours: a Title
Case phrase naming the act, no question mark, since the panel is
already a question and its footer says so. A batch opens each
tab by saying which of how many it is. Both are held by
`tests/package/ui/gate-titles-read-alike.test.ts`, which exists
because the review gates went out looking like a different
application and no test could tell.

A gate can be argued with. `Shift+Escape` redirects and
`Shift+r` annotates a rejection, and both come back as a refusal
carrying what was said, for the model to read as an instruction.
A bare rejection keeps the tool's own wording, because the
person said no and nothing else.

## One Gate Per Intent

A gate interrupts once per human intent, never once per request,
and only when it can show something the transcript could not.

Answering a thread and closing it is one intent, so `reply`
carries `settleThread` and costs one call. Answering five is one
intent too, so `items` takes them all and opens one gate with a
tab each. A tab nobody touched is sent when the panel is
submitted, which diverges from the Slack gate deliberately: the
items were composed in one breath and are all on screen, so the
keypresses being saved decide nothing. A tab explicitly rejected
stays rejected, and a redirect anywhere abandons the batch,
since steering one item means composing them again.

## Publishing Is Planned Out Loud

`review_draft plan` narrates what will happen before anything is
sent: which requests will run, which items will land somewhere
other than where they were aimed and why, and which cannot land
at all. Degradation announced up front is a decision;
degradation discovered from a rejected request is a surprise.

`publish` keeps whatever failed in the draft, so a retry sends
the remainder rather than duplicating what already landed.

A review goes out in the person's name, so `publish` refuses one
carrying our workings (`in-his-name.ts`): a cell's or a
session's address, any review round's id, a fix-after, or talk
of our own open changes. `review_say` refuses a remark carrying
them the same way, before its gate. When the change's
description names other changes the review never mentions, the
plan tab asks whether they were read.

The gate itself gives every operation a tab and shows each
payload whole, with the plan leading. Rejecting a tab drops the
draft items behind it and the plan is compiled again without
them, so the gate is the last chance to drop a remark rather
than something you run `drop` for beforehand and then cannot see
what you dropped. Remarks are shown against the code they point
at, from the diff already fetched to judge degradation.

## A Round While It Runs

A council, judge, critique or audit docks a board above the
editor: one row per participant, its state, what it is doing and
how long it has been at it. The editor keeps focus, so a round of
a quarter of an hour does not stop anybody typing. Escape in the
editor stops the turn and so the round. `Ctrl+Alt+N` moves the
keys to the board, where `r` cancels the selected participant,
Escape cancels the round while the turn goes on, and the same
chord moves on to the next widget docked, or back to the
editor from the last.

The board leaves as the call returns, and the answer's card opens
with the same rows as they ended, so what each participant did
stays in the transcript after the board has gone.

Every round, a detached one included, is also said in its run
record, the mesh's `runs/` file the launcher reads under the
session that asked, until each participant has ended
(`run-records.ts`; the shape is in mesh-workflow's README).

A local range whose base names the trunk (origin's HEAD when it
names a plain branch, else `main`, else `master`), as
`origin/<trunk>` or as a commit the trunk holds, is read from the
later of the head's merge bases with the trunk and with the base,
so neither the trunk's commits nor the base's own unpushed ones are
read as the change's, and its description names both commits. A
head that parted from both, neither base holding the other, is
refused. A local branch of the trunk's name counts as the trunk
while it tracks origin's, and otherwise only as a commit the trunk
holds. The trunk is read at
`refs/prefetch/remotes/origin/<trunk>` when the repository has
one, fetching nothing, unless the tracking ref is newer; otherwise
the trunk alone is fetched first, for at most 60 seconds, and a
fetch that fails leaves the tracking ref read as it stands, which
the description says. A head the trunk already holds is read from
the base as named, and refused when the base already holds it,
since the range would be empty. A base off the trunk that the head
holds, such as a stack's parent, is read as named, or from its upstream's tip when the local
branch is only behind it. A base neither holds is refused before
anyone is asked, naming the merge base to ask with. A checkout with
no origin reads every base as named. A round of any kind whose
prompt passes 1,200,000 characters is refused before anyone is
asked, since no reviewer answers one that large (`lib/core/review/upstream-base.ts`,
`tooLargeToAsk` in `lib/core/review/ask/prompt.ts`).

Every participant reads a change a stranger may have written, so
each runs under `PI_SANDBOX=strict` and loads the sandbox file
interceptor and the secret scrub, whatever its round. Its file
tools reach only what a fenced command could, and a credential
its tools turn up is scrubbed before a finding could quote it
onto the change. The setting is given to each run, wrap-up and
resume as it starts, never read from a run saved before.

## Waiting Through a Move

A detached round and a `review_see checks` watch both wait on work
outside the pi, so a move to a host (`/host`, or a wave) carries
them rather than waiting them out. The old pi stops looking and says
nothing; the host's review-integration takes each up under the job
id it had, on the `jobs:take-up:v1` bus (`lib/jobs/take-up.ts`).

- **A checks watch** is carried as its target, and the host binds
  it again through the provider that serves it. It keeps the start
  it had, so the two-hour cap holds across the move. When nothing
  there serves the change, the watch ends saying so.
- **A round** is carried as its run id, its reviewers and when it
  started, whose supervisors already outlive the session. The host
  watches the same run record and says when to collect, and the
  session's running note says the round since it started, not since
  the move.
- A watch from a caller that names no target, or a round with no
  reviewers named, still holds a move, as "a review watch".

## Configuration

The `review` section of
`~/.config/pi/agentic-harness.pi/config.json`:

```json
{
  "sections": {
    "review": {
      "repos": [
        { "match": "shop/world", "providers": ["meteorite", "github"] }
      ],
      "references": [
        {
          "pattern": "^cr/(?<repo>[^/]+)/(?<id>\\d+)$",
          "provider": "meteorite"
        }
      ]
    }
  }
}
```

`repos` pins a repo to providers in preference order, skipping
any that are not registered, which makes a mapping safe to write
before the provider ships. `references` teaches the substrate a
URL or short form no provider recognizes. Neither is required,
and nothing defaults: an unrecognized reference comes back as a
refusal naming the knob that would fix it.

### What a Repo Says Before a Merge

`merge.gates`, in the package config's `sections.review` as every
snippet here is, names, by repo key, a command `review_offer merge`
runs before it asks to merge, with the head's full sha as its last
word, in the change's local checkout (or the `repo` the call names):

```json
{ "merge": { "gates": { "github:Jitsusama/core.nix": "merge-net ready" } } }
```

Exit 0 lets the merge go on. Any other exit refuses it, with what
the gate said; so does a gate that isn't on the machine or runs past
its time, since a gate skipped whenever it breaks guards nothing. It
came of four checks going red on core.nix's main on 8 November, each
from a branch that built before rebasing.

A merge that asks for a `method` hands it to the gate in
`REVIEW_MERGE_METHOD`, and a merge that asks for none runs the gate
with that variable unset, so one left in pi's own environment never
reads as asked; merge-net reads it to merge each rider as asked. On
a `github:` repo a method other than `merge`, `squash` or `rebase` is
refused before the gate runs, since those are the only words its gate
acts on; another forge's gate is handed the method as asked, text a
model wrote, which that gate must treat as untrusted. A blank method
is none. With none asked the backend chooses (GitHub by the repo's
settings), so a gate that merges should take the same default as the
repo, not guess one. The gate runs before the person confirms, so a
gate that merges as it runs acts on a method nobody has approved yet.

A gate has five minutes unless it names its own, from 1 to 180:

```json
{ "merge": { "gates": { "github:Jitsusama/core.nix":
  { "command": "merge-net ready", "minutes": 30 } } } }
```

core.nix's gate builds the merge's net, about 13 minutes on 21
November, so the five minutes refused every merge there as late.
A key the gate doesn't read, such as a misspelt `minutes`, refuses
the merge rather than leaving the gate five, and a package config
that can't be parsed refuses every merge rather than reading as no
gate. A gate past its time, or a call stopped while it runs, ends
with everything it started; a gate exiting 124 or 130 itself is a
refusal like any other. Once the gate passes, the head and where
the base is on origin (`git ls-remote` in the checkout) are read
again, and a merge whose head or base moved while the gate ran is
refused: two gated merges overlapping would otherwise land a pair
nothing built. A backend that doesn't report the head can't be
gated, and says so before the gate runs. A push during the
confirmation after the gate is left to the backend's own guard:
the merge is held to the head the gate was handed. No backend
guards the base, so it is read once more after the merge is
approved, and one that moved meanwhile is refused too.

A forge that lands a change through a queue, such as Delta's Merge
Garden, puts it onto main's newest tip itself and runs its own
checks there, so comparing the base guards nothing; on World, whose
main moved 40 times in 140 seconds on 23 November, it would refuse
nearly every merge. Such a gate says its base is queued, and its
base is neither read nor compared, while its head is read again as
any gate's is:

```json
{ "merge": { "gates": { "delta:shop/world":
  { "command": "zone-gate ready", "base": "queued" } } } }
```

Only a forge known here to land every change through a queue may
say it, and today that is `delta` alone. On any other the gate is
refused as unreadable when a merge is asked, since the base its
gate read may be the one the change lands on. A queued change that
names no base is still refused.

### Councils Mirrored From Another Machine

Proposing or merging waits for a council of ours. A round run on
another machine counts once its ledger is mirrored here, in the
review state's `runs-from/<node>/*.json`: the files of that
machine's `review/runs`, on local disk. The harness only reads it,
and only when this machine's ledger has no council for the change;
a unit outside the harness fills it. A refusal names the mirrors it
asked and any it couldn't read. Whatever fills the folder is
trusted as this machine's own ledger is.

### Slow Calls Written Down

Every git and gh command the review tools run, every read of the
ledgers above, and the own-council gate as a whole, that takes five
seconds or more leaves one line in the review state's
`slow-calls.jsonl`: when it began, what ran and where (its first
eight arguments), how long it took and its exit code. A gate that
takes minutes to refuse then names the call that took them, or
shows its own time where many short calls did. A URL's user and
password, and anything shaped like a token, are taken out of the
arguments first. Nothing fast is written, and nothing is added once
the file passes 4 MB.

### When a Queued Change Lands

A merge that lands at once is said landed then, so the mesh keeps
it in the session's presence and its landings record. A change sent
to a queue lands later: a `review_offer merge` the backend answers
as enqueued, or a `review_say` comment of `/merge`, which is how
World's changes merge. Each is noted for the session that sent it,
looked at every five minutes, and said landed once it shows merged,
or closed once it shows closed; one still queued after a week is
let go. On 8 November the record held 320 landings and none of
World's.

### Who a Round Asks

A round works with no `ask` subsection at all. It then asks the
built-in roster: four reviewers, `correctness-and-tests`,
`test-skeptic`, `security-attacker` and `operational-safety`, and
a judge. Four lenses that each look for something different, and
small on purpose: a bigger council is a choice somebody makes.

Anything written under `ask` replaces it, and the roster is
chosen in layers, first match winning:

```jsonc
{
  "ask": {
    "sets": {
      "deep": {
        "reviewers": [
          { "persona": "correctness-and-tests" },
          { "persona": "architecture-hawk" },
          { "persona": "intent-fidelity" }
        ],
        "judge": { "id": "judge" }
      }
    },
    "quests": { "QEST-20261012-9JKNEV": "deep" },
    "projects": { "github:Jitsusama/agentic-harness.pi": "deep" },
    "reviewers": [{ "persona": "correctness-and-tests" }],
    "maxReviewers": 8
  }
}
```

| Layer | Chosen when |
|---|---|
| The round's `set` | The call names one; `built-in` names the package's own |
| `quests` | The session has that quest loaded |
| `projects` | The change belongs to that repository |
| `reviewers` and `judge` | Written straight under `ask` |
| Built-in | Nothing above applies |

Every answer says which layer chose, and `review_ask roster`
lists the choice, every set and its size. A project's set is
named here, by repository, rather than in a file inside the
repository: a file there is one the change under review could
edit.

A participant with no `model` runs on the session's model, written
out at dispatch, so a reviewer never silently falls back to pi's
`defaultModel`. One with no `thinkingLevel` thinks at `high`. A
round that would ask more than `maxReviewers` reviewers, eight by
default, is refused with the count and how to raise it.

A machine that should run no rounds of its own says so in
`notHere` under `ask`, as words naming where rounds run. A council,
stack round or critique asked there whose reviewers would run on that
machine is stopped at once with those words, and joins no line. One
sent to a room still waits its place. Optimus's line held 21 rounds for
hours on 2 December behind bars that never cleared, while the Mac had
room for them all.

Rounds on one machine start in the order they were asked, each as
soon as the machine has room for it. On Linux that is while the
kernel's memory `full avg60` is under 5, `MemAvailable` is at least
16 GiB (half of all memory on a machine with less than 32 GiB) and
CPU `some avg60` is under 20 on the agents' slice and under 2 on
Joel's app and session slices, read from `/proc/pressure`,
`/proc/meminfo` and each slice's `cpu.pressure`
(`lib/internal/machine/room.ts`). The jobs slice stalls on itself by
design, so it holds nothing; where a slice can't be read, the
machine's CPU `some avg60` must be under 40, and the hold says so.
The `MemAvailable` floor is judged after 4 GiB is kept back for each
round still young, as a Mac's reading is below, since its reviewers
may not have loaded yet; each start is claimed for its round the same
way, and the hold names the young rounds. Linux sets no cap on rounds
at once. They start at most two a minute, so a long line drains no faster than those
minute-long averages can show what the rounds before took. While
the machine is quiet, well inside every bar (memory `full avg60`
under 2, CPU `some avg60` under 25 and at least 20 GiB
available), a round starts one look, fifteen seconds, after the
last, and the live `MemAvailable` stops a burst the averages are
slow to show (27 November). A figure Linux doesn't keep holds
nothing back. The CPU bar came on 26 November, when optimus sat
over 40 for an hour with 24 councils running, since only memory
was read. A Mac keeps none of those
figures, so it reads the rule the machine queue reads there
(`lib/core/review/ask/mac-room.ts`): it is short at the kernel's warning pressure, after a swap-out within
the last minute, or with under 35% of its memory available. It reads
only `/usr/sbin/sysctl` and `/usr/bin/vm_stat`, each apart and
without blocking, and waits for a reading a minute old, from the
swap history every session shares in the queue's lock folder. A
program that takes past 5 seconds reads as short, as a Mac swapping
hard makes it. A Mac starts one round at a time unless
`roundsAtOnce` under `mac` sets more (a whole number; anything
else reads as one): while that many rounds' reviewers are running
or starting there, by the leases its rounds' folders keep, the next
waits for one to end, saying how long each has run. Below that number
with a round running, a further round starts only while
`kern.memorystatus_level` reads at least 60% free once 4 GB's share
of the Mac is kept back for each round under 3 minutes in, whose
reviewers may not have loaded or show in the reading yet, unless
two or more of its reviewers have been asked (a council of one
model asks its lead alone first, the rest once it first responds;
one of several models asks the others beside the lead, so it may
read loaded sooner) and each of its running
reviewers' processes has run a minute, as its lease says, by when it
has loaded; the wait
says which of the count, a round too young or too little free held
it. A start claims its round under the transcripts' `starting` as
it takes it, and the claim counts as a young round until its own
round's folder comes, since a round builds its tree and writes its
ledger before its first reviewer leaves a folder: the round names its
run in the claim before it asks its first reviewer, and only that
run's folder answers it. A claim whose process is gone, that says it
was taken more than 5 seconds ahead of the look, or with no folder 5
minutes on, counts no more, and a round that gives its start back
drops its claim. A claim that can't be written gives the start back,
and the round ends saying why. A round past two
hours holds no start, however its supervisors stand, since the
longest reviewer wall here is 90 minutes and a wedged supervisor
would otherwise hold every round behind it. A retry's reviewer counts while it runs, and so does a
reviewer whose model runs elsewhere, since its supervisor runs here.
It also starts its rounds at least half a minute apart, which a
`startSpacingMinutes` may widen but never narrow, or one look,
fifteen seconds, apart while it is quiet: every round running there
has settled, and its free reading leaves room for one more round's
share above 60%. The claims and the share kept back let the next
start count and make room for every round started before it, so
that reading, not a fixed minute, keeps starts from piling into one
moment of reviewers loading; a fixed minute held 755 of 773 starts
on 30 November for a minute or more while the Mac had room. One reading, or one failure to
read, serves a session's rounds for 20 seconds, and a program that
sits out its timeout is killed. A short reading holds a round for as long as it lasts, as on
Linux. A wait with no verdict, for a figure it can't read or a
baseline not yet a minute old, lasts at most 10 minutes of looks for
the session's rounds, under the 15 the velocity cell allows. After
that the next round to start starts and says why, and the next round
waits its own 10 minutes. The wait starts over after a minute with
no round looking, as while each waits behind a running round. On 25 November a Mac swapped hard while rounds still
started on it, and Joel's window froze; on 26 November two rounds
ran on it at once.
The 4 GB and the 60% are a Mac's defaults, set when the work Mac
had swapped: `youngRoundGB` under `mac` sets the GiB kept back for
each round under 3 minutes in (1 to 64) and `freeFloorPercent` the
free share another round starts on (0 to 100), read at each look as
`roundsAtOnce` is. A share or floor out of bounds keeps the last
good read this session made, and a config that can't be read keeps
all three, `roundsAtOnce` too. A key left out or misspelt, or a `mac`
that isn't an object, reads as the default. So a mistyped value never
loosens a limit a running session already read tighter, while a
misspelt key, or a session that starts after the mistake, reads the
default. A floor of 0 still keeps each young round's share back. On
1 December the Mac read 83% free with no swap at 16 rounds while
its starts still came in bursts.
Rounds with the same first ask, as two sessions' rounds on one
change always have, take their turns by ticket id, so every look
agrees which is ahead. A
round that waited says how long, behind whom, and what the machine
was short of. On 24 November a round waited half an hour behind ten
others under the fixed three-minute gap this replaced, on a machine
with room for all of them. `startSpacingMinutes` under `ask` sets a
gap between starts for a machine that wants one, held between half
a minute and thirty minutes, and while it is set the quiet pace is
not taken, since a gap set by hand may be for what pressure can't
show, such as a provider's limit. Each waiting round reads it again
at each look, keeping the last good value while the config can't be
read. Below half a minute two rounds could start before a round that
lost track of the start it took looked again.

Persona charters are read from your persona directory first and
then from `personas/` here, which ships seven: the four above,
`architecture-hawk`, `clean-design` and `intent-fidelity`. A file
of yours with a built-in's name replaces it.

### What Bounds a Reviewer

The `ask` subsection holds three durations, in milliseconds, and
they answer three different questions:

| Key | Default | What it decides |
|---|---|---|
| `backstopMs` | 45 min | When a reviewer is stopped regardless |
| `idleMs` | 15 min | How long it may say nothing before it is wedged |
| `answerMs` | 5 min | How much of the backstop is kept back for its answer |

Only `idleMs` is a liveness guard. `backstopMs` is a last resort
for a reviewer nothing else will stop, and using a wall clock to
answer the liveness question is what killed working reviewers in
six consecutive rounds.

`answerMs` is the one that is not a limit. It is carved out of
`backstopMs` rather than added to it, so a reviewer with the
defaults investigates for forty minutes and is then asked, with
five minutes in hand, for what it has. Whatever is reserved is
what the wrap-up is allowed, so raising it buys a longer answer
and costs the same amount of investigation.

Zero switches it off: a reviewer then runs to the wall and is
asked afterwards, on time nobody budgeted, which is what this
did before the reserve existed. It is the only clock here where
zero is honoured rather than read as a typo, because for the
other two a zero would stop every reviewer the instant it
started.

A reserve at least half the backstop is ignored rather than
honoured, since a reviewer asked to wrap up before it has read
anything has nothing to wrap up.

### Clocks One Reviewer Keeps

The three above bound the round. Any of them can also be written
on a participant, and that one is then bounded by its own:

```jsonc
{
  "reviewers": [
    { "id": "hawk" },
    {
      "id": "opus",
      "model": "anthropic/claude-opus-5",
      "thinkingLevel": "xhigh",
      "backstopMs": 5400000
    }
  ]
}
```

A single number for a whole fan-out has to be sized for its
slowest member, so a roster mixing a small fast model with a
large one at high thinking either holds slots the fast reviewers
do not need or cuts the slow one off mid-thought. Each clock is
taken on its own: moving the wall for a reviewer with a lot to
read leaves its liveness guard where it was.

The same three can be passed per round through `who`, which is
the adjustment somebody makes right after being told a reviewer
ran out of time. A clock that could not be used is refused where
it is written rather than dropped, on either road.

## Registering a Provider

A provider registers over the event bus, so it can live in
another package entirely:

```ts
import {
  REVIEW_READY,
  REVIEW_REGISTER_PROVIDER,
} from "@jitsusama/agentic-harness.core/review";

// Both directions, so load order does not matter.
pi.events.on(REVIEW_READY, () => {
  pi.events.emit(REVIEW_REGISTER_PROVIDER, myProvider);
});
pi.events.emit(REVIEW_REGISTER_PROVIDER, myProvider);
```

A provider that specializes in one repo should claim at a lower
priority number than the generalist it needs to beat.

## Using the Substrate From Another Extension

A consumer needs the same two directions, for the opposite
reason. The bus does not replay, so an extension that loaded
after this one missed the announcement and cannot tell that it
happened. Asking is how it catches up:

```ts
import {
  REVIEW_READY,
  REVIEW_REQUEST_SUBSTRATE,
  type ReviewSubstrateApi,
} from "@jitsusama/agentic-harness.core/review";

let substrate: ReviewSubstrateApi | undefined;

pi.events.on(REVIEW_READY, (api) => {
  substrate = api as ReviewSubstrateApi;
});
// In case the host was already up when we loaded.
pi.events.emit(REVIEW_REQUEST_SUBSTRATE, undefined);
```

Take the engine from the api rather than building one. A private
engine sees only the providers it registered itself, so a
provider that arrived over the bus would be invisible to it, and
that provider is usually the whole reason the consumer cares.

```ts
const engine = await substrate.engine();
const bound = await engine.resolve("Shopify/world#2000970");
const threads = await bound.conversation?.threads(bound.target.change);
```

Two narrower questions are answered on the bus without the
substrate. Before a branch is published, the working layer asks
whether its change is queued to merge (`guard-publish.ts`). Before
a look goes on the person's list, the mesh asks who wrote the
change a URL names (`authored.ts`): the host that claims it reads
the change's author and the account signed in there, and a change
that account wrote is one of the person's own sessions'.

## Folders

- `personas/`: the persona charters the package ships, one
  Markdown file each. Every `.md` in it is read as a charter, so
  what the folder holds is said here rather than in a README
  there.

## Joy

The renderings use one glyph per concept, always the same one,
so the eye learns a vocabulary rather than decoding a new rebus
each time: 🌐 target, 🪜 stack, 🧵 thread, 📌 finding, 🎭
verdict, ✨ lands, 🌥 lands differently, 🚧 will not land, 📜
document.

None of them reach a forge. What gets posted is someone else's
surface.

[substrate]: https://github.com/Jitsusama/agentic-harness.core/tree/main/review
