# Subagent Workflow

One tool, one progress panel, one supervisor. Run N pi
subagents concurrently for persona sweeps, multi-angle
investigation, or fleet brainstorming.

The agent calls a single `subagent` tool with an array of
job definitions; the extension fans them out, surfaces
live progress on a board above the editor, and returns
each subagent's final assistant text plus aggregate token
and cost figures.

## Tool: `subagent`

```ts
subagent({
  jobs: [
    {
      id: "security",
      thinkingLevel: "high",
      cwd: "/path/to/repo",
      systemPrompt: "You are a security reviewer ...",
      userPrompt: "Audit src/auth for missing checks.",
    },
    {
      id: "performance",
      cwd: "/path/to/repo",
      systemPrompt: "You are a performance reviewer ...",
      userPrompt: "Walk src/auth for hot-path allocations.",
    },
    // ...
  ],
})
```

Every `SubagentJob` field flows through: `systemPrompt`
becomes pi's `--system-prompt`, `skills` and
`extraExtensions` become `--skill` / `--extension`,
`isolated` toggles the three `--no-*` flags as a unit, and
`verify` injects a verify pack so the subagent must call
`verify_output` before ending.

A subagent's pi runs outside the fence its parent's commands
run in, so in a fenced session the tool keeps a fenced
command's code out of it (`fence-keep.ts`). Every extension a
job names, `verify`'s included, must be an absolute path in the
current version of a package pi has installed, which the fence
holds read-only; the child is handed the path as followed,
links and all, so a link swapped since can't move it. Every
child starts with `--no-approve`, isolated or not, so a
folder's own `.pi` is never loaded as code, and is told its
sandbox by name; an isolated one loads the fence's own bash and
file guards from the install, and none starts when they aren't
there. Each child also loads this package's own files, its
packs and supervisor among them, and every extension a package
registered as every subagent's default, outside the fence. So
while the children are fenced, none starts while the session
runs the harness from a tree, since a fenced child could write
the tree the next one loads, or while a default lies where a
fenced command may write. An unisolated one also needs the
person's settings to load the harness, its fenced bash among
it, from the install, and every other extension they name, pi's
agent folder's included, from the install, the agent folder or
the Nix store (`installed-only.ts`). Reload onto the install
first. To try an extension the model wrote, run pi on it as a
fenced command instead. The children are fenced where the
session is, and, once subagents join the first stage, where it
isn't, with `--no-approve` and only extensions from the
install. Otherwise they load what they are told, as before.

The tool returns:

```ts
{
  runId: string,
  runDir?: string,
  results: Array<{
    id: string,
    finalAssistantText: string,
    resultPath?: string,
    warnings: string[],
    state: "complete" | "cancelled" | "failed",
    error?: string,
    usage?: SubagentUsage,
  }>,
  totalUsage?: SubagentUsage,
  warnings: string[],
}
```

The host agent reads `results[*].finalAssistantText` to
synthesize, compare, or hand the outputs back to the
user. `totalUsage` lets it confirm spend.

Each run is durable on disk. `runDir` is the run's root
and each result's `resultPath` points at that subagent's
`result.json`; the text summary prints both. Read a
subagent's full output back with the plain `read` tool
when the summary truncated a long `finalAssistantText`,
without re-running the fleet. Both fields are present
only when the run directory resolved (it always does in
normal operation); older callers that ignore them keep
working. A strict session reads them too: its run folders
are the one part of pi's state it reaches, read-only, on
Linux and on a Mac. So a fleet claims its run id before it
starts, by making its ledger record where none is: a
`runId` that names another session's run, or a run folder
no session's ledger holds, starts nothing, since running
under it would write that session's record over, and of
two sessions naming one at once only one starts. Where the
record can't be written the fleet runs all the same, and
its answer says that a strict parent can't read its
reports.

## Defaults

- **`isolated` defaults to `true`** at this extension's
  tool boundary, even though the library default is
  `false`. The fleet use case is "give me a clean slate"
  far more often than not, whereas a review round's
  participants inherit the user's ambient setup and own
  that decision themselves. The skill teaches when to
  flip the default back.
- **No worktree provisioning.** Callers pass `cwd`
  directly. Use the project root for ad-hoc work, or set
  up a git worktree yourself when you need detachment.
- **No `runId` required.** The extension generates one
  when omitted so durable supervisor artifacts always
  have somewhere to land.
- **Per-job timeout overrides.** The supervisor enforces
  a 20-minute wall-clock cap and a 5-minute idle ceiling
  by default. Jobs that issue long-running bash commands
  with no intermediate output (benchmarks, deploys,
  pushes against large mirrors) override either or both
  via the optional `timeoutMs` and `idleTimeoutMs` fields,
  both in milliseconds. Overrides are per-job; short-
  lived siblings keep the tight defaults. The skill
  covers when to reach for them.

## What a Job Runs On, and How Many

A job that named no model used to run on pi's
`defaultModel`, which is often not the session's model,
and nothing said so. Each of `model`, `thinkingLevel`,
`tools`, `timeoutMs` and `idleTimeoutMs` is now filled in
layers, first match winning:

1. the job itself;
2. the run's `defaults` parameter;
3. the loaded quest's entry under `subagent.quests`;
4. the session checkout's entry under `subagent.projects`,
   keyed the way `review.ask.projects` is;
5. `subagent.defaults`;
6. the session's own model, at `high` thinking.

A fleet runs on one model, getting its spread from
personas: on 1 November Joel judged fleets mixing GPT and
Gemini with Claude worth nothing. So a model named on a job
or in the run's `defaults` must be the one the job would run
on without it, from the layers below those two; another is
refused before anything starts, unless the person named
that model in what they typed to the session. What the
config names is the person's choice and always runs
(`lib/internal/session/asked-models.ts`).

A fleet past `subagent.maxJobs` (8 unless set) is refused
before anything starts, saying how to raise it. A section
that is present but wrong is refused too, naming the field,
rather than half-read. Every answer opens with one line
saying what the jobs ran on and which layer chose it.

```json
{
  "sections": {
    "subagent": {
      "maxJobs": 8,
      "defaults": { "thinkingLevel": "high" },
      "projects": {
        "github:Shopify/world": { "model": "anthropic/claude-opus-5-5" }
      },
      "quests": {
        "QEST-20261013-P276PH": { "thinkingLevel": "medium" }
      }
    }
  }
}
```

The file is `~/.config/pi/agentic-harness.pi/config.json`,
the one `review.ask` lives in. `sizing.ts` holds the layers
and the checks; `place.ts` works out the quest, project and
session model; `fleet-settings.ts` runs the two over a call.

## Default extensions and skills

Other pi extensions can register paths that should be
loaded into *every* subagent in the session, regardless
of per-job `isolated` settings or `extraExtensions`
values. Use this for credentials helpers, telemetry
hooks, or org-wide setup that every subagent needs.

Two events make this work, mirroring the bidirectional
`review:ready:v1` handshake used elsewhere in the
package. Listening to *both* is the load-order-safe
pattern: it covers extensions that activate before this
one AND extensions that activate after.

```ts
import type { SubagentWorkflowApi } from "./index.js";

const EXTENSION_PATH = "/abs/path/to/creds.ts";

// (1) If we activated AFTER subagent-workflow, the ready
// event already fired. Emit the register event directly
// subagent-workflow's listener is still subscribed.
pi.events.emit(
  "subagent-workflow:register-default-extension:v1",
  EXTENSION_PATH,
);

// (2) If we activated BEFORE subagent-workflow, the
// emit above hit nothing. Listen for ready and call the
// API method then.
pi.events.on(
  "subagent-workflow:ready:v1",
  (api: SubagentWorkflowApi) => {
    api.registerDefaultExtension(EXTENSION_PATH);
  },
);
```

The registry dedupes by path so doing both is safe;
the path lands once regardless of which event delivers
it. Same shape exists for skills:
`subagent-workflow:register-default-skill:v1` carries an
absolute `SKILL.md` path.

Direct imports from `agentic-harness.pi/subagent`
(`registerSubagentDefaultExtension`,
`registerSubagentDefaultSkill`) are also supported for
package-internal callers and tests.

Registered paths reach the subagent via pi's
`--extension` / `--skill` flags, which are honoured even
under `isolated: true` (i.e. alongside `--no-extensions`).
That's the point of the hook: a clean-slate subagent
that still has the bits it absolutely needs.

## Progress Board

When pi has a TUI, the tool docks a board above the editor
while the fleet runs. The editor keeps focus, so a steer or
the next question can be typed meanwhile:

```
── Subagent Fleet · 1/3 done ────────── Ctrl+Alt+N to manage ──
  → running security · claude-haiku · last: reading auth.go
  ◦ pending performance · claude-haiku · queued
  ✓ complete readability · claude-haiku · 12,403 tokens
```

Escape in the editor is pi's: it stops the turn, and the
turn's signal stops the fleet. `Ctrl+Alt+N` (registered by
`panel-lifecycle-workflow`) moves the keys to the board,
which then shows a cursor and a keys row: up and down
select, `r` cancels the selected subagent, Escape cancels
the fleet and gives the editor back while the turn goes
on, and the same chord moves on without cancelling
anything: to the next widget docked, if there is one, else
back to the editor. With a gate or another fleet up, the
board's footer counts the presses it is away ("Ctrl+Alt+N
twice to manage"). Ctrl+C and Ctrl+D always reach pi.

The board shrinks to fit the rows pi can give it without
redrawing the transcript, keeping the title and the
selected row. It leaves as the tool returns, in the frame
the result card arrives: the card opens with the same rows
and adds where the full output lives, so it is never
shorter than the board it replaces.

Nothing goes on the footer: the board is up for exactly as
long as a summary there would be, and its title already
counts what is done. Each run's board has its own dock key,
so two fleets do not overwrite each other. Headless
sessions skip the board and just return results.

## Files

- `index.ts`: registration. Registers the tool, wires
  the supervisor, the cancellation registry and the
  progress reporter, and starts the session-start
  upkeep. It says each fleet in its run record, the
  mesh's `runs/` file the launcher reads, from before it
  runs until its call returns.
- `declaration.ts`: what the model reads of the tool,
  its description, guidelines and parameter schema.
- `upkeep.ts`: the session-start housekeeping. Holds
  `sweepFleetRuns`, which is its own function rather
  than a handler body because it is four policies in a
  row, the orphaned-subagent stop, and the word a
  returning conversation gets about its cut-off fleets.
- `bookkeeping.ts`: writing a fleet down without letting
  a failed write cost it, and reading which conversation
  and owner it belongs to.

- `sizing.ts`, `place.ts`, `fleet-settings.ts`: what
  each job runs on and the fleet's cap (see
  [What a Job Runs On](#what-a-job-runs-on-and-how-many)).
- `run.ts`: orchestrator. Takes assignments, dispatches
  via the library's `runSubagent`, threads progress and
  cancellation, aggregates usage.
- `progress.ts`: observer interface plus the stream-
  activity summarizer.
- `progress-render.ts`: production status line, docked
  board and result card.
- `carry.ts`, `carried-member.ts`: a background fleet
  carried through its session's move (see
  [Through a Move](#through-a-move)), and one subagent
  of it read back from what its supervisor left on disk.
- `cancellation.ts`: fleet-shaped cancellation
  registry. A review-shaped sibling once lived beside it;
  the review substrate now derives each participant's
  signal from the one pi hands a tool's execute.

## Through a Move

A move into a host (`/host`, or a wave) ends the pi, and
until 12 November it waited out a background fleet, or
would have stopped every subagent of it. Now the fleet's
job carries it (job-workflow's
[Through a Move](../job-workflow/#through-a-move)):

- **Let go:** once handed, the fleet no longer follows
  its job's signal, so the pi's end stops nothing. The
  run's `parent.json` says it is being handed on, and
  each supervisor keeps its subagent while the move note
  is out, at most 60 minutes, the take-up's own deadline,
  then 120 s past it, the time a host is given to open a
  session (`lib/subagent/handing.ts`).
- **Taken up:** the conversation that takes the session
  up, the host's or plain pi's after a failed move,
  writes itself into `parent.json` as the owner and into
  the ledger record. It reads each subagent's result as
  it lands and says the summary under the same job id
  and run id. `parent.json` goes once that is said.
- **Nothing lost quietly:** a subagent its supervisor
  stopped for want of a taker is said as cut off in the
  move, and one whose supervisor went with no result as
  lost, each with its last activity and transcript. A
  fleet nobody took up is cut off as its owner gone by
  the sweep, which tells the conversation when it
  returns.
- **Spend once:** each subagent's run is recorded by the
  process that sees it end, in the conversation, whose
  session id a move keeps. The moving pi stops recording
  once it hands the fleet on, and the carry names the
  subagents it recorded, so the taker records only the
  rest.

A fleet a session with no id dispatched can't be taken
up, so it still holds a move. Releasing a hosted
conversation with a fleet running, back to plain pi, is
not carried yet.

## What Is Kept, and What Reclaims It

A fleet's answers exist in two places: the tool result
handed back to the session that asked, and the
transcripts on disk. A session that dies mid-fleet never
produces the first, so the second is the only copy of
work that has been paid for.

So a fleet is written down before it is dispatched, in a
ledger under `fleets/` beside the run directories, and
released when it is handed back. An open fleet is
protected absolutely: no window takes it, because
somebody is still waiting on it.

A fleet can also end without its answers being handed
over, and the record says so once, as cut off. That
happens two ways:

- **Cancelled:** pi tears the call away, or somebody
  presses a key on the board. The board's cancellation
  leaves the signal untouched and hands back a result
  with cancelled entries in it, so both are checked.
- **Owner gone:** a session start proves that the
  process which dispatched an open fleet has gone. A
  record carries that process's pid, start time and boot
  for this, so a fleet another session is running right
  now is never mistaken for one, and a reading the
  machine will not settle changes nothing.

A cut-off fleet's transcripts are kept for the long
window, counted from when it was cut off, and then go
the way of any finished fleet. Nobody is asked to delete
anything, and nothing is said at session start. The one
conversation that cares is the one that dispatched the
fleet: a record carries its pi session id, and when that
conversation is restored it is told, as a hidden message
to the model, which fleet was cut off and where its
transcripts are. It is told once; the record notes it.

The ledger has a window of its own, over settled records
older than the longest window their transcripts get, or
it becomes the unbounded thing it was built to bound. It
reclaims abandoned staging files on the same pass, and
only ones an hour old, since the gap between a write and
its rename is microseconds and a fresh one is somebody's.

A sweep takes a bounded amount, 20,000 entries or 256 MiB
of what it removes, the oldest first, and the next is an
hour on by a stamp beside the runs, `.runs-swept.json`:
the day a window shortens, weeks of fleets are past it at
once. Only a session's start runs one, a sweep that
stopped at its bound says nothing, and one that failed or
was cut short is also taken up an hour on. A settled
record is forgotten only by a sweep that ran to its end,
so it stays while a sweep has left transcripts standing.

The look at the fleets is the first session start's on
the machine in each five minutes, like the orphan look
below; what it removes and forgets it does at most once
an hour, as above. It read
every ledger record and every run's streams, 2,048 and
405 of them on 4 November, to find what the start before
it had just found. A start in a restored conversation
still reads the ledger, to cut off and be told of its
own fleets, since nobody else can tell it.

A ledger file that will not read stops the sweep, on this
machine, until somebody deals with it. An empty protect
set is not the cautious reading of a torn ledger: it is
the one that deletes everything the ledger was keeping.

Orphans are the other half, and they are narrower than
they look. A fleet job is always one somebody is waiting
for, so its request carries the waiting session's pid and
the supervisor stops its child within half a second of
that pid going. A session dying mid-fleet therefore
leaves nothing running, which is asserted against the
real supervisor script rather than assumed. What it does
leave is transcripts, and that is what the ledger is for.

The one orphan a fleet can have is a child whose
supervisor was itself killed. That child was spawned into
its own process group, so it outlives the supervisor,
holding a model against a wall clock nothing is watching,
and its pid was known only to the process that died. The
first session start on the machine in each five minutes
asks the same recovery the review side uses to stop
those, and says which ones it stopped. The rest skip it:
the look walks every run kept, and a restart or an
install starts every session at once, each of which
found what the first had just found.

The look waits until the session is ready, once pi has
asked for resources after every extension's start, and
runs after the fleet sweep, since the two walk one tree.
It gives the thread back every 20 ms as it walks. On a
wake on 15 November it walked 436 runs and 737
reviewers in 1.3 s of the thread, inside the first
6.5 s, while sessions were still starting beside it.

One gap is known and open. A record for a fleet that
never wrote a transcript is protected like any other and
is never mentioned, since the count reports what the
sweep held and there is nothing on disk to hold. Those
are small and rare, but they are the one population no
window reaches.

The library at `lib/subagent/` is the substrate. The
`subagent-fleet-guide` skill is the methodology. Read it
when you're deciding whether to reach for this tool.
