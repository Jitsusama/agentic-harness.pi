# Shell Habit Interceptor

Catches four shell habits the harness's standing rules forbid, as the
command runs, since saying the rules in the prompt did not stop them.
On the first day of 2026-W44, 14 of 17 active sessions cut build or
test output with tail or head, 13 waited with sleep, and 5 ran
`git stash`.

- **A trailing `| tail -N` or `| head -N`** on a build or a test run
  (vitest, cargo, pnpm, nix build, changed-checks and the like) is
  dropped without a word. Pi keeps the end of what a command prints and
  saves the rest to a file, so the pipe only held the output back until
  the command ended, and hid the command's own exit status.
- **`stash`** lets a `git stash` that saves work run, and its result
  says that no other session and no quest can see a stash, how to bring
  it back, and that work to be found later belongs on a branch. Until
  2026-12-08 it refused the command once and let the same command
  through when sent again, which held work the person asked for until
  a second word. Set to `block`, it refuses every time, pointing at a
  branch and `work record`, or a copy in `$TMPDIR`. Reading or
  restoring a stash (`list`, `show`, `pop`, `apply`) goes ahead.
- **`sleep`** sends a call that sleeps ten seconds or more to the
  background, as if it had been sent with `background: true`, and its
  result says so in one line. Until 2026-12-06 it refused such a call;
  of 546 refusals in the week before, 436 came back with the sleep
  dropped and 71 sent to the background, a turn each spent on what the
  guard can do itself. Where the call can't be handed off (a subagent,
  a print or json run, or a session with no job host), it is refused
  as before, and it is sent back only once the shell's other checks
  have passed. Set to `block`, it refuses as before. A short
  sleep between polls goes ahead, and so does any sleep in a call
  already sent with `background: true`, which holds nothing: on
  2026-11-07, 828 of the 872 sleeps agents sent again past the guard
  were in such calls. A pause that spins a
  core is refused wherever it runs: a `read` fed from `/dev/zero` or
  `/dev/urandom`, or `yes` into `/dev/null`. On 2026-11-12 one
  background watch paused with `read -t 120 < /dev/zero` and held 82%
  of a core for 28 minutes, where a sleep would have rested.
- **`shell-edit`** lets a redirect, `tee`, `sed -i`, `perl -i`, or
  a `cp`, `tar` or other copy onto a file git tracks run, and its
  result names the files written and points at the edit and write
  tools. A shell
  rewrite skips the edit path and leaves the language server answering
  from a stale copy; the learning sensor saw it in 45 sessions in the
  week to 2026-10-26. Until 2026-12-08 it refused the command once and
  let the same command through when sent again, which held work the
  person asked for until a second word and told the session nothing
  the result can't say. It is said only once the checks after it
  have let the call through, and the person sees it as said, not
  fixed, since nothing was changed. Set to `block`, it refuses
  every time.
  Each target is placed where the command's own
  `cd` puts it, and a new file, scratch or `/dev/null` goes ahead. So
  does a `touch`, which changes when a file changed but not what it
  holds: from 4 to 8 November, 15 of 38 overrides were one, made to
  have cargo rebuild.
- **`mixed-turn`** refuses one call that runs VM work beside other
  heavy work, such as `changed-checks --no-vm` and then `run-subtests`,
  and prints the split: each step its own call, the VM work last. The
  machine queue gives a call one turn, as its heaviest step, for its
  whole length, so the build held a VM slot the whole time: 32 of 41
  VM-test jobs did on the night of 2026-10-28, 9.6 of 10.6 slot hours.
  One build naming VM checks among others is one step, and goes ahead.

`mixed-turn` redirects: the agent hears what to do instead, and
sending the same command again goes ahead. Every check here
reads the command with heredoc bodies and quoted text stripped, so a
script or a message that only mentions one of these is left alone. The detectors are in
[`lib/internal/shell/shell-habits.ts`](../../lib/internal/shell/shell-habits.ts).
