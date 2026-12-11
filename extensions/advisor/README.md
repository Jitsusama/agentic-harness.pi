# Advisor Extension

A second model that watches the main agent at work and raises
evidence-backed findings: scope drift, an ungrounded claim, a
violated rule, a correctness risk. It is the enforcement half of
the governance loop that correction capture feeds.

## What It Does

After each substantive turn, the advisor reviews the new
transcript delta against the captured governance rules,
investigates suspicions with a read-only tool palette, and
delivers findings by severity:

- An aside is a quiet tail note.
- A concern or blocker interrupts through the steer channel, so
  it can stop a wrong direction rather than only annotate it.
  Both are `advisor-note` messages, never user messages: a steer
  with no run under way waits for the next one rather than
  starting a turn in your name.

Every finding is framed as advice to weigh, not a command to
obey, and carries the evidence that grounds it: a file and line,
the text it read, the rule it breaks.

## How It Works

The advisor runs on a cheap side model (GLM via the proxy) using
the shared investigation loop (`lib/completion`, itself a thin
wrapper over `agentic-harness.core`'s `completion`), which lets
the model call read-only tools (`read`, `grep`, `glob`, from
`agentic-harness.core`'s `advisor` tool palette) before it
answers. It keeps one long-lived context per session, so its
prefix caches turn to turn rather than re-paying a cold spawn
each turn. The charter, finding parsing, back-off and
substantive-turn detection are `agentic-harness.core`'s `advisor`
too; this extension is the session-wide orchestration (each turn's end,
`ctx.modelRegistry`, delivering a finding as a steer or a note)
that needs a live pi session to run.

It is bounded and quiet by design:

- **Off by default, turned on in conversation.** Ask for it and
  the agent calls the `advisor` tool (enable, disable or status);
  the choice persists across sessions. While off, the turn-end
  handler returns at once, so nothing is paid.
- **Substantive turns only.** A turn that only read or answered a
  question is skipped; a turn that edited, wrote, committed or
  acted is reviewed.
- **Back-off.** After one interrupt fires, later concerns soften
  to asides for a couple of turns, so it does not nag.
- **Self-healing cursor.** It resets its review cursor and cached
  context when the transcript is compacted or rewritten, so it
  never reviews stale context, and filters its own injected notes
  so it never recurses on itself.
- **Main agent only.** Subagents load an isolated config without
  it.

## Choosing Its Model

The advisor asks the side model the package's config names, the
same one correction capture asks:

```json
{ "sections": { "completion": { "model": "PROVIDER/MODEL-ID" } } }
```

split at the first slash, since a model id may hold slashes of its
own. Left out, it guesses: the first GLM-shaped model the registry
lists, then the session's own model. Whatever the provider lists
first wins that guess, a retired model or a dearer tier among them,
so a machine that cares which model it pays for names one.

A model whose provider answers that it is not there is passed over
for a day on the machine, in every session, rather than asked
before each review (`lib/completion/gone.ts`).

Each review's token use and cost are recorded to the
observability run table under the `advisor` kind, so its
per-session cost is visible alongside subagent and council runs.

## Category

Workflow: it orchestrates a session-wide review loop with its own
persistent state, model and delivery channels.
