# GitHub CLI Interceptor

Enforces the `github-cli-convention` skill's formatting
rules. Blocks gh pr/issue commands whose inline body the
shell would mangle, and says the form to use instead.

These refusals belong to the `github-cli` guard, a redirect that
blocks by default. See
[guard-policy-workflow](../guard-policy-workflow/README.md).

## What It Catches

- `gh pr/issue create/edit` with `--body` instead of
  `--body-file -` with heredoc
- `gh pr/issue create/edit` with `--body-file -` but no
  heredoc to feed it (would hang waiting for stdin)
- `gh pr/issue create/edit` with an unquoted heredoc
  delimiter (`<<EOF` instead of `<<'EOF'`), which allows
  shell variable expansion to corrupt the body

## What It Allows

- `gh pr/issue create/edit` with `--body-file -` and a
  quoted heredoc (`<<'EOF'`)
- `gh pr/issue create/edit` with `--body-file <path>`: the
  file is read for the content gates and sent from a copy
  that ends with the attribution footer
- `gh pr/issue create` or `edit` with labels, assignees,
  projects or milestones (reviewers are the council-first
  guard's to turn down)
- `gh pr/issue create` with structural flags (`--base`,
  `--head`, `--draft`, `--repo`)
