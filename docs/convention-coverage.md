# Convention Coverage Matrix

A rule-to-gate audit of every skill in this package. For each
mechanically-checkable rule a skill states, this document records
which gate enforces it, which silent translation handles it, or
why it is deliberately not gated.

The matrix exists because the root cause of every gap the
adversarial review found was the same: rules sat in skills with no
systematic check that something in the code enforced them. The
title gate is the most recent example. With this document in
place, the next time a skill adds a rule or a gate is built, the
contributor updates the matrix and the gap stays visible instead
of slipping into the wild for someone to spot in a bad artifact.

## How to Use This Document

- **Adding a rule to a skill?** Add a row to the matrix at the
  same time. Mark it 🟢 if a gate already covers it, 🔴 if it is
  a new gap, or 🚫 with a rationale if it is deliberately not
  gated.
- **Adding a gate?** Flip the row it satisfies from 🔴 to 🟢 and
  point at the file that runs it.
- **Removing a rule?** Remove the row, or move it to a Removed
  section if the rationale is worth remembering.

## Legend

| Symbol | Meaning |
| --- | --- |
| 🟢 | **Enforced.** A gate detects the violation and blocks the first offence with a skill-grounded message. |
| 🔇 | **Silent translation.** A render-identical conversion happens at write time with no gate or block. Reserved for cases with exactly one correct output and zero judgment. |
| 📋 | **Advisory only.** Validated and surfaced as an indicator, in the human review panel or in the tool's own answer, but never blocked. |
| 🚫 | **Deliberately not gated.** Mechanically detectable but excluded on purpose, with the rationale recorded. |
| ⚪ | **Skill-only.** Judgment-based rule, not mechanically detectable. Lives in the skill and the resident reminder. |
| 🔴 | **Gap.** Gateable rule with no gate. Action item. |

A 🟢 gate blocks in its default mode. Every gate is a guard
under the guard policy (see
`extensions/guard-policy-workflow/README.md`), so a person can
switch one to report or off; the matrix records what ships, and
a row whose gate reports by default says so.

## Session Identity Gate

The session seam's README defines the new host contract. The package test
in tests/package/runtime/session-state-is-keyed.test.ts blocks new direct process
identity, cwd, global slots and environment writes in extensions. Existing
sites are listed by file and kind in session-state-waiting.txt, which only
shrinks. This is syntax coverage, not alias or data-flow analysis, and does
not cover library code. Genuine process-wide infrastructure, once its
domain owner reviews it, moves to session-state-exempt.txt with a reason
per line; a line without one, or a count the file outgrows, fails. The
package declares `pi.sessionStateKeyed` only while nothing waits, which
the same test holds, since a host shares a declaring package's modules
across every folder.

## Orchestrator Send Gates

These rules hold what an orchestrator puts to its sessions and to the
person, and no skill states them: they came from misses the person
found.

| Rule | Status | Gate |
| --- | --- | --- |
| A question for the person's hands counts his acts against the fewest | 🟢 | `extensions/mesh-workflow/joels-hands.ts`, on a question to the orchestrator |
| A limit on a verdict in his name (approve, block, request changes, comment-only) cites its source: his words quoted just after his name, a message id, a standing rule on something, a document or skill by name, or an owner's ruling by address | 📋 | `lib/orchestration/unasked-limits.ts`, on an orchestrator's pivot or question and on every spawn note: it goes, and its sender is told the sentence to mend. Refused whole until 8 December, which held back a pivot carrying the person's own rule |
| A question for an act of his (post, review, approve, merge) is not sent once the record it names (a pull request, a Slack link or `#channel`) says it is done | 🟢 | `lib/orchestration/done-acts.ts`, on a question to the orchestrator; a record unread within five seconds lets it through |
| A question for an act of his names the place it would be done | 🚫 | Replayed over the mesh store's 432 questions to an orchestrator, such a rule refused 30, every one sound |
| Any other limit an orchestrator adds cites its source | 🚫 | Replayed over a day of one orchestrator's messages and every spawn note, 287 in all, such a rule refused 52, nearly all sound: hardware and network safety, owners' fences, descriptions |

## Open Gaps

One closed by measurement rather than by a new gate. The tool path's
refusals named the rule and not the offending text, so "use Canadian
English spelling" arrived without the word or its replacement, and the
title rule printed its own working, `sentence-case: fix(review, replay,
whole, resolution`, as though it were a diagnosis. The detectors always
carried `found` and `suggestion`; only the tool's own formatting threw
them away. It now uses the same three block formatters the guardian
uses, so the two paths cannot drift and there is one place to improve
them. The `tally` helper that did the throwing away is gone.

Worth recording as a shape rather than an incident: a rule can be
enforced and still unusable, because a gate that blocks correctly and
explains badly reads as a broken gate. Coverage in this matrix means
the violation is caught; it does not promise the message helps.

The gate-level authoring gaps are closed. A fresh batch is open: the
quest-workflow rework (PLAN-20260704-Y1KP37) is closing the gap
between what `quest-convention` and `quest-format` promise and what
the extension enforces. Those gaps are tracked in Quest Workflow
Rework Gaps below. The glyph-bullet gap recorded here previously is
now
🟢 enforced: core `slack/detect.ts` flags a run of two or more
lines led by a `•`, `‣`, `◦`, `▪` or `·` glyph and blocks with
a message pointing the author at the markdown markers, using the
same conservative run-of-two threshold as the existing
malformed-bullet scan so a lone arithmetic `3 · 4` line never
trips it.

The PR and issue title length entry that previously
lived here is now 🟢 enforced on the upper bound and ⚪ skill-only
on the lower bound, the same precision-over-recall split the
spelling allowlist and Title Case exclusion already use. The
rationale lives in the cli convention skill itself: past 72
characters the title truncates in GitHub views and reads badly in
logs, so the gate blocks it; below 50 a short descriptive title
("Add Dark Mode Toggle" is 20 characters and clear) is fine, so
the lower bound stays a nudge.

The commit-format trio (subject length, body wrap,
conventional-commit subject) is 📋 advisory in the human review
panel, not 🔴. That posture is deliberate: hard-blocking on a
51-character subject would frustrate more than it helps, the
panel already surfaces `✓ conventional` or `⚠ not conventional`
as an indicator, and a PR rolling up a non-conventional commit is
separately covered by the PR title gate. Promoting any of the
three to 🟢 is a future call, not a present miss.

## Quest Workflow Rework Gaps

The `quest-format` and `quest-convention` tables below mark several
rules 🟢 because the strict front-matter parser rejects an unknown
value. That is read-side only: the parser drops a malformed record
to `undefined`, so the write still lands on disk and the record
turns invisible rather than being blocked. The Phase 0 baseline,
a one-off read of the store on 2026-07-04, measured the
resulting drift across 361 quests. These are the mechanically
checkable behaviours the rework will newly enforce, each mapped to
its phase and root cause. They stay 🔴 until the phase lands, then
flip to 🟢 with the enforcing file.

| Rule | Baseline drift | Status | Phase / cause |
| --- | --- | --- | --- |
| Quest enums (status, priority) and rank validated at write time, not silently dropped at read | create cast priority and kind past the type system, minting a quest the strict parser then dropped | 🟢 | Phase 1 and the review follow-up, RC-B (`lib/internal/quest/fields/mutate.ts` refuses a quest write the strict parser cannot read back, and the `create` verb now validates the priority and the parent before it scaffolds; document-stage writes still bypass this, tracked in the discovery row below) |
| Every field mutation journalled and reversible, not only parent and status | `JournalChange.field` typed `parent \| status` | 🟢 | Phase 1 and the review follow-up, RC-K (`MutableField` widened, undo drop-a-skipped-op bug fixed; undo reverses parent, status, priority, rank and kind via a field-dispatched revert, so reparent re-ranking and reclassify are both reversible; document-stage reversal stays out because the journal keys on quest ids, and alias and tree reversal remain pending) |
| Conclude and retire cascade: reset priority, seal documents, handle children, release trees | 98 sealed quests keep a live priority; 129 documents left unsealed under a sealed quest; 3 live children under a sealed parent | 🟢 | Phase 2, RC-A (both the loaded and bulk paths reset priority and seal documents; bulk warns on live children and journals the priority drop; the loaded path now journals the seal too, so `undo` reverses either path, restoring status and prior priority) |
| Rank canonical: no duplicate rank within a sibling set | 336 quests (93 percent) in a colliding rank group, which counted quests rather than sibling sets: the collisions fall into 8 groups, 6 of them holding nothing but sealed quests, and among the 49 live quests there was 1. Renumbered 2026-07-31; zero live collisions remain | 🟢 | Phase 2, RC-A and RC-H (create and priority moves append at the next free rank) |
| Tree prune dispatches by stored provider and guards shared checkouts | prune resolved by repo root; adopted trees deletable by a mistyped target | 🟢 | Phase 3, RC-I (prune uses the tree's providerId first; a non-force prune of an adopted tree drops only its record and keeps the folder, and of an unmarked tree refuses; the inventory flags trees missing on disk) |
| Cwd auto-load resolves only from scaffolded trees and the quest dir, not from adopted trees or git-worktree aliases | one checkout adopted by 8 quests plus 279 colliding aliases made a fresh session load an arbitrary quest | 🟢 | Session-liveness quest (`extensions/quest-workflow/lifecycle.ts` `restoreFromCwd` and `verbs/lifecycle.ts` `questIdFromCwd` filter to `origin: scaffolded`) |
| Tree-adopt guards a main working tree and a path another quest already tracks | adopting a shared main checkout is how the multi-quest bind formed | 🟢 | Session-liveness quest (`verbs/tree-ops.ts` `treeAdopt` refuses without `force`, via `isMainWorkingTree` and a cross-quest path scan) |
| A session active on more than one quest is repairable from its own log's authority | one session read active on up to 14 quests | 🟢 | Session-liveness quest (`session-audit` with `planSessionRepair`: preview by default, `force` applies the stray detaches, conflicted records left untouched) |
| A provably-dead session's stale membership is detachable, but only when a probe observed it gone, never by recency | crashed panes leave a session active for days | 🟢 | Session-liveness quest (`session-audit` with `planDeadSessions`: only identity-backed, probe-confirmed dead sessions are force-detached; recency-dead identity-less records are left) |
| Session liveness is observed at read time (tri-state), never a persisted recency guess | a quiet live pane read dead; a crashed shell read active for days | 🟢 | Session-liveness quest (`lib/internal/quest/sessions/session-liveness.ts` `buildLivenessSnapshot`/`deriveLiveness` over a process and terminal probe; identity captured on attach, never a cached verdict) |
| Kind is changeable, and `paused` and `blocked` are implemented or removed | Both dead statuses present in live data | 🟢 | Phase 2, RC-N (`reclassify` verb changes a quest's kind; `paused` and `blocked` kept as reserved parser-accepted statuses with no setter, documented in `quest-convention`, so legacy data stays visible without a destructive removal) |
| Alias keys canonical, with a collision check on add | 279 colliding alias keys | 🟢 | Phase 3, RC-H (`aliasKey` lowercases the type; `alias-add` refuses a ref already on another quest, matching the create-from-URL guard) |
| Alias types resolve or the miss is surfaced, not silent | `RefType.whyNoUrl` plus `whyRefHasNoUrl`, surfaced by `quest links`, tested in `tests/lib/refs/why-no-url.test.ts`. The cause was two value shapes under one type: `url()` expects `workspace/CHANNEL/pTIMESTAMP` while most values are `CHANNEL/TIMESTAMP` written from API data. No workspace is guessed, since inventing one produces a link that may go nowhere; the miss is named instead, and 639 refs now explain themselves. A value that is already a URL is returned as its own link, recovering 23 more | 🟢 | Phase 3, RC-D and RC-H |
| Discovery fails open and surfaces a malformed record instead of dropping it to invisible | 31 invisible out-of-vocabulary document stages, which appears to have counted the documents at `stage: build`: measured 2026-07-31 there were 3, two `verified` and one `final`. Discovery now reports the reason through its errors channel, and the 3 were migrated with the original word kept in `stageWas` | 🟢 | Phase 3, RC-D (`explainDocumentFrontMatter`) |
| Scope declared as an argument, not inferred from the shape of `id` | conclude and retire multiplex on id shape | 🟢 | Phase 5 and the review follow-up, RC-C (conclude/retire honour a declared `scope`, which wins over id-shape inference; a bare id still infers scope from its shape for backward compatibility) |
| One projection feeds both the human render and the agent result | `renderResult` in the quest-workflow index routes `show`, `who`, `links` and `ancestors` through `collapseText`, which previews the first line with an expand hint over the agent's own text rather than discarding the rest | 🟢 | The row described a collapse that had already been fixed. Reading the code to confirm it turned up an inline plural in `collapseText` itself, which is what extended `counts-are-said-properly` to a second spelling |

## Coverage by Skill

### prose-standard

Voice and style rules for all written output.

| Rule | Section in skill | Status | Enforced by |
| --- | --- | --- | --- |
| No emdashes (`—`) | Spelling and Locale | 🟢 | `lib/prose/detect.ts` `EMDASH_REGEX` |
| No `\u2014` literal escape | Spelling and Locale | 🟢 | `lib/prose/detect.ts` `EMDASH_ESCAPE_REGEX` |
| No en-dash as emdash | Spelling and Locale | 🚫 | An en-dash is legitimate in numeric ranges (`pages 3–5`); a gate would false-positive. Skill-only. |
| Canadian spelling (curated table) | Words the Gate Flags | 🟢 | `lib/prose/detect.ts` `SPELLING_PAIRS`, bound to the skill table by `tests/lib/prose/spelling-binding.test.ts` |
| Excluded spelling pairs (`licence`, `practice`, `cheque`, `aluminum`, `meter`, `program`, `dialog`) | Words the Gate Flags | 🚫 | Meaning- or POS-dependent; flagging would mark a correct Canadian spelling wrong. Recorded in the skill. |
| No curly quotes | Punctuation | 🟢 | `lib/prose/detect.ts` `CURLY_QUOTE_REGEX` |
| No Unicode ellipsis (`…`) | Punctuation | 🟢 | `lib/prose/detect.ts` `ELLIPSIS_REGEX` |
| No emphasis in running prose | Decoration in Prose | 🚫 | Detecting "running prose" requires judgment about whether a span is a heading, list item or a code lead-in. Skill-only plus resident reminder. |
| No backticks in running prose | Decoration in Prose | 🚫 | Same as above. Backticks are legitimate in lists, code lead-ins and validation evidence. |
| Tone (matter-of-fact, no praise, no apology) | Tone | ⚪ | Judgment. |
| "I", not "we", in text written in the person's name | Writing in My Name | 🚫 | Whether a "we" means the person and the agent or a real group ("we agreed on Tuesday") is judgment; a gate would refuse correct sentences. Skill-only. |
| Messages to others: short, links as repository and number, never naming the person's harness | Writing in My Name | 🚫 | Length, and what counts as naming the harness, are judgment; a link's form could be checked but a bare URL is sometimes right. Skill-only. |
| Status updates: done, happening, left, in plain words | Telling Me How Things Stand | ⚪ | Judgment. |
| A cause told as fact cites the finding that tested it, or is worded as a hypothesis | Causes Told as Fact | ⚪ | Said up front in the resident Authoring Conventions block (`extensions/convention-context/rules.ts`). Until 6 December a classifier refused mesh messages and followed replies with a note; in the week before, it refused 2,372 sends in 237 sessions and wrote 66 notes, each a reading said plainly as the writer's, and saved none, so both checks were removed. |
| Sentence structure (active voice, plain words) | Grammar and Sentence Structure | ⚪ | Judgment. |
| List hygiene (no orphan items, parallel grammar) | Lists | ⚪ | Judgment for prose; mechanical for Slack only (see `slack-guide`). |
| Headings | Headings | ⚪ | Owned by `markdown-standard`. |
| Commit message prose | Commit Messages | 🟢 | Same prose gate, run by `commit-guardian` over the commit body via core `internal/guardian/prose-gate.ts`. |

### github-pr-format

PR description structure and narrative.

| Rule | Section in skill | Status | Enforced by |
| --- | --- | --- | --- |
| Descriptive Title Case title (not conventional commit) | Title | 🟢 | core `title/detect.ts` flags the conventional-commit form; the gate runs in `pr-guardian` |
| Title Case enforcement | Title (via `github-cli-convention`) | 🟢 | core `title/detect.ts` flags sentence case when lowercase major words number at least two and outnumber the capitalized ones; gated in `pr-guardian`, including title-only edits with no body. `review_offer` rewrites such a title with `toTitleCase` rather than refusing it, and its gate shows the result. A title made mostly of lowercase proper nouns can still false-positive, bounded by the gate relenting on the identical resubmission; over-capitalized minor words stay judgment, skill-only. |
| Closed four-section body set (💡 TL;DR / 🧩 Problem / 🔧 Solution / 🔬 Validation) | Body Structure | 🟢 | core `sections/detect.ts` against `PR_SECTIONS`, bound to the skill by `tests/core/sections/sanctioned.test.ts`. On the tool path the sections are `review_offer` fields and the tool writes the headings, so no guard mode can let a wrong skeleton through |
| TL;DR of at most 40 words and two sentences, with no code, links or bullets | Body Structure | 🟢 | core `sections/shape.ts` against `PR_SHAPE`, in the `pr-guardian` section gate and in `proposalComplaint`, which `review_offer` applies whatever the guard policy. `proposalComplaint` lets a count of words, sentences, code spans or a sentence's words through up to a quarter over its ceiling (2,576 refusals in the week to 6 December, none of which saved a reader anything) |
| Problem in prose, at most 120 words and 3 code spans | Body Structure | 🟢 | Same detector, `words`, `codeSpans` and `bullets` rules |
| Solution at most 200 words, 8 code spans and 5 bullets, and never a list of artifacts (Docs:, Tests:, Files:) | Body Structure | 🟢 | Same detector, with `artifactLists` matching a bullet labelled Docs, Tests, Files, Changelog or README. A Dependency or Config label is allowed, since that is the must-act item the skill asks for |
| Validation at most 100 words and 5 bullets | Body Structure | 🟢 | Same detector |
| No sentence over 40 words, and nothing above the TL;DR | Body Structure | 🟢 | Same detector, `sentenceWords` and `above` rules |
| TL;DR opens with what changed rather than "This PR", and uses no bold | TL;DR | 🟢 | core `sections/wording.ts`, the `opener` and `emphasis` rules, reached through the shape detector. These two are the only wording rules left, because every line they match is the problem they name |
| TL;DR claims nothing the Solution does not back with the same reach; every all, every or most is literally true | Before You Submit | ⚪ | Judgment. A word list for scope was gated in core 0.9.0 and removed in 0.10.0: over 76 descriptions it found about 3 overclaims in 45 sampled hits, and missed a TL;DR that overclaimed without any of its words |
| Solution gives the reason for its key choice, with its cost, and its list items open with what tells them apart | Solution, Before You Submit | ⚪ | Judgment. The `noReason` and `repeatedOpener` rules were removed in core 0.10.0: the first only looked for connectives, and the second matched only "a", "the", "it" and "at" in the measurement |
| Validation names each check as the reader would rerun it, says what it showed rather than what it covers, and says where the checks stop: no hedges, no assurances, no bare "tests pass" | Validation, Before You Submit | ⚪ | Judgment. The `hedge`, `assurance` and `barePass` rules were removed in core 0.10.0, since "most likely" as a superlative and "robust" as a term were refused |
| No pointers at a conversation the reader missed, and no selling words without a number | Writing for a Person | ⚪ | Judgment. The `conversation` and `selling` rules were removed in core 0.10.0: a feature called "phase 2" and a statistical "significantly" were refused |
| Hard-wrapped paragraphs do not reach GitHub, which renders every newline | What Not to Do | 🟢 | `unwrapProse` in core `sections/compose.ts`, applied to each field when `review_offer` composes the body. A body passed whole, or through `gh`, is left as written |
| The shape holds when the `sections` guard only reports, or relents | Body Structure | 🟢 | `extensions/pr-guardian/audit.ts` reads a description `gh` has just published and sends the model a follow-up to fix it with `review_offer edit`; never blocks. `gh api` writes are not read |
| Solution states a real choice as a contrast; Validation says where its checks stop, as a fact about them, and what to watch | Solution, Validation | ⚪ | Judgment: whether a sentence names a decision, or whether a limit is true, is not mechanical. Prompted by the field descriptions on `review_offer` and measured in the quest's experiment rather than gated |
| Each claimed behaviour names the path where it does not hold; what a reader must act on is named as they will type it (config keys, commands, CI jobs and triggers, removed extensions, dependency ranges); no fact the change does not show | Solution, Validation, Before You Submit | ⚪ | Judgment: whether a claim has an exception, or a detail is in the change, needs the diff. Measured rather than gated, in [`docs/pr-descriptions.md`](./pr-descriptions.md) |
| Writing for a teammate who will not open the diff (plain words, behaviour over artifacts) | Writing for a Person | ⚪ | Judgment; the shape rules bound the worst of it (code spans, artifact lists, long sentences) |
| Sections in mandated order | Body Structure | 🟢 | core `sections/detect.ts` flags `misordered` (R3 in the remediation plan) |
| No invented headings | Body Structure | 🟢 | Same detector, `invented` issue kind. A `####` part under Problem, Solution or Validation belongs to its section, and the shape detector says whether the change may have one |
| A change of 10,000 changed lines or more may carry parts; any other change, or one whose size is unknown, may not, and the refusal says why | A Large Change | 🟢 | core `sections/shape.ts`, the `depth` rule, against `PR_SHAPE.depth`. The size is measured, never claimed: `review_offer` reads the checkout's `git diff --shortstat` on a propose and per head on a stack, and the backend's additions and deletions on an edit, from the change or, where the change leaves them out as Delta's does, the provider's own `size` read (`tools/change-size.ts`). `gh` hands in no size, so its refusal points to `review_offer` |
| A large section's opening keeps the ordinary ceiling; at most 8 parts a section, each at most 150 words, with the 40-word sentence and no artifact lists | A Large Change | 🟢 | Same detector: the opening runs the section's own rules, each part the part's, and `parts` counts them |
| A results table only in a large Validation: at most 12 rows, cells of at most 12 words, a number in every row, and a sentence after it | A Large Change | 🟢 | Same detector, `tableRows`, `cellWords`, `tableNumbers`, `tableAfter` and `tablePlace`. A table is counted by its rows, not as prose. In an ordinary body a table is still read as prose |
| A large description stands alone: no link or code span to a repository `.md` file | A Large Change | 🟢 | Same detector, `docLinks`, in a large change's every section. An ordinary description is not checked for it |
| The openings name every part, risk, limit and action owed the depth works through; the sections read in order leave no holes; the TL;DR and openings carry readiness and who must act | A Large Change, Before You Submit | ⚪ | Judgment: whether a paragraph names what sits below it, or a reader can build the design from the sections, needs a reader. Before You Submit questions 8 and 9 carry it |
| URI indexing (issues, files, commits) | URI Indexing | ⚪ | Judgment about what to reference. |
| Self-review comment placement and ranges | Self-Review Comments | ⚪ | Judgment. |
| Prose conventions inside the body | (inherits prose-standard) | 🟢 | `runProseGate` in `pr-guardian`, and `proposalComplaint` on the tool path |
| Link the tracking issue when one exists, and omit the line when none does | Issue and Stack Context | 🚫 | Was written as "always start the body with `Part of #ISSUE_NUMBER`", which asks for a number that may not exist and produced bodies pointing at unrelated issues. Now conditional. Not gateable: whether an issue tracks the work is not in the text. Where the line sits is gated: the shape detector refuses anything above the TL;DR. |
| Stack note shape, and that it sits after the TL;DR's text | Issue and Stack Context | 🟢 | Written by `propose-stack` itself in `extensions/review-integration/tools/offer-stack.ts`, which is the only place every change's number exists at once; placed by `withNote` in `tools/sections.ts`; pinned by `tests/extensions/review-integration/offer/offer-stack.test.ts` |
| A change is opened through the review tools, not `gh pr create` | (cross-cutting) | 🟢 | `runRedirectGate` in core `internal/guardian/redirect-gate.ts`, blocking a create once where a provider serves the checkout and relenting on a repeat; also stated in `review_offer`'s tool description and the resident conventions block |
| Future work belongs in an issue, not the PR | Body Structure (intro) | ⚪ | The closed section set already removes the temptation; no separate gate needed. |

### github-issue-format

Issue body structure and narrative.

| Rule | Section in skill | Status | Enforced by |
| --- | --- | --- | --- |
| Descriptive Title Case title (not conventional commit) | Title | 🟢 | core `title/detect.ts`; gate runs in `issue-guardian` |
| Closed three-section body set (🌐 Situation / 🎯 Outcome / ✅ Acceptance) | Body Structure | 🟢 | core `sections/detect.ts` against `ISSUE_SECTIONS`, bound to the skill |
| Sections in mandated order | Body Structure | 🟢 | Same detector |
| No invented headings | Body Structure | 🟢 | Same detector |
| URI indexing | URI Indexing | ⚪ | Judgment. |
| Prose conventions inside the body | (inherits prose-standard) | 🟢 | `runProseGate` in `issue-guardian` |

### commit-format

Commit message structure.

| Rule | Section in skill | Status | Enforced by |
| --- | --- | --- | --- |
| Conventional-commit subject (`type(scope): subject`) | Format / Subject Line | 📋 | core `internal/guardian/commit-format.ts` `conventionalOk`, shown as a `✓ conventional` / `⚠ not conventional` indicator. Not blocked. |
| Subject ≤ 50 characters | Subject Line | 📋 | Same module, `subjectOk` indicator. `work record` refuses past 62, a quarter over, through `complaintsAbout` (324 refusals in the week to 6 December, most a few characters over) |
| Body line wrap ≤ 72 characters | Body | 📋 | Same module, `bodyWrapOk` indicator |
| Type from the allowed list | Types | ⚪ | The conventional-commit regex accepts any lowercase word as a type; choosing the right one is judgment. |
| Body says why, not what | Body | ⚪ | Judgment. |
| URI indexing in the body | URI Indexing | ⚪ | Judgment. |
| Breaking-change marker (`!` or `BREAKING CHANGE`) | Breaking Changes | ⚪ | Judgment about whether the change is breaking. |
| Prose conventions in the body | (inherits prose-standard) | 🟢 | `runProseGate` in `commit-guardian` |

### markdown-standard

Markdown structure rules for any markdown file.

| Rule | Section in skill | Status | Enforced by |
| --- | --- | --- | --- |
| Title Case headings (with documented exceptions) | Headings | ⚪ | Detecting "Title Case" mechanically false-positives on proper nouns and acronyms; the exception list itself is judgment. Skill-only. |
| Target line width with exceptions | Line Width | 📋 | Partially: the commit guardian flags body line width as an advisory; markdown files in general are not checked. |
| Reference-style links | Links | ⚪ | Judgment about when an inline link would be unreadable. |
| Fenced code blocks with language tags | Code Blocks | ⚪ | Judgment about which language tag fits. |
| Tables and lists structural shape | Tables / Lists | ⚪ | Judgment. |

### comment-format

PR review comment structure.

| Rule | Section in skill | Status | Enforced by |
| --- | --- | --- | --- |
| Conventional Comments labels (`praise:`, `nitpick:`, `suggestion:`, `issue:`, `question:`, `thought:`, `chore:`, `note:`, `todo:`) | Labels | ⚪ | The label set is fixed but choosing the right label is judgment. |
| Decorations (`(blocking)`, `(non-blocking)`, `(if-minor)`, `(security)`) | Decorations | ⚪ | Judgment about whether a comment blocks the merge. |
| Tone (Canadian-polite, instructional, no praise unless real) | Tone | ⚪ | Judgment. |
| Evidence-based claims | Evidence-Based Comments | ⚪ | Judgment. |
| Prose conventions inside comment bodies | (inherits prose-standard) | 🟢 | `review_draft publish` and `publish-stack` refuse via `proseComplaint`, over the review body and every anchored comment. Found by the deletion sweep: the gate had lived in the extension being removed, and nothing else covered the one place the writing leaves the repo |

### slack-guide

Slack message authoring and content.

| Rule | Section in skill | Status | Enforced by |
| --- | --- | --- | --- |
| Nothing is sent to Slack without the person's yes at the screen | (AGENTS learned rule) | 🟢 | The pinned `slack` guard: every slack tool write (send, reply, thread, edit, upload, reaction) asks, is held while away and refused with no screen, whatever a session or config sets (`tests/extensions/no-screen-sends-nothing.test.ts`). The tool gateway's Slack writes are held to it too, through its helper, a direct tool or pi's own MCP tool: any gateway `slack_` tool that doesn't read or only draft is refused with no screen, and asked about once at one (`tests/extensions/slack-integration/gateway-writes.test.ts`). |
| No markdown image embeds (`![alt](url)`); upload files instead | Unsupported Syntax | 🟢 | core `slack/detect.ts` |
| No markdown pipe tables; use the `table` parameter instead | Tables | 🟢 | core `slack/detect.ts` |
| Well-formed lists (no orphan items, parallel shape) | Tables / Lists | 🟢 | core `slack/detect.ts`, conservative thresholds (runs of two, separator-or-adjacent-rows) |
| No glyph bullets (`•`, `‣`, `◦`, `▪`, `·`); markdown markers (`- `, `* `, `+ `) only | Message Formatting | 🟢 | core `slack/detect.ts` flags a run of two glyph-led lines with a distinct instructive message; same run-of-two threshold as the markdown-marker scan |
| Thread replies put the parent ts in `ts`, never `thread_ts` | Reply to that thread saying ... | ⚪ | Parameter-usage methodology, not artifact shape. The `ts`/`thread_ts` schema descriptions and the `slack` tool guideline carry it; `thread_ts` without `ts` already fails loudly at the router. |
| Slack mrkdwn dialect (`*bold*`, `_italic_`, `~strike~`) instead of markdown | Text Formatting | 🔇 | core `slack/mrkdwn-tokens.ts` translates `**bold**` → `*bold*`, `*italic*` → `_italic_`, etc., at send time |
| Slack link syntax (`<url|text>`) instead of markdown | Links and Mentions | 🔇 | core `slack/mrkdwn-tokens.ts` translates `[text](url)` → `<url|text>` |
| Colour swatch hex codes (`#DA35EA`) get a leading zero-width space to suppress the auto-detected swatch | Avoiding Auto-Detected Colour Swatches | 🔇 | core `slack/mrkdwn-tokens.ts` splits the `#` from its digits into two text elements, which render the same but which Slack's swatch detector doesn't read as one |
| Prose conventions inside Slack messages | (inherits prose-standard) | 🚫 | Slack messages are casual and the gate scope is the Slack-format check; prose-standard runs in artifacts the user signs their name to (PRs, commits, issues, review comments). |
| Translating user intent to API actions | Translating User Intent | ⚪ | Methodology, not artifact shape. |
| Search operator and ID handling | Search Operators / URL and ID Handling | ⚪ | Methodology. |

### github-cli-convention

Command syntax for `gh` operations.

| Rule | Section in skill | Status | Enforced by |
| --- | --- | --- | --- |
| `--body-file -` heredoc form, never `--body "..."` | Heredoc Syntax / Why --body-file Over --body | 🟢 | core `github-cli/index.ts` blocks an inline body through the command model, catching both `--body` and the short `-b` |
| A body in a file (`--body-file <path>`) is read, reviewed and footed | Heredoc Syntax | 🟢 | Refused until 8 December 2026, which gave the person nothing. Core `github-cli/body-file.ts` reads the file for the content gates, and `attribution/gh-footer.ts` sends it from a copy that ends with the footer. Only a regular file the session's fence lets it read, on a line that runs at most a `cd` before the `gh`. |
| Heredoc must be present when `--body-file -` is used | Heredoc Syntax | 🟢 | Same module blocks bare stdin |
| Quoted heredoc delimiter (`<<'EOF'`, not `<<EOF`) | Heredoc Syntax | 🟢 | core `shell/parse.ts` `hasUnquotedHeredoc`, blocked in the guardians |
| Descriptive, not conventional commit | Title Conventions | 🟢 | core `title/detect.ts`, gated in pr-guardian and issue-guardian |
| Title Case | Title Conventions | 🟢 | core `title/detect.ts` `detectSentenceCase` flags sentence case (lowercase major words at least two and outnumbering the capitalized ones), gated in pr-guardian and issue-guardian, including title-only edits with no body (the parser keeps a null body so the title gate still runs). A title made mostly of lowercase proper nouns can still false-positive, bounded by the gate relenting on the identical resubmission; over-capitalized minor words remain judgment. |
| Title length ≤ 72 characters (upper bound) | Title Conventions | 🟢 | core `title/detect.ts` `MAX_TITLE_LENGTH`, gated in pr-guardian and issue-guardian; the skill text is asserted by `tests/core/title/skill-binding.test.ts` |
| Aim for 50+ characters (lower bound) | Title Conventions | ⚪ | Guidance, not enforced. A short descriptive title ("Add Dark Mode Toggle") is fine; blocking would mark legitimate prose wrong. The skill is explicit about which bound is the wall and which is the nudge. |
| A count is said properly, never `1 tree(s)` | n/a (shared UI) | 🟢 | `tests/package/words/counts-are-said-properly.test.ts` sweeps `lib/` and `extensions/` for both spellings, telling prose from a call so `push(s)` does not trip it. `lib/ui/count.ts` is the one pluralizer; review had a private copy and the other surfaces spelled `(s)` inline in forty-five places. The second spelling was added after this row was already green: banning `(s)` selects for `${n === 1 ? "" : "s"}`, and nineteen sites across ten files had reached for it while the gate reported the rule enforced. |
| A refusal states its corrective action, not a skill to read | n/a (enforcement) | 🟢 | `tests/package/words/refusals-are-actionable.test.ts`, plus a twin in the private package. Checks no block message hands the reader onward and that both required command forms appear literally. |
| Metadata in separate commands (not packed into `create`) | Metadata in Separate Commands | ⚪ | Judgment since 8 December 2026: the refusal of labels, assignees, milestones or projects on a `create` was removed, since it turned down what the person asked for and gave nothing a later edit does not. Reviewers on a `create` are still refused, by the council-first guard. Before that, core `github-cli/index.ts` `detectPackedMetadata` blocked them. Recorded as ⚪ judgment until an audit read the code: the gate had been there the whole time, and a matrix that says a rule is unenforced when it is blocks somebody's command with no warning and tells the next maintainer not to bother writing the gate they already have. |
| Line wrapping in bodies | Line Wrapping in Bodies | ⚪ | Judgment. |

### commit-format (command syntax)

Getting a commit message into git. These rules lived in a
`git-cli-convention` skill until an audit found it teaching a
`git commit --amend` example that the interceptor then blocked
unconditionally, three files away from the rule forbidding it. The
live content moved into `commit-format`, which already owned the
message, and the skill was retired: the command that carries a
message and the message itself are one subject, and splitting them
is what let a rule and its counterexample drift apart.

| Rule | Section in skill | Status | Enforced by |
| --- | --- | --- | --- |
| Heredoc commit messages, never long `-m` | Heredoc Syntax for Commits / Why Heredoc Over -m | ⚪ | No longer mechanically enforced. The attribution interceptor used to rebuild every commit into the heredoc form, but that reconstruction dropped leading env, unrecognized flags and chained commands, so it was removed. Commit attribution now flows through the `prepare-commit-msg` hook, which never reshapes the command. The heredoc form stays a convention the commit guardian's review surfaces, not a rewrite. |
| AI co-authorship on every commit | n/a (attribution) | 🔇 | The `prepare-commit-msg` hook (`lib/internal/guardian/commit-hook.ts`) is the sole commit attribution path: it appends the trailer to the message file for every commit pi drives (typed, cherry-pick, revert, rebase, merge, editor) without touching the command. The interceptor installs it per repo the session touches and exports `PI_CO_AUTHOR` so child git processes carry the current model. |
| AI co-authorship on every gh pr/issue body | n/a (attribution) | 🔇 | `extensions/attribution-interceptor` splices the footer into the body in place; a command in an unsupported shape, or with an unquoted inline body, that no other guard refuses runs as written, and its result says what went up without the footer and that no content gate read it; under the defaults that is a wrapped `gh issue`. A body file that can't be read is still refused, since no content gate read it either. Refused until 8 December 2026, which turned down issues the person asked for as a loop; `attribution` set to `block` still refuses. |
| Guardable command in a reviewable shape | n/a (enforcement) | 🟢 | `lib/guardian/enforce.ts` `blockIfUnsupported`, wired into the guardian pipeline, blocks a detected git commit (including `git -C dir commit` and other global-option forms) or gh pr/issue create/edit wrapped in command substitution, a subshell, a brace group or control flow, so it is reissued in a shape the gates can review. Only under a guard set to `block`: the `issue` guard defaults to `redirect`, so a wrapped `gh issue` create or edit runs unread by the title, section and prose gates, the person told it ran without review and the session told on its result (the row above). |
| Quoted heredoc delimiter | Shell Quoting | 🟢 | Same `hasUnquotedHeredoc` check applies to commit heredocs through the guardian |
| One concern per bash call | Getting the Message Into Git | 🟢 | The `git-cli` guard, which follows the commit, pr and issue guards: it blocks while any of them blocks and reports while they all report, since the rule exists so each panel sees one command. Core's `detectCompoundViolation` blocks two reviewable commands in one call, and a reviewable command chained with a state change (`push`, `checkout`, `switch`, `pull`, `merge`, `rebase`, `reset`, `stash`, `fetch`). Recorded as ⚪ judgment until an audit read the code. Staging alongside a commit stays allowed, which is the judgment the old note was reaching for: what counts as one concern is decided by the pattern list, not left open. |
| `--amend` only when the person asks | Getting the Message Into Git | ⚪ | Stated in `commit-format` and `git-commit-convention`; nothing in code tells an asked amend from an unasked one. The `commit-shape` guard refused every amend until 8 December, with no way past, which blocked an amend the person had asked for. The commit report still says a commit amends. |

### quest-format

On-disk shape of a quest README and the documents under it.

| Rule | Section in skill | Status | Enforced by |
| --- | --- | --- | --- |
| ID format `PREFIX-YYYYMMDD-XXXXXX` (6-char base-36 upper) | Identifiers | 🟢 | `lib/internal/quest/creation/id.ts` `isId` validates; the discovery walk surfaces directory-name vs id mismatches as errors. |
| Frontmatter required scalars (id, kind, parent, status, priority, rank, started, updated) | Frontmatter | 🟢 | `lib/internal/quest/documents/frontmatter.ts` returns undefined when any required scalar is missing; the discovery walk records the failure. |
| `kind` enum (quest, subquest, sidequest) | Frontmatter | 🟢 | Same parser rejects unknown kinds. |
| `status` enum (active, paused, blocked, concluded, retired) | Frontmatter | 🟢 | Same parser rejects unknown values. |
| `priority` enum (driving, active, queued, bench, someday) | Frontmatter | 🟢 | Same parser rejects unknown values. |
| Alias format `type:value` matching the refs registry | Frontmatter | 🚫 | The parser accepts any `type:value` pair; the refs registry decides at lookup time. Unregistered types simply have no URL. |
| `needs` words are `kind=value` or `cloud`, as the node takes them | Frontmatter | 🟢 | `need-add` and `need-remove` (`extensions/quest-workflow/verbs/needs.ts`) read each word with `needFrom` (`lib/mesh/placement.ts`) and refuse one it does not take, with its reason. A hand edit is not refused, but `spawn` reads the list through `machineFor`, which refuses a bad word the same way. Pinned by `tests/extensions/quest-workflow/verbs/needs.test.ts`, and for spawn by `tests/extensions/quest-workflow/spawn/spawn-held.test.ts`. |
| `budget` is a name (letters, digits, dots, dashes, underscores), `none`, or absent | Frontmatter | 🟢 | The quest tool's `budget` (`extensions/quest-workflow/verbs/budget.ts`) refuses any other word with `isBudgetName` (`lib/budget/provider.ts`), which the file provider also checks before making a path of a name. A hand edit is not refused, but `budgetSaid` reads a value that can't be a name as unsaid, so the quest draws on its parent's. Pinned by `tests/extensions/quest-workflow/verbs/budget.test.ts` and `tests/lib/internal/quest/fields/budget.test.ts`. |
| `subjects` each name the work in their narrowest part | Frontmatter | 🟢 | The quest tool's `config` (`extensions/quest-workflow/verbs/config.ts` `setSubjects`) refuses, changing nothing, a subject whose narrowest part holds no word routing reads (`routingWords` in `lib/mesh/need-route.ts`), as `x:can` or `hooks:after`, and one holding a word there past `LONGEST_WORD`, which no need keeps (`overLongWords`). A hand edit is not refused, but the config report names each declared subject that holds no word routing reads, or one past `LONGEST_WORD` (`hubTakesNone`), and `ledAreasAt` reads neither as led. Pinned by `tests/extensions/quest-workflow/orchestration/subjects.test.ts`. |
| Four mandatory body sections (Summary, Purpose, Cast, Journey) | Body Sections | ⚪ | Skill-only for v1; convention drift would land here first. A content gate over quest READMEs can land later if drift shows up. |
| A research, brief or report opens with For the Reader (asked, answer, why, shown, not shown, can't do, next, needed from you); a plan doesn't | Document Templates | ⚪ | `draft` writes the section and its eight prompts first for those three kinds (`DOCUMENT_KIND_HEADINGS` in `lib/internal/quest/creation/scaffold.ts`), pinned by `tests/lib/quest/document-scaffold.test.ts`. Filling it in, and rewriting it when the findings change, is skill-only. |
| Section emoji glyphs | Body Sections | ⚪ | Skill-only; the section extractor accepts the headings with or without an emoji prefix. |
| Cast role-prefix bullets | Cast Bullets | ⚪ | The extractor only picks bullets that match the role-prefix pattern; non-matching bullets are silently ignored, so the rule is enforced by what gets indexed but not by a write gate. |
| Journey entry shape (dated bullets, newest first) | Journey Entries | ⚪ | `journal` stamps each entry to the minute with its offset (`entryStamp` in `lib/internal/quest/documents/journey.ts`) and readers order every file's entries by it, a bare day reading as the end of its day (`mergeJourneys`), pinned by `tests/lib/quest/journey-stamps.test.ts`. The shape of a bullet a hand leaves in a README is skill-only. |
| Journey lives in `attachments/journey/`, a file for each day and machine, the README holding a pointer | Journey Entries | 🟢 | `journal` and every other writer, core's verbs included, go through `lib/internal/quest/documents/append-journey.ts`, which writes this machine's file for the day and first moves anything left in the README's section into it; `JOURNEY.md` and the former `attachments/journey.md` are read, never written; the record gate refuses a hand write to any of them, and the removal of any, of the folder, or of a pattern that could name one (`placeOf` in `lib/core/internal/quest/record.ts`, `isJourneyPattern` in `record-gate.ts`), pinned by `tests/core/internal/quest/record-gate.test.ts`. |
| Inline link extraction | Inline Links and References | 🚫 | The library indexes what it finds; absence is silent. Skill-only. |
| Prose voice | Voice | 🟢 | `prose-standard` covers it through the existing prose gate. |

### quest-convention

Operational rules for the quest system.

| Rule | Section in skill | Status | Enforced by |
| --- | --- | --- | --- |
| Kind choice (quest vs subquest vs sidequest) | Kind: Quest, Subquest or Sidequest | ⚪ | Judgment. |
| Priority bucket choice | Priority Buckets and Rank | ⚪ | Judgment. |
| Status enum changes only when situation changes | Status and Journey | ⚪ | Judgment. |
| URL-to-quest dedup (load existing instead of creating) | Creating from a URL | 🟢 | The tool's create action checks the alias index and proposes loading when a match exists (planned; partial wiring in place). |
| Terminal document stages are terminal: think does not silently reopen a concluded or retired document | Focus and the Document Loop | 🟢 | Phase 5, RC-L (`machine.ts` refuses `think` from `concluded` or `retired`, matching the existing conclude and retire refusals) |
| Document stage persists to disk before it advances in memory | Focus and the Document Loop | 🟢 | Phase 5, RC-L (`writeDocumentStage` returns whether the stage reached disk; the stage verb refuses when it did not, so memory never runs ahead of the file) |
| A quest is sealed only when named; unload puts one down | Unload vs Conclude | 🟢 | `concludeOrRetire` in `verbs/conclude.ts` refuses a quest-scope conclude or retire without an `id`, naming the id to pass and `unload`; naming the loaded quest seals it in full. Pinned by `tests/extensions/quest-workflow/verbs/scope-verbs.test.ts`. |
| Owned front matter changes only through the verbs | Editing a Quest's Documents | 🟢 | The `quest-owned-fields` guard in `enforce.ts` computes what a write or edit would leave and refuses one that changes a document's `stage`, `id`, `kind` or `quest`, or a quest's `id`, `kind` or `status`, naming the verb (`lib/internal/quest/fields/owned-fields.ts`). Pinned by `tests/extensions/quest-workflow/verbs/document-verbs.test.ts`. |
| Read a document through `show`, not the shell or a whole read | Editing a Quest's Documents | 🟢 | The `quest-document-read` guard in `enforce.ts` refuses, in redirect mode, a shell command that searches or prints a plan, research, brief or report, and a `read` of one with no offset or limit, naming the `show` call (`lib/internal/quest/documents/document-reads.ts`). Asked again, the call goes through. Pinned by `tests/lib/internal/quest/documents/document-reads.test.ts` and `tests/extensions/quest-workflow/guards/guard.test.ts`. |
| Document kind is fixable until the id is minted | Focus and the Document Loop | 🟢 | Phase 5, RC-L (`draft` accepts a `kind` override validated against the kind set, superseding the provisional think-time kind before the mint) |
| Quest code lives in a tracked working tree | Focus and the Document Loop | 🟢 | During build, `enforce.ts` allows a write inside any tree the quest tracks (`listTreesOnQuest`), blocks a write inside a git tree the quest does not track with `tree-adopt` guidance naming the repo root, and notes a genuinely homeless write for the quest, letting it through (`guard.ts`; block mode refuses it with a `tree-add` remedy). Replaces the old transition refusal and the registered-tree/active-session stand-down. |
| Scratch and devices are not policed as code | (write classification) | 🟢 | The classifier in core `internal/quest/write-classifier.ts` allows `/dev` nodes unconditionally and funnels bare system temp (`/tmp`, `/private/tmp`, the OS temp dir) into a quest-owned managed scratch dir created under the OS temp dir (`lib/internal/quest/workspace/scratch.ts`), recorded on the quest frontmatter and reaped on conclude or retire. The system-temp block names the managed dir as the redirect target instead of pointing at `tree-add`. |
| Auto-prune only trees the tool scaffolded | (tree lifecycle) | 🟢 | `pruneAllTreesOnQuest` in `verbs/seal.ts` auto-prunes only trees with `origin: scaffolded` (set by `tree-add`). Adopted trees (`tree-adopt`) and unmarked legacy or hand-registered trees are never auto-pruned, so concluding a quest cannot delete a tree it did not create; `tree-release` still releases any tree deliberately. |
| Name the tree to prune or expand with `cwd` | (tree lifecycle) | 🟢 | `namedTree` in `verbs/tree-ops.ts` resolves `cwd` (or the legacy `target`) to the deepest tree holding it, uses the only tree when none is named, and refuses with the list otherwise, so a prune never falls through to a tree nobody named. Pinned by `tests/extensions/quest-workflow/verbs/tree-target.test.ts`. |
| Document scaffolding criteria | When to Scaffold a Document | ⚪ | Judgment. |
| Code-write discipline on focused plan | Focus and the Document Loop | 🟢 | `extensions/quest-workflow/enforce.ts` routes writes through core `internal/quest/write-classifier.ts` during plan think/draft and defers only edits to already-tracked code; the plan itself, quest-directory files, scratch and brand-new (untracked) files flow. Bash writes are classified on the stripped skeleton so a read-only command carrying a literal mutating verb is not blocked. |
| Conclude vs Retire | Conclude vs Retire | ⚪ | Judgment. |

## Skills With No Artifact-Shape Rules

These skills exist but are out of scope for the gate matrix. They
teach methodology, navigation or tool usage rather than describing
the shape of an artifact the agent produces. A rule in any of them
is followed by judgment, not by a regex.

- **Methodology guides**: `code-investigation-guide`,
  `code-tdd-guide`, `planning-guide`, `subagent-fleet-guide`,
  `review-guide`, `work-guide`,
  `convention-recurrence-sensor-guide`, `session-log-guide`.

  One rule in each of `review-guide` and `work-guide` is gated,
  and it is not about artifact shape at all:
  🟢 every action a tool offers is shown being called in its
  guide, in `tests/extensions/review-integration/indexed.test.ts`
  and `tests/extensions/work-integration/indexed.test.ts`. A
  capability nobody
  can find does not exist, and this fails the way a real gate
  should: it has caught four actions shipping undiscoverable,
  the last two of them in `work-guide` minutes after the gate
  was written, in a guide whose author believed it complete.
  It checks the incantation rather than the bare word, because
  half these names are ordinary English that appears in prose
  about something else.

  A second `review-guide` rule is gated: 🟢 a change goes to
  people (proposed for review, marked ready, put to reviewers)
  only once our own council has read one of its own commits, in
  `extensions/review-integration/reviewed-first.ts` for every
  `review_offer` door. The same moves through the shell
  (`gh pr create` without `--draft` or with `--reviewer`,
  `gh pr ready`, `gh pr edit --add-reviewer`) are sent to
  `review_offer` by the `council-first` guard, in
  `extensions/pr-guardian/council-first.ts`, reading flags as
  gh does and refusing a `gh pr` in a shape it can't read,
  unless every command on the line only reads or runs nothing
  it is given. Not
  read: a `gh api` call requesting reviewers, a command quoted
  for another shell (`bash -c '...'`), and gh aliases.

  `review-guide` is worth a note, because it looks gateable and
  is not. Its rules are about what to say rather than what to
  write: plan before publishing, pass a stack's provenance on,
  name the provider that answered, report what a read lost. The
  substrate already enforces the mechanical halves in code, and
  it enforces them where they belong. A batch too large for the
  server is refused by the provider before a request is sent, a
  missing facet is absent from the contract rather than
  described in prose, and `plan` computes degradation instead of
  asking the agent to predict it. What is left in the skill is
  the judgment about how honestly to relay all that, which no
  regex reaches.

  The round-shape rules follow the same split. Run `council`
  unless a background round was asked for, name a `set` only
  when one was asked for, and check a judge's findings against
  the source before fixing them by root cause: each is ⚪, a
  choice nothing can make for the agent. Their mechanical halves
  are in code. A round over `review.ask.maxReviewers` and a set
  nobody defined are refused in
  `extensions/review-integration/roster.ts`, a started round's
  answer opens by saying it runs in the background, every answer
  names the layer that chose its roster, and the judge's answer
  ends with the check-and-group reminder.

  `subagent-fleet-guide`'s sizing rules split the same way. One
  job per uncovered angle is ⚪. A fleet over
  `subagent.maxJobs` and a malformed `subagent` section are
  refused in `extensions/subagent-workflow/sizing.ts`, and every
  answer opens by saying what the jobs ran on and which layer
  chose it.

  🟢 One model per fleet and per round, its spread coming from
  personas, the rule both `subagent-fleet-guide` and
  `review-guide` state: a job, a run's `defaults` or a round's
  `who` naming another model than the one it would run on
  unnamed is refused unless the person named that model, in
  `lib/internal/session/asked-models.ts`, called from
  `extensions/subagent-workflow/fleet-settings.ts` and
  `extensions/review-integration/tools/ask-roster.ts`. Which persona
  each job takes stays ⚪.
- **Project-local guides**: `extension-dev-guide`, under
  `.pi/skills/`, for working on this package. Its rules for
  trying a change live (reload onto the tree, end the turn, try
  the change yourself rather than asking the person to reload)
  are ⚪, since when to try a change is the agent's call. Their
  mechanical halves are in `extensions/reload-workflow/`: a
  tree that does not load is refused before the settings are
  touched, the reload waits for the run to end, its answer says
  to end the turn, and the landing names the code that runs.
- **Style standards**: `code-style-standard`,
  `code-review-standard`. These describe how the agent should
  write and review code; the gates do not parse code semantics.
  One code rule is held outright: 🟢 a recursive delete outside
  `tests/` goes through `lib/internal/files/remove-tree.ts`, never
  Node's own walk, which follows a link swapped in mid-walk. Biome's
  plugin `lib/internal/files/recursive-delete.grit` refuses it in
  `pnpm lint`, and
  `tests/package/recursive-deletes-are-refused.test.ts` shows each
  form it refuses and lets pass.

  `repo-quality-standard` sits with them, and six of its rules
  are held by the gate: 🟢 rule 1's code files past 800 lines and
  folders past 40 entries, each saying why, past the shrink-only
  list in `tests/package/code/long-files-waiting.txt`
  (`tests/package/code/every-long-file-says-why.test.ts`), 🟢 its
  strictest lint, a linter turned off by a suppression comment no
  more often than the shrink-only list in
  `tests/package/code/suppressions-waiting.txt` allows
  (`tests/package/code/linters-stay-on.test.ts`), these two run, main's
  copy over the tree the merge would make, by `scripts/merge-gate.sh` at
  every merge as well as
  by `pnpm test`, 🟢 rule 4's
  unchecked index reads, refused by `pnpm typecheck` under
  `noUncheckedIndexedAccess` in `tsconfig.json`, 🟢 rule 5's programs of more than
  five lines written as strings, past the shrink-only list in
  `tests/package/code/embedded-programs.txt`
  (`tests/package/code/programs-live-in-their-own-files.test.ts`),
  🟢 rule 7's fixed sleeps, each said
  why in a comment, past the shrink-only list in
  `tests/package/suites/uncommented-sleeps.txt`
  (`tests/package/suites/sleeps-say-why.test.ts`), and 🟢 rule 8's bare
  boolean expects (`tests/package/suites/expects-say-what-failed.test.ts`).
- **Operational conventions**: `git-branch-convention`,
  `git-commit-convention`, `git-rebase-convention`. These govern
  when and how to perform an operation, not the shape of an
  artifact that goes through a gate.

  `github-pr-merge-convention` and `github-pr-stack-convention`
  were here until the tools took over what they described.
  Detecting a stack, creating one, merge order and rebasing are
  now `review_see stack`, `review_offer propose-stack`, `work
  stack` and `work restack`, which read the real topology rather
  than telling somebody how to. Both are retired, but only after
  their residue was placed, because two rules in them were not
  superseded by anything:

  | Residual rule | Now covered by |
  | --- | --- |
  | `--delete-branch` permanently closes dependent PRs | 🟢 core `github-cli/index.ts` `detectDeleteBranchOnMerge`, plus the reasoning in `review-guide` |
  | Post-merge cleanup: the merged branch on origin and in the checkout | 🟢 `review_offer merge` on GitHub, `lib/core/work/merged-ending.ts`, for a change a tool here proposed; what it leaves, `work-guide` as prose |

  The `--delete-branch` rule is the one worth pausing on. It was
  stated in both skills, correct in both, and enforced by
  nothing, while being the only rule in the set whose failure
  cannot be undone: the dependent PRs it closes cannot be
  reopened. A skill is the wrong home for a rule like that, and
  retiring the skills is what surfaced it.
- **Tool integration guides**: `google-workspace-guide`,
  `slack-guide`'s methodology sections, `browser-guide`.
  Translate user intent to API calls; not artifact shape.
  Two of AGENTS.md's own package rules are gated even so,
  because both fail silently on the machine that breaks them
  and fatally on someone else's:
  🟢 every package imported for its values by `lib/` or
  `extensions/` is declared in `dependencies`, and
  🟢 nothing pi provides at runtime is redeclared there, since a
  second copy of pi's modules is a different copy and the
  `instanceof` checks stop working.
  Both live in `tests/package/shipping/runtime-deps.test.ts`, which reads
  the manifest against the imports. Type-only imports are
  exempt, since they vanish before the code runs. A user hit the
  first of these as `Cannot find module 'pixelmatch'`.
  The same file gates the other half of that relationship:
  🟢 every pi package imported at runtime is declared in
  `peerDependencies` at `"*"` and marked optional in
  `peerDependenciesMeta`. Pi's own packaging doc asks for the
  peer declaration; the optional flag is this repo's finding, and
  it was measured rather than reasoned about. npm installs a root
  package's peers unless they are optional, and pi runs
  `npm install --omit=dev` on a git install, so the declaration
  alone pulled 189 packages into a clean tree, among them a
  deprecated copy of pi's whole runtime three minor versions
  behind. That is the same fault the rule above forbids, arriving
  by a different route. What the gate cannot check is the two
  package managers disagreeing: pnpm installs peers regardless of
  the flag, and the reason it stays quiet here is that the peers
  name the same packages the `devDependencies` already provide.
  One more rule sits beside it in the same file:
  🟢 no source file imports the deprecated `@mariozechner/*`
  spelling of a pi package. Pi's loader still aliases the old
  names, which is what makes their return invisible until compat
  is removed and every such import stops resolving at once. It
  reads raw text rather than the import scanner, since a
  deprecated specifier is wrong in a type-only position too.
  A further AGENTS.md rule is gated for the same reason:
  🟢 a tool that can answer with a payload larger than a context
  window stores it and cites a handle, or answers with a path on
  disk, rather than inlining or truncating it.
  `tests/package/tools/stored-results.test.ts` requires every
  tool-registering extension, and every tool-registering pack
  under `packs/`, to be accounted for as one of those two, or
  listed as small. The rule came from a browser action
  that returned 2.54 MB of accessibility outline: every list in
  that family had been budgeted for months, and the one path that
  had not was the one every action ended with. It fails when a
  family that reached the shared machinery stops reaching it, and
  when a new tool arrives with the question unanswered.
  That was once the whole of it, and a source scan reports a
  family as wired, which is a different claim from working. The
  same file now also runs the shared seam against five real
  family shapes and asserts each answer is bounded and cites;
  reverting the fix it guards fails three of the five. What the
  gate still cannot do is prove an answer no test has a shape
  for, which is why the families are also driven against real
  pages and real accounts rather than fixtures alone. Two of the
  worst defects in this area were found that way and by nothing
  else: an answer that cited a handle only when the budget cut it,
  so an audit eliding eight thousand elements cited nothing, and
  a citation naming a reader that the session had not loaded.
  A rule that is not in any skill is gated the same way, because
  the failure it prevents is silent and already happened:
  🟢 every git command a library shells out must say which repo
  it means.
  core's `review` `Exec` is `(command, args)` with no working
  directory, so `-C` is the only way to scope a call and leaving
  it off runs against whatever repo the process sits in. That
  shipped once, in `createGitTreeProvider.release`, and stayed
  shipped because the unit test asserted `toContain` on the argv,
  which cannot see a missing flag.
  core's `tests/package/git-scoping.test.ts` reads every git
  invocation in its `review` and `work` and fails on any that
  does not scope itself, naming the file and line. Verified against both
  real instances: the bug that shipped, and dropping `-C` from
  the engine's range diff. Reading source text is blunt on
  purpose, since a type change would have to reach providers in
  other packages and a runtime assertion only fires on paths a
  test exercises, which is exactly the gap that let the original
  through.
  A third AGENTS-level rule is gated in the same family:
  🟢 a capability these tools offer is written down where an
  agent will look for it.
  `tests/extensions/browser-integration/findable.test.ts`
  requires a parameter's description to name every kind that
  reads it, and
  `tests/extensions/browser-integration/indexed.test.ts`
  requires every kind in a tool's schema to appear in one of the
  browser guides as the literal an agent would search for.
  Both came from measurement rather than principle. The first
  from four reviewers reporting eight gaps, two of which were
  features that existed and could not be found. The second from
  an accessibility audit that spent forty of its sixty-three
  actions on raw eval and rebuilt four shipping capabilities by
  hand, among them the WCAG contrast maths, reimplemented twelve
  times. Removing one kind from the index fails the gate by
  name. Neither can judge whether the prose is any good, which
  is the right way for a gate like this to be wrong.

  The review tools now carry the same completeness gate:
  `tests/extensions/review-integration/indexed.test.ts` requires every
  action in each of the six tools' schemas to appear in
  `review-guide` as the incantation an agent would run. It was
  written loose first, matching the bare action name, and passed
  immediately, which was the tell: `next`, `diff` and `changes`
  are ordinary English and appear in prose about something else.
  Requiring `tool action` instead found eighteen actions that
  were listed in the guide's summary table and never shown as
  something you could call. Removing one incantation fails the
  gate by name, checked rather than assumed.

  `tests/extensions/review-integration/findable.test.ts` is the review
  equivalent of the browser's parameter gate, and it earned its
  place twice on its first run. Its declaration half found
  `commit`, which `fix-done` requires and the schema never
  declared, so the one action needing it could never have
  received it. Its description half found ten parameters naming
  none of the actions that read them.

  A confirmation panel's own title is gated too:
  🟢 `tests/package/ui/gate-titles-read-alike.test.ts` requires a
  Title Case phrase naming the act, with no trailing question
  mark and no leading space. The panel is already a question
  and its footer says so, and it indents the title itself, so
  a space in the string double-indents it. The rule was
  written down only after a person said the review gates felt
  like a different application: four extensions agreed on the
  convention and the fifth, the largest, had never been held
  to it. The scan found twenty titles, every one of them in
  review. Reading the first argument of a confirm call means
  there is no guessing about which strings are titles.

  The neighbouring rule, that an action-specific description
  opens by naming its actions, is
  🟢 `tests/package/tools/parameters-name-their-kinds.test.ts`. Its
  scope is a named list of surfaces rather than a pattern, which
  keeps it explainable and makes the omissions visible: it
  covered `review_offer` and `review_see` and not `review_say`
  or `review_draft`, which is how those two grew descriptions
  that never said which actions read them. Both are now listed,
  and adding a tool to that list is part of adding a tool.

  One more rule is gated because the surface grew past the point
  of holding it in your head:
  🟢 no action repeats its own tool's name, and none names a
  different tool.
  `review-integration/indexed.test.ts` checks both. It found
  `review_offer draft`, which read as though it belonged to
  `review_draft`; it is `unready` now, which also pairs with the
  `ready` beside it.

  And the prose standard now applies to this package's own
  markdown, which it did not:
  🟢 no emdash, curly quote or Unicode ellipsis in any `.md`
  file.
  `tests/package/words/prose-glyphs.test.ts`. The rule was stated
  absolutely and violated 150 times across 20 files, in the repo
  that ships the detector which finds them. It is scoped to the
  three glyph rules deliberately: the detector also flags
  emphasis and backticks in running prose, which documentation
  showing syntax trips legitimately, and the prose standard's own
  skill file scores 84 that way while holding five glyphs, every
  one quoting the rule it teaches. A gate needing suppression
  everywhere useful is a gate nobody reads.
- **Audit methodology**: `browser-accessibility-guide`. Its
  rules are about how to conduct and report an audit, and the
  claims most worth enforcing are enforced at the source rather
  than at a gate: the verdict renderer will not emit `PASS` for
  an undecided result, and the report keeps WCAG criteria and
  best-practice findings in separate counts. What remains is
  the instruction not to overstate a clean run, which no regex
  can check because the overstatement would be in prose the
  agent writes about a result, not in the result.
- **GitHub navigation guides**: `github-project-guide`,
  `github-sub-issue-guide`.
- **Review round output contracts**: `review-finding-format`,
  `review-council-format`, `review-judge-format`, `review-critique-format`,
  `review-audit-format`, `review-stack-format`. The substrate's
  own contracts, loaded into each round's subagent via `--skill`.
  Enforcement is the harvest reader rather than a verify tool: a
  malformed entry is dropped and warned about rather than
  refused, so a reviewer that half-follows the contract still
  contributes what it got right. `tests/extensions/
  review-integration/rounds/contract-skills.test.ts` checks that every round a
  prompt cites a contract for has one on disk, since a missing
  file is silent at runtime: the subagent starts, is told to
  follow a contract it was never given, and answers
  unparseably for no stated reason.

## Why a Coverage Matrix Exists at All

Every gate this package ships came from the same diagnosis: the
skill said the rule plainly, the agent kept breaking it, and the
review panel approved the broken artifact. The remediation was to
detect the violation and block the first offence, pointing at the
skill so the agent fixes the artifact and the user never types the
correction again.

That posture only works if every rule a skill states either has a
gate, has a recorded reason it does not, or is honestly marked as
judgment. Without this matrix, the next title-gate-shaped miss
will slip the same way: a real rule, in a real skill, that nothing
checks, found by accident in a bad artifact months later.

Keep this document current and the gap closes itself.
