---
name: subagent-fleet-guide
description: >
  Read one thing several ways at once with the `subagent` tool,
  on one model with a persona each. Use when asked for several
  angles or perspectives on the same problem. Never in a cell's
  place: a piece of work with an outcome of its own goes to a
  cell.
---

# Subagent Fleet Guide

Drive the `subagent` tool. The person wants several
independent passes over the same problem; the tool gives
each its own pi process, context window, model and tool
palette, then returns each subagent's final text for you
to synthesise.

This skill covers: when to fan out, how to shape personas
through system prompts, how to keep cost and cancellation
sane, and two worked examples that show the pattern
end-to-end.

## When to fan out

Three patterns earn the cost of N subprocesses:

- **Persona sweep**: same artifact, several roles. A
  security reviewer, a performance reviewer and a
  readability reviewer looking at the same module surface
  different concerns; the synthesis is richer than any
  single role would produce.
- **Multi-angle investigation**: same problem, several
  framings. "Walk the data flow", "trace the lifecycle"
  and "audit the configuration" applied to the same bug
  yield independent evidence; convergence is signal.
- **Fleet brainstorming**: same prompt, several personas.
  When you want divergence (naming candidates, design
  alternatives, edge case enumeration), give each job a
  persona with its own priors (a minimalist, a sceptic, a
  newcomer) rather than asking one prompt N times.

A fleet runs on one model, its spread coming from personas,
never from other models: the person judged a mix of models
worth nothing. A job or a run's `defaults` naming a model
other than the one the fleet would use unnamed is refused,
unless the person asked for that model by name.

Anti-patterns, so don't reach for the fleet when:

- The work is to be spread. Pieces that differ, each with an
  outcome of its own, go to cells: `mesh_sprout`, or
  `quest spawn` for a quest's subquest. A cell has a quest,
  shows the person where it stands and can be steered; a
  subagent has none of that. Joel, 11 December, of a session
  that ran eight subagents after three refused cell starts:
  "why are you using subagents? use fucking cells!". Where
  a cell's start is refused, read the refusal for the call
  that works there, or ask on the mesh; a fleet is never the
  fallback.
- The work is sequential. Subagent B needs subagent A's
  output. Run them one at a time.
- The prompt is vague. Five subagents staring at the same
  fuzzy ask produce five fuzzy answers. Sharpen the
  prompt first.
- The work is trivial. A 30-second question doesn't
  benefit from parallelism; the supervisor startup cost
  alone is more than the saving.
- You'd be paying for redundancy. Three personas asking
  "what does this function do" all read the same lines
  and tell you the same thing.

## Persona = system prompt

`systemPrompt` is how each subagent learns its role. A
strong persona has three pieces:

```
You are a {role}. Your job is to {one-sentence mission}.
{One paragraph of taste: what you flag, what you ignore,
how you express findings.}
Return {output shape: bullet list, markdown report,
JSON conforming to schema X, ...}.
```

Common personas to keep on hand:

- **Security reviewer**: "Surface auth, authz, input
  handling, secrets and crypto issues. Cite file:line.
  Ignore style. Use Conventional Comments labels."
- **Performance reviewer**: "Look for hot-path
  allocations, N+1 calls, blocking I/O, sync code in async
  paths. Quantify when you can. Skip readability."
- **Readability reviewer**: "Read like a new
  contributor: naming, structure, where the surprises
  are. Don't critique correctness."
- **Contrarian**: "Assume every claim in the prompt is
  wrong until proven. Counter-arguments first, agreement
  last."
- **Specialist X**: a domain-specific role (database
  expert, accessibility reviewer, and so on). Persona prose
  carries the domain priors.

Three rules for persona prose:

1. **Isolate the role.** Default `isolated: true` so the
   person's ambient AGENTS.md and personal skills don't
   leak in and water down the persona. Flip to `false`
   only when the persona explicitly wants the
   inheritance. See the safety note below before doing
   so.
2. **Shape the output.** Tell each persona how to format.
   If you're going to synthesise three reports, pick a
   shape (bullets, markdown headings, JSON) and demand it
   in every persona prompt. Inconsistent shapes make
   synthesis painful.
3. **Constrain the palette.** A security reviewer rarely
   needs `bash`; a readability reviewer rarely needs
   `grep`. A tighter `tools` array means a cheaper, more
   focused run.

## Isolation and safety

`isolated: true` (the tool's default) spawns each
subagent with `--no-skills --no-context-files
--no-extensions`. The flag is convenient for clean-slate
investigation, but it strips the person's installed pi
extensions, including guardians and interceptors that
gate commits, PRs and shell commands.

Decide on isolation by what tools the subagent can call:

- **Read-only palettes** (`read`, `grep`, `glob`, `ls`):
  `isolated: true` is safe. The subagent can't mutate
  anything, so missing guardians don't matter.
- **Write or shell palettes** (`bash`, `write`, `edit`):
  set `isolated: false` so the parent's guardians load.
  Otherwise the child can run `git commit`, `rm -rf` or
  push code without the review gates the parent session
  relies on. The persona prompt should still demand a
  specific scope of work so the broader palette doesn't
  invite drift.

When in doubt, flip to `isolated: false` and tighten the
tool palette instead. Inheritance plus a narrow palette
costs almost nothing compared to losing every guardian
for speed.

In a fenced session, either way, a subagent never loads the
working folder's own `.pi`, and `extraExtensions` and
`verify.extensionPath` take only absolute paths in the current
version of a package pi has installed: a subagent's pi runs
outside the fence, so code a fenced command wrote can't ride
in. To try an extension you wrote,
run `pi -p --extension <path>` as a command, inside the
fence.

## Always-load defaults

Some extensions need to be present in *every* subagent
regardless of isolation: credentials helpers, telemetry
hooks, organization-wide setup. Threading these into each
job's `extraExtensions` array by hand defeats the point.
The engine keeps a process-global registry that any pi
extension can populate once at activation; every later
subagent run picks them up automatically.

Outside pi extensions register defaults through a
two-way handshake. Use both directions so timing of
extension activation never matters:

```ts
const EXT = "/abs/path/to/creds.ts";

// Covers "we activated AFTER the host".
pi.events.emit("subagent:register-default-extension:v1", EXT);

// Covers "we activated BEFORE the host".
pi.events.on("subagent:ready:v1", (api) => {
  api.registerDefaultExtension(EXT);
});
```

The registry dedupes by path, so both paths firing the
same entry is safe. The skill equivalent is
`subagent:register-default-skill:v1` with a `SKILL.md`
path payload.

The names say `subagent`, not `subagent-workflow`. A topic
belongs to a domain rather than to whichever extension
hosts it, and the constants are exported from
`agentic-harness.pi/subagent` so nothing has to hardcode
them.

For package-internal callers, import the functions from
`agentic-harness.pi/subagent` directly.

Registered defaults survive `isolated: true`: pi honours
explicit `--extension` and `--skill` flags even after
`--no-extensions` / `--no-skills`. That's the whole
premise of the hook, since a clean-slate subagent that still
has the bits it actually needs.

Symptom to recognise when the hook is missing: a fleet
that all-fails on the first run with no obvious reason.
From v2 onwards each failure surfaces a stderr tail in
the summary (`✕ {id}: pi exited with code 1: ...`); if
you see a credentials or configuration error there,
registering the relevant extension as a default fixes it.

## Sizing a Fleet

One job per angle the others do not cover. Two jobs asking
the same question in different words cost twice and agree
with each other; three or four distinct lenses usually say
everything a fleet of ten would. Before dispatching, name
what each job sees that no other job does, and drop the ones
with no answer.

A fleet past `subagent.maxJobs` (8 unless the config says
otherwise) is refused. Raise the cap in the config when a
bigger fleet is genuinely meant; do not split one fleet into
two calls to get under it.

Leave `model` off every job, and `thinkingLevel` off unless
that job needs something different from the rest. Each is
filled in layers, first match winning:

1. the job itself;
2. the run's `defaults` parameter;
3. `subagent.quests.<quest id>` for the loaded quest;
4. `subagent.projects.<repo key>` for the session's checkout,
   keyed as `review.ask.projects` is (`github:Owner/repo`);
5. `subagent.defaults`;
6. the session's own model, at high thinking.

The answer opens by saying what the jobs ran on and which
layer chose it. Pass that on when it is not what the person
would expect.

## Cost and cancellation etiquette

Fleet runs are expensive: N subprocesses, N context
windows, N model calls. Three habits keep this honest:

- **Estimate before dispatching 5+ jobs.** "Three
  personas on a 400-line file" is fine; "ten personas on
  the whole repo" wants a sanity check first. Eyeball
  the prompt size × N.
- **Mention `Esc` to bail.** When you tell the person the
  fleet is running, remind them they can press `Esc` in
  the focused panel to cancel the whole fleet (or `r` to
  cancel the selected subagent). Long-running runs feel
  trapped without that cue.
- **Read `totalUsage`.** After the fleet settles, surface
  the aggregate spend ("4,200 tokens, $0.012") so the
  person has a feedback loop on cost. The tool's text
  summary includes this when usage is present.
- **Give an implementation job `thinkingLevel:
  "medium"`.** A job with a checkable outcome (tests to
  make pass, a benchmark to reproduce) needs no more.
  Replayed on 22 real commits, Opus 5.5 at medium got
  every task right, as it did at high, for 7 percent less
  and 8 percent fewer turns. Investigation and review
  keep the default of high: nothing has measured them at
  medium.

## Running a Fleet in the Background

Pass `background: true` when your next step does not need
the fleet's answer. The call returns at once with an
id, the board stays above the editor, and the person can
type while it runs. When the fleet ends, its summary
arrives as a message of its own, opening with a line
saying no person typed it.

- **Do not poll.** Nothing needs checking; the result
  comes to you. Carry on with other work, or end your
  turn if there is none.
- **Read the summary when it lands** the way you would a
  foreground one: it names the run directory and each
  subagent's result file.
- **Tell the person how to stop it.** `/jobs` lists what
  is running and stops one; Escape on the board still
  cancels the fleet. To stop it yourself, use the `jobs`
  tool's `stop` with that id.
- **Nothing survives the session.** A reload, a new
  session or a quit stops the fleet. The transcripts it
  wrote stay on disk.

The tool refuses `background` when the job-workflow
extension is not loaded, since nothing would say the
result; run the fleet in the foreground then.

## Finding the results on disk

Each fleet run is durable. The tool's text summary ends
with the run directory and a per-subagent path to each
result:

```
full output: <stateDir>/subagent-workflow/runs/<runId>
  security  → .../runs/<runId>/reviewers/security/result.json
  perf      → .../runs/<runId>/reviewers/perf/result.json
```

The `details` payload carries the same paths structurally
(`runDir`, and `resultPath` per subagent), so you can
read a subagent's full output back with the plain `read`
tool without re-running anything. Reach for this when a
subagent's final assistant text was long and the summary
truncated it, or when the person asks to see one persona's
full reasoning after the fact. The result JSON holds the
complete final text, exit status and usage.

## Long-running personas

The supervisor enforces two ceilings on every subagent
run: a 20-minute hard wall-clock cap (`timeoutMs`) and a
5-minute idle ceiling (`idleTimeoutMs`) between supervisor
progress events. The idle ceiling is the one that bites
first in practice. A subagent that issues a single
long-running bash command, such as a benchmark that paces work
internally, a `gcloud` deploy that ssh-then-scps in
in silence or a `git push` against a large mirror, stays
invisible to the supervisor for the whole duration and
gets a SIGTERM at the 5-minute mark. The symptom looks
like `✕ {id}: pi exited with code 143` with a half-
finished workflow on disk.

Every job accepts optional per-call overrides:

- **`timeoutMs`**: hard wall-clock cap in milliseconds.
  Bump this when the work legitimately runs longer than
  20 minutes (soak tests, recovery journeys, deep
  multi-step deploys).
- **`idleTimeoutMs`**: gap between supervisor protocol
  events before the child is declared stuck, in
  milliseconds. Bump this when the subagent will sit on
  one bash command that produces no intermediate output.

Overrides are per-job. Short-lived siblings in the same
fleet keep the tight defaults, so a stuck reviewer in
that slot still fails fast.

Size the override against the longest single bash
command the persona will issue, then add headroom.
Rough guidance:

| Workload                                       | `idleTimeoutMs` | `timeoutMs` |
|------------------------------------------------|-----------------|-------------|
| Read-only investigation (default)              | unset           | unset       |
| Benchmark / deploy run with paced internal work | 15 min          | 45 min      |
| Soak or recovery journey, multi-iteration      | 30 min          | 90 min      |

**Always bump both columns together.** The two ceilings
compose: whichever fires first kills the child. If you
set `idleTimeoutMs` above the supervisor's 20-minute
wall-clock default and leave `timeoutMs` unset, the
wall clock fires first and the patient idle ceiling
never gets a chance to apply. The library rejects the
pair outright when `idleTimeoutMs > timeoutMs`; the
table above keeps wall-clock comfortably above idle so
that invariant holds.

If you can't predict the bash duration, ask the persona
to narrate progress (`echo` between steps, `tee` per-
iteration output) so the supervisor sees activity. The
idle clock resets on every supervisor event.

Example: a benchmark persona that paces 100 pushes over
several minutes:

```ts
subagent({
  jobs: [
    {
      id: "baseline-bench",
      cwd: "/tmp/run",
      systemPrompt: "You are a perf engineer establishing a baseline ...",
      userPrompt: "Run lsperf against production, capture results.",
      tools: ["read", "write", "bash"],
      isolated: false,
      idleTimeoutMs: 15 * 60 * 1000,  // 15 min between supervisor events
      timeoutMs: 45 * 60 * 1000,       // 45 min wall-clock cap
    },
  ],
});
```

## Worked Example 1: Three-Persona Project Audit

The person asks: "Take a look at `src/auth/` from a few
different angles."

```ts
subagent({
  jobs: [
    {
      id: "security",
      thinkingLevel: "high",
      tools: ["read", "grep", "glob"],
      cwd: "/path/to/repo",
      systemPrompt:
        "You are a security reviewer. Audit src/auth/ for " +
        "auth, authz, input handling, secrets and crypto " +
        "issues. Cite file:line. Ignore style. Return a " +
        "markdown report with sections: Critical, Notable, " +
        "Nits.",
      userPrompt:
        "Audit src/auth/ for security issues. Use the report " +
        "shape in the system prompt.",
    },
    {
      id: "performance",
      tools: ["read", "grep"],
      cwd: "/path/to/repo",
      systemPrompt:
        "You are a performance reviewer. Walk src/auth/ for " +
        "hot-path allocations, N+1 calls, blocking I/O. " +
        "Quantify when you can. Return the same markdown " +
        "shape as the security reviewer.",
      userPrompt:
        "Walk src/auth/ for performance issues. Use the " +
        "report shape in the system prompt.",
    },
    {
      id: "readability",
      tools: ["read"],
      cwd: "/path/to/repo",
      systemPrompt:
        "You are a new contributor reading src/auth/ for the " +
        "first time. What's confusing? What's well-named? " +
        "Return the same markdown shape.",
      userPrompt:
        "Read src/auth/ as a new contributor. Use the report " +
        "shape in the system prompt.",
    },
  ],
});
```

After the fleet settles, synthesise: collect the
Critical bullets from each report, dedupe, surface the
shared concerns first, then per-persona signals. Hand
the person a synthesis paragraph plus the three full
reports.

## Worked Example 2: Multi-Angle Bug Investigation

The person reports: "Sessions are randomly logging out users in
production. We don't see a pattern."

```ts
subagent({
  jobs: [
    {
      id: "data-flow",
      thinkingLevel: "high",
      tools: ["read", "grep", "glob"],
      cwd: "/path/to/repo",
      isolated: true,
      systemPrompt:
        "You investigate bugs by tracing data flow. Pick " +
        "one user session and trace its lifecycle through " +
        "the auth code. Where can state be lost? Cite " +
        "file:line. Report findings as a numbered list.",
      userPrompt:
        "Trace a user session through src/auth/. Where can " +
        "we lose state mid-session?",
    },
    {
      id: "lifecycle",
      thinkingLevel: "high",
      tools: ["read", "grep"],
      cwd: "/path/to/repo",
      isolated: true,
      systemPrompt:
        "You investigate bugs by mapping object " +
        "lifecycles. Find every place a session can be " +
        "constructed, mutated or destroyed. Report as a " +
        "numbered list.",
      userPrompt:
        "Map the session lifecycle in src/auth/. Where can " +
        "a session be destroyed unexpectedly?",
    },
    {
      id: "config",
      tools: ["read", "grep", "glob"],
      cwd: "/path/to/repo",
      isolated: true,
      systemPrompt:
        "You investigate bugs by auditing configuration. " +
        "Find every env var, config flag and timeout that " +
        "affects session lifetime. Report as a numbered " +
        "list with default values.",
      userPrompt:
        "Audit configuration that affects session lifetime.",
    },
  ],
});
```

Note `isolated: true` on every job, since the bug
investigation is sensitive to context priors. Ambient
AGENTS.md skills that mention session handling would bias
all three subagents toward the same hypothesis. Cleaner
priors give cleaner triangulation.

After the fleet settles, look for **convergence**: which
file:line citations appear in two or more reports?
Convergence is your strongest signal. Hand the person the
convergent findings plus the three full investigations.

## Quick reference

| When you want ...                         | Reach for ...             |
|-------------------------------------------|---------------------------|
| Several roles on the same artifact        | Persona sweep (this skill) |
| Several framings of the same problem      | Multi-angle (this skill)   |
| Several persona takes on the same prompt  | Fleet brainstorm (this skill) |
| Sequential investigation                  | The agent's main loop      |
| Code review with structured findings      | `review_ask` tool          |
| One subagent with a tight contract        | `subagent` with a single job |
