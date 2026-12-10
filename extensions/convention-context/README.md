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
that opened a turn headed off 30 in 100 of his complaints, the
same guidance in the system prompt 17, and nothing 7; on 20
replies he had acted on, it took away nothing he then used.

It is a message, said once and never taken back, because the
place that measured as well was unsafe. A note that rode at the
end of every request, and was gone from the next, cost the model
its thinking at every step of a turn: thinking is bound to
everything sent before it, so a block written after the note was
dropped once the note had moved. Said as a message, the note
stays where it was sent, and the cached prefix and the thinking
after it stay whole. What it costs is its own length, about 330
tokens for each run, until a compaction folds it into the
summary.

Its first sentence says it is no signal to stop: a note without
it, read mid-turn at the end of a request, ended the turn early
at 6 of 40 points where the model had gone on to call a tool.

The switch is
`~/.local/state/pi/agentic-harness.pi/convention-context/reply-note`.
Each line is a session's id, or `all`, then the name the note
calls its reader by; a session's own line is taken before `all`:

```text
all Ada
```

It is read when each run starts, so one session can try the note
before the rest and stop with no restart. A line whose name is
anything but a short name is passed over, since the name becomes
words the model reads as the harness's own; with no line that
reads, no session is given the note, and a session's log shows
whether it was. A subagent and a print run are never given it:
they write to no person.
