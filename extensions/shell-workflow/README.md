# Shell Workflow

Stops a bash command from holding the session silently. A command still
running after a minute moves to the background: the agent gets its
turn back, and the command's result arrives later as a message of its
own. The agent's shell also has no interactive editor or pager to wait
on.

## How It Works

The extension registers `bash` as pi's own bash tool, built with your
`shellCommandPrefix` and `shellPath` settings. Output truncation, the
saved full output, the rendering and what codemode scripts receive are
all pi's.

What it adds:

- **Hand-off.** A command still running after a minute becomes a
  job (see [job-workflow](../job-workflow/)). The call returns saying
  so, with the last output and how long ago it came, and tells the
  agent not to run it again or run anything that depends on it. When
  the command ends, the job says its exit status, how long it took, its
  last lines and where the full output is. The job is named by the
  command's first line, cut to 60 characters, with any credential
  in it put out of sight first, since the name is said in the
  session's presence.
- **A `background` parameter.** `true` moves the command to the
  background at once. `false` or left out, the one-minute rule
  applies: nothing holds the call longer. `false` once waited however
  long the command took, and models passed it on nearly every call, so
  sessions sat deaf to the person and the mesh for up to half an hour.
- **No interactive programs.** The agent's commands run with
  `GIT_EDITOR`, `GIT_SEQUENCE_EDITOR`, `EDITOR` and `VISUAL` set to
  `true`, `PAGER`, `GIT_PAGER`, `GH_PAGER` and `MANPAGER` set to `cat`,
  and `GIT_TERMINAL_PROMPT=0`. Git keeps its default message where it
  has one and fails fast where it has none, rather than waiting on an
  editor nobody will close. `GIT_ASKPASS` and `SSH_ASKPASS` are empty
  and `SSH_ASKPASS_REQUIRE=never`, so a missing credential fails at
  once instead of opening a prompt window on your screen; credential
  helpers still run first. The editor and pager reach only the agent's
  commands: pi's own editor and your shell are untouched, and a
  command that sets one itself still wins. The three askpass settings
  are set in pi's own process too, as it loads, since pi runs git and
  ssh of its own (the work tool, a council's checkout) and a host takes
  `SSH_ASKPASS` and `DISPLAY` from the user manager. So what pi starts
  for you inherits them as well: a `!` command or a terminal pi opens
  asks on its own terminal where it has one, and fails where it has
  none, rather than opening a window; terminals you open yourself are
  untouched. In a host, this blanks the loading conversation's
  environment, not the host's own.
  The transient service an agent is told to start for a long run sets
  the same three, for the same reason.
- **Behind what you use.** Where `priority-workflow` is putting what
  pi starts into the machine's cgroup for work, the shell moves itself
  there before it runs the command, so nothing the command forks is
  left behind at pi's priority.
- **A time limit that measures the run.** Heavy work waits in its shell
  for a turn in the machine's queue before it runs, and pi's own clock
  counted that wait: hour-long jobs died at their hour having never
  started. For a command the queue holds, the clock starts when its
  turn does, read from a mark the shell leaves as the work begins. It
  stops while the shell's cgroup is frozen, as the jobs door freezes
  work through a call, so a thawed command isn't killed for time it
  never ran. Running out reads as pi's own does: `Command timed out
  after N seconds`. Every other command keeps pi's clock.
- **What other extensions offer.** An extension can offer variables
  for the agent's commands through `offerShellEnvironment` in
  `lib/internal/shell/environment.ts`, read as each command starts.
  The quest workflow offers `TMPDIR`, pointing at the loaded quest's
  scratch. No offer can turn a prompt back on.
- **Guidance.** The tool tells the agent not to pipe output through
  `tail` or `head` (pi already keeps the end and saves the rest), and
  not to sleep to wait for something. Where `JOBS_CGROUP` places its
  commands, it also says not to add `nice`: inside that cgroup `nice`
  only ranks a command against other agents' work, so a niced VM test
  loses to every build beside it.
- **Compiled code kept on disk.** Where a pi has no runtime folder
  to compile into, node's compiled code lies in pi's state, and node
  never removes an entry. A session's start sweeps that folder, at
  most once a day and waiting for none of it: an entry nothing read
  or wrote for a week goes, and a version's folder left empty and
  unchanged that long. A week, since on disk a read may not move an
  entry's date: where it moves none, an entry in use goes a week
  after it was written, and the next pi to load it compiles it
  again. A pass takes a bounded amount: at 20,000 entries or
  256 MiB removed it stops, and the first start an hour on or later
  takes up the rest, as it does a pass its pi ended part-way. So a
  large folder goes over several starts, not at one.

## The Agent Fence

Within one account, every check a desktop daemon could make is one a
process running as you can forge: the uid a socket reports, the program
a pid runs, the cgroup it sits in, a pipe another process holds. The
compositor hands every client a virtual keyboard, the clipboard and the
screen. So rather than ask each daemon to tell an agent from you, start
a session with `PI_SANDBOX=fence` and each command runs in
[bubblewrap](https://github.com/containers/bubblewrap), around Landlock
through landrun:

- **Its own processes and devices.** A pid namespace and a `/proc` of
  its own, so no other process's files, memory or open pipes, and a
  `/dev` holding only what any program needs, so no TPM (which would
  sign with a key whose handle it could read), camera, microphone or
  security key.
- **No private keys.** `~/.ssh` shows only public keys, its settings
  and the known hosts.
- **No git that runs later.** `~/src` and `~/world` are read-only, so
  a command makes no repository there and changes no checkout's files;
  work in a tree the work tool cuts. Each git folder there is
  read-only but for `objects`, `refs`, `logs`, `lfs` and `rr-cache`,
  so a commit still works in the session's own tree, which is bound
  back writable, but nothing can plant a `commondir`, a submodule's
  git folder or a setting. In a repository elsewhere in the home
  folder the settings, hooks, `info` and trees' git folders are
  read-only. The tree's `.git` file and its links back are read-only
  too. Other quests' scratch folders
  are read-only, the session's own quest's bound back, since clones
  there run git outside the fence for their own sessions. On Linux,
  a folder outside the home folder that the person's settings file
  (`~/.config/pi/agentic-harness.pi/config.json`) names in
  `sections.fence.repositoryHomes` is kept as `~/src` is, read again
  whenever the settings change; one that is the disk, the home
  folder or above it, the harness's install, pi's own cache or state
  folder, or a link is refused with a warning, and a missing one is
  made. pi records which folder each first was, in its state, and git
  outside the fence trusts a home only while it is that folder.
  Removing a home's record, once its contents are checked, trusts it
  again as it stands, and a session isn't let write a folder that
  holds a named home.
- **No git of its making run outside.** pi runs git outside the fence
  (the work and review tools, the write classifier, verification), so
  it runs it only where a command couldn't have set what git runs
  (`lib/internal/sandbox/tree-git.ts`). A tree's `.git` file counts only when
  the folder it names, in its repository's `worktrees`, names it back,
  and git is then told both folders outright. A tree where the work
  tool cuts them must come from a repository the fence guards, in every
  session; a fenced session's git runs only in such repositories, which
  are those under `~/src` and `~/world` and in the repository homes
  the settings name. Cut a tree from a checkout
  there, not from a clone in a scratch folder. Every such git runs
  with `core.fsmonitor=false`, and refuses a git folder holding a
  `commondir`, which would have git read another folder's settings.
  On a cloud room, whose checkouts and World trees no fence keeps
  read-only, it also runs no hook of the repository's and no program
  its own settings name: each is the machine's or git's own, and where
  git has no way to put one aside (a filter, a diff or merge driver, a
  remote's pack program), git is refused there until it is unset
  (`lib/internal/sandbox/own-settings.ts`). A push from there is
  refused too, since its pre-push hook wouldn't run: push as a
  command of your own, inside the sandbox.
- **No desktop.** The runtime folder is an empty one of its own, with
  three doors bound back: the Nix daemon's door for sandboxes, which
  `NIX_REMOTE` points at; the SSH agent's proxy, which signs only
  logins to the hosts it's told of; and the jobs broker
  (`daemons/jobs-broker.sock`), which puts the process asking, as the
  kernel names it, into a scope of its own in its quest's work slice,
  and says how named units stand, in place of the user's bus. Landlock refuses every other socket, an abstract one
  and a signal outside too, so the display, the compositor, the shell's
  ipc, the session and system buses, sound, the keyring, the password
  and clipboard daemons, SSH agents and kitty are out of reach. Name
  lookups through nscd still work. The variables that name them are
  left out, so a command fails at once rather than search.
- **Settings read-only.** `~/.config`, the shell's startup files,
  git's and npm's settings, `~/.ssh`, what is on your `PATH` (`~/.local/bin`,
  the Nix profile, dev's toolchain), the launcher's entries, direnv's
  allow list, `~/.pi/agent`, pi's packages, and the skills and settings
  every agent loads, so nothing it writes runs as you later. So are
  the programs' entries read as you later: zsh's completion dump,
  dbus's services, nvim's site plugins, the browser's certificates in
  `~/.pki`, and `~/.kube`, `~/.aws`, `~/.gnupg`, `~/.gradle`,
  `~/.docker` and `~/.cargo`, whose settings run a credential command
  or a build, and `~/.rustup`, `~/.mozilla` and `~/.bundle`, whose
  toolchains, messaging hosts and plugins run as you. Their caches
  (kube's and bundler's) are bound back writable, aws's login caches
  are hidden, and cargo and gradle get homes of their own in
  `~/.cache/pi-fence/homes` (those under `~/.cache/pi-sandbox/cache`
  from before are left for you to delete),
  since cargo builds the sources it extracted without checking them
  again. A deeper read-only folder is made first where its top entry
  is there, so a command can't make one that wasn't. The home folder
  itself is read-only, with its other hidden
  entries bound back writable, since a dotfile linked into the store
  could otherwise be deleted and replaced. pi's own file tools are held to the same (see
  the sandbox file interceptor).
- **No repositories where you browse.** The home folder's visible
  entries (`~/Downloads`, `~/Documents` and the rest) are read-only
  but the one the session works in. A repository a command made in
  `~/Downloads` could name a clean filter in its settings, which your
  prompt's `git status` would run the moment you entered it, and
  `core.fsmonitor=false` stops no filter. Hidden entries, where
  programs keep their caches and state, stay writable.
- **No moves between cgroups, and no other session's.** Under
  `/sys/fs/cgroup` a command sees only its own cgroup, read-only, so
  it reads where it stands but moves no process, changes no limit and
  reads no other session's scope, process count or memory. What shares
  its cgroup still shows: unqueued commands share the jobs service.
  pi places a command's work, its queue's turn and a World walk's
  shared slice outside the fence, before it starts.
- **No new privileges.** A setgid wrapper such as 1Password's `op`
  gains nothing.
- **No cloud account.** Your own gcloud login is hidden, and gcloud
  gets an empty settings folder of the session's own as
  `CLOUDSDK_CONFIG`, but no token: the agents' account can change
  machines, and a fenced session reads text a stranger may have
  written. A command naming gcloud is told why. Run cloud work from an
  unfenced session until an account that only reads is named for the
  fence. The strict profile below does hand a token, so the account a
  machine names for its agents (`gcloud-broker`) must only read too.
- **Delta from mint.** mint answers only outside the fence, and dev's
  token cache is hidden, so pi asks `mint token delta.shopify.io`
  itself, at most once a quarter hour, and hands each command the
  token as `WGH_TOKEN` with `WGH_HOST=delta.shopify.io`, in place of
  any your shell names. `dt` and `devx ci` then read and push through
  Delta as you. It is a day-long token that writes as you: less than
  an unfenced session holds, more than the GitHub door gives, which
  keeps GitHub's token outside. Only Linux's fence hands it: a Mac's
  fence, and a machine without mint in `/usr/local/bin`, hand none.
  The strict profile never gets it.

Everything else is as it was: the home folder's hidden entries, the
work, the network and the rest of the environment. The strict profile below is for text a
stranger wrote; the fence is for every session. A session asking for
it on Linux without bwrap and landrun on `PATH` runs no command. On
a Mac, where pi itself runs inside a sandbox, its commands run as they
are inside that one, and the session is told so once, since a session
that runs nothing does no work there. pi can't run inside `pi-fence`,
whose Mac profile hides pi's own state, so that sandbox is another's,
and it may reach more than the fence. A Mac where nothing fences pi
runs no command, and nor does
one whose check of that couldn't tell, as a busy Mac may cause. A
later conversation in pi-host checks again, no sooner than 30 s on; a
lone pi checks once, at load, so it needs a reload.
It cost about 80 ms a command on a machine at a load of 20 (85 ms
against 8 ms unfenced), most of it bubblewrap's mounts.

Until a broker holds the builders' key, two kinds of `nix-offload
there` call run outside, alone: derivations already in the store
(`nix-offload there <drv>^*`), with only a build's own flags (`-L`,
`--keep-going`, `--print-out-paths`, `--bulk`, `--first`,
`--never-ask`); and, from a tree the work tool holds for the session,
its commit, as `--changed` alone or a `--run` whose copies and program
are store paths. A commit goes with `NIX_OFFLOAD_LENT_ONLY=1`, set by
the fence, so it reaches a lent builder or nothing, never an evaluator
of yours or this machine, and nix-offload sends its committed objects
alone. It runs the store's own binary, started by its path
with the call's own words and an environment of its own (home, runtime
folder, account, the system's `PATH`), and a test fails from the
day the exemption is due out (`OFFLOAD_EXEMPTION_ENDS`) while it is
still here. A nix-offload that has
`outside` (core #4914) builds that environment itself, with
`NIX_CONFIG=accept-flake-config = false` so a commit's own settings
add nothing, and is given only the home, account and runtime folder,
the tree's git folder and files as its flags, and `--lent-only` for a
commit; so the terms are kept once, for the harness and a Mac's gate
alike. An older one is given the same list from here. A flake never goes out:
nix-offload sends one that isn't a git tree, or any `path:` one, as
its whole folder read as you. Nor does a checkout's commit, since its
refs are a command's to point anywhere. Any of these, alone, is
refused, saying to evaluate inside the fence first (`nix eval --raw
<flake>#<attribute>.drvPath`) and to hand on each derivation as
printed, or to send a held tree's commit; one with `--here`, `--here-when-idle` or `--outlive` builds
fenced, here, as any build does, and anything chained on, quoted or
expanded stays fenced. One `cd` into a tree the work tool holds may
come before the call, provided the tree is named without a link and
its `.git` file, its git folder's way back and its `commondir` agree.
Whatever git nix-offload runs is held to that tree's git folder
(`GIT_DIR`), or that of a checkout the fence guards, and anywhere else
to one that can't exist, so a `.git` rewritten mid-run is never read. git
over SSH and commit signing need the agents, so commit and push with
the work tool, which runs in pi's own process.

## A Strict Sandbox

A session that reads what a stranger wrote (reviewing an outside
change, reading the web, running as a subagent) can be told what to
run by that text, and every command runs as you. Start such a session
with `PI_SANDBOX=strict` and each command runs under Landlock through
[landrun](https://github.com/Zouuup/landrun):

- **No credentials.** Nothing in your home folder is readable but
  git's settings (`~/.gitconfig`, `~/.config/git`, `~/.config/dev`)
  and `~/.config/nix/nix.conf`. Keys, tokens, browser profiles and
  session logs are out of reach. Of your variables, a command keeps only
  those known to be harmless (where things are, how to show them, what
  the queue sets), never one whose name holds a word like TOKEN, KEY or
  AUTH, since your environment holds tokens too. There are two
  exceptions. GitHub: where your machine runs `github-broker`, a command gets an
  hour-long token from its GitHub App, as `GH_TOKEN` and git's helper
  for github.com. It reads code and writes pull requests and issues,
  and can't push, merge or change a setting. The broker's socket stays
  out of reach, so a command can't ask for one itself. Google Cloud:
  where your machine names an account for its agents and so runs
  `gcloud-broker`, gcloud gets that account's hour-long token, its one
  project and a settings folder of the session's own, as
  `CLOUDSDK_AUTH_ACCESS_TOKEN`, `CLOUDSDK_CORE_PROJECT` and
  `CLOUDSDK_CONFIG`, never your own login. A token takes gcloud up to
  15 s to mint, so pi asks in the background from the session's first
  command, and a command naming gcloud with none to hand is told why.
- **No sockets but two.** Name lookups through nscd, and the Nix
  daemon's door for sandboxes, `$XDG_RUNTIME_DIR/nix-untrusted.sock`,
  which takes the caller as untrusted; `NIX_REMOTE` points there.
  Where the machine lends builders, nix-offload's door for agents'
  builds, `/run/nix-offload-agents.sock`, stands in its place, so a
  build goes to a lent builder rather than onto your machine. On a
  cloud room, which has neither, a strict session reaches no Nix:
  the room's own door for its worker,
  `/run/nix-untrusted/worker.sock`, goes through only for a run
  the room's launcher starts with `pi-fence --kind strict
  --nix-door`. No
  session or system bus, no SSH or signing agent, no terminal remote
  control and no abstract socket. The daemon's own socket trusts your
  account, so passing it would hand over root.
- **Writes only to the work.** The working folder, and a temporary
  folder and a cache of its own under `~/.cache/pi-sandbox`, which
  `TMPDIR` and `XDG_CACHE_HOME` name, and gcloud's settings there. Your own `~/.cache` and `/tmp`
  are out of reach both ways, since they hold tokens, code your shell
  runs at every start, and scripts other sessions run unfenced. No
  signal reaches a process outside the sandbox.
- **Its own fleets' reports, read-only.** A fleet's answer names each
  report under pi's state folder, so the run folders the fleet ledger
  holds under this session are readable, by its commands and by pi's
  file tools, for as long as the ledger keeps them. Nothing else there
  is: not another session's runs, nor the ledger. Never writable, since
  each run's supervisor reads its instructions there. On a Mac the
  profile sandbox-exec lays around each strict command grants the same
  folders, read alone, after it hides pi's state.
- **The network** stays open.

The strict profile costs 20 to 35 ms a command. The queue still reads the command as
given, and the lines that wait for its turn run outside the sandbox. A
session that asks for it on Linux without landrun on `PATH` runs no
command at all rather than run one unfenced. On a Mac it runs them as
the fence does there: inside the sandbox pi runs in, saying so once,
and none where nothing fences pi. Each still starts without the
session's tokens or agent socket: its environment keeps only the names
Linux's strict keeps, with `TMPDIR` and a few of the Mac's own, and its
shell starts with no other. That holds back what a program reads by
accident, not what a command looks for: a Mac lets a process read
another of the same user's environment (`ps -E`), the session's shell
and pi's among them. What files it reads, a token's file among them, is
that sandbox's to say.
The tool tells the agent it is sandboxed, so a refusal reads as the
sandbox rather than a fault.

It runs no command in a working folder that is your home folder or
holds it, whose startup files run outside, nor in one holding its
repository's git folder (or a `.git` file naming one inside it, as a
bare repository beside its worktrees) or lying in any git folder, a bare
repository's included, wherever it lies, whose hooks and settings
git runs outside (a folder further above a git folder outside the
repository homes is not refused, nor a worktree kept inside its bare
repository's folder, whose own git lies elsewhere), nor in one in `~/src` or `~/world` outside a repository's work, at any
depth. Nor does it in one that lies in or holds the records the
machine's node trusts, the code pi's host compiled, or a path the
agent fence hides or keeps read-only, such as `~/.config` or `~/.ssh`,
or, outside the home folder, the runtime folder, the system bus or X's
sockets where they are there, so what strict grants reopens nothing
the fence closes. A
tree the work tool cuts (`work tree`), or a snapshot, keeps its git
folder elsewhere, so a strict session works in one; a plain clone
won't do. Its repository's git folder is readable, so git reads the
history, and never writable, so a strict session commits nothing: a
worktree's own folder there names the repository git uses, and writing
it would hand over your next git command in that tree. The `.git` file
naming it lies in the work, so it counts only when the folder it names
points back at it. Its `TMPDIR` is the sandbox's, not the quest's scratch `tmp`,
so what a command saves there for later lands under
`~/.cache/pi-sandbox/tmp/<session>`, a folder of the session's own: a
command may run what it writes there, as it may in its working folder,
so no session shares one with another. A strict command inside a strict
pi keeps the pi's folder; elsewhere a `TMPDIR` naming another session's
is passed over. A folder named for a process's pid, where there is no
session, starts empty, since an earlier process with that pid may have
left files there. Nothing yet removes the folders of sessions gone.
Code written in the working folder can still run later outside, an
`.envrc` once you allow it. The sandbox narrows what a command reaches
now, not what you later run from what it wrote.

pi's own file tools run outside Landlock, so the
[sandbox file interceptor][sandbox-file] holds them to the same fence.

[sandbox-file]: ../sandbox-file-interceptor/README.md

## Starting a Command Without Stalling pi

Starting a process forks the one that starts it, and pi grows past a
gigabyte in a long session: a spawn from it took 36 ms at the median,
against 4 ms from a fresh node, on the thread that reads the person's
keys. A session hands each command to `pi-spawner` instead, a small
program core.nix puts in the system's profile, which the harness starts
once for the session; one started with `PI_SPAWNER=off` doesn't. The
command runs as it would under pi: in a process group of its own, with
the same folder, variables, stop, time limit and exit code. Where the
program isn't in the profile or stops, pi starts commands itself, as it
does when it is turned off. A command pi-spawner starts is kept on disk
as pi's own are only where the spawner answers `keeps` (see Through a
Move below); through an older one, a move waits for it. A reload
or a new session retires its load's `pi-spawner`, which closes once
the commands it runs have ended, so a background
command outlives the reload. Each load, as it starts, stops any
`pi-spawner` its pi started that runs nothing, as loads from before
retiring was possible left them, whether or not it runs one itself: a
pi that ran one earlier and runs without it now would keep that one
idle until it ends. A shared host running `pi-spawner` stops none,
since there they are other conversations'. When pi goes, its
`pi-spawner` kills every command still running but a kept one (see
Through a Move below). A command stopped, or out of time, before its
spawner says it started is killed once it does, and its call settles
once it ends; a spawner that says nothing of it for five seconds is
retired, said in the host's log, so the next command starts
another, and one not yet sent goes to pi's own spawn, while the
commands it already runs carry on. The one given up on is killed if
it starts later, unless its spawner has been gone a second by then,
its output goes nowhere, and it keeps the spawner
open no longer: the spawner closes once its other commands end,
ending it. One still running five seconds after it was closed is
killed, since it may read nothing; a command it started unsaid then
runs on.

A shared host's conversations share its process, so the machine's
mycelium node can't tell from that which one asked it for a run. The
host tells the node, on its own connection, which conversation each
`pi-spawner` it starts serves, and a command waits for that telling,
at most about four seconds, or until it is stopped; once the telling
gives up, the command runs anyway and is told no conversation until a
later telling lands. The node takes the word only from a process
proving the conversation as its host in pi's records, of its own
`pi-spawner`, and checks for itself that the kernel lets no process
trace any but its own descendants and that the host's Node.js started
with `--disable-sigusr1` as its first option and no inspector on its
command line, and with none of `NODE_OPTIONS`, `NODE_PATH`,
`LD_PRELOAD`, `LD_AUDIT`, `LD_LIBRARY_PATH`, `OPENSSL_CONF` or
`OPENSSL_MODULES` in its environment, as core.nix's unit for a host starts it, since a
command that could trace the host, open its inspector or load code
into it could speak for it. A host without them is refused, and each
of its conversations' commands told none; the node logs why, once, as
it does every refusal, and the host says each reason once on its own
error output, its printable characters only, up to 32 reasons. The
node keeps the word only while it runs, so the host says each running
`pi-spawner` again every 30 seconds, with the start it read when the
spawner began. A command run another way, as pi's own once a spawner
is lost, or kept through a host's restart under a
spawner the next host didn't start, is told its host's conversation
only where the host holds just one, and otherwise none. A spawner
not retired counts as lost once it ends, so a command that kills its own
leaves its conversation's later commands told none, where its host
holds more than one, until the conversation starts again. An unfenced command can do the same to
every conversation's, since it can see and signal every process of
its user; a fenced one, in a process namespace of its own, can't.
Code running inside the host itself, an extension a project brings
among it, could still say what it likes. So could a command able to
rewrite the harness and restart the host, or to write pi's host
records and start a Node.js of its own that passes the same checks,
or one that reaches the host's control socket and types into another
conversation, which the host then honestly says, or that opens the
host's pipe to another conversation's spawner through /proc and writes
a run into it. The word tells a
conversation apart from mistakes, then, and from a command only where
every conversation the host serves has its commands fenced from the
harness's files, pi's records, the host's socket and its processes.
While pi's fence is lifted from hosted conversations, that holds for
none, and the word tells conversations apart from mistakes only.

## Stopping a Command

Before it moves, Escape stops it as always. After it moves, `/jobs`
stops it for the person, the `jobs` tool's `stop` for the agent, and
the session ending too. Each kills the command's whole process group,
children and grandchildren alike. On Linux it also kills whatever left
that group, as `timeout`, `setsid` and some build clients do: every
command's environment carries a mark of its own in `PI_BASH_CALL`, and
a stop or a timeout kills every process still carrying it. A command
that ends by itself keeps what it left running. A process moved out
on purpose is spared: one whose cgroup is outside pi's own and outside
the slice `JOBS_CGROUP` puts work in, as `systemd-run --user --scope`
makes. `setsid`, `nohup`, the jobs sorter's scopes and
`jobs-broker run`'s stay in that slice, and a host's pi-spawner scope
counts as where work runs too, so they still die; a pi host
restarting spares the same, by the same rule. A scope an agent makes
with `systemd-run --user --scope` is spared only when it lands outside
both, and a machine whose `systemd-run` keeps an agent's units in its
caller's slice puts it in the jobs slice, where it dies. So the agent
is told to start a run meant to outlive its command and its host as a
transient service instead (`systemd-run --user --unit=NAME --collect
--same-dir --expand-environment=no`, passing each variable it needs
with `--setenv`, its `TMPDIR` among them, so its temp files stay in
the quest's scratch, where a quest is loaded, rather than the `/tmp`
every run shares; with none set it falls back to `/tmp`, and a
quest's conclusion removes its scratch, as it does the run's log
there). A service starts from the user manager, with the manager's
environment but for what it is passed, so it carries none of the
command's marks and no reap finds it, whatever its slice; and the journal records how it ended, which for a scope
nothing does. In the fence and the strict sandbox no command reaches
systemd, and the agent is told so instead. The hand-off answer tells
the agent to use the tool and never to kill the shell by hand, which would leave
what the command started running. A reload does not: the
command keeps running, and its result arrives in the reloaded session
(see [job-workflow](../job-workflow/#through-a-reload)). A timeout the
agent passed still applies in the background.

## Through a Move

A command's output reaches pi through a pipe, and a running process's
output can't be sent elsewhere once it has started. So each command pi
starts itself keeps itself on disk from its start, ready for a move to
carry it to a host (see
[job-workflow](../job-workflow/#through-a-move)). `keeping.ts` runs it
under a stub that writes its shell's pid, copies its output through
`tee -p` into a file beside what pi reads, and writes its exit status
as it ends. The command runs in a subshell, so its own `exit` or exit
trap can't skip the status line, and `tee` ignores the broken pipe a
moved pi leaves.

- **Where:** a folder of the owner's alone, under
  `$XDG_STATE_HOME/pi/agentic-harness.pi/shell-workflow/kept`, each
  file 0600, never in `/tmp`, since they hold what commands printed.
- **How much:** once the output passes 1 MiB its tail is rolled into an
  `.old` file and the copy starts again, so at most 2 MiB are kept,
  the tail as pi's own bash keeps it. A few bytes written in the
  instant of a roll can be lost.
- **For how long:** a call that ends in its own pi removes its files as
  it ends. A carried one's go once its end is said where it was
  carried, or once it is stopped. Handing one on marks it with a
  `.carried` file holding the call's own mark, so a host reaping what a
  released conversation started spares everything carrying that mark. Files left a week, by a pi killed outright, are swept
  as a session starts.
- **Where not:** commands a `pi-spawner` from before `pi-spawner
  keeps` starts, since it kills every command when its pi goes, and any
  where `tee` lacks `-p` or the shell isn't bash, run as before and
  hold a move. A `pi-spawner` that answers `keeps` leaves a kept
  command running when its pi goes, so its calls are kept like pi's.
- **Queued, with a time limit:** heavy work the machine's queue holds
  runs under a clock of its own, started when its turn begins.
  `timed-keeping.ts` remembers each such call by the signal pi ran it
  under, so it is carried like any other, with the time left of its
  limit as its deadline, and the clock here stops once it is handed
  on.

## Limits

- Calls a codemode script makes are never moved, since the script needs
  the real result.
- Nor are a print (`pi -p`) or JSON run's, `background` included: the
  run exits once its prompts are done, which would kill a moved command
  before its result was heard. A long command holds such a run instead.
- Without job-workflow loaded nothing is moved, and bash behaves as pi's
  does.
- A minute is one constant, `HAND_OFF_MS` in `hand-off.ts`. It was
  five, chosen from the session logs, where people started aborting
  commands at about seven minutes. On 2026-10-25 it came down to a
  minute, since a session in a call can't be steered: pi hands it
  messages only between tool calls, and questions to sessions sitting
  in long commands waited 13 to 31 minutes.
- Another extension that also registers `bash` would replace this one,
  or be replaced by it, depending on load order.
