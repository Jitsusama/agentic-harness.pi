# PR Guardian

Gates `gh pr create` and `gh pr edit` commands, showing the
formatted PR description (title + body) for your review before
execution.

## What It Does

When the agent runs a `gh pr create` or `gh pr edit --body`
command, PR Guardian intercepts it. The `pr` guard redirects by
default: the command runs and the title and body appear in the
transcript. Switched to block (`/guards pr block`), it presents
the content in a review gate with four options:

- **Approve**: execute the command as-is (or with edits).
- **Edit**: open an inline editor to modify the title and body.
- **Steer**: provide feedback and send the agent back to revise.
- **Reject**: block execution entirely.

The `sections`, `titles`, `prose` and `host` form guards refuse a
body, title or host that breaks the convention, whatever mode
`pr` is in. See
[guard-policy-workflow](../guard-policy-workflow/README.md).
The `sections` guard holds a body to its headings and to its
shape: the word, sentence, code-span and bullet limits the
`github-pr-format` skill sets for each section.

## Our Council First

The `council-first` guard refuses a shell `gh pr` that puts a
change in front of people: `gh pr create` without `--draft` or
with `--reviewer`, `gh pr ready`, and `gh pr edit --add-reviewer`.
Its refusal names the `review_offer` action that makes the same
move, which goes ahead once a council of ours has read one of
the change's own commits, or was started on it within two hours. A draft with no reviewers,
`gh pr ready --undo`, `gh pr create --web` or `--dry-run`, and
every other `gh pr` pass through.

It reads flags as gh does, so `--draft=false` is no draft and
`-fdr evan` asks a reviewer, and it sees through `timeout`,
`env` and the like. A `gh pr` in a subshell or control flow is
asked for in a simpler form. It doesn't read `gh api` calls, a
command quoted for another shell (`bash -c '...'`), or gh
aliases. It runs before the description panel, so nobody reads
a description for a create it then refuses.

## A Post Goes by the Review Tools

The `posts-by-the-tools` guard refuses a shell `gh` or `dt` that
posts on a change: `pr review`, `pr comment`, `pr resolve` and
`pr unresolve`, and an `api` call that writes to a change's
reviews, comments, replies or reactions, or holds a GraphQL
mutation that does. Every session posts under the person's own
account, and the review tools post there only on the person's own
change, a listed author's, or a review the person asked for
themselves (`extensions/review-integration/posting.ts`); the shell
knows none of that. Its refusal names the tool that makes the same
post: `review_draft` for a review, `review_say` for a comment, a
reply, a resolution or a reaction. On 6 December two reviews went
out through `dt api` past the tools, on a ruling made for that
night alone.

A `--help`, every read, an `api` call with no writing method and
every other `gh` and `dt` pass through. It sees through
`timeout`, `env` and the like, and asks for a simpler form of
one in a subshell or control flow. It doesn't read a command quoted
for another shell (`bash -c '...'`), aliases, `gh issue comment`
on a change's number, or a post made with `curl` or another
client.

## The Audit After Publishing

A form guard switched to off or redirect, or one that relents on
a repeat, lets a description through that breaks its shape. So once a
`gh pr create` or `gh pr edit` has run, the guardian reads the
description it published and, when it is out of shape, tells the
agent in the same run to fix it with `review_offer edit`. It never
blocks, since the command has already run, which is why it works
in every guard mode. Each description's problems are said once.
`gh api` calls that write a body are not read.

## Supported Command Formats

- `gh pr create --title "..." --body-file - <<'EOF'...EOF`
- `gh pr create --title "..." --body "..."`
- `gh pr edit N --title "..." --body-file - <<'EOF'...EOF`
- `gh pr edit N --body "..."`

A title-only edit (e.g., `gh pr edit N --title "..."`) is gated
on its title. Commands with neither a body nor a title (e.g.,
`gh pr edit --add-label`), and bodyless creates, pass through
without a gate.
