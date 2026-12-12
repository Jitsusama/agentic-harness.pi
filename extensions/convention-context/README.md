# Convention Context Extension

Injects a compact, resident reminder of the authoring
conventions into the system prompt at the start of every turn.
The reminder names the rules the guardians and gates enforce so
the AI gets a PR, issue, commit, review comment or Slack message
right the first time, and the gates have less to block.

## Why It Exists

A skill loads its body into context only when read, and
compaction later evicts it. The conventions then drift out of
the model's working memory mid-session, which is exactly when it
reoffends. This block rides the resident prompt coordinator, so
it is resident and compaction-immune: it is reapplied every turn
and survives the eviction the gates exist to backstop.

The gates still enforce regardless of context. This block is the
always-on baseline that reduces how often they have to fire, not
the enforcement itself.

## What It Does

On every turn, when the working directory is inside a git work
tree, it appends a short block to the system prompt that names:

- the prose rules (Canadian spelling, no emdashes, no curly
  quotes or Unicode ellipsis, no decoration in prose);
- the closed PR and issue section sets, built from the same
  constants the section gate enforces so they cannot drift;
- the commit shape and the Slack formatting rules.

The block is scoped to a git work tree because that is where PR,
commit, issue and Slack authoring happens. An unrelated working
directory does not pay the token cost.

## Design

- `rules.ts` builds the block. The PR and issue section lines
  come from `PR_SECTIONS` / `ISSUE_SECTIONS`, so the reminder,
  the gate and the skills all trace to one source.
- `scope.ts` decides whether a directory is inside a git work
  tree via `git rev-parse --is-inside-work-tree`, failing closed
  so the block is omitted rather than injected on a guess.
- `index.ts` registers the two as a prompt contributor at the
  top of the resident block, via `lib/prompt`. The
  prompt-coordinator extension owns the single
  `before_agent_start` hook that appends the frozen block.
- `reply-note.ts` opens each run of a switched session with
  the reply note, whose words and switch format are in
  `lib/prose/reply-note.ts`.

## The Reply Note

Off unless a switch names the session. The authoring rules above
are about text that goes to other people. This is about the
replies a session writes to its own person, which fail mostly by
where they start: from the session's last step and its own
labels, not from what the person asked and already knows.

When a run starts in a switched session, a standing note on
writing to that person is said as a message, kept out of sight
in the terminal and kept in the session's log as `reply-note`.
On 10 December, over 40 replies a person had rejected, replayed
from logs no wording was tuned on, the note after every message
that opened a turn headed off 33 in 100 of his complaints by two
of three auditors from different model families, the same
guidance in the system prompt 20, and nothing 10; on 20 replies
he had acted on, it took away nothing he then used.

It is a message, said once and never taken back, because the
place that measured as well was unsafe. A note that rode at the
end of every request, and was gone from the next, cost the model
its thinking at every step of a turn: thinking is bound to
everything sent before it, so a block written after the note was
dropped once the note had moved. Said as a message, the note
stays where it was sent, and the cached prefix and the thinking
after it stay whole.

What it costs is its own length, about 440 tokens, for each run
until a compaction folds them into the summary. A run is every
start from idle, a wake by a peer or a finished job as much as
words a person typed, so a session woken often pays often; words
sent into a run already under way start no run and get no note.
`session_recall` passes the note over, since the same words at
every run would crowd a search.

It opens by saying it is no signal to stop: a note without that,
read mid-turn at the end of a request, ended the turn early at 6
of 40 points where the model had gone on to call a tool.

It says which choices are the session's and which its person's.
A choice of method, wording, order or look that the evidence and
the person's own words can settle is the session's. One that
changes an outcome they care about or cannot be undone, or that
they or the session's instructions say to ask about, is asked
before acting: the session's choice first, then one question.
Its first words asked for what the session needed, put as a
question, and replies took that as a call to ask: over 20
replies the person had simply acted on, the replayed reply
opened on a question 14 times with the note and once with
nothing.

The words of 12 December were measured by one auditor, beside
the same guidance in the system prompt. Together they opened on
a question 5 times in those 20 and headed off 25 in 100 of the
complaints, where the guidance alone headed off 23 and nothing
7: beside that guidance, the note was not shown to add anything.
Over 24 replies that had put to the person a choice that was
his, the replayed reply still put it to him at 20 with both and
at 21 with nothing. The figures at the head of this section are
for the first words. Not measured: the new words without the
guidance beside them, a second auditor, and a live session.

The ask sits in the first paragraph, with detail below it, so a
reply seldom ends on its question. Where a harness lists a reply
as needing its person by its last line, that line still has to
be written; the note does not say so.

A session that was given the first words keeps every note
already said until its next compaction, and reads the new words
beside them until then.

The switch is
`~/.local/state/pi/agentic-harness.pi/convention-context/reply-note`.
Each line is a session's id, or `all`, then the name the note
calls its reader by. A session's own line is taken before `all`,
and a `-` for its name leaves that session out:

```text
all Ada
01a25e2d-038d-773b-bd9e-836658332b4a -
```

`all` is every terminal session and every hosted conversation,
the ones another session started among them; a subagent and a
print run are never given the note, since they write to no
person.

The switch is read when each run starts, so one session can try
the note before the rest, and a change needs no restart. Taking
a line out stops new notes; the ones already said stay until the
next compaction. A session named by its id keeps its line when
its log rolls over onto a fresh id, and loses it at `/new` or a
fork, which start another session.

A name is three words at most, of letters, hyphens and
apostrophes, since it becomes words the model reads as the
harness's own. A line about the session whose name doesn't read
that way is passed over and said once in that session as a
warning. With no line that reads, or a switch that won't open,
no session is given the note; a `reply-note` message at the start
of a run in the session's log is how to see that one was.
