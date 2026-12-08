# Commit Guardian Extension

Intercepts `git commit` commands and shows the commit message
with its validation marks (subject length, body wrap,
conventional format).

## What It Does

The `commit` guard reports by default: the commit runs, and the
message and its marks appear in the transcript. Switched to
block (`/guards commit block`), every commit opens a gate where
you can approve, edit, steer or reject it.

Before that, two guards read the commit:

- `commit-verification` asks the verification workflow, at the
  moment of the commit, whether the tree the commit lands in has
  errors; it checks again rather than remembering. The commit is
  made, and its result names each problem, so a red build is not
  committed unheard. Until 2026-12-08 it refused the commit once
  and let the same commit through when sent again, which held a
  commit the person asked for until a second word.
  `/guards commit-verification block` refuses while the errors
  stand, and `off` stops it checking at all.
- `prose` refuses a message that breaks the prose standard, once.

See [guard-policy-workflow](../guard-policy-workflow/README.md)
for modes and how to set them.
