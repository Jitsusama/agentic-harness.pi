# History Guardian Extension

Intercepts git commands that rewrite history or discard work,
as two guards, one per severity. Each segment of a chained
command is judged on its own, and text inside quotes (a commit
message, say) is never mistaken for a command.

## What It Does

- `history` covers what the reflog can undo: `git rebase`,
  `git stash drop` and `git push --force-with-lease`. It
  reports by default, so the command runs and a note appears
  in the transcript. In block mode it asks first.
- `history-destructive` covers what cannot be undone:
  `git reset --hard`, `git clean -f`, a bare `git push --force`,
  `git branch -D` and `git checkout -- .`. It never asks.
  - A bare `--force` push is rewritten to `--force-with-lease`
    and run, with a note saying so.
  - A hard reset, a checkout of every path and a forced branch
    delete run by default, each behind a step that keeps what
    it throws away. See [A Copy Kept First](#a-copy-kept-first).
  - A forced clean is refused every time with the safe form
    named, since its untracked files are kept by no ref.

Set to block with `/guards history-destructive block`, the
guard refuses all of them but the force push, as it did before.
Set to off, they run as written and the person is told. See
[guard-policy-workflow](../guard-policy-workflow/README.md).

## A Copy Kept First

Refusing a hard reset held work the person had asked for and
handed it back to them to run by hand. What the refusal gave
was that no work went with no copy kept, and a copy gives that
without the refusal.

So the command is rewritten with a step before it, joined by
`&&`, and left as written after it (`aside.ts`). The step
(`aside.sh`) runs in the same folder with the same words:

- Before a reset or a checkout it keeps the uncommitted work
  in tracked files, staged or not, as
  `refs/kept-aside/<run>/work`. That is a stash commit no stash
  list names, or, where the index is unmerged or there is no
  commit yet, a commit of the tracked files as they stand.
- Before a forced branch delete it keeps each branch's tip as
  `refs/kept-aside/<run>/branch/<name>`.

It prints what it kept and the command that brings it back,
and the result of the call names
`git for-each-ref refs/kept-aside`, which lists every copy.
Where the tree is clean it keeps and prints nothing. Where a
copy can't be kept it fails, and the git command after it does
not run.

The step goes only before a plain `git` step: first on the
line or after `&&`, `;` or a newline. After `||` or a pipe,
under a variable set for it alone, inside a substitution, a
group or a loop, or fed a heredoc, the command is refused
every time, and the refusal says what it gives and the shape
that runs.

Not kept: untracked files a reset or a forced checkout
overwrites. Nothing removes a kept ref; `git update-ref -d`
does once the copy is no longer wanted.
