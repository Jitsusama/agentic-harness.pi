# memory-integration

Durable, quest-scoped memory so the agent stops re-onboarding
every session. Retain a fact once, and it comes back the next
time you resume the quest.

## What it does

- Four tools, no slash command: `memory_retain` stores a
  durable fact scoped to the loaded quest (or the project);
  `memory_recall` retrieves facts, optionally filtered by a
  keyword; `memory_reflect` synthesizes an answer over them;
  `memory_edit` amends or invalidates a fact.
- A prompt contributor rehydrates the active scope's facts
  into the resident system prompt through the coordinator, so
  resuming a quest brings its facts back automatically. Because
  the resident block is frozen per session, a mid-session
  retain does not change it; the agent reaches new facts
  through `memory_recall`.
- When a quest concludes or retires, its scoped facts are
  archived, so memory ages out with the work that produced it.

## Retention is by lifecycle, not age

A true fact never expires and is never silently evicted for
being old. Memory is bounded three other ways: scope lifecycle
(quest facts archived on conclusion), explicit invalidation,
and a soft per-scope cap that surfaces the weakest facts for
curation rather than deleting them.

## What Never Leaves a Machine

A quest's facts go with a session that moves, but the drop rule
(`lib/memory/drop-rule.ts`) judges each first, leaving and
arriving: a fact from a tool that reads other people's data,
from one that answers a credential, or from Talent, or one whose
words carry a credential, a support case or a person's id, is
kept out: leaving, it isn't written to the done file; arriving,
it isn't taken into the store, though a machine without the rule
may have sent its words, which then sit in the done file it came
in. So is an arriving fact whose origin can't be read. A
credential is read by its shape, or by a value this machine
holds. Each hold is written to `held.jsonl` beside the database,
with its quest, its way and its reason, and the fact's id when it
was leaving, or its origin's tool and call when it arrived marked
with one; never its text.

The rule covers the quest's notes, not the session's own log,
which a move carries whole: a tool's answer, and any fact said in
the conversation, travel there as they were. A fact doesn't yet
record the tool it came from, and the lists of tools are the
gateway owner's, not yet handed to the harness, so today only a
fact's words decide; the tool holds wait on both.

## Notes for the Machines a Quest Is Shared With

Facts live in each machine's own store, so a session started on
a quest shared to another machine would wake without them. The
quest's record crosses with every share, so its facts ride it,
an attachment for each machine that keeps some:
`attachments/notes-from-<machine>.json`, which names the quest,
the machine that wrote it, when, and each fact's text, tags and
source.

- **Written** by each machine for itself, and by no other:
  where a session's prompt is first built, and after each
  `memory_retain` and `memory_edit`. Only the quest's own facts
  go in, never a project's, a global one or another quest's.
  A fact that is amended or invalidated changes or leaves the
  file at that write.
- **Held whole** while any fact reads as holding a credential,
  by its shape or as a value in the session's environment: the
  file is written with no notes at all, naming the held facts
  by id, never with that fact left out, so a credential an
  older file carried is taken back. A held fact stays held
  until it is invalidated, whichever session looks next. The
  tool's answer names the facts, and the quest's `harness.log`
  keeps a line of it.
- **Read, never taken** by a session on any other machine:
  each `memory_recall` shows the other machines' notes after
  this machine's own facts, under the name of the machine that
  keeps them, marked read-only and no instruction. Nothing of
  them enters this machine's store, so what their writer amends
  or forgets changes or goes here with the file's next version,
  and nothing is sent back. A note this machine's store holds
  in the same words isn't shown twice. `memory_reflect` reads
  this machine's store alone.
- **Named, not said, in the resident prompt**: it says which
  machines keep notes for the quest, how many and when written,
  and to read them with `memory_recall`. Their text stays out
  of it on every machine, since a machine that reads strangers'
  mail and pages may have kept a stranger's words, and a tool's
  answer is where untrusted text belongs.
- **Dropped whole** when a file isn't its machine's notes for
  the quest as written here: a link or anything but a regular
  file, not JSON, another quest's, a machine's name that isn't
  its file's, a note out of shape or past 8,000 characters,
  more than 2,000 notes, past an attachment's size, or beyond
  the sixteenth machine's file. `memory_recall` says so, and
  the quest's `harness.log` keeps a line of it.

Where the record may only be read, as on a machine given a
quest to read, nothing is written and nothing fails: the session
is told once that what it retains stays on that machine.

It doesn't hold where a machine's name changes: the file under
its old name stays, and reads from then on as another machine's
notes, less those the store still holds in the same words,
until that file is removed.

## Design

The store, scope resolution and lifecycle logic live in
`lib/memory` over SQLite, in the memory store's own database
file, separate from the observability table. This extension
caches the store handle for the session and wires the tools,
the recall contributor and the conclude hook. The shared notes'
file is `lib/internal/carry/shared-notes.ts`, and what a session
says and logs of it is `shared.ts` here.
