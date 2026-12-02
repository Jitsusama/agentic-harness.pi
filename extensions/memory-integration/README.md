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

## Design

The store, scope resolution and lifecycle logic live in
`lib/memory` over SQLite, in the memory store's own database
file, separate from the observability table. This extension
caches the store handle for the session and wires the tools,
the recall contributor and the conclude hook.
