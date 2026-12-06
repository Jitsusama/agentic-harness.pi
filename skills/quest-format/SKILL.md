---
name: quest-format
description: >
  The shape of a quest README and its documents: frontmatter,
  sections, emoji, ids, aliases, Cast and Journey. Use when
  writing or editing a quest README, or a plan, research, brief
  or report under one.
---

# Quest Format

A quest README is the canonical document for one quest. A
small frontmatter block carries machine-readable scalars;
the body is markdown the author owns, with four mandatory
sections, four optional, and one freeform Journey log that
narrates progress over time.

## Identifiers

Every quest and document carries a stable id of the form
`PREFIX-YYYYMMDD-XXXXXX`:

- `PREFIX`: four-character code for the kind.
  - `QEST` for any quest (top-level, sub or sidequest).
  - `PLAN` for plans, `RSCH` for research, `BRIF` for
    briefs, `RPRT` for reports.
- `YYYYMMDD`: creation date in the local timezone.
- `XXXXXX`: six base-36 (upper) random characters.

The directory holding a quest is named exactly `{id}`. No
slug, no friendly suffix. The H1 of the README carries the
title, as a person reads it.

## File Layout

All quests live as immediate children of `questsRoot`.
Hierarchy is expressed through the `parent:` front-matter
field, never by directory nesting. Documents (plans,
research, briefs, reports) live inside their owning
quest's kind subdirectory.

```
questsRoot/
  QEST-20260603-AAA111/
    README.md
    harness.log
    plans/
      PLAN-20260603-BBB222.md
    research/
      RSCH-20260604-CCC333.md
    attachments/
      journey/
        2026-06-04-from-optimus.md
      cost-by-week.png
      sweep/summary.md
  QEST-20260605-DDD444/          (subquest of AAA111,
    README.md                      flat at the root,
                                   parent: QEST-...-AAA111
                                   set in its front-matter)
```

Discovery refuses these two drift patterns as layout
errors and skips the offending entry:

- a `QEST-*` directory found inside another quest
- a `PLAN-/RSCH-/BRIF-/RPRT-*.md` file at a quest's root
  instead of inside `plans/`, `research/`, `briefs/`
  or `reports/`

## The Record and the Scratch Folder

A quest folder holds the quest's record and nothing else:

- the `README.md`;
- the Journey, written by `quest journal`: a file for
  each day and machine in `attachments/journey/`, and
  the `JOURNEY.md` beside the README where an older
  quest has one;
- `harness.log`, the harness's own bookkeeping (trees
  added, adopted and pruned, aliases linked, tmp/
  cleared), one timestamped line each and the newest
  2,000 kept; only the harness writes it, and the
  Journey keeps what was done;
- ID-named documents in `plans/`, `research/`, `briefs/`
  and `reports/`, minted by `quest draft`;
- one `attachments/` folder, shared by every document in
  the quest and free-form inside.

An attachment is material a document stands on: a chart,
a diagram, a summary table, a short script, a note too
long for the document itself. Each must be a regular file
(no symlink, nothing inside a git checkout), text up to
1 MiB or a raster image up to 5 MiB, and not raw data:
no databases, archives, packs, `.jsonl`, logs, traces or
dumps. SVG counts as text.

Everything else belongs in the quest's scratch folder, at
`$XDG_CACHE_HOME/pi/agentic-harness.pi/quest-workspace/<ID>/`
(`~/.cache/…` by default): clones, raw data, labs, runs,
builds and downloads. Its `tmp/` folder is the agent's
`TMPDIR` while the quest is loaded. The whole scratch
folder is removed when the quest concludes or retires,
loaded or swept by id, and `undo` never brings it back;
one a process still works in is left for the disk guard.
The scratch folder is never backed up, so nothing a later
reader needs may live only there.

Cite what the record stands on. An attachment counts as
cited when a document or the README mentions its path
through `attachments/`, as a markdown link, an image or a
code span; a mention of a folder cites everything in it.
The backup keeps only cited attachments, and a markdown
link into `attachments/` that leads nowhere keeps the
quest from concluding.

Cite raw data by provenance rather than by copy: say
where it came from and how to get it again (the query,
the command, the commit), and attach the summary the
document actually uses. A 40 MiB trace belongs in the
scratch folder; the table of its five slowest spans belongs in
`attachments/`. From a plan, one folder down:

```markdown
![Cost by week](../attachments/cost-by-week.png)

The sweep's summary is in `attachments/sweep/summary.md`.
The raw rows came from `bq query < cost.sql` against
`billing.daily` on 2026-06-04.
```

## Frontmatter

A small YAML block at the top of every quest README:

```yaml
---
id: QEST-20260603-AAA111
short: Login flow
kind: sidequest
parent: null
status: active
priority: driving
rank: 1
started: 2026-06-03
updated: 2026-06-03
due: 2026-08-01
eta: 2026-07-15
aliases:
  - type: github-issue
    value: shop/world#47281
  - type: slack-thread
    value: shopify/CXXXX/p1778683833000200
sessions:
  - id: 019e7a4b-516e-7911-a1ff-6d5383f7fa64
    name: investigation
    cwd: /Users/joel/world
    started: 2026-06-03T18:14:00Z
    status: active
    instanceId: 2b1f9c7a-0e44-4a1b-9c3e-8d5f6a2b1c00
    process:
      hostId: studio.local
      pid: 48213
      startToken: Tue Jun  3 18:14:00 2026
    terminal:
      driverId: wezterm
      value: "7"
      scope: /run/user/1000/wezterm/gui-sock-1
  - id: 71c4f0c8-2b9a-49e3-bb87-2a3a96c12f4d
    status: detached
---
```

Field semantics:

- `short`: optional short name, what the quest is about in
  two or three words. It names the session, so a pi
  window's title reads `π - <short> - <folder>`; without
  one the whole title stands in, uncut, so sessions read
  apart wherever their windows are listed. The id is
  never in the window title; the status line shows it.
- `orchestrator`: optional, `true` when the quest's session
  orchestrates every quest below it. Set and cleared with
  the quest tool's `orchestrate` and `unorchestrate`, never
  by hand.
- `orchestratedBy`: optional quest id, for a quest outside
  an orchestrator's tree that it has taken on. It wins over
  the nearest orchestrating quest above.
- `steward`: optional, `true` when the quest's session is the
  person's steward: it carries what needs the person from
  every quest below it, up to the next steward, and nothing
  else. Set with the quest tool's `config` (`ref`
  `steward=true`, cleared with `steward=false`), never by hand.
- `hears`: optional, `addressed` when the quest's sessions
  hear in full only what the mesh puts to them, glancing at
  the rest. Set with the quest tool's `config` (`ref`
  `hears=addressed`, cleared with `hears=all`), never by hand.
- `subjects`: optional list, at most 24, such as
  `[mycelium:hubs, needs]`: what the quest's sessions say they
  work on, after any owner prefixes Joel's config names them
  for, so a need on the mesh finds them by those. Each names
  the work in its narrowest part, after its last colon, dot or
  slash: `config` refuses one whose part there holds only short,
  over-long or common words, as `x:can` or `hooks:after`, and
  one holding any word there past 32 letters, which no need
  keeps, so its hub would take none. Set
  with the quest tool's `config` (`ref` `subjects=a,b`, cleared
  with `subjects=`), never by hand.
- `stands-at-top`: optional, `{name: The Void, keywords:
  [void]}` when the quest's session stands at the top of the
  launcher's Agents under that name, never folded, found by
  those words, with an optional `what`, a sentence its
  drawer says it is for. Only a front door such as the void
  sets it.
- `context-stands`: optional, `true` when the quest's own
  Context section stands in its sessions' prompts after any
  orchestrator's rules, and an edit to it is said once. For a
  session whose whole work is its Context, such as the void.
- `realm`: optional, the realm the quest was made in, such
  as `work`. `quest create` writes it from the session's
  `MYCELIUM_REALM`, or a subquest from its parent's.
  Quests made before it existed carry none. What reads quests across realms lets
  only a quest marked for it cross; an unmarked quest
  never does. Never set it by hand.
- `kind`: `quest`, `subquest` or `sidequest`. See
  quest-convention for choosing.
- `parent`: the id of the parent quest when this is a
  subquest, or `null` for top-level quests and
  sidequests.
- `status`: `active`, `paused`, `blocked`, `concluded`
  or `retired`.
- `priority`: `driving`, `active`, `queued`, `bench` or
  `someday`.
- `rank`: integer ordering within the sibling set
  (within the same priority and parent). Lower wins.
- `started`/`updated`: YYYY-MM-DD.
- `due`/`eta`: optional dates.
- `aliases`: list of objects with `type` and `value`,
  recognised by the refs library. Common types are
  `github-issue`, `github-pr`, `github-repo`,
  `slack-message`, `slack-thread`. For backward read
  compatibility, bare `type:value` strings are also
  accepted on parse and normalised on write.
- `sessions`: list of pi sessions that have driven this
  quest. Each entry has an `id` plus optional `name`,
  `cwd`, `started` (ISO timestamp) and `status`
  (`active` or `detached`). The workflow maintains the
  list as sessions attach. A bare string is read as an
  id-only session for compatibility with older files.
  Only persisted sessions are recorded: an ephemeral
  `pi --no-session` run (a subagent, or a council's reviewer)
  is never attached, so it cannot leave a log-less
  phantom. An attached session may also carry a captured
  identity so its liveness can be probed rather than
  guessed: `instanceId` (minted once per pi process),
  `process` (`hostId`, `pid`, `startToken`, guarding pid
  reuse and remote hosts), and `terminal` (`driverId`,
  `value`, optional `scope` and `hostId`, a probeable
  handle to the pane; `hostId` is the host the terminal
  was captured on, so a pane stays probeable even when no
  process identity was recorded). All three are optional; a legacy record without
  them still reads by activity recency. Loading a quest detaches the session from the
  quest it is leaving, and reconciles membership by
  detaching the session from any other quest that still
  lists it active, so one session reads `active` on at
  most the quest it is on even after a lost state or an
  earlier run left a straggler; it also drops any
  detached entry whose session log no longer exists. Liveness
  is observed when read, never stored: `show`, `sessions` and
  `recent` derive each session's state from a read-time probe
  of its recorded process and terminal, one of `live`, `idle`,
  `dead`, `detached`, `conflicted` or `unknown` (a session on
  another host or one the probe could not reach reads
  `unknown`, never a false `dead`). They also show a relative
  last-active age and mark the session a reopen would resume.

- `verify`: optional shell command the verification
  workflow runs to check work on this quest, in
  preference to a project script. Use it to scope the
  check to the subdirectory or zone the quest touches,
  e.g. `verify: pnpm test lib/lsp`.
- `needs`: optional list of what the quest's sessions need
  of a machine, each in mycelium's words (`reach=home`,
  `system=macos`; the kinds are `machine`, `system`, `arch`,
  `reach`, `accelerator` and `tool`, each as `kind=value`, and
  `cloud` alone for any machine a provider made). Set and
  cleared with the quest tool's `need-add` and
  `need-remove`, which refuse a word the node would not
  take, never by hand. `spawn` given neither a machine nor
  needs places the session where the node puts work with
  these. A subquest says its own: it takes none from its
  parent.
- `budget`: optional name of the budget the quest's model
  calls draw on, such as a project's team token. A subquest
  without one draws on its nearest ancestor's, so naming the
  top of a tree covers it; `none` draws on the session's
  default whatever the quests above say. Set with the quest
  tool's `budget` (`ref` the name, `none`, or `inherit` to
  take it away), never by hand. What a name means is a budget
  provider's to say; a name none knows leaves the session on
  its default.

Documents under a quest carry their own smaller
frontmatter:

```yaml
---
id: PLAN-20260603-BBB222
kind: plan
quest: QEST-20260603-AAA111
stage: draft
updated: 2026-06-03
---
```

## Body Sections

Every quest README has four mandatory sections, in this
order, with their canonical emoji:

- `## 📜 Summary`: one paragraph, being what this quest is and
  why it exists.
- `## 🧭 Purpose`: why now, what good looks like, scope.
- `## 🎭 Cast`: the people involved, as role-prefix
  bullets (see below).
- `## 🌄 Journey`: one line pointing at the quest's
  Journey files in `attachments/journey/`, where the
  dated bullets live, newest at the top (see below).

Four optional sections, added when there's something to
say:

- `## 🎯 Milestones`: GitHub task-list bullets that drive
  the status line's progress mark.
- `## 🔥 Spirit`: the stable north star that survives
  deviation.
- `## 🏆 Outcomes`: what landed when this quest
  concluded.
- `## 🏰 Context`: background that doesn't fit elsewhere.

## Cast Bullets

Cast bullets use a role-prefix convention. Each bullet
starts with a bolded role keyword and a colon, the
person's name or handle, and optional prose:

```markdown
## 🎭 Cast

- **owner**: Joel Gerber. Coordinates the investigation.
- **reviewer**: @xiao.li. Gates the auth changes.
- **originator**: @chao.duan. [Slack 2026-05-06](url).
- **collaborator**: Natalia Maximo. Owns the auth side.
- **stakeholder**: Mark Dorison.
```

The role vocabulary is open; the recommended starter set:
`owner`, `reviewer`, `originator`, `collaborator`,
`stakeholder`, `reporter`, `handed-off-to`,
`handed-off-from`, `consulted`. New roles work for free;
the tool indexes whatever keyword it sees.

The structured prefix is what lets `quest who Joel` answer
cross-quest questions like "Joel owns three driving
quests" without fuzzy regex on prose.

## Journey Entries

The Journey lives in files of its own, so a session reading
the README to learn what a quest is for doesn't pay for its
whole history. Each machine that writes a quest adds to a
file of its own for the day,
`attachments/journey/YYYY-MM-DD-from-MACHINE.md`, so two
machines writing one quest never write the same file. They
are read as one Journey, ordered by when each entry was
written, together with the `JOURNEY.md` beside the README
that held the Journey before, which is still read and no
longer written. The README's section holds only the pointer. An
attachment the Journey cites is kept by the backup like one
the README cites. Write entries with the `journal` action,
never by hand; `show` reads the newest back.

Journey bullets are dated and chronological, newest first:

```markdown
# 🌄 Journey

- **2026-06-04 14:20 -04:00**: Reproduced the 401 locally
  with a stale auth token. Filed shop/world#47282 with the
  trace.
- **2026-06-03**: Created the sidequest from Ahmad's
  report.
```

Each entry is a bullet. Its stamp is bold-wrapped: the day,
the minute and the offset from UTC as the writing machine's
clock has them, `YYYY-MM-DD HH:MM +HH:MM`, which is what
orders entries two machines wrote; an older entry holds the
day alone. Prose follows after the colon and can wrap onto
subsequent lines (indented).

The Journey is the rich narrative log; the `status` field
is a coarse enum. The tool synthesises status prose on
demand from frontmatter plus recent Journey entries.

## Inline Links and References

Anywhere in the body, you can:

- Link freely with `[text](url)`. The tool indexes any
  URL the refs library recognises.
- Reference other quests by bare id: `QEST-20260601-XXX`.
- Reference documents by their id: `PLAN-20260603-YYY`.

There is no typed-link taxonomy. The relationship is in
the prose; the tool surfaces inbound references on `quest
show` as Echoes.

One lightweight sigil is recognised: an id preceded by
`→` reads as "this quest produced that one," and `quest
show` lists it under `Produced by:` rather than
`Referenced by:`. The natural prose is
`- [ ] Synthesize findings → BRIF-20260605-CCC333`. A
bare id stays a reference; no schema change is needed.

## Document Templates

Each document kind has a starting set of sections that
`draft` writes. The author overwrites the guidance
text immediately.

- **plan**: Spirit, Context, Approach, Work, Open
  Questions, Discovery & Deviations. See the
  planning-guide skill for the full methodology.
- **research**: For the Reader, Question, Method,
  Findings, Verdict.
- **brief**: For the Reader, Audience, Ask, Background,
  Recommendation.
- **report**: For the Reader, What Happened, Outcomes,
  Lessons.

### For the Reader

A research, brief or report opens with a section for
someone who reads only that section and stops. Joel found
a research document "barely readable" on 30 November: its
answer sat under pages of method. The section holds, in
this order and in plain words:

1. **Asked:** what was asked, in a line.
2. **Answer:** the short answer, in a few plain lines.
3. **Why:** the reasons, as numbered plain claims, each
   one a sentence a reader can check.
4. **Shown:** what was checked, and how.
5. **Not shown:** what wasn't checked, and why.
6. **Can't do:** what the answer can't do or doesn't
   cover.
7. **Next:** what happens next, and who does it.
8. **Needed from you:** what the person must do or
   decide, or "nothing".

Keep it to a screen. Name no ids, paths or code a reader
would have to look up, and define a term before using it.
Every claim in it must be backed by the detail below,
which keeps the method, the evidence and the numbers. When
the findings change, rewrite this section to fit them,
rather than adding to it. A plan doesn't have this
section: it is worked from rather than read once, so it
opens with its Spirit.

Section names are guidance, not contract. Only the
frontmatter (id, kind, quest, stage, updated) and the
GitHub task-list checkboxes are parsed.

## Voice

Quest content is prose for people. Follow the prose-standard
skill for voice, spelling and punctuation rules across
every section.
