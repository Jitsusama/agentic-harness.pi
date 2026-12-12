# Status Line Extension

pi's one line along the bottom, in the language of a shell prompt: where
pi is working, told from its root, and the branch at the right with git's
notation for its changes. Each field shows only while it's true, and they give way a step at a
time as the terminal narrows.

## Layout

```
settings/modules/neovim  rebase ◆◈◇  claude-opus-5-5 high     ⚑  ◑ 45.2k ∂ $0.04 Σ $1.23  main *? ↑2
└──────────────────────── left ─────────────────────────┘     └──────────── right ─────────────┘
```

Fields are two spaces apart and a mark sits one space from its words, so
each reads with its own.

**Left:**

- Where pi is working, told from the nearest root: the root's name in
  text, the folders between muted, the folder itself strong. Outside a
  root it is told from home as `~`, and outside home from `/`, muted.
- What git is in the middle of: a rebase drawn as its steps (a count past
  eight), a merge, pick, revert or bisect by name, the step under way in
  the warning colour, or the alert's while a conflict waits.
- The model, muted, with how hard it thinks: the thinking mark in its
  level's colour, then the level's word. Nothing while thinking is off.

**Right:**

- Each extension's mark, whole, never cut.
- The panel's height, only while it isn't the usual one.
- Context, marginal cost and session total, as one meter.
- The branch, muted, then git's notation, as its short status and the
  usual prompts write it: `*` for changes not staged, `+` for staged and
  `?` for untracked files, run together, then `↑N` for commits ahead of
  its upstream and `↓N` for behind, run together. A tree clean and in
  step shows the branch alone.

A field that gives way goes without a trace. A mark saying only that
something is missing would be one more to learn, and a wider window shows
the field again.

## Where It Learns the Folder and Git

A machine whose prompt tells folders and git can write `where.json` into
`~/.config/pi/agentic-harness.pi/status-line/` (under `XDG_CONFIG_HOME`
when it is set), so the two agree:

```json
{
  "engine": "/path/to/gitstatusd",
  "roots": ["zone.nix", ".git"],
  "marks": { "branch": "\uf418" }
}
```

- `engine` answers git's state in gitstatusd's protocol. It is started the
  first time it's needed and kept, and asked again only when something may
  have changed the answer: the session starting, a tool finishing, a shell
  command, the agent settling, pi seeing the branch move. Nothing polls.
  A program that can't start, or ends before it answers, isn't started
  again. The file is read again at each question, so when a switch names
  a new engine, a running pi moves to it at its next question rather than
  keeping the old one until it reloads.
- `roots` are the files or folders that mark a root; the nearest folder
  holding any of them names it.
- `marks` are drawn by meaning: `branch`, `more`, `complete`, `active`,
  `pending` and `thinking`. A mark left out takes the package's own, an
  empty one draws the words alone, and one the line doesn't draw, such as
  a prompt's `unsaved` or `unpushed`, is left unread. Git's notation is
  git's own, not a mark, so no machine changes it.

Without the file a folder is told from the nearest `.git`, and the branch
is pi's own, with no notation.

## What an Extension Puts Here

The line never cuts an extension's status: each goes in whole, or
gives way whole, in the order below. So each status costs the columns
it asks for, on a line every extension shares. A status wider than a
mark (six columns: a glyph, a space and a short count) is words, and
gives way before anything of the line's own.

A status here is therefore a mark, from the one table in
`lib/ui/footer-mark.ts`: a glyph in the colour of how much it wants
you, and a quiet number beside it only when the number tells you
something. It shows only while its state holds, and its detail is one
step away in the command that owns it. Words never go here, and text
never carries the colour.

| Mark | Says | Detail |
| ---- | ---- | ------ |
| `⚑`, muted | guard modes are overridden this session | `/guards` |
| `☾`, muted, or warning with a count | away; the count is calls held for your return | listed when you come back |
| `⧗`, muted | background work is running | `/jobs` |
| `✕`, error, with attempts | verification fails | the verify tool |
| `↻`, warning, with the try | a model call failed, and it tries again | the notice above the editor |
| `⇄`, muted | the session runs a tree, not the install | `/harness` |
| robot, dim, or warning or error with a share | the budget it spends; the share shows once an allowance runs low | `/budget` |
| bell off, muted, with a count | mesh quiet; the count is peer notes kept off this screen | ctrl+o, `/mesh quiet` |

A quest says nothing here: its kind and status glyphs lead its own
line above the editor, and its id ends that line. A subagent fleet says nothing here either,
since its board is docked for as long as a summary would show.

## Degradation Order

As the terminal narrows, each step is taken in turn, keeping the ones
before, until the line fits. Joel, 11 November, at 76 columns, when
only the folder's name showed in his status bar: "early on i defined
the requirement of gracefully handling small screen widths. this is
not that." Statuses written as words, and marks never given up, had
left nothing to take but the whole line.

1. Any extension's status written as words goes.
2. The session total goes.
3. The branch keeps its start and end, the more mark between.
4. The folders between the root and the folder become the more mark.
5. Context in tokens becomes a share (`45.2k` to `23%`).
6. The model takes its short name (`claude-sonnet-4-20250514` to
   `sonnet-4`).
7. How hard it thinks goes.
8. The branch goes to its mark, keeping git's notation after it.
9. What git is in the middle of goes to its mark.
10. The path goes to the folder's name.
11. The model goes.
12. The extensions' marks go, one at a time, the last first.
13. The panel's height goes.
14. The branch goes, with git's notation.
15. The folder's name keeps its start and end.

The rate is never given up: it is the one reading here that changes what
to do next. When nothing else fits, the folder's name stands beside it,
kept to the room by its middle; only where the two can't share the line
is the name all that's left.

## Said for a Window That Frames the Session

A window that shows a session inside a frame of its own draws a line
of its own under it, and Joel read two, one over the other: "i have
a lot of details as part of pi and not part of the vi interface
still" (12 December 2026). So each time the line is drawn its fields
are also said on pi's bus (`lib/internal/session/footer.ts`), and
the mesh keeps them in the session's presence as `footer`, for such
a window to lay out itself (`parts.ts`).

Each field is one part: its words at their widest, colours taken
out, and a rank from 0 to 255. The part of the greatest rank gives
way first, and of two ranked alike the later, a right side's after
a left's. The ranks keep the order above for the steps that take a
field away whole:

| Field | Side | Rank |
| --- | --- | --- |
| An extension's status written as words | right | 250 |
| The session total | right | 240 |
| How hard the model thinks | left | 160 |
| The model, by its short name | left | 110 |
| An extension's mark | right | 100 |
| The panel's height | right | 90 |
| The branch, with git's notation | right | 80 |
| What git is in the middle of | left | 60 |
| Context and the rate | right | 10 |
| Where pi works | left | 0 |

The steps that only shorten a field have no rank, since a reader
that can't fit a part leaves it out. So the two longest are said
short: where pi works takes the more mark for its middle folders
past 28 columns, then its name alone, and a branch keeps its
start and end past 32 characters. Where pi works gives way last,
so said wide it would push the meter out of a narrow window,
where the line itself shortens the path to keep the rate. A
branch or a folder named with a credential is said without it,
scrubbed before it is cut.

The parts are said when they change and no oftener than once in
five seconds, a run of changes as its first and its last, since
context moves with every message and each saying writes the
session's presence.

A status longer than 640 characters is left out of the parts, and
a parked session's presence holds no footer, as an ended one's
holds none: its pi has gone until it is woken.

`drawn` says whether pi draws the line itself. It is always true
for now: pi keeps its line, so no window is ever left with none.
Standing pi's line down where every window on the session draws
its own is the next step, and is not built.
