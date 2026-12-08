# Guard Policy Workflow

One control for every guard in the package: the guardians, the
interceptors, the quest gates and the confirmation gates on the
review, Slack and Google tools.

## Modes

Every guard has one of three modes:

- **block**: an approval opens its panel; any other guard
  refuses every time, naming the form to retry with.
- **redirect**: a refusal reaches the agent in its own tool
  result, with what is wrong and the form to retry with, so it
  learns rather than repeating the mistake. When the agent is
  sure the guard is wrong, it makes the same call again,
  unchanged, and the call goes through; the transcript shows the
  override. The override is spent then, so the same mistake made
  later is said again. An approval goes ahead and shows you what
  its panel would have.
- **off**: the action goes ahead, and what the guard saw
  appears in the transcript as a guard report. A report is a
  session entry, not a message, so it never reaches the model
  and costs nothing in context. Nothing a guard sees is silent.

There used to be a `report` mode, which let a refusal through and
told only you. The agent never heard it, so it made the same
mistake on the next call. `redirect` took its place as the
default, and a saved `report` setting is read as `off`, which
does what report did.

While you are away (see [away-workflow](../away-workflow/)), an
approval that blocks holds its call instead of opening its panel:
nothing is sent, the agent is told it is held, and the report says
"held for your return". Nothing is approved by your coming back;
a call still wanted is made again and asks as usual.

A panel nobody answers in 10 minutes is taken back, and its call is
refused, not held: the report says "refused, nobody answering", and
nothing is kept for later (away-workflow's README says the whole of
it).

## Defaults

The rule behind the defaults is that a guard blocks only where a
mistake reaches somebody else or cannot be undone, or where the
refusal tells the agent exactly what to do instead:

- Approvals over this machine and changes you own redirect:
  `commit`, `pr`, `issue`, `review-offer`, `review-say` and
  `review-publish` go ahead and show you what they would have
  asked.
- Approvals that reach other people block: `slack`, `google`,
  and `mesh-end-hold`, which asks before a session ends
  another session's hold on your word. `slack` is pinned: no
  setting lowers it, so each message needs your yes at the
  screen, and `/guards` lists its source as `pinned`.
- Form guards block: each names the one right form to retry
  with, and a PR, issue or commit that reaches other people is
  held to it. A form guard whose refusal is a judgment
  redirects instead: what it misjudges goes when sent again
  unchanged.
- Safety blocks only the irrecoverable: `history` redirects.
  `history-destructive` leases a bare force push, keeps a copy
  of what a hard reset, a checkout of every path, a forced
  branch delete or a forced clean throws away and lets it run,
  and refuses one written where no copy can be kept first: sent
  again, it is refused again. `production-cloud`
  blocks a shell command that deletes, or changes access or keys,
  in a production cloud project your settings name, records its
  other changes, and is pinned like `slack`.

Two guards are exceptions. `git-cli` splits chained commands so
each panel sees one command, so it follows `commit`, `pr` and
`issue`: it blocks when any of them blocks and is off
otherwise, since a chain no panel will read needs no splitting.
`quest-untracked-tree` redirects by adopting the tree the write
lands in, which is all its refusal ever asked for.

`/guards` lists every guard with its class, mode, where the mode
came from and what it last did. Under a guard that reported in the
last week it says how often it refused, fixed, said what it saw
on a call it let run, was overridden or let a call through, over
the last 24 hours and the last seven days,
each on a line of its own. The panel opens, before the first guard,
on the same for every guard together and on the five guards that
made most reports in the week, of any kind, those this session
declares none of among them, with how many more guards it leaves
out. What the counts say is wrapped at the panel's width, never
cut. Where the tally began inside that week it says the first day
counted, and where this session can't write the tally, as a pi
started inside the fence can't, it says that its guards are not
counted. Those
counts are of every session on the machine, not only the one
asked: each report is also added, as it is made, to a tally kept
a file a day under the package's state folder
(`guard-policy-workflow/tally`), holding the guard, what became of
the call, the mode the guard was under, the session and the time,
never the call itself. The folder and its files are the account's
alone to read. A day's file goes after thirty days. A
refusal that makes no report is not counted.

A commit message `work record` turns back is counted under the
guard that holds the form on the shell's road: `commit` for the
commit format, the subject's length included, and `prose` for the
prose. The tool refuses these by itself, whatever those guards'
modes.

A proposal `review_offer` turns back is counted under the guard
that holds the form it broke: `sections` for the description's
shape or a section left out, `titles` for the title, `prose` for
the prose, one for each it broke. The tool refuses these by itself,
so each is counted whatever that guard's mode, and its row in the
tally carries a mode that did not decide it. Sections given beside
a body, and an edit whose current description has no sections to
keep, are the call's shape and are not counted.

A post refused on a change the person did not write is counted as
refused under the guard of the tool that would have posted,
`review-say` or `review-publish`, whatever that guard's mode. A
draft the person's own typed word let go is counted under
`review-publish` as let through.

In a shared host, overrides, redirect memory, reports and last outcomes
belong to the conversation. Turning guards off in one does not change
another. Declarations and package config remain shared; plain pi keeps
its existing process-local policy.

## Setting Modes

A mode can be set for a guard by name, for a group (`git`,
`github`, `format`, `review`, `send`, `quest`), for a class
(`approval`, `form`, `safety`) or for `all`.

```text
/guards                      list every guard
/guards commit block         ask before every commit, this session
/guards review block         ask before every review write
/guards all off              let everything through, with reports
/guards reset                drop this session's settings
```

A session setting is saved in the session and restored when it
resumes. While any is in force, the footer shows a quiet flag,
`⚑`, with a count once there is more than one; `/guards` says
which, since each of its rows names where its mode came from.
For a standing setting, put a `guards` section in the
package config at `~/.config/pi/agentic-harness.pi/config.json`:

```json
{
  "sections": {
    "guards": {
      "modes": { "approval": "block", "slack": "block" }
    }
  }
}
```

A mode is resolved from the session first, then the config, then
what a guard follows, then its default. Within a layer the most
specific key wins: a guard's name, then its group, its class and
`all`. A session setting beats the config even when it is
broader, since it was said more recently.

## Without This Extension

Each extension declares its own guards when it loads, from one
catalogue in `lib/internal/guardian/guards.ts`, so the defaults
hold with or without this extension. What this extension adds is
the `/guards` command, the config section and the transcript
entries; without it, reports are dropped. A guardian from another
package that declares nothing keeps blocking, as it did before
the policy.
