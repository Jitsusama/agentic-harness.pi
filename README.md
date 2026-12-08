# agentic-harness.pi

Turn [pi](https://github.com/badlogic/pi-mono) into a
disciplined pair programmer. This package gives the agent the
habits of a good teammate: it plans before it builds, works
test-first, keeps git and GitHub history clean, reviews pull
requests like a careful reviewer, and reaches for Slack, Gmail,
the web and your language server when the task calls for it.

Nothing here is magic and nothing is all-or-nothing. Every
piece works on its own, so you can adopt one habit today and
another next week.

## Install

```bash
pi install git:github.com/Jitsusama/agentic-harness.pi
```

Or take it for a spin without installing:

```bash
pi -e git:github.com/Jitsusama/agentic-harness.pi
```

## How It Works

The package has two layers that complement each other.

**[Skills](skills/)** teach the agent *how* to work: planning
methodology, TDD discipline, commit and PR conventions, a
writing voice, and how to drive each tool. They are guidance
the agent follows when a task matches, and it can decline them.

**[Extensions](extensions/)** enforce *guardrails* and add
*capabilities*: they gate a commit for your review, check the
code after an edit, vet a PR comment before it posts, and
hand the agent tools it would not otherwise have, like a real
language server or a browser.

Skills teach; extensions enforce and enable. Some are paired,
the skill explaining a method and the extension holding the
line on it, but each stands alone. Use skills without
extensions for guidance only, extensions without skills for
enforcement only, or both for the full workflow.

## What's Inside

A quick tour of the surface. Each extension and skill has its
own README with the details.

**Plan the work.** The `quest-workflow` extension gives the
agent a hierarchical workspace of quests, subquests and
sidequests, each with living plan, research and report
documents that survive across sessions. The `planning-guide`
skill teaches the collaborative think-draft-build method behind
it, and `ask-workflow` lets the agent ask you a structured
question when it is genuinely blocked. Tell the agent you are
leaving and `away-workflow` keeps the run going until it is done
or truly blocked, holding anything that needed you for your
return rather than waiting on it. A long command no longer holds
the session either: `shell-workflow` moves anything still running
after a minute to the background and says how it ended.

**Build test-first.** The `code-tdd-guide` skill teaches the
red-green-refactor method, with no tool standing over it. When
an edit lands,
`verification-workflow` runs the right check and closes the
trust gap, and `code-style-standard` keeps the code readable.

**Keep history clean.** A family of guardians watches the
moments worth reviewing: `commit-guardian`, `pr-guardian`,
`issue-guardian` and `history-guardian`, and
`production-cloud-guardian` asks before a command changes a
production cloud project. Interceptors quietly
enforce convention as the agent types:
`attribution-interceptor`, `git-cli-interceptor`,
`github-cli-interceptor` and `shell-habit-interceptor`, which
drops a pipe into tail from a build, sends a long sleep to the
background and says where a stash leaves the work. By default a guard blocks only where
a mistake reaches somebody else, cannot be undone, or has one
right form to retry with. Elsewhere it redirects: the agent
hears what is wrong and how to fix it, and can make the same
call again to go ahead, which the transcript shows you.
`/guards` in `guard-policy-workflow` switches any of them to
block, redirect or off. The matching skills (`commit-format`,
`git-commit-convention`, the `github-*` conventions and more)
teach the rules the gates hold.

**Review a change, wherever it lives.** The
`review-integration` extension hosts a pluggable review
substrate, so the same tools read a GitHub pull request, a
Meteorite change, or a range of commits nobody has proposed at
all. Providers register over the event bus, which means a
provider for a private review system can live in a different
package entirely. `review-guide` teaches the tools.

**Ask other models about a change.** `review_ask` runs a
conversation-first, multi-persona review through the same
substrate: a council of reviewers fans out, a judge
consolidates, an optional critique round pushes back, an audit
weighs the threads already on the change, and a stack round
reads every change at once. Nothing posts until you decide, and
a finding you agree with on your own change becomes queued work
rather than a remark. `review-guide` teaches it,
`code-review-standard` the evaluation criteria and
`comment-format` the comment shape.

**Understand the code.** The `lsp-integration` extension gives
the agent real semantic intelligence, definitions, references,
diagnostics and safe renames, from your project's language
server. `code-investigation-guide` teaches how to explore a
codebase before changing it, and `subagent-workflow` fans work
out to N pi subagents for multi-angle investigation.

**Remember and improve.** `memory-integration` gives the agent
durable, quest-scoped memory so it stops re-onboarding.
`correction-capture` turns the steering you do into durable
rules, `convention-context` keeps the authoring rules resident,
and the `advisor` extension puts a second model over the
agent's shoulder to raise evidence-backed notes.

**Reach the outside world.** Integrations add AI-friendly
access to real services: `google-workspace-integration` for
Gmail, Calendar, Drive, Docs, Sheets and Slides;
`slack-integration` for Slack; `web-search-integration` for
searching and reading the web; and `browser-integration` for
driving a real browser.

**Live in the terminal.** Widgets round out the experience:
`content-viewer-widget`, `mermaid-widget`, `panel-zoom-widget`,
`status-line-widget`, `terminal-modes-widget`
says pi's terminal modes again to a terminal that joins a held
session, `link-click-widget` opens the URL, path, pull request or
quest a click lands on, `done-chime-widget` rings with a low
ding and a local voice when a run you typed is done,
`standing-widget` pins what a session landed, does now and
waits on above its input, while
`panel-lifecycle-workflow`
closes every panel when its session ends so none is left
waiting on a key. And `observability-workflow` records
run telemetry for subagent and council fan-outs so you can see
what a run did and what it cost.

Browse [`extensions/`](extensions/) and [`skills/`](skills/)
for the complete list.

## Composability

Every piece works independently. Mix and match:

- **Skills only**: the agent follows guidance voluntarily.
- **Extensions only**: enforcement and capability without any
  skills.
- **Both together**: plan, build, review and commit flow
  seamlessly.

Use [package filtering][filtering] to load only what you want. For
example, to take just the quest workflow:

```json
{
  "packages": [
    {
      "source": "git:github.com/Jitsusama/agentic-harness.pi",
      "extensions": ["extensions/quest-workflow"],
      "skills": ["skills/planning-guide", "skills/quest-convention", "skills/quest-format"]
    }
  ]
}
```

## Library

The [`lib/`](lib/) directory is reusable TypeScript that other
pi packages can import without loading any extension or skill.
Add this repo as a dependency:

```json
{
  "dependencies": {
    "agentic-harness.pi": "github:Jitsusama/agentic-harness.pi"
  }
}
```

Then import from the public modules:

```typescript
import { promptSingle, renderMarkdown } from "agentic-harness.pi/ui";
import { ensureAuthenticated, searchMessages } from "agentic-harness.pi/slack";
import { ensureAuthenticated, listEvents } from "agentic-harness.pi/google";
import { webSearch, readPage } from "agentic-harness.pi/web";
```

The most-used public modules:

- **[`ui`](lib/ui/)** provides TUI primitives: panels,
  prompts, content rendering, navigable lists and text layout.
- **[`slack`](lib/slack/)** wraps the Slack API with
  authentication, renderers and resolvers.
- **[`google`](lib/google/)** wraps the Google Workspace APIs
  with authentication and renderers.
- **[`web`](https://github.com/Jitsusama/agentic-harness.core/tree/main/web)**,
  from agentic-harness.core, does web search and page reading via
  headless Chrome.

More is exported for building your own workflows: `guardian`
(the detect-parse-review contract for command gates), `shell`
(shell command parsing), `quest` and `tree` (the quest and
working-tree models), `subagent` (fan out pi subagents), `mcp`
(an MCP client), and `people`, `refs` and `terminal`. See the
`exports` map in [`package.json`](package.json) for the full
set.

Everything under `lib/internal/` is not part of the public
surface and may change without notice.

## Project-Local Overrides

Each project can layer on its own configuration via `.pi/`:

```markdown
<!-- .pi/AGENTS.md -->
Test command: `cargo test`
Commit scopes for this project: api, cli, core, db
```

```json
// .pi/settings.json
{ "planDir": "docs/plans" }
```

## Licence

[MIT](LICENSE)

[filtering]: https://github.com/badlogic/pi-mono/tree/main/packages/coding-agent#package-filtering
