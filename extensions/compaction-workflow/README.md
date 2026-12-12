# Compaction Workflow

Compacts when compacting pays and not a turn sooner, writes the summary
in the background so nobody waits for it, and resumes the run it
interrupted.

## Why

pi compacts when the context is nearly the size of the model's window.
On a 1M model a long run reads close to a million tokens on every turn
before anything is dropped: in the last month, turns over 200k tokens
were 95 percent of opus spend. The window stays the ceiling, because
some work genuinely needs it, and pi's own trigger still fires there.
Below it, this decides on cost.

## The Decision

Context a compaction would drop costs rent: every turn reads it again
at the cache-read price. Compacting clears the rent for a fixed cost.
That is the reorder-quantity problem, and its cheapest rhythm is to
clear the rent once what it has cost since the last clearing reaches
what clearing costs. So after every turn `lib/compaction/trigger.ts`
adds that turn's rent (`droppableRent`: everything past what a
compaction keeps, at the read price) and `compactionPays` fires once
the total reaches `compactionCost`, which has three parts:

- **summary:** the summariser reading the context back from cache,
  plus its output, thinking included;
- **rewrite:** the first turn after a compaction writing what it kept
  to the cache, priced at the write price less the read it replaces;
- **re-fetching:** the turns spent fetching back what was dropped.

Each part is measured from the session's own log rather than assumed:
the output of its last summary, the cache write of the first turn
after its last compaction, and the mean cost of its recent turns beyond
their reads. Until the session has compacted once, defaults stand in,
each from measurement:

- **12,600 output tokens** for a summary, thinking included: the
  median of 36 real compactions replayed through the summariser below
  with its summary sized to what it replaces.
- **Everything kept, rewritten**: errs toward compacting later.
- **Three turns** of re-fetching. Over 97 compactions from 2026-09-17,
  re-fetched tool output cost a median $0.19 and a mean $0.35 a
  compaction under 400k, about three turns at that size, and a
  comparison cut that dropped nothing found 61 percent as much
  re-reading. Three is the gross figure, so this too errs toward later.
  It misses re-deriving something by another route and acting on a
  summary that went stale, so it is a lower bound on what dropping
  costs.
- **$0.045** a turn beyond its reads: at 100k to 200k tokens under
  one-hour retention a turn cost $0.076, of which reading was $0.031.

A compaction that kept more than 100k past the default keep (the
session's first prompt plus 30k) says nothing about what the next will
keep, so its keep and rewrite are not taken. The first prompt crosses a
rollover, and a log the host holds only the kept part of, in the
record they carry, since the turn that paid it stays on disk. On 9 November two
compactions that had waited nine hours kept 510k and 616k; counted from
there, the next ones waited until 748k and 903k.

The cost is nearly flat around the optimum, so how well these inputs
are measured matters more than where exactly it fires. That is why an
earlier margin of √2 and a randomised experiment on it are gone: the
experiment's stake was about one percent of spend, and its answer would
have aged out with the next change to prices or to the summariser.

There is no floor by default. `PI_COMPACTION_FLOOR_TOKENS` sets a size
it never compacts at or below.

There is no ceiling by default either. The rent leaves out what every
turn uploads: the whole context, which on 10 November saturated the
uplink of the machine the sessions ran on. `PI_COMPACTION_CEILING_TOKENS`
sets a size past which the trigger fires whatever rent has been paid,
as long as at least 30k would be dropped; below that, what a compaction
keeps already sits near the ceiling. A summary that keeps failing ahead
still waits out its turns there, so past the ceiling only pi's own
trigger at the window's edge is certain. Replayed over that day's 104,350
turns, a 200k ceiling sent 11.7 percent fewer tokens for about 5
percent more in dollars, some $130 a day, which was judged too dear to
be the default; at 180k, 16.9 percent fewer for 16 percent more.
Where the environment names none above zero, the ceiling is read at
each turn from
`~/.local/state/pi/agentic-harness.pi/compaction-workflow/ceiling`, a
number of tokens written as digits alone, so a machine whose uplink is
full can lower it for every running session without restarting one;
removing the file takes it away again. Anything but digits, such as
120k or 120,000, is no ceiling, never its leading digits.

## Writing Ahead

A summary takes a minute or two at real sizes: output runs at about 80
tokens a second and a summary is several thousand. So when the trigger
fires, the summary is started in the background and work carries on.
At the end of the first turn after it is ready, or at once when the
session is idle, the compaction applies it, which takes no time.

Work carries on while it is written, so the summary covers the
conversation only up to the point it was started at. Everything after
that point stays verbatim (`lib/compaction/prepared.ts`): the kept
messages start at the earlier of pi's own cut and the entry after the
covered point, so nothing is dropped that the summary did not see. A
compaction asked for while a summary is being written waits for that
one rather than writing a second.

A summary the conversation has grown more than 100k tokens past since
it was written is dropped: everything after its point would stay
verbatim and be read again every turn, which costs more than writing
it again. It is logged as unused, with the sizes. Where the trigger
would have applied it, at a turn's end or as it lands with the session
idle, it counts as a try ahead that failed at its cap, so the next is
written ahead at half the size and nobody waits: on 8 December six
summaries of 26k to 41k tokens took five to eight minutes to write,
each session took in over 100k meanwhile, and each then waited six to
eight minutes more on one written on the spot. Landing idle, the
shorter one is begun at once, since no turn is coming to begin it. A
summary asked at half the size and outgrown too goes to the
compaction, which writes on the spot: halving is one step, and a
session that keeps outgrowing would otherwise run to the window's
edge. A compaction asked for another way writes on the spot, as below.

A summary that failed ahead is written ahead again when the trigger
next fires, never on the spot, which holds the session while it
writes: on 22 November four failed ahead, three at the output cap, and
each next turn waited 7 to 16 minutes on one written on the spot.
After two failures, each next try waits first, for twice as many
firing turns as the wait before it: two, then four, then eight, up to
32. So a summary that keeps failing costs a try now and then, and
nobody waits for any of them. After a try that stopped at its cap,
every summary of that compaction, ahead or on the spot, is asked for
half the size, as a limit, so the rest of the cap is left for
thinking.

A move in the session tree that keeps the point a summary written
ahead covers keeps the summary and the failed tries, since the
compaction to come covers that point too. A move off it drops a
summary still being written or ready, logging it as unused, and
starts the count again, ending any wait with it.

The trigger itself compacts on the spot only when the summary cannot be
written from the cache (see Writing the Summary), and the notice says
why. Any compaction writes one on the spot, too, when the summary
written ahead can't become it: the conversation outgrew it as above, a
`/compact` asks for a focus it was written without, it failed while
the compaction waited on it, or the point it covers is off the branch
or has nothing after it to keep. pi's own trigger at the window's edge
compacts on the spot too, when nothing written ahead is ready, since
the next turn would not fit. One on the spot that is cancelled or fails leaves the next
summary to be written ahead once more, so the session isn't held
again for one it gave up; the count and the shorter summaries go on.
Each compaction's entry records `written` (`ahead` or `on the spot`),
how long the summary took (`summaryMs`) and how long anybody waited
for it (`waitedMs`). A summary written ahead that went unused is
logged as a `compaction-summary-ahead-unused` entry with the reason.

## Compacting While Idle

An idle session's cache expires after an hour, and the first turn back
then writes the whole context at the write price. Five minutes before
it expires, an idle session is compacted if the rewrite that avoids
(everything past what a compaction keeps, at the write price) is worth
more than the summary and the re-fetching (`idleCompactionPays`). The
rewrite of what it keeps is not counted: coming back pays it either way.
The summary reads the cache while it is still warm. A run starting
first calls it off.

Under one-hour retention only: at five minutes this would compact every
pause for coffee.

Warming, below, comes first. While it runs, idle compaction waits; once
it ends with the session still idle, idle compaction falls due five
minutes before the last warm's refresh expires.

## Warming While Idle

Sessions run with `PI_CACHE_RETENTION=long`, so the cache entry a turn
writes lives an hour from its last use. A session left longer than
that writes its whole prompt again on the next turn, at twice the input
price. From the spend ledger, 2026-10-29 to 11-05, those misses on
sessions that came back within five hours cost about $632 more than
reading the same prompts would have.

So once a run settles, `warm.ts` sends the session's last request again
with `max_tokens: 1`, 54 minutes after it went out (nine tenths of the
hour) and every 54 minutes after a warm, at most four times. A warm
reads the prompt from cache, which refreshes the entry for another hour
at the read price, a twentieth of a write: about $0.04 for 188k tokens
of Opus 5.5.

- **What is sent:** the request as `before_provider_request` saw it for
  the session's own last turn (pi's `context` event marks those), and
  the headers `before_provider_headers` assembled for it, through
  `ctx.modelRegistry.streamSimple`. That is pi's own model runtime, so
  the base URL, credentials and provider routing are resolved as they
  were for the turn, and credentials never pass through the workflow.
  The headers stay in memory. The reply joins nothing.
- **What stops it:** anything real. A typed prompt, a run starting, a
  compaction (under way when a warm falls due, or landed), a model or
  thinking change, moving in the session tree, a shutdown, or another
  session starting. A timer that runs so late that the entry has
  probably expired (three minutes past due, as after the laptop slept)
  gives up rather than pay for a full write.
- **Across a reload:** an install move reloads every idle session,
  which is not work, so warming carries on in the reloaded extension,
  on its old timing and with its warms so far counted toward the four;
  one that had already ended hands idle compaction its remaining time.
  What is carried stays in memory. Should the reload change what the
  next request sends, a carried warm only reads the old entry.
- **Across a restart:** a pi host restarts itself when the install
  moves, and a session parks after an hour idle. Any shutdown but a
  reload writes the same carry to disk beside the kept requests, with
  no header that could hold a credential, and the session's next start
  takes it back once while its entry can still be warm.
  `PI_COMPACTION_KEEP_REQUEST=off` keeps nothing on disk.
- **The safety stop:** a warm that writes more than 2,000 tokens to the
  cache did not find its prefix there. Warming that session stops and
  a `compaction-cache-warm-stopped` entry says why, as it does for a
  warm that fails twice or a timer that ran too late.
- **What it costs, in the ledger:** each warm is a
  `compaction-cache-warm` custom entry carrying its model, usage and
  cost, the shape the spend ledger reads as a side call, so `spend`
  counts it.
- **What it warms:** only a request on the Anthropic messages API that
  asked for an hour's cache, with adaptive thinking or none.
  Budget-based thinking keys the cache on a budget that follows the
  output cap, so a one-token replay would miss it. Five-minute entries
  are pi's own warmer's: it weighs each warm, and stops thirty minutes
  after the last request, which for an hour's entry is before its first
  warm would fall due, so it never warms these.
- **What it tells the summariser:** a warm moves the conversation
  provider's idea of when its cache was last used, so a compaction
  after hours of warming still summarises from the cache.

Interactive and RPC sessions only, since a subagent ends with its run.
`/compaction-status` says what warming is doing.

## Leaving Out Ended Thinking

On trial, and off unless switched on. Each past assistant message
carries its thinking with a signature, an encrypted copy that barely
compresses: on 2 December they were 42 to 54 percent of a request's
bytes on the desktop, whose uplink was full. Anthropic allows leaving
out the thinking of turns that have ended, and keeps the turn under
way's as the model wrote it. A session whose id is on a line of
`~/.local/state/pi/agentic-harness.pi/compaction-workflow/trim-thinking`,
or every session when a line says `all`, sends its requests without
the thinking of any assistant message before the last user words that
carry no tool result. The switch is read at every request.

What it does to the cached prefix: the cut falls at the same place on
every request, so switching it on writes the cache whole once, and each
new turn then writes again only the turn that has just ended. Each
trimmed request, and each reply while it is on, adds a line to
`trim-thinking.jsonl` beside the switch with the bytes cut and the
cache reads and writes, which say whether it holds to that.

## Marking Where the Last Request Ended

The provider looks for a cached prefix only at a marker and twenty
blocks before it, and pi marks the messages once, at their end. A
request that adds more than twenty blocks to the one before, as a
burst of peers' messages or a reply with many tool calls does, leaves
the last cached end out of reach, and everything past the prompt is
written again though none of it changed. On 8 December two sessions
did that nine times in forty minutes, each time on a call with 24
blocks or more added.

So each turn's request carries a second marker, on the block the
session's last answered request ended on, copied from the request's
own. A request the provider did not answer well keeps nothing, so
one sent again after a failed call still reaches the cached end. It
is left off where that block is gone or changed, as after a
compaction; where the request marks nothing; where it already
carries four markers, the most a request may, counted after the
thinking trim has taken its own; for a model that speaks another
API; and for a summary, a warm or a side call, which are not the
session's turns. What is kept is the process's, so a reload and
each conversation's copy in a host share it.

A marked request the provider refuses may be refused for the marker
or for another reason, one grown too long among them, and the answer
does not say. So the session's next request goes unmarked. Answered
well while it still holds all the refused one did, it shows the
marker was the reason and ends the marking for its session; refused
too, or a conversation cut short since, it shows nothing and the
marking goes on. Three sessions ended end it for every session,
until the process starts again. Each refusal and what came of it is
a line in `last-end.jsonl` in the workflow's state folder: `refused`,
then `stopped`, `stopped for all` or `cleared`.

An answer names no request, so it is taken as the answer to the
request the conversation sent last. A side call answered after a
turn's request went out is read as that turn's answer.

## Keeping the Head

pi sends a session's prompt and tools in the system message that leads
its first request, and each later change as a patch further on, so the
prompt and tools the provider cached stay at the front. A compaction
drops those patches and leads with the prompt and tools as they stand
now, folded into one message. When anything changed since the session
started, a section a reload reworded or a tool a search loaded, that
head differs from the cached one, and the provider writes everything
from the first difference on again: the system text when a section
changed, the tools and all after them when a tool did. On 6 November,
114 of 352 first turns after a compaction read nothing from cache.

So before each request, a request whose head differs from the first
one on the session's branch leads with that first head again, and one
patch after it carries what changed: content added, sections set or
removed, tools added or withdrawn. The model reads the same prompt and
tools as under pi's head. Where the difference can't be said as a
patch, content that doesn't continue the first head's, pi's head
stands.

That patch grows with a session's age, and is written at every
compaction and read on every turn. On 8 November it averaged 66,830
characters across 629 compactions, against a head of 148,319. So once
a compaction's head differs from the kept one by a quarter of it
(`MOVE_SHARE` in `lib/internal/session/first-head.ts`), that
compaction's head is kept from then on: writing it once costs less
than carrying the patch for a cycle. Which head is kept is worked out
from the branch alone, so every request in a cycle agrees.

## Interrupt, Trigger, Resume

pi's `compact()` aborts the run in progress and does not continue it.
When the turn that tripped the decision made tool calls, so the run was
going to carry on, a message resumes it once the compaction lands,
whether or not messages of yours are queued: the abort leaves them
queued, and only a run delivers them. With no run to resume, messages
still queued once pi rests get a run of their own, under its own
header (`WAITED`, or `WAITED_FAILED` after a failed compaction), so
nobody's typing waits for their next message. A cancel starts nothing,
since somebody stopped it, and neither does a compaction nobody here
asked for, which pi follows with a turn of its own. Nor does a prompt
begun since the ask, such as the one pi's screen sends as a compaction
ends: pi is idle until its input handlers and auth check are done, so
the first look waits half a second and a prompt that pi said would start
a run counts as the run that delivers the rest. The ask is settled only
once that run is decided, so a reload meanwhile leaves it for the
runtime that replaces this one. pi counts queued user messages as
waiting (`pendingMessageCount`), typed or sent as a user's by an
extension; a mesh notice or another custom message never starts that
run. Tested end to end in RPC
mode: a run compacted between tool turns resumed and finished its task.
A compaction applied while the session is idle interrupts nothing, so
it resumes only a run begun after it was asked for, such as one a job's
result started, which its abort cut.

The runtime that asked may be gone by the time its compaction lands: a
reload replaced it, or the host or pi stopped. On 19 November 64 of
109 stalled compactions had a reload between the abort and the next
message. So each ask is written to the session log first, as a
`compaction-asked` entry saying when and whether the run was going on,
and whoever answers it writes a `compaction-settled` entry before any
resume is sent. A runtime that comes back to the session, at a reload
or a start, reads an unsettled ask once every extension's start is
done, and again when a compaction it didn't ask for lands, and resumes
the run it owes. An ask counts only for the first compaction after it,
landing within 15 minutes, and only for an hour after that; a fork, a
`/resume` or a new session owes nothing.

A landed compaction is also the one still moment a session nobody is
at ever has, since the run is resumed as it lands. So before a run is
resumed, and as pi rests where none was cut, the workflow says a still
moment on the bus (`session:still-moment:v1`), unless messages wait
to go, which a runtime replaced now would drop. What will replace the
runtime now, as a rollover that is due does, or a reload waiting for
the session to be still, writes itself into the moment. The workflow
then sends no resume and settles nothing, so the log still says the
run is owed and the runtime that comes next resumes it: a new process,
the runtime a reload starts, or the fresh log a rollover switched to
in this one, whose start owes as a reload's does when it comes from
the log the rollover's record in the fresh one names. A fork owes
nothing, though its header names a parent too. What took the moment
and replaced nothing says so (`session:still-returned:v1`), and the
run resumes here.

A moment taken is waited on for two minutes and no longer. What took
it and then neither replaced the runtime nor gave it back would leave
the run waiting for good, so the run is resumed here then, and its
settling says `unreturned`. A roll still under way is waited on
further, since a resume sent across its switch would be lost. However
the moment comes back, the log is read first, so a run something
answered meanwhile is not sent again. And no moment is said where a
prompt began since the ask: its run goes first.

The log a rollover leaves at such a moment still reads as owing, for
the hour an ask counts. Nothing is written there to say otherwise,
since a write would make it the newest log, which `pi --continue`
opens. So a pi a person starts on that log by hand inside the hour
resumes the run there as well as in the fresh one.

That message is sent as a user message, opening with the header every
turn the harness starts carries, `[Automated message, no human input:
...]`, so neither the model nor the cost ledger nor a compaction's
quotes take it for something you typed. pi 0.87.1
started a run from a custom message without running the
`before_agent_start` hooks, so a resume sent that way went out on the
base system prompt, without the captured conventions or the loaded
quest that extensions add. Your next message put them back, and
because the system prompt sits right after the tool definitions, that
rewrote the whole context at the cache-write price once per compaction.
Measured on pi 0.87.1: the resumed request's system prompt was 4,813
characters shorter, every captured rule missing. pi 1.4.0 and 1.6.1
run the hooks for a custom message's run too; the user message stays,
since it reads as it should either way.

Only interactive and RPC sessions are touched. A subagent runs pi in
`--mode json` and ends when its run does.

## When a Run Overtakes a Compaction

pi's `compact()` stops the run and then waits for the session to go
idle, but a prompt sent as the stopped run settles starts the next run
first, and the compaction waits for the next idle moment. Meanwhile
the trigger sees a compaction under way and fires nothing. On 9
November two sessions waited about nine hours that way, each behind a
background report and then whatever every later run's end brought,
while their context climbed from 180k to 740k. The job outbox no
longer sends as a stopped run settles, and a run that starts while a
compaction is asked for is written to the session log once, as a
`compaction-stalled` entry with the context's size and how long ago
the compaction was asked for.

## When a Compaction Fails

A failed compaction resumes the run it interrupted the same way, so the
work does not stop. Nothing is lost: the context is left as it was. The
trigger then holds off for 8 turns, doubling with each failure in a row
up to 128, and the failure is written to the session log as a
`compaction-failed` entry with the size, the error, the streak and the
wait. A cancelled compaction holds off too but is not resumed.

Before this, the trigger fired again on the very next turn. Since pi's
`compact()` aborts the turn in progress, a failure that repeated stopped
the work on every turn, and pi only ever showed it as a passing notice,
so no search of the logs could find one. In September 2026 that was a
summary cut off at pi's summary cap: four fifths of
`compaction.reserveTokens`, 13,107 tokens at the default 16,384. Each
summary rewrites the one before it, so it grows over a long session:
logged summaries ran 11k to 16k tokens of text, a 315k-token session
compacted with no cap billed 27,375 output tokens with its thinking,
and the proxy logged every failed attempt at exactly 13,107. The notice
for that failure names the fix:

```json
{ "compaction": { "reserveTokens": 64000 } }
```

in `~/.pi/agent/settings.json`, which allows a 51,200-token summary,
1.9 times the largest measured. The reserve also moves pi's own window
trigger earlier, to 936k on a 1M model and 436k on grok's 500k, both
far above where this policy compacts. A summary written ahead is capped
against that same 64,000 reserve, since pi hands an extension its
settings only with a compaction.

Summaries sized to what they replace have since grown to meet it. Of
7,585 written from the conversation from 11 to 23 November, output ran
to a median 10,218 tokens and a 99th percentile of 39,870, thinking
included, and 6 came within 2 percent of the cap; those that reached it
were refused and are not among them. So a try that stops at the cap is
followed by one asked for half the size (see Writing Ahead).

## Summary Providers

This extension is the only handler of pi's `session_before_compact`,
but it does not write summaries itself. It asks a chain of providers
(`host.ts`), each implementing the contract in
`lib/compaction/provider.ts`:

- `assess(request)` says, synchronously and for free, whether it can
  write this summary and what that would cost;
- `write(request, signal)` writes it, answering a failure rather than
  rejecting.

On the spot, the first provider whose assessment passes writes, and a
failure passes the compaction to the next. Ahead, the first that
passes writes, and a failure leaves the compaction to the trigger,
which writes it ahead again, as Writing Ahead says, rather than on
the spot; one that pi's own compaction was
waiting on goes to the walk on the spot at once, since that
compaction can't wait for another. The host keeps everything around
the summary: the clock on each write, the verbatim tail, the file
lists, what other extensions contribute, and the record. The
compaction entry's details name the provider that wrote it
(`summariser`), anything it wanted kept (`provider`), and every
provider that declined or failed before it (`attempts`). When none
writes, pi's own summariser runs as it would with no extension, and a
`compaction-summary-fallback` entry records the attempts.

A failure the provider marks `retryable` (a dropped stream, an
overloaded or rate-limited provider, a server error) is asked once
more, two seconds later, before the compaction moves on. The first try
is recorded in `attempts` as `retried`. In one week before this, 14
summaries written ahead were lost to "Anthropic stream ended before
message_stop" alone, and each fell to a compaction on the spot that
kept somebody waiting up to a minute; the provider next down is slower
and dearer than a second try.

Two ship here. `conversation` (precedence 100) writes from the cached
conversation, below. `pi` (precedence 1000) calls pi's own summariser,
on the spot only, since it needs pi's preparation of the compaction.
It differs from letting pi compact in that contributions are kept and
the attempt is recorded. Another extension adds a provider by calling
`registerCompactionProvider(pi.events, provider)` from
`agentic-harness.pi/compaction`, whichever loads first; registering an
id again replaces it.

A focus typed with `/compact` skips a provider that cannot follow one
(`followsFocus: false`), and discards a summary written ahead without
it. A contributed focus skips nobody, and a summary from a provider
that did not follow it records `focusFollowed: false`.

The trigger prices the summary with the first provider that would
write it, ahead where one can: a summary from the cache and one from
pi's uncached summariser differ several times over, so a session that
cannot use its cache compacts later.

## The Conversation Provider

pi writes a summary by serialising the conversation to text, cutting
every tool result to 2,000 characters, and sending it to the model
with no cache. A turn that is split by the cut point takes a second,
sequential call. So pi pays full input price for a copy of the context
that the session's cache already holds, and the model only sees a
clipped copy.

`conversation.ts` writes it from the cached conversation instead. It
keeps the last request the session sent to the provider, byte for
byte, and sends that request again with the reply that came back, any
tool results since, and one closing instruction added. The closing
instruction reuses pi's checkpoint format word for word, so everything
downstream reads an ordinary summary, and it tells the model to stop
work and call no tool. The prefix is then read from cache, the model
sees every token of the conversation, and it takes one call. The added
messages carry no cache breakpoint, since nothing after the compaction
starts with them.

The instruction makes one change to pi's format: in place of "Keep
each section concise", it asks for a summary about a tenth as long as
what it replaces, at least 2,000 tokens and at most 40 percent of the
output allowance, and says what to spend the length on (decisions with
their reasons, changes of course, what finished and how, what is open,
standing instructions, exact paths, commands and identifiers). What it
replaces is pi's own estimate (`estimateTokens`) of the context's
messages less the tail pi keeps verbatim, which is the measure the
share was tested against; a real token count runs about twice as
high. On a frozen exam of 134 questions about what 20 real sessions
had decided, done, changed and left open, answered from the summary
alone, the sized summary scored 0.640 against 0.556 for the concise
one, and beside excerpts (see `compaction-selection-provider`) 0.711
against 0.647, with fewer questions answered wrongly or not at all (25
against 29). On 102 new questions about nine held-out sessions, beside
excerpts, it scored 0.718 against 0.679 and answered 6.5 wrongly
against 11.5; alone, its gain there was within the noise. A fifth
instead of a tenth gained nothing more. The
summary text nearly doubles, from a median of about 3.6k tokens to
6.6k, and the output with its thinking from 5.6k to 12.6k, which is
about $0.14 more a compaction at Opus 5.5 list.

A ceiling on that size is on trial. Sessions grew past what the share
was measured on: on 11 November 2026 a compaction's output, thinking
included, had a median of 21k tokens and its p90 34k, over 1,166 compactions costing
$530 in output alone, and one session's summary grew from 5k to 22k
tokens over four days of folds. A long summary is paid three times:
as output, as the cache write after the compaction, and as a read on
every turn until the next one, about a hundred. So sessions whose id
ends in an odd hex digit are held to 6,000 tokens, the size the share
was measured at (`ceiling.ts`), and the rest are the control. The
ceiling goes to every session only if the capped half fetches back no
more after a compaction, in `session_recall` calls and re-reads, at a
lower cost a turn. The trial is read from the ledger on 16 November
2026: for each half, those two counts over the 30 turns after a
compaction (with a session's first compaction under the ceiling apart,
since it folds the longest summary), output per compaction with its
thinking, and cost a turn. Then the ceiling goes to every session or
comes out.

A sized summary also folds the summary before it differently. pi's
words let each fold compress what it carries again, so a specific kept
through two folds can be lost on the third. The sized fold says the
earlier summary describes the state when it was written, not now, asks
for each specific that still holds to be carried in its own words, and
forbids leaving a superseded blocker, plan, stance or instruction
standing as current. That last part matters: an earlier version that
only asked to carry every specific answered more, but carried
superseded state forward as current and gave more wrong answers beside
excerpts. Measured by replaying three compactions in a row, each
folding the one before, on 23 sessions and 186 questions, beside
excerpts it scored 0.727 against 0.684 for pi's fold words with the
same sizing (+0.043, 95% CI +0.012 to +0.074), with 10 answers wrong
against 17.5; on the held-out sessions alone, 0.765 against 0.735,
with 3.5 wrong against 8. Folded summaries come out about a tenth
longer.

The kept request survives a `/reload` in the process, and a restart of
pi on disk (`kept-request.ts`): a shutdown that is not a reload writes
it, gzipped and readable only by its owner, under
`$XDG_STATE_HOME/pi/agentic-harness.pi/compaction-workflow/requests/`,
and the next start of the same session takes it back once. A file older
than an hour, which no cache could still answer for, is swept when a
session starts. `PI_COMPACTION_KEEP_REQUEST=off` keeps nothing on disk.

It leaves the summary room. A model that accepts a request whose output
allowance runs past its window stops writing when it reaches the window,
so a summary of a conversation near the window would come back cut off.
When the model says how large its window is, the output allowance is
capped at what the window leaves beside the conversation, less 4k for
the closing instruction, and the provider declines when that is under
twice what a summary usually takes (16k at least, never more than the
summary cap).

It declines or fails, with the reason, when it cannot do this
cleanly: no request has been sent yet this session, the model is not on
the Anthropic messages API or changed since, there are no credentials,
the cache may have expired, the last request overflowed the window, too
little of the window is left to write the summary, the conversation
moved on in a way the kept request cannot be extended to, or the reply
called a tool, hit the token cap, came back empty or failed.

Measured on pi 0.87.1:

- **Live, about 100k tokens:** 102,506 of 102,514 prompt tokens read
  from cache, 17 seconds against pi's 23. Compacting mid-run, with
  tool results still unsent, read 90,217 from cache and sent the 7,232
  new tokens at full price. At this size it costs a few cents more
  than pi, which reads a clipped copy of a small context.
- **At real sizes:** the 88 compactions pi ran from 2026-09-17 had a
  median context of 315k tokens, of which pi sent 146k after clipping,
  and wrote a median 12k tokens of output. Priced at Opus 5.5 list, a
  full cache read of each context plus pi's own output comes to $31
  against pi's $115 over all 88, about $0.35 against $1.31 a
  compaction. The replay below wrote a median 7.7k tokens of output
  rather than pi's 13k, so the real difference should be larger. That
  7.7k counts thinking: the summary text itself is about 3.6k.
- **Quality:** ten of those compactions, sampled at random, were
  replayed through this summariser and judged against the summary pi
  wrote at the time, blind and in random order. The judge read the
  whole conversation, knew which messages stay verbatim after either
  summary, and saw what the session did next. Opus 5.5 preferred this
  summary in all ten. Gemini 3.1 Pro, a different model family,
  preferred it in seven. All three it did not came down to one
  thing: the summary also covers what happens in the messages kept
  after it, so it reads as ahead of them. That is deliberate, since it
  describes the state at the end of the conversation while pi's
  describes the state at the cut and can carry next steps the kept
  messages have already done, which both judges flagged as misleading.
  But the order was unsaid, so every summary now opens with a fixed
  line saying it covers the messages that follow it. The replay cost
  $28.

It prices a summary as it writes one: a cache read of the context
plus the output.

## Contributions

Another extension can add to whichever summary is written through
`SUMMARY_CONTRIBUTIONS` on `pi.events`, from `lib/compaction/`: it
pushes a focus instruction or text to append onto the request emitted
before each attempt, and reads `handled` afterwards to learn whether it
needs a summariser of its own for that compaction. A summary written
ahead asks once when it starts, for the focus, and again when the
compaction applies it, for the appendix and `handled`.

The request emitted when a compaction applies names
`firstKeptEntryId`, where its verbatim tail starts. With a summary
written ahead that can be earlier than pi's own cut, and anything a
contributor quotes from after it is in the context already. A
contributor says what it did through `recordContribution(request, id,
record)`, and the host keeps every record on the compaction entry as
`details.contributions`, so one that added nothing can say why.

Two use it here.
[`compaction-selection-provider`](../compaction-selection-provider/README.md)
starts its still-applies check alongside a summary written ahead, then
appends the paragraphs whose exact words matter, and records what it
found. [`session-recall-workflow`](../session-recall-workflow/README.md)
appends a note saying the dropped conversation can still be searched.
On a replayed exam of 133 questions about the dropped conversation,
the summary with 3k tokens of excerpts scored 0.718 against 0.549 for
the summary alone; recall was called on 27 of the questions and scored
0.26 higher on those.

## Outcomes

Every compaction's outcome is said on `pi.events` as
`COMPACTION_OUTCOME` (`compaction:outcome:v1`), as well as written to
the session:

- `compacted`, once pi has applied a compaction, with its
  `details`; `details.summariser` is absent when pi's own summariser
  wrote it;
- `fallback`, when no provider wrote it, with the reason and the
  attempts;
- `ahead-unused`, when a summary written ahead could not be used;
- `failed`, when the compaction itself failed.

A host that runs headless shows no notice, and one that rebuilds
sessions from a log of its own may drop the custom entries the
workflow writes, so the event is how such a host tells the harness
compacting apart from pi's summariser compacting, and why.

## Status

`/compaction-status` shows how compaction stands now, before the next
compaction rather than after it. It asks on `pi.events` as
`COMPACTION_STATUS` (`compaction:status:v1`), and each extension that
takes part adds a section of its own, so a section missing means that
extension is not loaded. The workflow's section says:

- whether the trigger is on, and any floor;
- the provider chain in the order it would be asked, and any
  configured id nothing registered;
- the cache retention the prices assume;
- whether a summary is being written ahead;
- the last outcome said on the bus since this code loaded;
- how many compactions the branch carries, and who wrote the last one
  and which contributions it recorded.

The selection adds its classifier, budget and tags, and how many
compactions quoted excerpts; recall adds whether its tool is active,
how many summaries mention it and how often it was called. Another
extension answers with `answerCompactionStatus` from
`lib/compaction/status.ts`.

## Running Under Another Host

The workflow is written to survive a host that runs pi as a library
and keeps sessions its own way:

- The verbatim tail never starts on a custom entry. pi's cut can name
  one, since it steps back over metadata to keep it with the message
  it precedes; a host that drops custom entries cannot resolve that
  boundary and the compaction fails. Starting at the next entry keeps
  exactly the same conversation, since a custom entry sends nothing.
- Outcomes are events as well as entries, above.
- The kept request survives a restart, so a host that starts a fresh
  process for each turn still summarises from cache.
- The selection can keep its tags in the process
  (`PI_COMPACTION_SELECTION_STORE=memory`), and knows a paragraph by
  its words, so tags survive a rebuild that changes every id.

## Settings

- `PI_COMPACTION_POLICY=off` turns it off.
- `PI_COMPACTION_FLOOR_TOKENS` sets a size it never compacts at or
  below; there is none by default.
- `PI_COMPACTION_CEILING_TOKENS` sets a size past which it compacts
  whatever rent has been paid; unset or zero, the switch file named in
  The Decision is read at each turn instead.
- `PI_COMPACTION_PROVIDERS` names the chain, as comma-separated
  provider ids asked in that order; an id nothing registered is
  recorded in `attempts`. Unset, every registered provider is asked,
  lowest precedence first.
- `PI_COMPACTION_SUMMARY=pi` is shorthand for a chain of `pi` alone,
  which also means nothing is written ahead.
- `PI_CACHE_RETENTION=long` is what compacting while idle runs under.
- `PI_COMPACTION_KEEP_REQUEST=off` keeps no request on disk across a
  restart.
- `PI_COMPACTION_SUMMARY_CEILING=off` holds no summary to a ceiling,
  and a number of tokens holds every session's to that one, never under
  the 2,000 floor; unset, the trial runs.
- `PI_COMPACTION_KEEP_HEAD=off` leaves pi's own head after a
  compaction.
- `compaction.warmWhileIdle`, in the package config at
  `~/.config/pi/agentic-harness.pi/config.json`, switches warming while
  idle off when `false`; it is on by default, and read before every
  warm, so switching it off stops a warming already under way:

  ```json
  { "sections": { "compaction": { "warmWhileIdle": false } } }
  ```

## Files

- `index.ts`: registration, the decision at each turn's end (heard
  off pi's boundary, at the next turn's start) and the idle
  compaction.
- `idle.ts`: the timer that waits out an idle session.
- `warm.ts`: warming an idle session's cache, and what stops it.
- `still.ts`: the still moment a landed compaction offers, held
  until it comes back or its wait is over.
- `notice.ts`: what the user is told when a compaction fires or fails.
- `status.ts`: the workflow's status section and `/compaction-status`.
- `host.ts`: the provider chain, writing ahead, and the one answer to
  a compaction.
- `conversation.ts`: the `conversation` provider, the summary written
  from the cached conversation.
- `ceiling.ts`: which sessions hold their summary to a ceiling, while
  it is on trial.
- `context-ceiling.ts`: the context ceiling, from the environment or
  its switch file.
- `kept-request.ts`: the last request, kept on disk across a restart.
- `trim.ts`: leaving ended turns' thinking out of the switched
  sessions' requests, with what the cut is in
  `lib/compaction/trim-thinking.ts`.
- `last-end.ts`: the marker kept where the session's last answered
  request ended, with where it goes in `lib/compaction/last-end.ts`.
- `head.ts`: the session's first head, put back ahead of each request,
  with what changed in `lib/internal/session/first-head.ts`.
- `pi-summary.ts`: the `pi` provider, pi's own summariser.

The decision is pure and tested in `lib/compaction/trigger.ts`, the
prices it reads from the session in `lib/compaction/history.ts`, where
a summary written ahead keeps from in `lib/compaction/prepared.ts`, the
outcome event in `lib/compaction/outcome.ts`, the
provider contract in `lib/compaction/provider.ts` and the chain's order
in `lib/compaction/chain.ts`, the
back-off in `lib/compaction/failure.ts`, and the summary's instruction,
splice and reading in `lib/compaction/summary.ts`; cache prices under
the retention in force come from `lib/internal/cache/cache-prices.ts`, and
warming's rules (when, what may be replayed, the safety stop) from
`lib/internal/cache/cache-warming.ts`.
