# Priority Workflow

Keeps pi ahead of the work it starts, and the machine's heavy work
taking turns by the room it needs.

## Why It Exists

pi is something a person works in. The builds, test runs and subagents
it starts are work, and on a busy machine they used to sit in the same
cgroup as pi, so a build pi ran shared the CPU with everything else the
person was using. On one laptop, with sixteen busy threads in an app's
cgroup, a wakeup in pi's terminal waited up to 17.6 ms, against 1.3 ms
once the busy threads sat in an idle cgroup.

## What It Does

Where the machine keeps an idle cgroup for work and names it in
`JOBS_CGROUP`, a path under the account's own systemd user manager such
as `jobs.slice/jobs.service`, every process pi spawns is written into
that cgroup the moment it is spawned, and whatever it starts afterwards
is born there. pi itself stays where it was started.

- **Every spawn.** It wraps `ChildProcess.prototype.spawn`, which every
  asynchronous spawn in the process goes through: the bash tool,
  subagents, language servers and the status line's git alike. A
  synchronous spawn is left alone, since pi blocks on one, as when it
  hands the terminal to an editor.
- **The bash tool's shell moves itself.** A child is written into the
  cgroup just after it starts, and in 200 tries 31 shells had already
  run their first command by then, so what they forked stayed behind.
  `shell-workflow` has the shell write its own pid first, and then all
  200 shells' commands ran in the cgroup.
- **A Mac takes turns too, and places nothing.** It keeps the same queue,
  in the folder `AGENTS_RUNTIME_DIR` names or the account's cache folder,
  where its mycelium node looks, under the same turn rules. That folder
  outlasts a reboot, so a job asked before the boot counts as ended,
  whatever process its pid names now. Its room comes from its kernel's own terms
  (`lib/internal/priority/room-darwin.ts`). Memory waits at
  `kern.memorystatus_vm_pressure_level` warning or worse, while it swaps
  out, or under 20% available. CPU pressure is load past the cores, and
  VMs are its Virtualization.framework or qemu guests. A Mac has no
  cgroups, and a session there already runs at Utility QoS from its
  launchd job, so no job is moved or capped by cgroup, and memory peaks
  go unrecorded.
- **Nothing to set up elsewhere.** Without `JOBS_CGROUP`, off Linux and
  macOS, or outside a user manager, nothing changes. A setting naming a cgroup that
  isn't there is said once, at session start. A child that exits before
  it can move is skipped, and so is one spawned while the cgroup is gone
  for a moment, as it is while systemd starts it again; a cgroup that
  refuses a write is not written to again in that process.

core.nix's slices module makes the cgroup and sets the variable.

- **A turn a person typed goes first on the network.** While one runs,
  the session keeps a file named by its pid in
  `$XDG_RUNTIME_DIR/pi/typed/`, from the person's input until the turn
  it started ends, or the next one when they typed during it. core.nix's
  traffic shaper sends every other pi's requests as bulk. Every call
  sends the whole conversation again, and on 30 October thirty
  sessions doing so filled a 1.4 MB/s upload, so a turn Joel typed
  waited behind them all and hit pi's five minute timeout twice. Node
  can't mark its own sockets, so the file is the whole contract.
- **The model relay hears the same turn by a header.** Each model
  request a typed turn makes carries `x-pi-attended: 1`, for the relay
  to send ahead of the agents' requests on the connections they share
  (`lib/internal/priority/attended.ts`). It follows the conversation's
  own turn, not the host's file. Every other request that passes pi's
  header hook has the header taken off, whatever its case, so none a
  provider's or a model's config gives it gets through there, and a
  subagent's requests never carry it; a side request pi sends outside
  any turn's work skips the hook, so config could still mark that one. Only Linux follows typed turns so far, so elsewhere no request is
  marked, though the header still comes off. A cache warm resends a
  turn's request with the mark taken off, since nobody waits on it.
- **A window nobody is at may yield the CPU.** A pi in the terminal
  keeps a file named by its pid in `$XDG_RUNTIME_DIR/pi/background/`
  only while it runs a turn nobody typed, no key has reached it for a
  minute, and its editor is empty; it looks again every 5 seconds
  during a turn, and its first key removes the file before anything
  else. core.nix's jobs-sorter gives a scope a low CPU weight only
  while every pi in it has one, so Joel's apps get the CPU first. The
  typed file can't say this: a window he is writing in between turns
  has none. A pi in RPC or print mode, a subagent, or one on an older
  install never writes the file, and keeps its full weight.
- **A host's conversations share one pid, and so one of each file.**
  The shaper and the jobs-sorter parse the file's name as a pid, so a
  host keeps the typed file while a typed turn holds any of its
  conversations, and the background file only while every one may
  yield (`lib/internal/priority/pid-mark.ts`). Each conversation
  queues its own heavy work under its own session, owned by the host's
  pid, and one conversation ending leaves the others' queueing in
  place. Who is waited on is every conversation's mesh answer together.

## The Machine's Queue

Sessions used to take turns at heavy work by hand: they broadcast
"mail a hold", ran scripts that looked every 15 seconds for anyone
else's VM, and ran one VM at a time across the machine. One VM test
waited 35 minutes while 3.7 of 16 cores were busy and 45 of 62 GiB
stood free.

Now every pi session shares one queue in `jobs` in the runtime folder
(AGENTS_RUNTIME_DIR, else XDG_RUNTIME_DIR, else a Mac's cache
folder), with
no daemon and no command to learn. When a bash call runs heavy work,
the harness reads its kind from one map, puts a job in the queue, and
the call's shell waits for its turn before it runs anything; pi itself
never waits. A time limit the call was given starts when its turn
does, so the wait never uses it up (see
[shell-workflow](../shell-workflow/)).

| Kind | What it is | Class | Held to need |
| --- | --- | --- | --- |
| vm-test | A VM or a test's driver run here, `run-subtests` | timed | 6 GiB |
| vm-check | A Nix build of a VM test, which the daemon runs | bulk | 6 GiB |
| benchmark | `cargo bench`, `hyperfine` | timed | 2 GiB |
| stamp | a deploy's whole suite: `node deploy/suite.mjs` or `node estero/suite.mjs`, and `npm test` run in a folder of Acceluary's; only the capped build starts beside one | timed | 4 GiB |
| timed-run | one of Acceluary's paired timings: `node tools/timed.mjs` run in a folder of Acceluary's, whatever it times | timed | 4 GiB |
| build | Nix builds and checks, evaluations of a whole machine or home (`nix eval` or `nix-instantiate` naming nixosSystem, nixosConfigurations, system.build or toplevel), `rg` and `git grep` over a whole World checkout, `nixos-rebuild`, `home-manager switch`, `darwin-rebuild`, cargo's builds and tests (aliases, toolchains and flags too), `make -j`, `cmake --build`, `go build` and `go test`, vitest and the pnpm scripts that run it (`pnpm check`, `pnpm test`, `pnpm test:<lane>`), type checks (`tsc`, `vue-tsc` and `tsgo` by name or a bin folder's path, and a `typecheck` or `type-check` script run by pnpm, yarn, bun or `npm run`; not a version, help, `--init`, `--showConfig`, `--clean` or watch run), `changed-checks`, `nix-fast-build`, `nix eval` of every check | bulk | 4 GiB |
| world-walk | `git push`, `fetch`, `pull`, `clone`, `gc`, `repack`, `pack-objects`, `rebase`, `cherry-pick`, `revert`, `merge` or `sparse-checkout` in or against a World checkout; not `-h` or `--help` given just before or after the subcommand, nor a rebase's, pick's, revert's or merge's `--abort`, `--quit`, `--show-current-patch` or `--edit-todo`, nor `sparse-checkout` alone, its `list` or `check-rules` | bulk | 6 GiB |

A world-walk is git walking World's objects: the folder it runs in,
a `cd` before it, its `-C`, `--git-dir` or `--work-tree`, or a path
it names is under `~/world`,
where World's git and every World tree live. At most two run at once,
however much memory reads free: on 4 November 3 to 5 ran at once from
different sessions, each mapping 3 to 6 GB of packs and evicting the
others', and the kernel killed six times in 18 minutes with 18.9 GB of
page cache it couldn't reclaim, which the memory the queue reads counts
as free. Only one runs while memory has stalled everything for 5% of
the last minute (`full avg60`), or while another walk started within
the last minute, since that figure shows a walk's stall only once it
has mapped its packs: at 06:08 on 21 November two rebases of 3.8 and
3.9 GB ran beside a push and a `git log -S` with it at 13.6 to 17.8.
A walk that has ended holds none back, since its stall is in the
figure by then. One always starts with none running. A walk past those
waits with `waitingOn: "walks"` and lets the work
behind it past. Git in any other repository, and git's reads of
history (`log`, `diff`, `rev-parse`, `rev-list`), take no turn. A
walk is not a build: it never waits for a VM check or a builder being
lent, and is never capped. Walks run by a script, or by the work
tool's own push, rebase, resume, restack and sync, which run git from
pi rather than a bash call, take no turn.

World's push gate, an agent's `git`, keeps a line of its own: every
fetch, pull, gc and repack waits there for its one turn, through a
ticket in `world-walk-queue` in the runtime folder. A running walk
whose git waits in that line, while another holds the turn, maps no
packs, so it holds none of the two places, and `queue.json` marks it
`inGateLine`. A turn held by git no running walk started, as a
terminal's own, counts as a walk running, and `queue.json` gives that
count as `walksOutside`. A walk leaving the gate's line maps its packs
from then, whenever its job started, so for a minute after the gate
renames a ticket `held.`, as its file's change time says, only one
walk runs, as after any walk starts. Only tickets the gate could have
written count: a regular file under 256 bytes, in a folder this
account owns, naming a pid that runs from the start it gives; a held
ticket whose pid runs nothing frees the turn. From 19:50 to 21:41 on 30 November
both places were held by fetches waiting in the gate's line, while 46
walks waited over 10 minutes behind them.

Among themselves, pushes, fetches of origin's `main`, and a branch's
own rebases, cherry-picks, reverts, merges and sparse-checkouts take
the next free walk ahead of other walks, such as fetches of other
people's branches, each group in the order it asked; work that is not
a walk keeps its place. With one walk let run, a rebase behind every
push would wait for as long as pushes kept arriving. On 5 November walks waited a median 28
minutes, and four fetches of main waited behind one already running. So
a fetch of main waits while another runs (up to 20 minutes), and once
one has moved `origin/main` every fetch of main waiting, and any asked
in the minute after, gets its turn at once, past the two. Its shell
finds `fetched-git.mjs` first on its PATH as `git`, which writes
`FETCH_HEAD` from the shared ref in moments and runs the real git for
anything else. Only a plain `git fetch origin main` (or
`refs/heads/main`, quiet or verbose options, `--no-tags`, `-C`, `-c`)
is read as one; `--prune`, `--depth`, a git by its path or
`--git-dir` are other walks. Whether a fetch moved main is read from
the ref in its own shell as it starts and ends, since a fetch piped
into `grep` can exit 1 having fetched. Its outcome carries
`walk`, `movedMain` and `answered`.

A cloud room keeps World in World's own layout at
`/world/home/world`, which the home's `world` doesn't name, so the
queue took a push from there for no push of World: three seats on one
room found theirs sitting 5 to 11 minutes in the LFS hook on 5
December. Such a push is given the push hooks below and nothing else
of the queue's: it waits for no turn and holds no walk's place, since
a push spared its scan walks no packs. The line that sets the hooks
runs inside the command's sandbox, where git does: a fence hides the
queue's folder, and git told of a hooks folder it can't see runs no
hook, so a fenced push keeps the repository's hooks and its scan. A
tool's own push of it keeps its ten-minute clock.

A push of World runs with `core.hooksPath` set, through
`GIT_CONFIG_COUNT` after any settings already there, to the queue's
`pushes/<version>/` folder, where every hook name runs that harness
version's own `push-hooks.mjs`, so sessions on different versions never
rewrite each other's hooks. It runs
the repository's own hooks as git would have found them, with the
setting taken off. The differences are in pre-push. World's LFS hook
asks `git lfs ls-files OLD NEW`, which walks a whole World tree; on
5 November that held a push of 4 commits touching 5 paths for over 90
minutes. So a push that updates one existing branch, and whose new
commits add no LFS pointer, touch no path LFS filters and change no
`.gitattributes`, runs every `pre-push.d` hook but those that run `git
lfs pre-push`, and says so on stderr. World's stale-cutoff hook
measures every branch against main, so it refuses one stacked on a
parent feature branch, and says to push past it with `--no-verify`. A
push run as `PI_PUSH_SKIPS_STALE_CUTOFF=1 git push ...` leaves out that
one hook instead, and says so; the LFS and ancestry hooks run as
always (Joel, 8 November). An old branch is rebased onto main instead.
A push that replaces a branch, its old tip no ancestor of its new, and
whose scan can't be left out runs `git lfs pre-push` itself in place of
World's LFS hook, and says so: World pushes to one remote and fetches
main from another, so the hook's range is every commit of main the
branch was rebased past, 11,760 on 11 November, for 4.5 minutes and
4.6 GB. Without a git-lfs, the hook runs as it is. Any other push, and
any doubt, runs the repository's own pre-push whole.

Since that spares the scan by itself, a push of World with
`--no-verify` is refused by the `world-push-hooks` guard, in block
mode, on every platform: the flag skips
every pre-push hook dev runs, its ancestry and stale-cutoff checks
with the LFS scan. The refusal says to run the same push without it,
to rebase a branch the stale-cutoff check finds old, and names the
form above for a stacked one. On 6 November 5 sessions had pushed World that way 20 times.
`-n`, a dry run for a push, is left alone.

A `find`, `rg`, recursive `grep` or `fd` started from the whole home
folder, the disk or a folder holding the home (`~`, `$HOME`, `/`, or
the folder it runs in when it names none) is spoken to by the
`home-search` guard, on every platform. Such a search walks every
World checkout and every cache: at 18:56 on 23 November one agent's
`find ~ -maxdepth 6 -path '*cadence*'` held its call 60 s and ran on
past its timeout. pi's installed packages
(`~/.local/share/pi-packages`) and session logs (`~/.pi/agent/sessions`),
or a folder holding either, are spoken to the same way: on 24 November
they held 4.7 GB and 15.5 GB on the Mac, and an rg over them held the
person for 94 s. One package's `current` or one of its `versions`, pi's
own `dist` and one folder's logs are narrow enough. The search
runs, and its result says what it took in and names a narrower
folder, or a depth of 2 or less, which only lists folders and is
left alone unless it runs a deeper search on each folder. The tool is read past `sudo`, `env`,
assignments, subshells, substitutions, `xargs` and time limits, and as
`egrep`, `fgrep`, `rgrep` or `fdfind` too; an rg reading a pipe or a
file, and a call that only asks for help or the version, walk nothing.
Until 2026-12-08 the guard refused the search once and let the same
search through when made again, which held a search the person asked
for until a second word. The queue reads it as a build, as it does a
search of a whole World checkout, so it waits its turn.
`/guards home-search block` refuses it every time. Other walkers (`ag`, `ack`, `ugrep`, `tree`, `du`), `bash -c`
and a home held in a variable go unread.

On optimus, a `tec build`, `tec install` or `tec test`, and a `nix
build`, `nix flake check` or `nix-build` run in a World folder or
naming one, are kept off the machine by the `world-build-here`
guard. The machine is the person's, and saying so didn't hold: on 3
December three World builds there took the load to 38 and the CPU
pressure to 58%. A plain `nix build FLAKE#ATTRIBUTE` of one
attribute, alone on its line or after a `cd`, is sent to a lent
builder in its place: the attribute's derivation is evaluated on
the machine, which is a read, and handed to `nix-offload there`,
and the result says so. Until 2026-12-08 it was refused with that
command written in the refusal, which held a build the person
asked for behind a second call. Any other is refused every time:
the refusal names a lent builder (`nix-offload there` from the
tree) for a Nix build and a cloud room (mesh_sprout) for tec, and
ends with what it gives, that the machine keeps its cores and its
home line. A build with an option other than `-L`,
`--keep-going`, `--print-out-paths` or `--no-link`, of more than
one attribute, or with anything else on its line is not sent.
`/guards world-build-here block` refuses every one, and `off` runs
them on the machine as written.
A zone's dev environment is refused there too: `dev up`, under any
wrapper, in a World folder, and `nix develop`, `nix print-dev-env` or
`nix shell` of the flake where it stands, since the Nix daemon sends
its build to a lent builder with its inputs over the home line (about
580 MB for one zone on 4 December). Its refusal says so and names a
room.
The command is read as the queue reads it, past prefixes, `find
-exec`, substitutions and `bash -c`; a step sent elsewhere, quoted
words and reads such as `tec query` and `nix eval` go ahead, as does
any build on another machine.

On optimus an `elsewhere run` that would run there is refused by the
`elsewhere-here` guard, in block mode: one told `--here`, one from a
session on no quest, one elsewhere places there or says nothing of
when asked, and one whose placing can't be told. That last is a run
whose kind or options the shell works out first, a command that names
`PI_QUEST` or `PATH` or changes `HOME` or what `elsewhere` names, and
a run under what may not hand it its quest, such as `env -i`, `sudo`
and `systemd-run`. Elsewhere is asked (`elsewhere where KIND`) for
each call, and only for a run its answer decides; an ask begun within
five seconds, as the queue's is for the same call, is shared. A word
that a machine a person works at checks nothing didn't hold: on 5
December a harness check sent through elsewhere ran on optimus. One
that leaves goes ahead, as does one told `--there` and a run with no
`--`, which elsewhere itself refuses. The refusal names
`bash scripts/lent-check.sh` for the harness and a cloud room for
anything else. A placing that moves between the ask and the run still
runs there: only elsewhere can close that.

Watchers such as `cargo watch` and `bacon` are left out, since they
would hold a turn for as long as they watch.

Work that evaluates a whole flake's checks, `nix flake check` and
`nix-fast-build`, is held to 20 GiB whatever its kind, since its
evaluator keeps that heap until it ends. Evaluating every check's
derivation at once, as `nix eval` of `#checks` does, reached 24 GB,
so it is held to 24. `changed-checks` is held to 16: since core #465
it evaluates 40 checks at a time, its runs peaked at 11.7 and 12.5 GiB,
and a chunk of 40 VM tests, the heaviest it can meet, held 13.8.
A run that will send itself to the builder is held to 6 instead, by
the tests changed-checks makes itself: nix-offload takes `changed`,
no `--here`, `CHANGED_CHECKS_HERE` or `--base` keeps it here, and its
tree has no uncommitted change. Of 149 runs given no flags in the 29
hours to midnight on 5 November, 141 peaked at 5.8 GiB or under, and
changed-checks runs waited 4.1 hours on memory for 16 free. One the
builder turns away runs here past 6, which the room shows once it does.
`changed-checks --build` without `--no-vm` builds VM tests too, so it
is a vm-check.

A command's name need not say it runs a VM test, as `nix flake check`'s
does not, so the queue also learns it from what ran. While a job runs,
the Nix builds it asked for are found by their worker, which the daemon
names after its client's pid, and that client runs in the job shell's
cgroup. A build running qemu, NixOS's test driver, systemd-nspawn, niri
or sway marks the job, and the next time the same work is asked for it
waits as a vm-check: the same checks however the flake is named, or
the same command with any log. Only the latest run that had its turn
decides, so once its checks come from the cache it is a build again.
A check that ran one when it was built alone, named in full or as
`$c.name` the way the integration net asks, is known by name: any
other work asking for it waits as a vm-check too, and is never quick.
A run of several checks that ran one teaches nothing of which, since
nothing in a daemon build says which check it is for. So work that
builds VM checks whose names don't say so, beside others, should run
them as VM work of its own: on 28 October the integration net did
not, and seven VMs ran with no VM turn while twenty VM tests waited
from 23:04 to past 00:48.

What was learned is only a first guess for one `nix build` of checks
named in full, after nothing but `cd`s: before its place in line, its
shell asks Nix what it will build (`nix build --dry-run`, which leaves
out what the store or a cache has) and reads those derivations' system
features (`nix derivation show`). One needing `kvm` or `nixos-test`
runs a VM, whatever its name, so the job waits as a vm-check; none, or
nothing to build, and it waits as a build. The plan runs in the job's
own shell, in jobs, never in the person's programs, within 60 s, and
`queue.json` says `waitingOn: "planning"` meanwhile. When Nix can't
say, or no plan comes within 90 s, the job keeps the learned kind, and
its outcome records `planned: "failed"` with why. A loop over `$c`,
anything assigned in the call, and `nix flake check` aren't planned:
their text can't be asked before they run, and a flake's checks are
known to run VMs. Nothing can make a VM wait once the daemon has
started it, and a pre-build hook that waited would stall all of its
client's builds, so the plan comes before the turn. A dry run itself
is a build, never a VM check.

- **While the machine is busy**: no job starts while the person's own
  programs, those core.nix's memory floors keep (app.slice and
  session.slice), wait on CPU more than 5% of the time. No build or
  benchmark starts here while the machine's CPU pressure, over ten
  seconds or the last minute, is at 70% or more, or its IO pressure at
  60% or more, though a Nix build still goes while a builder elsewhere
  has a build slot free, a changed-checks sent whole to a builder goes,
  an `elsewhere run` sent to another machine goes (from a session on a
  quest, with no `--here`, its kind placed far by `elsewhere where`
  within the last two minutes, named bare as PATH finds it, nothing in
  the command changing `PI_QUEST`, `PATH` or what `elsewhere` means,
  and nothing in the step expanding a command here), and quick work
  still goes. Both wait on `busy`. The same sent runs start while
  memory is short. From 40% CPU pressure
  a build given its turn is capped, its cargo jobs with it, so one
  build's links can't push the machine past the line. The
  machine's figure alone says little of the person: at 21:27 on 7
  November it read 63% while app.slice read 0.3%, since CPU weights
  keep the person's programs first and agents wait on each other.
- **While the person is on a call**: while `a-call-is-on --here` says
  a call is on this machine, only the work that starts while memory is
  short starts (light quick work and the sent runs above), and every
  other job waits on `call`, whatever the machine's room. What runs
  carries on, since a frozen job keeps its memory and its locks. Joel's
  call at 09:39 on 23 November went choppy at a load of 119 to 127,
  where a test call at 70 was clean. Each session asks at most every
  15 s, running the probe where pi runs rather than among the jobs.
  A probe that is missing, fails or takes over 5 s holds nothing.
- **A turn** comes when the memory left past the floors core.nix keeps
  for the person's programs covers the job's need, memory pressure is
  under 10%, and fewer than six VMs run. Past 10%, only work light here
  starts, beside one heavy job other than a VM while the machine still
  moves: every task stalled on memory under 40% of the last minute
  (`full avg60`), the person's programs read and not stalling on it
  past 1%, and no other heavy job, daemon build or VM running here.
  Pressure counts any task waiting, and on 22 November builds waited
  178.5 hours on memory to run 28.8. Where the minute's stall or the
  person's floors aren't read, as on the Mac, every heavy job waits.
  A walk of World's objects is held instead by the lines optimus's
  switch stops on: MemAvailable under 12 GiB, or the person's programs
  all stalling on memory (`full avg10`) past 1%. On 2 December 174 of
  422 walks waited on the machine's pressure, 25.7 hours in all, while
  MemAvailable read 16 to 18 GB. Where those two aren't read, a walk
  keeps the rule above. A cgroup at or within 1% of its own
  `memory.high` is set aside from the pressure every job reads, since
  the kernel holds a group just under its high, not over it.
  A VM waits whatever the stall: a guest keeps every page it has
  touched until it stops. The floors read 0 while the person is away,
  but their `memory.min` keeps app.slice's pages from reclaim. No VM
  starts here at all while
  the person's programs stall on memory more than 1% of the time, or CPU
  pressure is at 70% or more: on 29 October VMs kept getting slots while
  Joel's desktop stalled, so nothing waited and no cloud builder was lent.
  A VM held so waits on `vms`, the wait that lends one, and a builder's
  VM slots still take it. VMs start here one at a time: the next only
  a minute or more after the last, and once every VM started in the
  last five minutes has held its memory within 128 MiB for 15 s. A
  stall shows seconds after the memory causing it, so four VMs that
  started within three minutes on 29 October all got in before any
  one's memory showed. It is five for a day once at least
  three VMs that had passed with fewer failed with six or more running,
  twice as often as VMs failed with fewer: one failure is not a
  rate, and 623 runs failed no more often beside eight VMs than beside
  one. The VMs are counted from the
  machine's processes as well as the queue, so a check picked from a
  variable, or a VM a session runs outside the queue, still counts.
  A job's need is its heaviest step's, judged whole as it asks: a
  command that builds `changed-checks` and then runs it from
  `$out/bin` needs the tool's memory, not the build's, and the `what`
  it shows is cut at 120 characters.
  Timed work goes first, then quick work (below), then within each
  class the work of a session another is parked on (the mesh says
  whose, from its wait leases), then the work of a quest put first
  (`quest queue-first`, listed in `first.json` beside `queue.json`,
  each job knowing its quest from the `PI_QUEST` its commands
  carry), then the oldest; a job memory holds back holds everyone
  behind it but quick work. `queue.json` gives each job's `quest`,
  and marks it `first` when that quest is put first.
- **Quick work** is a build that takes seconds: its last run of the
  same work took under a minute, or, never run, it builds checks named
  in full (`.#checks.<system>.<name>`), none a VM test's. The same work
  is the same checks whatever flake reference names them, or else the
  same command past `timeout` and `direnv exec`. A command with a
  heavier step after it is never quick. It goes ahead of other bulk
  work and past a job held back, one quick job at a time while older
  work waits, so a stream of them never starves it. Beside a VM check
  it has a turn of its own, beside the one capped build and whatever
  the CPU pressure, at `max-jobs = 1` and `cores = 2`. From 24 to 26
  October, 69 of the 86 builds that ran under a minute after waiting
  over two waited while a VM check ran, 361 minutes between them,
  with CPU pressure at 40 to 70 against the capped build's 10. Of 458
  builds that rule calls quick, 367 were, and 24 ran over five
  minutes; a slow run makes the next bulk again. One that runs past two
  minutes stops holding the quick turn and counts as the build it is:
  on 29 October a kernel build learned as quick from a cached run
  rebuilt for hours, and quick jobs waited 254 of their 302 minutes
  that night behind it. `queue.json` marks the job `quick`.
- **Only work is read:** a quoted single word, such as a quoted flake
  reference, counts as part of the command. A step that only looks for
  something, such as `pgrep`, `ps`, `grep`, `systemctl` or `echo`,
  or only reads a file, a path or git's history, such as `readlink`,
  `ls`, `cat`, `[ -x ... ]`, `git grep`, `git log` or `git show`,
  counts as no work, however its words read. A heredoc is never the
  step a job is named for. A step that
  sets a variable from `$(...)` is judged by the command inside, so
  `w=$(readlink -f $d/bin/nixos-test-driver)` runs no VM.
- **One capped build beside a VM check** while there is no timed
  cgroup: the queue gates memory, not CPU, and a VM check runs in the
  daemon beside any build that starts, which is how an all-core kernel
  build broke a camera subtest's timing. Holding every build instead
  left five waiting up to 24 minutes with the CPU 72% idle, and a limit
  of 10% held 41 builds five minutes or more from 22:00 on 28 October,
  though over 741 VM runs builds beside raised no failures and VMs
  slowed only past 70% (x1.27). So one
  build at a time starts beside a VM check, while CPU pressure is under
  70% and the person's own programs don't stall on memory, and its Nix
  builds run at `max-jobs = 2` and `cores = 4`, at
  most about 8 cores, or `cores = 2` after a VM failed beside one. The cap is a settings file put first in
  `NIX_USER_CONF_FILES`, ahead of the files Nix reads anyway, so the
  person's nix.conf still holds and an inline `NIX_CONFIG` can't drop
  it; the daemon honours it since the account is a trusted user. Each
  job reads its settings from its own `<id>.capped`, so quick work can
  be held tighter; an empty one, as an older harness writes, means
  `capped.conf`.
- **A builder elsewhere counts as room here** while Nix's machines
  file `/run/nix-offload/machines` names one, as the offload daemon
  writes it while an on-demand builder stands. Only an `x86_64-linux`
  builder's slots free now count, read from the locks the Nix daemon
  holds on `/nix/var/nix/current-load/<uri>-<slot>` while a slot
  builds, and a builder named on several lines counts once. Each free
  slot adds a build beside a VM check, whatever this machine's CPU
  pressure, and where its features include `kvm` or `nixos-test`, room
  for a VM check, whatever the person's programs feel. A VM check given
  its turn in the last minute holds a slot before Nix locks it. The
  queue can't choose where a build runs: Nix takes a free builder slot
  first and otherwise builds here, so a full builder counts as none. A
  VM test from `run-subtests` runs its qemu here, so only this
  machine's room counts for it. `queue.json` says the free slots under
  `machine.offload`, and each outcome's `beside.offloadBuilds` says one
  stood.
- **Slow builds wait a few minutes for a builder being lent**, while
  `/run/nix-offload/lending` names one and no builder stands yet. A
  build no quicker than its last run waits on `lending`, for at most
  three minutes from that file's change. A `nix build`
  keeps the build hook it started with, and one that found no builder
  never offloads, so work started during the builder's boot ran wholly
  here. Quick builds and VM work still go: through the hook a VM
  check's uploads took 16.7 minutes against a minute's run here, so
  the lent builder takes none.
  cargo is held to the same cores through `CARGO_BUILD_JOBS`, which a
  `-j` on the command still overrides. The call's output says it ran
  capped, and `queue.json` marks the job
  `capped`, so a VM failing beside one can be traced to it. A build
  from a session on an older harness, whose shell can't read the cap,
  waits for the check instead of running on every core. Other builds
  wait, and a VM check starts beside builds but not past one waiting,
  so a build waits only for the checks already running.
- **One at a time:** turns are given at least 3 seconds apart, and a job
  just started counts its need as taken for a minute while it grows.
- **Timed work** then runs in the cgroup `TIMED_CGROUP` names, or in
  jobs while there is none. A wait of 5 seconds or more is said in the
  call's output.
- **Builds give way to a stamp:** jobs is an idle group, so timed work
  there gets only what the Nix daemon's builds in build.slice leave,
  and on 8 November stamps beside 9 to 14 builds ran 10 to 14 minutes
  against 3 to 5 calm. So while a stamp runs, the session keeping the
  queue sets build.slice's `CPUWeight` to 1 for this boot, keeping the
  weight it found in `builds-yield` in the queue's folder, and puts it
  back once no stamp runs, whichever session that is. Nothing is
  lowered while a VM runs, by the queue or by a qemu, test driver or
  nspawn in build.slice or machine.slice, since a starved guest fails
  its timeouts. On Linux only, through core.nix's polkit grant.
- **Builds give way to a timed run, on narrower terms:** the same
  lowering, for at most 16 minutes from the run's start, whatever its
  wrapper does. It doesn't happen while update-to-main builds or
  switches (a nix or switch process in its service), or while a job of
  a quest marked `queue: first` runs on this machine; a stamp still
  yields through both.
- **Giving way:** a shell runs its command anyway when its job is given
  up or nobody has kept the queue for two minutes. Nobody keeps it
  while the machine sleeps, so a shell whose clock has jumped gives the
  keepers 10 seconds to wake before that counts. A job ends when its
  shell does, or its session's pi, however either ends. So work the
  command hands off with `setsid -f`, `nohup` or a trailing `&` is
  forgotten once the shell exits, and its memory counts as taken only
  for the minute after its turn.
- **Every session keeps it** every 2 seconds while jobs stand, under a
  lock in `locks/`, a folder of its own inside the jobs' folder, so the
  launcher's watch on that folder doesn't wake at each take. A session
  leaves the queue as it is when a keep under 2 seconds ago, noted in
  `locks/kept.json`, saw the same files in the folder: on 5 November
  every session kept it in turn, and the lock was held 96% of the time.
  It rewrites `queue.json` whole on each change and at least
  every 30 seconds, with a `heartbeat` in epoch seconds. The machine's
  pressure and free memory alone wait for the heartbeat, since they
  change in nearly every reading. The launcher
  reads that file, and it counts the minutes a job waited today while
  the memory it needed stood free. A session whose code gives turns by
  older rules (`RULES_VERSION`, in `rules.json` beside the jobs) leaves
  keeping to a newer one while that one has kept in the last minute:
  on 29 October sessions five installs behind kept the queue unpaced.
- **What others may read:** mycelium's node reads `queue.json` from
  outside the harness to say what its machine can take. Its `v`, `at`,
  `heartbeat`, `machine` and `room` are that contract: a change to any
  of them bumps `v`, a field added to them doesn't, and the rest of the
  file may change without one. A `heartbeat` over two minutes old means
  nobody keeps the queue, so no harness session runs there. `room` says
  whether heavy work would start now, not whether the machine can take
  another session; that is `machine.availableGib` and its `pressure`.
  `room.running` counts the heavy runs on the machine now, by kind,
  and `room.waiting` those asked and not yet started, one still
  planning among them, so a reader packing machines counts what a
  machine already carries. A run sent whole to a builder elsewhere,
  waiting its turn or with it, and a fetch another's walk answers
  carry nothing here and are in neither. A record without them was kept by an older harness: it
  says nothing of the runs in hand, which is not none.
  `room.runningCores` says the cores those running said they use:
  `said`, the sum, and `unsaid`, how many of them said none, so `said`
  is all of theirs only where `unsaid` is 0, and a record without it
  says nothing of them. It is cores in use, not cores left, and says
  nothing of work the queue holds no job for. A command says its own
  by setting `PI_HEAVY_CORES` for its heavy step, or exporting it
  before, to a whole number from 1 to the machine's cores
  (`PI_HEAVY_CORES=24 cargo test`); of several heavy steps it is the
  most any one said, and none where one said none. Saying it changes
  no job's turn, and through `env` it isn't read.
  `room.waitingCores` says the same of the runs counted in
  `room.waiting`: cores asked for here and not yet in use.
  A command that also sets `PI_HEAVY_TURN_AWAY=1` for each heavy step
  is turned away rather than held where the machine's cores are
  taken: its own with the cores in hand pass `machine.cores`, the
  cores in hand being those said by the runs here, running and
  waiting, or the machine's load over the last minute in whole cores,
  rounded down, whichever is more. The greater, not the sum: a
  run that said its cores is in the load too, and the load counts
  what said none and what the queue holds no job for. A run of
  more cores than the machine has is always turned away; one of
  every core fits a machine whose load is under one. The load
  falls over a minute or so after a run ends, and a machine just
  emptied turns runs away that long. Its shell runs
  nothing, writes one line to its error output opening `Turned away
  by the machine queue:` with the cores it asked, those said in hand,
  the load and the machine's cores, and ends 75, which a sender reads
  with the line as "try another machine": the ending alone could be
  the command's own, and so could the line, so a reader that must be
  sure finds the line's job id in the record. No job is asked for it.
  For five minutes the record lists it in `turnedAway` (`id`, `what`,
  `cores`, `inHand`, `load`, `session`, `at`), oldest first, and
  `room.turnedAway` counts them (`runs`, and `cores`, the sum they
  asked), both left out while there is none: of one session's tries
  at the same work the newest alone, and the newest 32 of them. Each
  is a file `<id>.turned-away` in the queue folder until then. Where
  the record is one nobody keeps, or the command says no cores of its
  own or sends its whole run to another machine, it waits as any run
  does, and so it does once it fits by cores, for memory or its
  place in line as any run. The ask is read from the command alone,
  never from what its shell was given.
  Where the machine names a file by its whole path in
  `PI_QUEUE_RECORD_COPY`, those five fields alone are written there
  too, at each change, at the heartbeat and once it is behind
  queue.json, which is due a keep of its own, for any account to read
  (mode 0644 whatever the keeper's umask, from the moment it is in
  place): a machine whose node runs as another account than its
  sessions can't read the runtime directory. The keeper's account must
  be able to write that file's folder, which should be on the
  machine's own disk or memory. A folder its group or anyone may
  write, or one owned by an account other than the keeper's and
  root, is refused: nothing is written or cleared there. So is a
  folder that isn't there, which whoever names the copy makes, since
  one made here would take the keeper's umask. A copy that
  can't be written never stops a turn; the session says so once each
  time it stops landing, in its window or, with none or with its
  window gone, on its error output, and tries again at each keep the
  queue makes.
  Past 10% memory pressure it is the one heavy lane: one build while
  the lane is open and nothing holds it, else none; during a call,
  none. `quiet` is `{ "call": true }` during a call, and else null.
  `machine.over` names the queue's own pressure limits the machine is
  at or past now, `memory` (only light work and one heavy job start,
  as `room` says) and `cpu` (no build starts
  beside a VM check), so a reader never applies the limits itself, and
  `room` at 0 with `over` empty reads as a full queue, not a pressed
  machine.
- **The room left** is in `queue.json` as `room` (how many more VMs and
  builds would start now) and, as words, in `room`. When a call's heavy
  work has run a minute or more, its shell says that room as it ends,
  and that work independent of each other can run at once, each as its
  own background bash call. The queue only fills the machine with work
  somebody starts: on 22 October, 35 of the 43 minutes the CPU was
  under half busy had no VM running, while agents ran tests one after
  another.
- **How work ended** is kept, one line a job, in `outcomes.jsonl` in
  the workflow's state directory
  (`~/.local/state/pi/agentic-harness.pi/priority-workflow/`): its kind,
  how long it waited and ran, its shell's exit status, whether it was
  capped, the most that ran beside it at once (VMs, builds, capped
  builds, CPU pressure), whether a build it asked for ran a check with
  deadlines (`ranTimed`), and up to how much memory its builds held at
  once (`buildsPeakBytes`, each build's own `memory.peak` added up,
  though those peaks need not have met), and the most its own commands
  held (`ownPeakBytes`, its shell's scope's `memory.peak`: the `nix`
  client's evaluation, cargo, or a VM test run from its driver). Nothing
  yet sizes a turn by either; they are there to measure what the fixed
  sizes should be. It says too what the wait was spent on, in seconds
  for each reason the queue gave while it waited (`waitedOn`: `order`,
  `vms`, `memory`, `behind` or `planning`), and whether it waited as
  quick work (`quick`), so a change to the turn rules can rest on what
  held work back rather than on how long it waited. The keepers note a
  job's reason each time it changes, so its file is written only then,
  and the last stretch counts to the reason seen last, at most a
  keeper's look, two seconds, from the truth. A VM job says how long
  it ran before a VM of its own was seen (`vmAfterS`): a build with
  deadlines it asked Nix for, or a qemu in its own cgroup. That is the
  time it held a VM slot while it only built. It says where its run
  went as `sent`: the machine's name, as what handed the run over
  wrote it in the file the job's work is told of in `PI_QUEUE_SENT`, or
  null where nothing wrote one. A sender replaces the file with the one
  name; the file is the job's, so the name says a step of it went
  there, the last to say where two did. Beside it `believedSent` says
  whether the queue believed ahead, from the command's words and where
  its kind was placed then, that the whole run would go elsewhere: a
  belief, so true beside a null `sent` is a run whose sender doesn't
  say, and false beside null is a run nobody said went anywhere and the
  queue believed would run here. No sender in the agent fence, the
  strict sandbox or the fence's exemption for `nix-offload there` can
  say yet (`sent-to.ts`), so their runs read null. A line an older
  harness wrote has neither, and the queue's rules are at 33 so that a
  keeper on an older one, which would give a job up with its sender's
  word unread, stands aside. The shell writes its exit status as it exits; a
  shell killed outright, or work that sets its own EXIT trap, leaves
  none. The file keeps its newer half past 2 MiB, about a month of
  work. A VM that failed (exit 1 to 125) beside a capped build in the
  last day lowers the cap to 2 cores, since the cap is an estimate, not
  a measurement, but only when the same command, as the queue names it,
  has passed with no capped build beside it. A break copy, a test with
  a feature broken on purpose, fails every time and so never counts.
