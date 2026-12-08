# Rollover Workflow

Keeps a long session light. After a compaction, a session whose log
has grown past 32 MB carries on in a fresh log that holds only what
the model still sees, with the old log named as its parent.

## Why

pi holds every entry of a session's log in memory for as long as the
session runs, compacted or not, and reads all of it again on every
resume. A compaction has already turned most of that into history the
model never sees. One long session's 319 MB log held 412 MB of heap;
rolled over, its fresh log was 24 MB and held 37 MB, and it opened in
84 ms instead of a second.

The threshold was 64 MB until 5 November, when 90 sessions held
46.5 GB and memory tracked log size. Resumed and rolled over, a
32.8 MB log gave back 124 MB of its 389 MB and a 20 MB log 32 MB of
275 MB, so 32 MB is where it starts to pay.

Nothing the model reads changes: the fresh log builds the same context
from the same compaction, with the same model and thinking level, so
the provider's prompt cache carries on too.

## When

- **By itself,** at the first still moment after a compaction of a log
  of 32 MB or more, with no reload waiting. That is the compaction's
  own end, before the run it cut is resumed, or as pi rests where it
  cut none; or, where messages waited to go then, the next run that
  ends without your stopping it. The compaction's end counts because a
  session nobody is at ends no run by itself: pi stops the run before
  it compacts and the run is resumed as the compaction lands. On 7
  December one such session had ended none in 29 hours and compacted
  32 times in a day without rolling. A roll that takes that moment and
  then replaces nothing gives it back, and the run resumes (see
  `lib/internal/session/still.ts`). The moment is held before the
  command is sent, since pi may run the command inside the send.
- **Background work runs on through it.** The job host parks it for
  the fresh session, as it does across a reload, and the fresh session
  says each result. Rollovers used to wait for no job to be running,
  so a session that always waited on one never rolled over: on
  2026-11-01 a 70 MB log went nine hours and three compactions past
  the threshold.
- **On asking,** with `/rollover`, whatever the log's size, once the
  session has compacted at least once.

Only a session somebody sits at rolls over by itself; a subagent or a
print run is short. For now it rolls over by itself only when asked:
on 5 and 6 November rolled sessions came up on a provider with no
auth and sat on no model until restarted, so until a rolled session
is known to keep its model only `/rollover` does it otherwise.

Two things ask, and `PI_ROLLOVER=off` overrides both:

- **`PI_ROLLOVER=on`** in a session's environment, read when the
  session starts.
- **The switch,** `~/.local/state/pi/agentic-harness.pi/rollover-workflow/switch`
  (under `XDG_STATE_HOME`), read at each compaction, so sessions
  already running follow it without a restart:
  - a line `on` turns it on for every session;
  - a line holding a session's id asks that session alone to roll
    over at its next compaction, whatever its log's size. That is how
    one live session proves a rolled session keeps its model before
    the rest are turned on.

You see one line saying the sizes before and after. The session goes
on where it was.

## What the Fresh Log Keeps

- Everything from the last compaction's first kept entry on, which is
  all the model sees.
- Before that, every extension's own state, the model and thinking
  changes and the session's name, in their order, so each extension
  starts as it would on a resumed session. A record its owner named
  with `leaveInParentLog` (`lib/internal/session/rollover.ts`) stays
  in the parent instead: guard reports, compaction-selection holds
  and `model-not-set-back`, none of which is read from before the last
  compaction. A host's held view of a log leaves them out too, taken
  again once the conversation's extensions have named them. Every roll copied them again until 7 November, so one
  fresh log started with 4.45 MB from before its first message.
- Before that too, the system messages folded into one, which
  declares the tools they left declared and removes the ones they took
  away. pi works out a resumed session's tools by replaying the system
  messages on its branch, and only the first of them declares `read`,
  `bash`, `edit` and `write`. The model never reads the fold, since pi
  builds what it sees from the compaction on.
- Labels and context edits only when what they point at is kept.
- Last, a record naming the parent log and where it ended, with
  whatever extensions carried over: the cost footer's session spend,
  so the total does not reset.

Abandoned branches and the summarised conversation stay in the parent
log. `session_recall` reads every parent from disk when it is called,
so the session's whole history is still one call away. Entry ids are
kept, and the cost ledger bills a copied turn once.

## Keeping the Model

The fresh log records the model and thinking level, but pi restores
them while it builds the fresh session, before that session's
extensions have started. When the model's provider is one an
extension registers and pi can't find it then, the session comes up
on pi's placeholder, whose provider is `unknown`, and its next call
fails with "Unknown provider: unknown" where nobody sees it. Four
sessions went dead that way on 2026-10-31, though opening their logs
afresh restored the model, so what kept it from pi then is not known.

So the rollover carries what the session ran on across the switch
itself, and sets the model and thinking level back once the fresh
session's extensions have started.

That was not enough: on 2026-11-01 two sessions rolled over with the
carry in place, came up on the placeholder anyway and logged no
model change, and a rollover with the same extensions and packages
kept its model when reproduced. So a session on no model is also set
back, before each turn, to the model and thinking level its log
chose last: on a typed prompt's `input`, which pi checks for a model
before its turn prepares, and on `before_agent_start` for a turn a
message starts, as the mesh's do.

pi sets a model only where its record of which providers have auth
says so, and a fresh process fills that record only as each
provider's auth resolves, in a host once its gateway key has. On
2026-11-30 a fresh process took a job, said it had no model, and
was answering 16 seconds later. So when pi refuses the model, the
session first waits for pi to settle that provider's auth, then asks
once more.

If the model still can't be set back, the session says so in the window as
an error, naming the model it had, why (pi has no such model, or its
provider has no auth configured, with the kind of error settling it
failed with if it did, never its words, which may hold a key) and
`/model` to choose one, and
writes the same in its log as a `model-not-set-back` entry, so the
cause outlives the window. At startup pi says so itself.

It also says so on pi's bus (`lib/internal/session/no-model.ts`), and
the mesh tells the session's orchestrator once, as a finding: on
2026-11-05 six sessions rolled over onto no model, every one finding
its provider with no auth configured, and answered nothing for a
while, one for 26 minutes. What took their auth is
not known; reproduced on the same pi, a rollover kept it.

## Logs Rolled Over Before the Fold

A log rolled over before the fold kept no system message from before
its first kept entry. Once a turn in it changed the tools, the next
restart resumed it without `read`, `edit` and `write`, and without
`bash` too until a reload. That is what two sessions came back with
after the reboot of 2026-10-22.

When such a log starts, or reloads, the workflow gives back each of
pi's built-in tools that its first compaction still declared and that
no system message has declared since, and says which. It touches only
those tools: an extension's tool comes back through pi itself.

## A Log That Lost an Entry

pi finds a session's branch by walking back from its last entry
through each entry's parent, and sets a resumed session's tools from
the system messages on that branch. Where one entry is gone the walk
ends there. Only a session's first system message names the tools pi
declares by itself, so such a session starts without `read`, `bash`,
`edit` and `write`, and its first run writes their removal into the
log for every later start to replay. On 8 December a cloud session
came back from a restart that way: three days before, a write had
stopped part way, the next ran into it on one line of its log, and
both entries were gone. It had run on with its tools in memory until
that start.

When a session starts, or reloads, on a branch whose first entry
names a parent the log does not hold, the workflow gives back each of
those four that this start registers, that is not active, and that no
system message it can still read ever added. It says which in the
window and writes a `tools-given-back` entry naming them and the
missing parent, once; a record that can't be written stops nothing.
One of the four the readable log added and later removed stays down.
No other tool is touched: pi declares an extension's tool that
nothing readable names, so the break costs a session none of those.
A start that sets its tools by `--tools`, `--no-tools` or
`--no-builtin-tools` is left as it asked; one that excludes tools is
still mended, since pi never registers an excluded tool.

The first run after writes the tools into the log, so later starts
read them there, and until then each start gives them back again. A
shared host holds a compacted log as a shorter view, whose first
entry keeps naming the lost parent, so the break is read there too.

Two things it cannot do. pi writes a tool lost to the break as
removed, exactly as it writes one an earlier start's flag took away:
where the log lost the tool's adding, the two read alike, and the
tool comes back. And a rollover asked for before that first run
writes a fresh log holding neither the tools nor the break, so the
session it starts is without them again.

## The Log Left Behind

The workflow marks the session it rolls away from as left, for the
rest of the process, before it switches; a switch called off takes
the mark back. pi should never start that session again, yet on
2026-11-03 one was, with each reload of the live session, and its
runs printed "turn_end could not resolve the persisted assistant
entry ID" for hours, a model call each. A turn that starts on a left
session is now stopped before its request, and the mesh keeps it
off (see the mesh workflow). The mark lives in
`lib/internal/session/left.ts`.

What started it again was a reload: pi's reload of the old session
was still loading when the rollover switched, and finished on it. So
a rollover declines while a reload is asked for or under way, leaving
the next compaction to roll over, and holds reloads off while it
switches (see the reload workflow). It declines the same way while a
carry of the session's work is under way, since a switch would leave
the carry a stale context to read and close through
(`lib/internal/carry/under-way.ts`).

A roll asks to be started again on its fresh log in a new process,
which gives back the memory the old one gathered, and switches logs
in its own process when nothing will start it. One that switched says
why in the fresh log, as the entry after its record,
`rolled-in-process`: what held the start again, on one line, or that
nothing answered. The screen says the same. The fresh log rather than
the one left, since a write to that one would make it the newest in
its folder, which pi's continue opens.

## Carrying State Over

An extension that keeps a figure in memory rather than in the log
listens for `session:rollover-carry:v1` on the bus and puts what it
needs under its own name in the payload's `carried`. When the fresh
log starts, `carriedBy(branch, name)` from
`lib/internal/session/rollover.ts` hands it back.

## In a Host

A multi-session host runs many conversations in one process, so a
conversation there never rolls over, by itself or with `/rollover`,
which says why. Rolling switches the conversation onto a fresh log,
so a fresh session id, through the process's one reload slot, and
which log each conversation runs is the host's to change.

Auth put back before a turn goes into the conversation's own
environment (`sessionEnv`, `lib/core/session`): `process.env` on plain
pi, and in a host the one the host gives that conversation, so a key
put back for one conversation never reaches another.

## Files

- `index.ts`: when to roll over, and the `/rollover` command.
- `broken-chain.ts`: the tools given back to a session whose log
  lost an entry.
- `lib/internal/session/rollover.ts`: what the fresh log holds, the
  record, and reading the parents back.
- `lib/internal/session/carried-model.ts`: the model carried across
  the switch.
- `lib/internal/session/left.ts`: the sessions this process has
  rolled away from.
