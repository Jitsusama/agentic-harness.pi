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
  - A hard reset, a checkout of every path, a forced branch
    delete and a forced clean run by default, each behind a
    step that keeps what it throws away. See
    [A Copy Kept First](#a-copy-kept-first).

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

- Before a reset, a checkout, a restore or a forced switch it
  keeps the uncommitted work in tracked files, staged or not, as
  `refs/kept-aside/<run>/work`. That is a stash commit no stash
  list names. Where no stash can hold it (the index is unmerged,
  there is no commit yet, or a file is flagged assume-unchanged,
  which a stash never looks at) it is a commit of the tracked
  files as they stand, and what was staged and differs from the
  file is not in that one.
- Before a forced branch delete it keeps each branch's tip as
  `refs/kept-aside/<run>/branch/<name>`, a branch named as
  `@{-1}` under the name git reads it as.
- Before a forced clean it moves what the clean would remove
  into `kept-aside/<run>/` in the repository's own folder,
  laid out as it was, and the clean then finds nothing left.
  What would go is what `git clean -n` lists for the same
  words, so ignored files, excluded names, named paths and a
  repository inside this one are judged by git. Every name is
  read before any is moved. A clean that is a dry run moves
  nothing. A worktree's files go to the folder of the
  repository it belongs to, which outlasts the worktree, or to
  the worktree's own entry where that folder can't be written,
  as inside a fence, and the step says so. Only its owner can
  read the folder, and it is named before the first move. An
  untracked `.gitignore` is copied and left for the clean to
  remove: moved, it would stop ignoring, and the clean would
  remove what it ignored with no copy kept.

It prints what it kept and the command that brings it back,
with the one that brings a single file back
(`git checkout <ref> -- FILE`), since a stash is not applied
over a file that has changed again. The result of the call names
`git for-each-ref refs/kept-aside`, which lists every copy.
Where the tree is clean it keeps and prints nothing. Where a
copy can't be kept it fails with git's own reason, and the git
command after it does not run. What follows that command after
a `;` or a newline still runs, as it would after a git command
that failed.

The step goes only before a plain `git` step: first on the
line or after `&&`, `;` or a newline. After `||`, a pipe or a
lone `&`, under a variable set for it alone, inside a
substitution, a group or a loop, or fed a heredoc, the command
is refused every time, and the refusal says what it gives and
the shape that runs. So is one with a word the shell reads
anew each time, a substitution or `$RANDOM`: the step is
handed the command's words as written, and such a word would
name one thing to keep and another to throw away. A comment
after the command is left where it is and not handed on.

Every command on the line that can't be brought back must take
the step, or the line is refused whole: a reset that could
take it beside a force push with no lease to give is not run.

A restore, a checkout of paths or a forced one, a forced
switch and a reset that merges throw away uncommitted work
too, in the files they name. They were never refused and are
not now. The same step goes before each where it can, in block
mode as well and beside a force push that is leased, and where
it can't they run as written, as they did. Where the step runs
and can't write its copy, the command is not run and the step
says why: what that gives is that nothing is thrown away with
no copy kept.

A checkout names a branch or a path in the same place, so a
word that is a path in the folder the command runs in is read
as a path, and so is one the shell works out: a variable, a
pattern, a word in quotes, braces with a comma or a range
between them, a tilde or a colon it opens with. That folder
is the session's, then
wherever a plain `cd` to an unquoted path that is there moves
the line; after any other move every word is read as a path,
and so it is past a `cd` after `&&` once the run of `&&` ends,
since that `cd` may not have run.
That keeps a copy too often, never too seldom. One given an
option of git's own before its verb (`git -C`) takes no step.

Beside one of those a clean takes the step too, forced or
not, and the step asks git which removes anything: for one
that only lists, or one with no force, it moves nothing,
unless git's own setting (`clean.requireForce`) lets a clean
go with none. A clean alone with no force is not read at all,
and one with a pattern the shell reads runs as written.

The result of a call, and what the person is shown, count the
commands on the line that throw work away and ran as written,
with no copy, being written where no step can go; where there
is none they say nothing of it. Where another session has
unsaved work in the checkout, a line is let through as kept
first only where each command on it that throws work away has
its own step, in whichever checkout it runs; a `cd` that may
not have run leaves every checkout word after it read as a
path there too.

A copy holds whatever the files held. A secret pasted into a
tracked file and then restored away stays in the repository
until its ref is removed (`git update-ref -d REF`) and git
prunes what no ref holds.

A forced clean is not run, and nothing is moved, where git
writes a name it would remove in quotes (one holding a tab, a
quote or a backslash), since such a name can't be read back
for certain, where a path lies above the folder the clean runs
in, or where git is pointed at a tree that folder is not in.
The step says which, and what to do.

A clean with a pattern the shell reads among its words
(`git clean -f *.o`) is refused: the shell would read it once
for the step and again for git, after the step had moved what
it matched, and the second reading can hand git the pattern
itself, which reaches into folders. In quotes git reads it
both times, and it runs.

Not kept: untracked files a reset or a forced checkout
overwrites, and what a stash does not hold, such as a
submodule's own uncommitted work. Nothing removes a kept ref;
`git update-ref -d` does once the copy is no longer wanted.
Nothing removes a folder under `kept-aside/` either, so what
a clean of build output moved stays on the disk until that
folder is removed.
