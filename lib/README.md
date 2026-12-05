# Library

Reusable TypeScript code for Pi extensions, in three layers by who
may import it, plus [`core/`](core/), the code of
[agentic-harness.core][core] folded in as it was. A module here that
only re-exports core says so in its `index.ts`, and stays so that
what consumers import keeps working.

## Public Modules

What another Pi package may import, and nothing else: each is a path
under `exports` in [`package.json`](../package.json), and its
`index.ts` barrel is the whole of its surface. Import from the
barrel, never from a file behind it.

- **[`budget/`](budget/)**: the contract a budget provider
  registers over the bus to say what a quest's budget means: the
  variables a session drawing on it runs with, and a label; and
  the `budget` entry a session writes into its log, saying which
  budget its requests drew on; and the bus ask (`capped.ts`) a
  session makes for a budget when the person's own key is refused
  for its cap.
- **[`clock/`](clock/)**: what a duration bounding a child process
  may be. The rules belong to the runner, but a roster read from a
  config file needs them first, so one definition serves both. It
  also bounds work once it runs, and makes the signal every clock in
  the package fires, which node 22 never holds on to.
- **[`command/`](command/)**: a lossless, range-indexed model of a
  command line, a flag-spec layer and splice-by-range editing.
- **[`compaction/`](compaction/)**: when compacting pays, the
  contract a summary provider registers over the bus, and how a
  summary is asked for, sized and spliced in.
- **[`core/`](core/)**: the modules folded in from
  agentic-harness.core that another package builds on, each under
  `core/<module>`: `exec`, `quest` (with `quest/config`),
  `result`, `review`, `session`, `tree` and `work`. They replace importing
  `@jitsusama/agentic-harness.core`, so a provider runs the same
  code on each bus as the harness it registers with.
- **[`glossary/`](glossary/)**: whether a name says core.nix's
  glossary's words or a name it replaces, the matcher every
  repository holds its names to.
- **[`google/`](google/)**: Google Workspace clients, renderers and
  types, with `google/auth` for the interactive sign-in.
- **[`guardian/`](guardian/)**: the guardian contract,
  registration, the guard policy and reports.
- **[`jobs/`](jobs/)**: the seam between work that runs on after
  its tool returns and the host that says its result, and
  `jobs/hand-off.ts`, which moves a tool call still running after
  a minute to a job, or soon after the person types a line, as
  `jobs/steer.ts` says on the bus, `jobs/report.ts`, how a message
  reporting jobs' results reads, `jobs/take-up.ts`, which
  hands work a move carried to the extension that answers for its
  kind, and `jobs/waits.ts`, the jobs a session waits on as its
  host says them for its presence.
- **[`mcp/`](mcp/)**: a server-agnostic MCP client mapping a
  server's tools onto pi's, with seams for server-specific
  behaviour.
- **[`people/`](people/)**: handle types, the person-resolver chain
  and identity types.
- **[`prompt/`](prompt/)**: the resident system prompt, frozen once
  per session, and standing context said as messages when it
  changes.
- **[`quest/`](quest/)**: the quest data model: ids, frontmatter,
  scaffolding and URL hints.
- **[`refs/`](refs/)**: a registry of reference types (an issue, a
  pull request, a Slack thread) found in text and turned into URLs.
- **[`shell/`](shell/)**: shell command parsing: flags, heredocs,
  splitting and quoting.
- **[`slack/`](slack/)**: the Slack client, renderers and
  resolvers, with `slack/auth` for the interactive sign-in.
- **[`subagent/`](subagent/)**: running pi as a child process:
  jobs, fleets, supervised runs, stream parsing and verify packs.
- **[`terminal/`](terminal/)**: opening shells in a window, tab or
  pane of the person's terminal, and typing into them.
- **[`ui/`](ui/)**: TUI primitives: panels, prompts, content
  rendering, navigable lists and text layout.

## Shared Modules

These are shared by several extensions here, but `package.json`
doesn't export them, so another package can't import them. Promoting
one is adding it to `exports`, which makes its barrel a commitment.
Two have no barrel yet, and are imported file by file.

- **[`classifier/`](classifier/)**: finding a classifier model in
  the session's registry; every caller works without one. No
  barrel.
- **[`completion/`](completion/)**: one completion against a model,
  off the agent's own loop.
- **[`gate/`](gate/)**: what a prose or Slack gate does with the
  violations it found, remembered by signature for the session.
- **[`ledger/`](ledger/)**: reading pi's session logs into billable
  turns, for the cost and observability workflows.
- **[`memory/`](memory/)**: quest-scoped durable facts.
- **[`mesh/`](mesh/)**: the mesh between sessions on a machine:
  addresses, groups, messages and leases. No barrel.
- **[`orchestration/`](orchestration/)**: what an orchestrator may
  put to its sessions, read before it goes. No barrel.
- **[`prose/`](prose/)**: finding prose-standard violations,
  wrapping, the prose gate's decision, and the judged check for
  a cause told as fact.
- **[`roles/`](roles/)**: which of a provider's models are premium,
  primary, light or archaic.
- **[`thinking/`](thinking/)**: the thinking levels pi accepts,
  written down once for the review and subagent sides.
- **[`verification/`](verification/)**: which check the
  verification loop runs and what to do with its errors.

## Internal Modules

[`internal/`](internal/) holds code for this package's extensions
alone, with no barrels; its [README](internal/README.md) says what
each part is for. Nothing outside the package may import it, and it
changes without notice.

## Core

[`core/`](core/) is agentic-harness.core's code, brought in whole
so that one package holds the harness; its
[README](core/README.md) says how it is laid out and what comes
next. Extensions import it by relative path, like any module here.

[core]: https://github.com/Jitsusama/agentic-harness.core
