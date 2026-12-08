# Attribution Extension

Injects AI co-authorship attribution into commits, PRs and
issues created through Pi. This makes AI involvement
transparent and helps analytics tooling detect AI-assisted
work.

## What It Does

It attributes the work two ways, by surface.

**Commits** get a git trailer:

```
Co-Authored-By: AI (Claude Sonnet 4 via Pi) <noreply@pi.dev>
```

Commits are attributed by a `prepare-commit-msg` hook, not by
rewriting the command. The hook appends the trailer to the
message file for every commit pi drives, the typed commit and
the cherry-pick, revert, rebase, merge and editor paths a
command rewrite could never see, and it never reshapes the
command. The extension installs the hook in each repo the
session touches and exports `PI_CO_AUTHOR` so child git
processes carry the current model. It leaves a repo with a
custom `core.hooksPath` (husky and the like) alone, and chains
any existing hook rather than shadowing it.

A merge commit the forge writes, which no hook sees, carries the
same trailer: `review_offer merge` sends it beneath the message
the repo's setting asks for, the pull request's title by default.
A squash of the branch's commits, and a rebase, land commits
that have it already; a squash the repo sets to the pull's body
or to nothing gets the trailer too. A merge through GitHub's
merge queue is written by the queue, which takes no message, so
it carries none.

**PRs and issues** get a markdown footer:

```
---
Co-Authored-By AI (Claude Sonnet 4) via [Pi](https://github.com/badlogic/pi-mono)
```

The model name is pulled from the active model at command
time, so each commit reflects the model that was actually
used.

PRs and issues are attributed by splicing the footer into the
body in place, so the leading `cd`, environment assignments
like `GH_HOST` and every other flag survive untouched. A
`gh pr` or `gh issue` create or edit in a shape outside the
supported grammar (wrapped in command substitution, a subshell
or a pipe), or with an unquoted inline body the footer cannot
splice into safely, runs as it was written where no other
guard holds it. Its result then says what went up without the
footer and why, that no content gate read a line in such a
shape, and that an edit of what it made, in a simple form,
puts the footer on: a create is never to be run again. A
wrapped command that sends no body says nothing. Until
8 December 2026 such a command was refused, which turned down
issues the person had asked for as a loop.

Under the defaults that loop is what now runs. A wrapped
`gh pr` create or edit is still refused by the guard on asking
people, and an unquoted inline body by the guard on gh's
shape.

A body the command names by path (`--body-file docs/pr.md`)
has nothing in the command to splice. Its text is copied, with
the footer, to a file of its own under the temporary folder,
and the path in the command is edited to name the copy. The
file the person named is never written to. A file that cannot
be read from here (a path the shell would expand, a file not
yet written, one the session's fence hides, or a device or
pipe) is refused. So is a path on a line that runs anything
but a `cd` ahead of the `gh`, which could write the file after
it was read, and a relative path in a folder the line's `cd`s
leave untold. No content gate read such a body either, so the
refusal is what keeps an unread body from going up, and naming
a file that exists is one step. A path wins over a heredoc
beside it, since `gh` sends the file.

## Load Order

The extension loads before guardians alphabetically
(`attribution` < `commit-guardian`), so you'll see a spliced
gh body footer during the guardian's review panel. A commit
trailer is added by the hook at commit time, so it lands in
the commit rather than the review panel.

## Always On

Attribution has no opt-out flag: a body the footer can join
always gets it. Where it can't, the `attribution` guard decides.
Under `redirect`, its default, a command in a shape the footer
can't join runs, and its result says what went up unfooted; the
person is told once it has a result, so never of a call another
guard refused. Under `block` it is refused with a reason that
asks for a simpler form. Under `off` it runs and nothing is
said to the session. A body file that can't be read is refused
under both `redirect` and `block`, and runs only under `off`.

## Idempotency

If the message or body already contains `Co-Authored-By` with
`AI` (case-insensitive), the extension skips injection. This
prevents duplicate attribution on amended commits or edited
PRs.
