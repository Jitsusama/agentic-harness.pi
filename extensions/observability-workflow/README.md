# observability-workflow

Records first-class run telemetry for subagent and council
fan-outs, so you can answer how a run did and what it cost
from real data rather than by re-parsing CLI args.

## What it does

- Registers a recorder sink that the fleet dispatcher and
  the council runner emit into as each subagent finishes.
  The parent session is the single writer.
- Persists one row per subagent (model, persona, verify
  outcome, retries, warnings, token tiers, proxy-reported
  cost, start time) into a SQLite table in this extension's
  own state directory, kept separate from the memory store.
- Surfaces a compact session figure on the status line
  (recorded run count and session cost).
- Exposes the `observe_runs` tool. Pass a `runId` to
  summarize one run; omit it for a recent-runs digest plus
  the weekly per-model and per-persona trend rollups. No
  slash command; the agent calls the tool when asked.
- Adds each run a session records for its quest to the table
  this machine keeps beside the quest's record,
  `attachments/runs-from-<machine>.json`
  (`lib/internal/carry/shared-runs.ts`), which rides the
  record to the quest's other machines as a machine's notes
  do. A room's own table goes with the room, so until this a
  round run on a room was never seen at home, and a room's
  session asked how a round at home did found nothing. Each
  machine writes its own file and reads the others'.
  The record rides one way to a room: home takes nothing a
  worker writes into it, so until 4 December a room's table
  still never reached home. A room now puts its table in its
  node's outbox as well, each time it writes it (the quest's
  scratch, `handover/outbox/runs-from-<room>.json`,
  `lib/internal/carry/runs-outbox.ts`), which home's node
  takes into its own scratch for the quest,
  `outbox.from-<room>/`, for a room home's config lists.
  Home reads that one file there and nothing else, as the
  table of the room its folder names, marked as sent home.
  The folder is believed by its name, and more than the node
  writes a quest's scratch, so such a table only adds a
  claim: it never stands in place of a table of that name
  beside the record, both are read where both are there, a
  run both hold is summarized from the one beside the record,
  and a digest lists the tables beside the record first. A
  room checks its rows as home will and says, on the room,
  where home will leave its table unread.
  It is held tighter than a table
  beside the record, since a worker may run on a machine
  others administer: every word of every row is letters,
  digits and `. _ - / :`, and a file with one that isn't is
  left out whole (HBZALA's ruling, R-room-run-table-read-at-home).
  `observe_runs` summarizes a run this machine doesn't hold
  from the table of the machine that does, saying whose file
  it is, and lists what the other machines keep after its own
  digest, in none of its figures: a file is what its writer
  says. A row says how a run did and what it cost, never the
  folder or the repository it ran in, or the subagents'
  sessions. A review round's row from a worker also names the
  change it read, by its repository's key and its id in those
  same letters, so a round run on a room can be tied to its
  change at home; a checkout no host claims is keyed by its
  folder, so its rounds name none, and a machine a person
  sits at writes none, since its table goes out to rooms. A
  file
  holds 2,000 rows at most, the oldest dropped and counted,
  and one that isn't a machine's table for the quest is left
  out whole and named; what one reading takes no more of (64
  files opened, 16 tables, 8 unread named) is counted and
  said, so a run found nowhere isn't taken for unrecorded.
  A run's id is letters, digits, dots, dashes and
  underscores, and the runs of the three machines written
  last are named. A machine keeps the rows of its own file
  that are runs however else it reads, and writes the rows
  recorded while a write is under way together, under a lock
  of its own. A run goes to the quest its session was on as
  it was recorded, and a link or a file too large in this
  machine's place is written over, following nothing, while
  a file that can't be opened is left as it lies. Keeping
  a run fails nothing: what went wrong is logged to the quest
  once per change and said in the digest until a run is kept,
  a run no file may hold said apart from a record that takes
  none, and a lock this machine can't take apart from a
  record it may only read (`beside.ts`).
- Keeps each model call's timing and each typed message in
  the session's own log, as entries the model is never sent
  (`timing.ts`). After each assistant message, a
  `harness-call` entry names the call by its request's start
  (`of`, the message's `timestamp`) and says when its turn
  began (`turnAt`), how long the harness took to ask
  (`preparedMs`), and from the request to its first token
  (`firstTokenMs`) and to its end (`durationMs`). pi hands
  extensions the message before it saves it, so the entry
  lands just before the message it times. At each message
  the person types, in the terminal or over RPC, a
  `harness-typed` entry says when Enter was pressed (`at`),
  how it was queued mid-run (`queued`, steer or followUp) and
  its length (`chars`), to match it to the user message pi
  saves on delivery. A message an extension sends, from the
  mesh, a steer or the launcher, is never marked. A prompt
  passed as the session started, which pi sends as it sends a
  typed line, gets a `harness-start-prompt` entry instead
  (`at`, `chars`), so the typed mark says only what was typed
  in the session. On a plain pi that is the first idle line
  from its terminal side, where its command line gave it a
  message or a file, and each later message of that command
  line once, in its very words, until an idle line in other
  words; a reload does not start the looking over. In a
  hosted conversation it is the first words its host hands
  on. What was piped in with no prompt on the command line
  stays marked as typed.
  Nothing reads any of the three back in the process, so a
  kept view or a rollover leaves those from before its first
  kept entry in the log, with the turns they time.
- Rolls rows older than the 30-day retention window into
  weekly summaries lazily at session start, so long-term
  trends survive while per-run detail ages out.

## Design

The queryable core lives in core's `observability` (the store,
the record mapper and the rollup logic) and is unit-tested
through its public API. This extension is thin wiring: it
opens the store, registers the recorder, contributes the
status line, registers the tool, and runs lazy retention.

Cost accounting depends on the subagent usage-accumulation
fix: each `message_end` carries one request's usage, summed
across the run, so the recorded cost is the true total.
