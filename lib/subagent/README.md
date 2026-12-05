# Subagent

A small engine for running pi as a child process.

Each subagent is its own pi run (`pi --mode json --no-session
-p ...`) with its own context window, working directory and
tool palette. The library composes the args, watches the
JSON stream and surfaces tokens, costs, warnings and verify
outcomes back to the parent. It is the substrate underneath
the review substrate's ask rounds and the `subagent`
fleet tool.

## Hosted Conversations

Fleets record the calling conversation beside the host's process identity.
Closing A abandons A's open fleets while B keeps waiting. A supervised
run also records that parent owner: it stops its child only when the
host's list proves the conversation closed. A parked conversation stays
held, and an unreadable list leaves the child running. Detached review
rounds still have no parent watchdog.

A host must pin pi.subagent.startupPiInstall on globalThis before loading
extensions, with node, entry and optional packageDir naming real pi.
Without that pin, hosted subagents refuse rather than launch the host
script. Plain pi still captures its own startup install.

## Public surface

Two ways to call the engine:

```ts
import { runSubagent } from "agentic-harness.pi/subagent";

const result = await runSubagent({
  spec: { id: "fast", model: "claude-haiku-4-7" },
  job: { userPrompt: "Summarise this PR", cwd: "/tmp/wt" },
  runPi,
});
```

```ts
import { runFleet } from "agentic-harness.pi/subagent";

const { results } = await runFleet({
  assignments: specs.map((spec) => ({ spec, job })),
  runPi,
});
```

`SubagentJob` captures the work; `SubagentSpec` captures
the role. `runPi` is the runtime (`createSpawnRunPi` for
fire-and-forget, `createSupervisorRunPi` for durable runs
with crash recovery). The older `runReviewer` shape, one
flat options bag, remains exported because the review
substrate's ask rounds still call it.

## Always-load defaults

The engine keeps a process-global registry of extensions
and skills that should be present in every subagent run:

```ts
import {
  registerSubagentDefaultExtension,
  registerSubagentDefaultSkill,
} from "agentic-harness.pi/subagent";

registerSubagentDefaultExtension("/abs/path/to/creds.ts");
registerSubagentDefaultSkill("/abs/path/to/SKILL.md");
```

`runReviewer` (and therefore `runSubagent` / `runFleet`)
prepends the registered paths onto the per-call
`extraExtensions` / `extraSkills` arrays before composing
argv. Duplicates are coalesced. The defaults survive an
`isolated: true` job because pi honours `--extension` /
`--skill` injections even after `--no-extensions` /
`--no-skills`.

The registry is process-global because pi loads every
extension into one Node process. Pi extensions can also
listen for the `subagent-workflow:ready:v1` event and
register via the `SubagentWorkflowApi` object the event
carries. See the `subagent-workflow` extension.

## Verify packs

When a job carries a `verify: VerifyPack`, the engine
injects the pack's extension (`--extension`) and skill
(`--skill`) into the subagent and enforces that
`verify_output` was called and returned `ok: true` before
accepting the run. Schemas live in the pack; the engine
treats them opaquely.

`verifyProtocolInstruction()` returns the canonical prose
explaining the call/retry/end protocol when a caller wants
to drop it into a prompt without authoring its own
companion skill.

## Files

- `subagent.ts`: top-level entry, being `runSubagent`,
  `runFleet`, `runReviewer` (legacy) and `startReviewer`.
  It runs the pieces below in order and re-exports what
  callers name, so they import from here alone.
- `run-contract.ts`: the shapes a run is asked and
  answers in: the spec, the runner, its result and a
  reviewer's options and result.
- `launch.ts`: how a reviewer's pi is started: its argv,
  the extensions and skills it loads, its tools and the
  brief file it reads.
- `follow-up.ts`: the resume after a transient drop and
  the wrap-up for a reviewer we stopped, each run on the
  first run's session and folded into its result.
- `reviewer-result.ts`: what a run answered, read off its
  pi process: the text, usage, verify enforcement and the
  warnings a caller acts on.
- `stream.ts`: JSON-stream parser. Collects the final
  assistant turn, watches `verify_output` tool calls,
  enforces line and warning caps.
- `artifacts.ts`: durable on-disk state for supervised
  runs (events, progress, lease, result), and the
  retention sweep over them.
- `fleet.ts`: the durable record of a dispatched fleet,
  one file each. A fleet's answers live in the tool result
  handed back and in the transcripts on disk, so a session
  that dies mid-fleet leaves the transcripts as the only
  copy. This is what says so, and what the sweep reads to
  know which runs it may not take. It also records who was
  waiting, so a later session can tell a fleet running
  right now from one nobody came back for: both are open
  records, and only the second is worth mentioning or safe
  to offer to release.
- `fleet-reach.ts`: which run folders are a session's own,
  as the ledger holds them: the one part of pi's state a
  strict session reads, so it reads the reports its fleet's
  answer names; and the claim a fleet makes on its run id
  before it starts, so no two sessions hold one. What it
  reads of the ledger is kept once a process, whichever
  extension's copy of the module asks.
- `handing.ts`: who a run's subagents answer to, in its
  `parent.json`: a fleet being handed on through a move,
  for as long as the move and a margin, or the
  conversation that took it up. Every supervisor and the
  sweep read it before deciding a parent has gone.
- `run-record.ts`: what a fleet or a review round is
  doing, said for the launcher under the session that
  started it: one file per run in the mesh's `runs/`
  folder, rebuilt from each member's request, lease and
  result while the run goes on. The file's shape is in
  mesh-workflow's README.
- `errno.ts`: what a filesystem error was, and how a run
  id is spelled as a path segment. Both are one definition
  because a caller reading "broken" as "missing" answers
  "nothing to keep", and two spellings of an id mean the
  ledger and the transcripts can disagree about which run
  a record is for.
- `brief-breakpoint.ts`: where a round's reviewers stop
  sharing a request. Marks the end of the brief pi read
  from `@file` for caching, so the first reviewer's write
  is one the rest can read. Loaded into each reviewer by
  `packs/shared-brief`, so it imports nothing.
- `first-response.ts`: when a supervised run's first
  response has begun, read from its event log. A round
  starts its first reviewer alone and the rest once this
  says so, since a cache entry is readable only from then.
- `first-in-window.ts`: whether this session is the first
  on the machine to take a walk in the current window. A
  restart or an install starts every session at once, and
  a walk about the machine rather than the session needs
  doing by one of them, not all.
- `recovery.ts`: replay on-disk artifacts back into
  `RecoverySummary`/`RecoveredReviewerProgress` records for
  the parent to surface in-flight work, and stop a child
  whose supervisor died. A run whose lease has not been
  written is starting rather than gone: the lease is
  written before anything is spawned, so that window is
  the beginning of every run, and reading it as gone
  cancels a job another session dispatched moments ago.
- `child-env.ts`: variables a process pins for every
  subagent it starts, read afresh at each start. A host
  pins its gateway key here, since its own environment
  holds none for a child to inherit.
- `runpi/`: the two runners that start pi as a child, and
  the supervisor process with the readers it shares with
  the parent:
- `runpi/spawn.ts`: fire-and-forget runner. Cheapest path.
- `runpi/supervisor.ts`: durable runner. Each call writes
  a request file, spawns `supervisor.mjs` detached and
  streams events back via the artifacts store. It holds
  the runner that waits and the grace it gives the
  supervisor; three files beside it hold the rest:
  - `runpi/supervisor-request.ts`: what a supervisor is
    told and run with, its environment and its places.
  - `runpi/supervisor-result.ts`: what a supervisor said,
    read from its result file, its stream or, when it
    never answered, its post-mortem.
  - `runpi/supervisor-detached.ts`: the runner that starts
    a supervisor and walks away.
  - `runpi/room-launch.ts`: the words that run a reviewer
    on a cloud room through `mycelium run` and the room's
    reviewer entry, or why it stays here.
  - `runpi/room-place.ts`: the cloud machine the node
    places a reviewer on, asked as it starts, or why the
    node placed it nowhere.
  - `runpi/room-env.ts`: the only variables a room's
    command, or the node's place, is given.
- `runpi/supervisor.mjs`: the supervisor process itself:
  it spawns pi, watches its clocks, cancel files and
  parent, stops it, and writes its lease, progress and
  result. Six parts beside it hold the rest, none with
  module state (the transcript holds one run's state in
  the object the supervisor makes for it):
  - `runpi/supervisor-transcript.mjs`: what the reviewer
    said, spent and verified, read off pi's event stream.
  - `runpi/supervisor-reads.mjs`: what it wrote beside
    the stream: its journal, verify_output's envelope and
    its session file.
  - `runpi/supervisor-stops.mjs`: what a stop is told as,
    its state, exit code and warning.
  - `runpi/supervisor-files.mjs`: logs rotated past their
    cap, and records replaced whole.
  - `runpi/supervisor-text.mjs`: text cut to the bytes or
    the glance it is kept at.
  - `runpi/supervisor-wrap-up.mjs`: the wrap-up a reviewer
    nobody waits for is owed when a clock stops it, handed
    to a supervisor of its own before the result is
    written.

  With the four `.mjs` it shares with the parent, they
  stay `.mjs` because node spawns this directly, and node
  refuses to strip types under `node_modules`, which is
  where a consumer install puts them. Measured: converting
  them raises
  `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING` on the
  first import, and nothing here would catch it, because a
  package installed by path is outside `node_modules`.
