# Spend Workflow

The one place in this package that reasons about money.

## Why It Reads Logs Instead of Recording Cost

Cost used to be counted by whoever needed it, which produced five wrong
answers in a row: fan-out spend undercounted two to threefold from a
parent tool result, compaction cost missed entirely because its usage
sits at the top level of its entry rather than under `message`, and a
corpus-wide total silently cut to a tenth of the truth by a shell
pipeline that stopped at the first unreadable line.

Deriving everything from the logs pi already writes gives one writer of
the truth and a ledger that can be thrown away and rebuilt whenever its
shape changes. Nothing here is a second record that can drift from the
first. One table is the exception, since its turns were logged on
other machines: what their sessions said they took (see
[Other Machines' Sessions](#other-machines-sessions)), of which a
rebuilt ledger hears each session's latest day only.

## What It Answers

The `spend` tool reports the overall total, or spend grouped by repo,
quest, model, day, session or kind. Grouped by budget it quotes
spend-watch's bill alone, since only spend-watch reads which budget each
turn drew on; `/budget` says how the session's budget stands. Each slice carries its turn count and
its cost per turn, which is the figure worth watching: cost per turn is
97 percent explained by the context resident when a turn runs, and it
varies more than fivefold between subjects.

## The Weekly Audit

`spend` with `audit` answers "where did the week go, and what is worth
fixing" in one call, held against the week before:

- **Spend:** the total, and what share went on cache reads, cache
  writes and output.
- **Cache rewrites:** the `misses` view by cause, with what each cost.
- **Always-on context:** what every turn reads before the
  conversation, by repository and piece by piece (tool
  `declarations`, then each prompt section, such as `rules`, `skills`
  and `project_context`), read from each session log's first
  system message, since the ledger counts tokens but not what they
  were. A repository's weekly cost is its median session's size at
  about 2.8 characters a token, times its turns, at its own read
  price. A checkout whose path names no repository is listed by its
  directory. It also says how many sessions declared tools or
  sections again before their third answer, and the median size of
  what they declared, since the prefix keeps both copies until a
  compaction. From 3 to 4 November 2026 every session a quest spawn
  started did, about 21,700 tokens a turn.
- **Quest files read:** how much of each kind of quest file
  (documents, READMEs, Journeys, the rest) sessions read with `read`,
  a share of every session active that week against the week before's,
  since a file read whole is paid for again on every later turn and
  `quest show` answers in a fraction of it. Divided by every active
  session, not only those that read, so a busier week does not read as
  a worse one, and a week where most sessions stopped reading reads as
  better. Shell reads of quest files carry no path in the ledger
  and are left out; the learning sensor counts those.
- **Failures:** the tools whose calls failed most, with their rates.

`scripts/measure.ts` gathers the same audit with no pi session, as a
timer does, beside the learning sensor's count, and writes both as one
report. It audits the last day against the day before, with the
sensor's last seven days day by day, unless `--week` asks for the
week. Only the tools that load on demand are left out, since only a
running pi knows which they are.

## Disk Is a Cost Too

`spend` with `disk` reports what each quest holds on disk, heaviest
first: its scratch folder and the trees it scaffolded, never its record.
A finished quest's scratch folder is counted as able to go now. Trees a
finished quest left behind are named apart, since their release was
refused for work not yet safe, and only a release may take them. Trees
quests adopted are your own checkouts, so they are measured once each
and never counted as any quest's to free.

It walks directories with `du` at the lowest priority, one path at a
time, under one 60-second deadline; a figure the deadline cut short is
said as "at least". It reads no ledger, since disk is a standing amount
rather than a flow of turns.

## So Are CPU, Disk I/O and Memory

`spend` with `resources` reports the CPU time, the bytes read from and
written to storage, and the most memory pi held, for each quest's
sessions, heaviest CPU first. CPU is split between pi itself and what
it ran: the commands, builds and subagents it started.

pi's logs hold no such figures, so this is the one thing here that is
recorded rather than derived. At every turn's end, a session with a
person at it reads the kernel's counters for its process (about 11 µs)
and appends what was used since the last turn's end to a file named
after its session log, under `observability/resources/`. It records
no quest: the report asks the ledger which quest that session's turns
were booked to at the time, so money and machine time follow one rule.

In a shared host, counters belong to the process rather than a
conversation. Each hosted turn end advances one shared baseline and
writes a sample to a host log, named by host key and process identity.
The report gives each host its own row, never distributing its CPU or
memory over quests. Its load count includes conversation starts and
reloads. Plain pi keeps its existing session files and format.

On Linux the counters include every child pi waited for, wherever it
ran, so a build run through bash counts in full once it exits. They
miss work a daemon does for pi (a `nix build` runs in nix-daemon), a
command still running, and the memory children used. Elsewhere, only
pi's own CPU and memory are counted, and the line says so. Subagents
record nothing themselves, since their use lands in the session that
started them.

## Coverage Is Part of Every Answer

An aggregate that cannot say what it missed is not evidence, so:

- Turns that carried no usage are counted but never priced at zero. A
  turn whose provider died cost an unknown amount, and pricing it as free
  cannot be told apart from a turn that was genuinely free.
- Spend whose session named no repo or quest stays a visible slice with
  its share named, rather than being dropped by an inner join. Only a
  quarter of logs name a quest, so hiding the remainder would make every
  quest's share a fraction of a total that excluded most of the money.
- Unreadable lines are counted and reported, never fatal.
- Every figure is priced as pi priced each request, which is list price
  for most models and not the bill. The report says so under the total.
  Reconciled against the AI Proxy for 2026-08-23 to 09-22, the bill was
  $26,597 against $30,485 of these records: contract discounts, not
  missing tokens.
- Where spend-watch is installed, a report also quotes its bill, which
  is billed where a feed gives one, under a heading saying which
  figure it is. It covers a period (`period`, 30 days unless named) and
  the same grouping where spend-watch has one (repo, quest, model, day
  or session); a row it worked out rather than billed reads "about".
  Without spend-watch, or when it doesn't answer, the report is the
  ledger's alone.

## The Budget on the Footer

A budget is whose money a request spends: a Claude plan, the AI proxy's
cap, a team's token. The footer marks that the session spends one, and
once its nearest allowance passes its warning, how much of it is used;
the budget's name, its standing in its own unit and its reset are in
`/budget`, since a footer says marks, never words:

```
󰚩
󰚩 84%
```

The mark is AI spend's, the robot the desktop's spend notices sign with,
dim while there's room, the warning colour past the allowance's warning
(80% where its feed sets none), and the error colour once it's spent or
a turn is refused. The budget is
the one that claims the session's provider (the Claude plan claims
`claude-code`), else the one the session draws on by name (its quest's,
or one inherited in `PI_BUDGET`), else the machine's default, which shows
only once it warns. Under Claude Code the plan's windows come from what
the provider said after the last turn, so they move with each turn.

`/budget` shows every budget nearest its end first, each allowance with
its reset, what this session spent and on which, and all AI spend in
billed dollars. Both read `spend-watch budgets --json`, asked as the
session starts and after a reply at most once a minute. Without
spend-watch, a budget the session chose shows its mark alone, the default
not at all, and `/budget` gives the ledger's list-price figure, saying
that it is one.

## Indexing

Session logs are append-only, so a log whose byte length has not changed
since the last pass is not read again. A routine pass costs seconds; a
full corpus of 1,167,000 lines takes about 80 seconds.

Logs are streamed a line at a time rather than read whole. The largest
log here is 1.2 GB, past the ceiling on a JavaScript string, so anything
reading a file in one piece cannot open it at all. The sizes are saved
after every log, so a pass cut short keeps what it read.

### Keeping It Current

The `spend` tool indexes before it answers, but readers outside pi (the
spend cards) read the ledger directly. On 10 November no session called
the tool from 10:19 to 18:55, so the cards showed figures more than
eight hours old as if they were current. So a pi also keeps it:

- Every five minutes, a pi with a person's session (or a host) looks
  whether the last pass is over half an hour old or failed. It runs
  one only when its session has had no run for two minutes, since a
  pass reads logs on its event loop. Subagents never do.
- A lease, `ledger-pass.lease` beside the ledger, lets one pass on the
  machine write at a time: the keeper's, the tool's or the daily
  measure's. Its holder marks it fresh every five minutes for up to two
  hours. A lease whose pid has gone, or one unmarked for half an hour,
  is taken over. It holds its holder's pid and then a word that claim
  alone wrote, by which a holder tells its own lease from a later one. A tool call that finds it held answers from the ledger
  as it stands and says so; the measure waits up to ten minutes first.
- A pass stops before its next log, or within the one it reads before
  writing any of it, when its session ends, keeping the watermarks of
  the logs it finished, so the next pass resumes there.
- Every pass that ends, the tool's, the keeper's or the measure's,
  writes `ledger-indexed.json` beside the ledger: `at`, `ok`, `by`,
  `pid`, `seconds`, `scanned`, `inserted` and `resumed`, with `refused`
  when a log was read whole against what it carried, or `error` when it
  failed. A pass stopped by its session's end writes none. A reader
  should treat an `at` over an hour old, or `ok: false`, as figures it
  can't trust, and say so.
- The stamp says all the pass did, since `inserted` counts new turns
  alone: `files`, `skipped`, `lines`, `unparseable`, `duplicates`,
  `insertedCalls`, `duplicateCalls` and `insertedDropped`, the
  `bytesRead` of logs, and in `readWhole` the ten largest logs it read
  whole, each by its name alone with its bytes, and `again` where the
  ledger had read that log before. A new session's log is read whole
  once, and where it copies another's history its turns are ones the
  ledger holds, counted in `duplicates`: until 11 December 2026 each
  cost a row nothing read, and the pass hundreds of MiB of writes.
  `bytes` holds the ledger's size and its
  write-ahead log's, each as the pass began and as it ended, for a
  failed pass too, and 0 for a file that can't be read. A failed pass
  says none of its counts, though the logs it finished are in the
  ledger.
- The rows nothing read stood in a table of their own, `sightings`,
  which a ledger opened by code before 11 December 2026 still holds;
  at home it was gigabytes. The keeper's pass takes it away
  ([`unread.ts`](unread.ts)), and no other pass does: the keeper's is
  the one pass every machine runs unasked, and it is told when its
  own lease is lost. A session still on the older code writes to the
  table until it ends, so the keeper notes the table's top row in
  `ledger-unread.json` beside the ledger, as `top` and `since`, with
  `seen`, when it last looked, and `stillMs`, the time it has watched
  that row stand still. Each look adds the time since the one
  before, an hour at most, so the days a machine slept count for an
  hour; the table is dropped once `stillMs` is a day. The drop frees
  the table's pages as they are, without writing over them first,
  and the ledger's file stays its size: the pages are used again as
  it grows. The line then reads `dropped`, when, with `pagesFreed`
  and `dropMs`, the milliseconds the drop took, its wait for the
  ledger's write lock included; these stay as the first drop said
  them, since no drop of a table that size was timed before one
  ran. A drop that never lived to count says neither, and a later
  drop of a table made again adds `droppedAgain` and no more. A look
  or a drop that failed says `failed` with why, and a drop is tried
  again at the next pass.
- A still row is a sign and no proof. A session on the older code
  that ran no pass in the watched day, or met only rows it had
  written before, reads as gone. Once the table is dropped its next
  pass fails with `no such table: sightings`, and where it holds
  the lease that pass's stamp reads `ok: false`: reload or restart
  that pi, which the stamp's `pid` names. One that opens the ledger
  afterwards makes the table again, empty, and the keeper watches
  and drops that one the same way. The drop is one statement that
  holds the ledger's write lock while it walks the table: a pass
  elsewhere that waits past its five seconds fails once and runs
  again at its next turn. No drop of a gigabytes table has been
  timed.
- The stamp holds the last pass alone, so each pass is also kept as a
  line of `ledger-passes.jsonl` beside it, newest last, held to
  256 KiB by dropping the oldest lines, by which a day of passes and
  what each did to the ledger's file can be read afterwards. That is
  over a week of a keeper's ordinary passes; a day of many `spend`
  calls keeps fewer days. A pass handed to several callers in one
  process is one line, under whoever stamped it first. A line past
  16 KiB is kept with `refused` and `readWhole` as counts and `cut`
  as the bytes it would have held; the stamp says them whole. Lines
  that are there and can't be read are left as they are, and that
  pass has no line.
- A grown log is read from where the last pass stopped. Beside the
  ledger, `ledger-resume/` keeps, for each log a pass read, the byte
  it stopped after and what its scan knew there. A pass trusts that
  only while the log is the same file (device and inode), at least that
  long, with the 4 KiB before it unchanged, and the carry of this
  code's shape; otherwise it reads the log whole and says why in
  `refused`. A carry no pass has written for two days is let go. On
  14 November 2026, before this, one pass read 1,210 MB whole to take
  in 29.9 MB of new lines.

## Other Machines' Sessions

The ledger is read from this machine's session logs, and a session on
another machine writes its log there. On 3 December 2026 this machine
held no turn of any of the 394 sessions other machines were running or
had run, so a quest worked mostly elsewhere read as costing a fraction
of what it did.

Each session says its day's turns and cost in its presence, which the
node carries to every machine. Every pass, the keeper's or the tool's,
takes those into the ledger's `days_said_elsewhere` table, a row a session
and day: a few numbers, never a log. A report says them apart, under
`On other machines`, cut the way the report is where a presence says
it (quest, day, model or session) and by machine otherwise. They are
never added to the ledger's total, which is read from logs, and a
query reads them from the `spend_elsewhere` view.

- It is each session's own word, counted as each assistant message of
  its own loop ends. A day is the day on the session's machine, and
  its quest the one its presence names; one naming none stays an
  unattributed slice. What that machine's run store holds of subagents
  and review rounds isn't in it.
- A figure is as fresh as the last pass that heard it. What a session
  took in its last minutes before its day turned, or before its
  presence was let go, can go unheard.
- Every turn is counted once. A session says its day whole, wherever
  its turns were made, so the turns of that day this machine's logs
  hold are taken off as it is read: one that moved away part way
  through a day keeps what it made elsewhere, and one whose log has
  since come here is counted from the log. A session says when its
  count for the day began (`since`, beside `day`), so the turns taken
  off run from that moment to its last turn: the day's start on its
  own clock, or, for a session carried in with another day's count,
  the moment it was carried in, since what it made before that is in
  the count of the machine it left. A session carried west, onto a
  date it left behind, goes on counting the day it brought until the
  clock there passes it: a second count for the earlier date would
  share that date's row with the first, which keeps the greater. Such
  a day can last fifty hours, and one that says no beginning or no
  last turn is still read as one clock's day at most, so a turn made
  here early or late in it is counted twice. One carried west whose
  presence didn't come with it is counted afresh from its log under
  the earlier date, and the calls it made on the clock ahead since
  this clock's midnight are then in two counts.
- A session of a version before `since` says only the date, and a
  presence names no time zone. Its turns taken off run from as early
  as that day could have begun on any clock, and at most 25 hours
  before its last turn. That errs low: turns made here late on the
  day before come off a day then worked elsewhere, though a turn an
  earlier day of that session already covers comes off that day
  alone. It lasts until that machine runs a version that says
  `since`.
- A session, a machine, a model or a quest is kept only where it is
  shaped as its name is: a report prints them to a model, and another
  machine's presence is its own word. A session or machine that isn't
  is not heard; a model or quest that isn't is an unnamed slice.
- A pass that can't hear other machines still reads this machine's
  logs, and says why in its stamp (`unheard`), so the report says it
  whichever session ran the pass. A presence folder that is there and
  can't be read is such a failure; one that isn't there is a machine
  with no mesh. A pass that never listens for them, as the daily
  measure's, or that fails before it could, leaves what the stamp
  before it said, so the report goes on saying it until a pass hears
  them.
- It is the one thing in the ledger no log here can give again. A
  ledger made afresh hears each session's latest day and nothing
  earlier.

## Beyond a Total: Tool Calls, Drops and Verifiers

The ledger holds three other things past turns and their cost:

- Every tool call, content addressed by its arguments and its result,
  with no bytes of either kept. `cost --repeats` names arguments asked
  more than once inside one session, which the context could already
  answer.
- Which calls a compaction dropped, and which of those were asked again
  afterward. `cost --regret` names that: a dropped answer re-fetched is
  the compaction having been wrong, measured rather than estimated.
- Which calls ran a verifier, classified from the command text at scan
  time before that text is digested away, and how each kind fared.
  `cost --verify` reports pass rates worst first.

## Asking the Ledger Directly

The named reports answer the questions that recur. Anything else is
one SQL `SELECT` passed as `cost --query`, over views the ledger
defines for itself:

- `turn_facts`: one row per billed turn, with its cost split by
  channel, the context it ran at, what came before it on its branch
  (a compaction, a model change, a tool change, a typed message,
  results), the gap since the turn before, an estimate of what was new,
  and the run it belongs to.
- `misses`: the turns whose cache write ran past what was new, with
  the excess and its likeliest cause.
- `cycles`: the stretch from one compaction to the next, per session.
- `runs`: everything one typed message set going, counted once however
  many forks copied it.
- `compaction_moments`: how each summary was written, whether a
  request was stopped for it, whether the run resumed and how quickly.

The query runs on a read-only connection, so it cannot change the
ledger whatever it says. An answer past 5,000 rows is refused rather
than cut, since a cut answer reads as a whole one; aggregate it or add
a `LIMIT`. The first 40 rows are shown and the rest are stored behind a
handle. The views are recreated each time the ledger opens, so their
definitions always match the code reading them.

For the week from 2026-09-24, these views gave the same turns, spend,
compactions and aborted requests as the scripts they replaced, and
misses within three percent.

## Retrospection Without a Second Store

The ledger is a plain SQLite file of TEXT and INTEGER columns, nothing
exotic. DuckDB reads it directly through its own `sqlite_scanner`
extension, with no export step and no second copy of the data to keep in
step with the first:

```sql
INSTALL sqlite; LOAD sqlite;
ATTACH '~/.local/state/pi/agentic-harness.pi/observability/ledger.db'
  AS ledger (TYPE sqlite);
SELECT * FROM ledger.tool_calls LIMIT 10;
```

DuckDB does not see the views, since it reads the tables beneath them.
`cost --query` is the way to use those.

This is the retrospective leg the plan called a Parquet and DuckDB
derivative. A Parquet export was tried first and dropped: the only pure
JavaScript writer available through this project's registry ships no
TypeScript types and shows no sign of active maintenance, a poor trade
for a second materialisation of data a SQL-speaking tool can already
read where it sits. DuckDB's own SQLite reader costs no code and no
dependency, and it is DuckDB doing the retrospecting either way.

## Files

- `index.ts`: registration, store lifecycle and the `spend` tool.
- `indexer.ts`: walking pi's session directories incrementally;
  `carried.ts` keeps where each pass stopped in a log, over
  `lib/ledger/carry.ts`, which writes a scan's state as JSON.
- `report.ts`: pure formatting, tested without loading pi.
- `elsewhere.ts`: what other machines' sessions took, read from their
  presences at each pass, over the ledger's own `elsewhere.ts`.
- `budget.ts`: which budget the session spends, the footer's mark for
  it and `/budget`'s report, all pure; `budget-item.ts` keeps the item
  current and registers `/budget`, over
  `lib/internal/spend/spend-watch-budgets.ts` and
  `lib/internal/spend/claude-plan.ts`.
- `disk.ts`: the disk report, over `lib/internal/quest/workspace/footprint.ts`,
  which measures and decides what could go.
- `resources.ts`: the per-turn resource figures and their report, over
  `lib/internal/spend/resources.ts`, which reads the kernel's counters.

The store, the turn and session types live in `agentic-harness.core`'s
`observability` module, since a billable turn is not a pi-specific idea.
Reading pi's log format is: the scan, the tool-call and dropped-call
classification, and `repoOf` all live here, in
`agentic-harness.pi/lib/ledger/`, moved out of the portable package once
the layering error was noticed.
