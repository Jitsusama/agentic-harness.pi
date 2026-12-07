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
  resuming a quest brings its facts back automatically: the
  twelve kept last, newest first, with a line saying how many
  older ones are kept and the limit at which a recall reads them
  all. A start counts as no recall. On
  7 December it did, and since the most recalled lead a recall,
  the first twelve a quest kept led every later start, and a fact
  kept after them never reached one. Because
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
with one; never its text. Where that file can't be written, the
hold of a leaving fact stays owed in the store, and the quest's
next carry or sharing on this machine writes it, in whichever
session that is. Neither stops for it: a store or a record that
fails there leaves the hold owed and the carry or the sharing as it
was. A sharing's quest log says which of the two failed: the record
that couldn't be written, or the store that couldn't say what it
owes, where the record wasn't asked. An id the store has no fact for
is not marked, so each mark is owed.

A fact held leaving is marked held in the store too, the mark the
shared notes below make, and a fact so marked stays home on every
later move, whatever the rule says of it then: the credential that
held it may be one this machine no longer knows, and its words may
have been amended since. A fact kept back by its mark alone has
no hold written for that move, the one that marked it having
written it.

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
  when a session starts, where its prompt is first built, and
  after each `memory_retain` and `memory_edit`. Only the
  quest's own facts go in, never a project's, a global one or
  another quest's. A fact that is amended or invalidated
  changes or leaves the file at that write, also where the
  fact is another quest's than the session's, and a quest that
  concludes or retires leaves its file with no notes, as its
  facts are archived.
- **Held whole** while any fact is one the drop rule above
  holds, a credential, a support case or a person's id: the
  file is written with no notes at all, naming the held facts
  by id, never with that fact left out, so what an older file
  carried is taken back. The hold is marked in this machine's
  store, not in the file, so a file that is lost, cut short or
  put back saying otherwise lifts nothing, and a list of held
  facts planted in it holds nothing. A held fact stays held
  until it is invalidated, whichever session looks next. The
  tool's answer names the facts and why, the quest's
  `harness.log` keeps a line of it, and `held.jsonl` an entry
  for each fact.
- **Emptied** where the notes are more than a file may hold
  (2,000 notes, a note past 8,000 characters with its tags and
  source or carrying more than 64 tags, or past an
  attachment's size): the file then says only that, so its
  readers don't keep an older list, and the tool's answer says
  which limit.
- **Read, never taken** by a session on any other machine:
  each `memory_recall` shows the other machines' notes after
  this machine's own facts, under whose file each was read
  from, marked read-only and no instruction, each note on one
  line. They are cut to a budget of their own, with every
  matching note stored under a handle where any is left out,
  so a long list of this machine's facts never hides them.
  Nothing of them enters this machine's store, so what their
  writer amends or forgets changes or goes here with the
  file's next version, and nothing is sent back. A note this
  machine's store holds in the same words isn't shown twice,
  and a note the drop rule holds isn't shown at all: the
  recall says how many were held back, and `held.jsonl` keeps
  an entry for each, once for each of the four versions of
  the file it came in that were read last: an entry the
  record couldn't take is written by the session's next
  recall, or its next sharing where it marked the fact, and
  the quest's log is told once, and another machine's file
  written anew writes none again. `memory_reflect` reads this machine's
  store alone.
- **Judged once, and for a quarter of a second a recall**: a
  session keeps what the rule said of each note, by a digest
  of its words, source and tags, so only notes new to it or
  changed since are judged, and all are judged again when the
  credentials this machine knows change. The files are any
  machine's to write, and words written to make the rule slow
  could otherwise hold every recall for seconds, so a recall
  judges new notes for 250 ms; a note it doesn't reach is left
  out, the recall says how many were not read, and the next
  recall goes on from there. The machines whose notes took
  least to judge last time are judged first, so one that
  writes its file anew before each recall waits behind the
  others and doesn't keep their notes unread. A machine met
  for the first time is judged after those the last recall
  met, so a file under a new name each recall waits too.
- **Counted, not said, in the resident prompt**: it says how
  many other machines keep notes for the quest and how many
  notes, and to read them with `memory_recall`. Their text and
  their machines' names stay out of it on every machine, since
  a machine that reads strangers' mail and pages may have kept
  a stranger's words, a file's name is its writer's to choose,
  and a tool's answer is where untrusted text belongs.
- **Dropped whole** when a file isn't its machine's notes for
  the quest as written here: a link or anything but a regular
  file, not JSON, another quest's, a machine's name that isn't
  its file's or is longer than a host's label, a time that is
  no time or is yet to come, a note out of shape or past the
  limits above, or past an attachment's size. Of the files
  that read, the sixteen written last are shown, and no more
  than 64 files named as notes are opened. `memory_recall`
  says what was not read, and the quest's `harness.log` keeps
  a line of it; a reading that went well writes nothing.

Where the record may only be read, as on a machine given a
quest to read, nothing is written and nothing fails: the session
is told once that what it retains stays on that machine.

It doesn't hold in four places:

- A machine whose name changes leaves the file under its old
  name, which reads from then on as another machine's notes,
  less those the store still holds in the same words. So does
  a machine that leaves the quest for good. Nothing retires
  such a file: remove it from the record's attachments by
  hand.
- A machine that can't tell its own name reads no other
  machine's notes, and says so, since it couldn't tell its own
  file from a planted one.
- The quest backup leaves these files out, as it leaves the
  memory store out: a restored quest gets them back at each
  machine's next write.
- A session carried to another machine takes the quest's
  notes into that machine's store as its own (the carry's
  notes, above), so a fact forgotten at home after the carry
  can still be kept there, and shows at home as that
  machine's note.

## Design

The store, scope resolution and lifecycle logic live in
`lib/memory` over SQLite, in the memory store's own database
file, separate from the observability table. This extension
caches the store handle for the session and wires the tools,
the recall contributor and the conclude hook. The shared notes'
file is `lib/internal/carry/shared-notes.ts`, what a reader has
judged of it `lib/internal/carry/judged-notes.ts`, and what a
session says and logs of it is `shared.ts` here.
