# Fence

The agent fence: what every fenced command may see and write, the
copies it binds over files inside, its doors to GitHub, the clipboard
and the builders, the routes a refused command is told, its profile on
a Mac, the census of who runs fenced, the pre-flight checks that prove
it still lets the work through, which pis it takes, the line each
refusal leaves in the system's log, and its one exemption.

Many entries because each is one piece of the fence that every other
reads against: split into folders, a path's way from hidden to let
through to read-only would cross folders, and a reviewer reading one
would miss what another binds over it.

## Files

- **`fence.ts`**: the agent fence, as bubblewrap's and landrun's
  arguments: each command's own processes and devices, no desktop,
  and the settings, startup files and git's code read-only; what it
  never lets through, the one SSH agent it lets in (core's proxy),
  the private keys it empties, and where it keeps pi's own file tools
  from.
- **`fence-command.ts`**: the shell text that runs a command in the
  fence, with every variable exported but those naming the desktop,
  its doors to Nix, SSH's agent and GitHub, and the fence's own
  `wl-copy` and `wl-paste` ahead on the path.
- **`fence-args-file.ts`**: bubblewrap's arguments in a file it
  reads through `--args`, and the git folders the after-check guards
  in another, among the fence's copies in the runtime folder, so a
  command's text stays under the 128 KiB Linux takes in one string
  however many trees its session holds; each named by what it holds,
  renewed each use, and removed after a day unused.
- **`fence-github.ts`**: the GitHub door (core's
  `modules/pi/github-door`) as the fence uses it: the session's own
  folder bound in read-only, gh and git sent through the door's relay
  with a placeholder token and the session's trust bundle, and the
  door's control socket kept out.
- **`compile-cache-place.ts`**: where every pi process keeps node's
  compile cache and the host's, a private folder of the login's
  runtime folder that the fence's root empties, or else a folder of
  pi's state the fence holds read-only, so no fenced command can plant
  code that node runs outside the fence.
- **`compile-cache-sweep.ts`**: removes what node's cache in the
  runtime folder holds that nothing read or wrote for a day, at most
  once an hour, since each install adds a set of entries and that
  folder is memory.
- **`fence-dev.ts`**: the session's own writable copies of dev's
  settings and git's global settings, one set for each pi process,
  made outside and bound over the person's, so a fenced `dev up` can
  write them and the person's stay read-only.
- **`fence-disk.ts`**: the disk as the fence reads it, what a path
  is and what a folder holds, which a test hands in a disk of its own
  for.
- **`fence-cgroup.ts`**: the shell text that lays a fenced command's
  own cgroup alone under `/sys/fs/cgroup`, read-only, read as it
  starts, so it sees no other session's scope, count or memory.
- **`fence-docker.ts`**: whether Docker's settings hold a login
  or name the keychain's helper, and are then emptied inside.
- **`fence-hidden.ts`**: what the fence keeps from every command,
  read from `data/fence-hidden.json`, which core's secret asks read
  too.
- **`grantArgs` in `fence.ts`**: what the machine grants the strict
  profile (`../sandbox/machine-grants.ts`), bound into the strict
  fence's root after its own `/dev` and emptied runtime folder, which
  would hide a granted device or token; read-only for a read,
  writable for a write, a device for a path under `/dev`. Every read
  comes before every write, so no read hides a write within it. The
  strict root binds the node's worker socket folder too, as Landlock
  is told of it.
- **`fence-let-through.ts`**: what the fence lays itself: in the
  runtime folder, its doors and pi's folder, and outside it, the
  folders it covers after the grants (`COVERED_AFTER_GRANTS`: the
  system bus's and X's sockets'). The fence and a machine's grants
  both read it, and the grants may bind over none of them.
- **`fence-nix-door.ts`**: which door a fenced or strict command
  reaches Nix through: nix-offload's door for agents' builds where
  the machine lends builders, so they build on a lent builder; a
  cloud room's own door for its worker, where every folder above it
  is root's alone to write, for a session's fence and for a strict
  run whose starter asked for it (`pi-fence --kind strict
  --nix-door`), never for a strict session; else the Nix daemon's
  door for sandboxes in the runtime folder. A strict run's nest
  hides the folder of a room's door from the programs it starts
  unless the run took that door, so one of them is answered "No
  such file or directory" there. A starter that asked for the
  door and wasn't given it is told so on stderr, with which check
  kept it, and the run goes on without.
- **`fence-gpu.ts`**: the GPU's render nodes, bound into every
  fence's /dev, and never a card node.
- **`fence-git-root.ts`**: a worktree's shared git folder, read-only
  inside, and watched from pi's process as a second guard that removes
  any name planted that sends git outside elsewhere, and stops the
  session that could have planted it.
- **`fence-git-route.ts`**: the route a fenced git command is told
  when the read-only shared git folder fails it (a branch or tag
  delete, `git pack-refs`, pruning a packed ref), a tree it doesn't
  hold, signing or World's Delta credential, each one counted.
- **`fence-route.ts`**: the route a fenced command is told when the
  fence refused it something not git's: a pass kept, or a write
  outside what the session holds, each one counted.
- **`fence-direnv.ts`**: direnv inside the fence, which trusts the
  work trees and quests' scratch folders through settings of its own,
  never the person's allow list, and the route a refused `.envrc`
  is told.
- **`fence-broker-trees.ts`**: the work tool's trees read-only
  inside but the session's own, their `.git` files aside, since git
  outside runs in every one.
- **`fence-worktrees.ts`**: which worktrees a fenced session writes,
  the one it stands in and each other it holds, so git and pi's file
  tools work in a held tree from a command started elsewhere.
- **`fence-clipboard.ts`**: the fence's own `wl-copy` and
  `wl-paste`, first on a fenced command's path, which ask core's
  clipboard door outside rather than a display.
- **`fence-lifted.ts`**: the fence lifted from every session but a
  fleet's subagents until it relands, since the default from 13
  November stayed in each running pi's own environment.
- **`installed-only.ts`**: whether a fenced session's children and
  reviewers may start, which they do only while this package runs
  from pi's installed packages, since each loads its files outside
  the fence.
- **`package-root.ts`**: this package's own folder as the process
  loaded it, apart from `installed-only.ts`, which reads pi's settings
  through pi's own package, so the fence's code that scripts and
  reviewers' launchers reach under plain node loads without pi.
- **`fence-runtime-dir.ts`**: the runtime folder the fence lays, in
  the plain form every reader judges it by: `XDG_RUNTIME_DIR` without
  a doubled, dotted or trailing slash, and none when it is relative,
  as the XDG spec says. The fence, the file tools' refusals and a
  machine's grants all read it here, so none compares the raw value.
- **`fence-run.ts`**: one command in the fence for a caller outside
  pi, such as the mycelium node's `runs` prefix: the agent fence, or
  the strict profile inside the fence's bubblewrap root, refusing a
  folder whose writes would reach what runs outside
  (`scripts/pi-fence.ts`). On a Mac it runs the command under
  sandbox-exec instead.
- **`fence-child.ts`**: pi-fence's run of that command, in a group
  of its own that ends with pi-fence however pi-fence ends, a caller's
  signal or a kill outright, since a Mac's sandbox doesn't die with
  its parent as bubblewrap does. It contains accidents, not a hostile
  command, which can leave its group.
- **`fence-seatbelt.ts`**: the fence on a Mac: the same mounts as
  a sandbox-exec profile, rule for rule, mach services allowed only
  by name, its own processes, the sockets and ports it is given, and
  the Mac's own secrets hidden.
- **`fence-builders.ts`**: the builders' runtime folders inside the
  fence, read-only and without the cloud token nix-offload's lenders
  hold, since Nix finds its builders elsewhere and `nix-offload there`
  runs outside.
- **`fence-census.ts`**: every live session on the machine, judged
  by what its commands' processes show rather than what its presence
  claims: proven fenced (NoNewPrivs, mounts of its own, and nothing
  the fence hides in sight), claimed by its environment while it runs
  nothing and seen fenced in the last day, or unfenced
  (`pi-fence census`). Each says whether the fence's first stage
  takes it, and why not, so `pi-fence census --stage` judges and
  exits on those alone and counts the rest unjudged by why: the
  stage takes no terminal's pi or the attended host's, nor a subagent
  or background conversation before its step joins, so the whole
  census can't judge it. One that is none of these fails it, named by
  pid and command, since the stage should have taken it. It judges
  this machine's sessions alone: a presence that names an owner on
  another machine is left out and counted, whatever fence it names,
  unless that owner is shown to run on this boot, which is then
  judged as a session here.
- **`fence-census-text.ts`**: the census as a person reads it, its
  counts first and then a line for each session not proven and each
  kind of presence left out.
- **`fence-census-here.ts`**: the census run on this machine, over
  every realm's presences and what earlier censuses saw, loaded by
  `pi-fence` only when the census is asked for, so its run path needs
  no package.
- **`fence-preflight.ts`**: how the fence's pre-flight runs a check,
  fenced as a session's command or outside, and turns verdicts into a
  report and an exit status (`scripts/fence-preflight.ts`).
- **`fence-preflight-checks.ts`**: the checks themselves: what the
  person and agents must still be able to do with the fence on, and
  what must stay refused.
- **`fence-preflight-desktop.ts`**: the checks of the person's
  desktop: a fenced copy and paste with his selection kept, and a
  fenced window opening behind, each leaving his focus where it was.
- **`fence-preflight-git.ts`**: the checks of git in a fenced
  worktree: its everyday work still goes, and git outside never sees a
  name planted in the shared git folder.
- **`fence-home.ts`**: what in the home folder runs code as the
  person later, which the fence keeps read-only: settings, startup
  files and programs' entries whose settings name a command, with
  the caches within them bound back and the programs given a home of
  their own in the sandbox's cache.
- **`fence-config-home.ts`**: the config home where it lies outside
  that: the folder `XDG_CONFIG_HOME` names, where the home's
  `.config` leads when it is a link out of the home folder, or where
  a link in the home's `.config` leads. pi reads the commands a push
  runs from its folder there, git outside the fence its settings
  from its own and nix its plugins from its own, so those three are
  made before the fence, kept read-only at their real paths as the
  home's `.config` is, and the folders above them pinned, which a
  command inside can then neither move nor remove ("Device or
  resource busy"): ask for that outside the fence. The rest of such
  a config home stays writable, so what else runs from it (units, a
  shell's startup) is not kept. One the fence can't bind (no folder,
  or a link leading over what the fence laid) is said once and only
  refused to pi's file tools. On Linux only; a link that leads to
  one of them can still be swapped; a session run strict by landrun
  alone keeps none of it; a home reached through a link has no pins
  above one inside it; and it is this pi's config home that is
  kept, not one another pi was started with.
- **`fence-repository-homes.ts`**: the folders outside the home folder
  the person's settings name in `sections.fence.repositoryHomes`, read
  from the settings file in the home folder whenever it changes, which
  the fence keeps read-only as it keeps `~/src`; on Linux only, and
  never the disk, the home folder, the harness's install, pi's own
  cache or state folder, or a link. The git guard trusts a home only
  while it is the folder pi's record, written by the first pi to read
  it, says it first was.
- **`fence-seed.ts`**: those own homes seeded from what the person's
  programs already downloaded (cargo's crates, index and git clones),
  copied one way by reflink, again at most every ten minutes.
- **`fence-copy.ts`**: where the fence keeps the copies it binds over
  files inside, pi's folder in the runtime folder, written when they
  change.
- **`fence-gcloud-door.ts`**: a room's gcloud door, the root-owned
  socket that runs gcloud for its caller: the ordinary fence reaches its
  folder, a language server's, the strict fence and the nest never do,
  and where it is laid a fenced command is told nothing of a token.
- **`fence-gcloud-ssh.ts`**: the session's copies of what gcloud's ssh
  writes in `~/.ssh`: its known hosts, bound writable and brought up to
  date before each command, and a stand-in for its private key, so
  gcloud signs through pi's agent proxy rather than making a key.
- **`fence-folders.ts`**: the folders those copies and dev's are kept
  in, made for this account alone where several pis may race to, and
  never a link or a folder another account left taken for pi's own.
- **`fence-npmrc.ts`**: the copy of `~/.npmrc` the fence binds over it,
  every line but its registry tokens'.
- **`fence-quest-locks.ts`**: the quest lock folder bound back writable
  into the emptied runtime folder, only where it is a folder of the
  person's alone, so a fenced writer and one outside take one lock; an
  empty file in its place otherwise, so a fenced writer writes no quest.
- **`fence-quest-temp.ts`**: the session's own quest's `TMPDIR` link,
  made alone in the emptied runtime folder, and a path through it read
  as the scratch it leads to when pi's file tools write.
- **`fence-ssh.ts`**: the copy of the system's SSH settings the fence
  binds over them, each included file written in, since ssh inside
  refuses root's files as nobody's.
- **`fence-stage.ts`**: which pis the fence takes by default in its
  first stage (subagents, fresh `quest spawn` sessions and those listed
  by hand, under pi's state, `scripts/fence-stage.ts`, and once its
  `everyone-joins` file is written, every background host conversation
  too), and how
  `PI_SANDBOX` reads: `off` runs a session as it is, and an empty or
  unknown value reads as the fence, saying so once.
- **`fence-declaration.ts`**: the fence a spawned session tells
  mycelium's node it runs in: the spawn's own word, `fence` or
  `strict`, then its quest's, with a word that names neither refused
  rather than read as a fence. The two tests a fence passes are said
  word for word. One nobody declared tells the node, from `default`,
  what it truly runs: strict under a strict parent, which its child
  keeps, the fence where the first stage takes it, and none otherwise.
  A fresh session starts with `PI_SANDBOX` set to a declared fence,
  or to strict under a strict parent; any other sets none, so the
  stage decides as before.
- **`fence-log.ts`**: the line each sandbox refusal in pi's own
  process leaves in the system's log under `pi-fence`, naming the
  tool, sandbox and session but never what was asked for.
- **`folder-code.ts`**: which entries of a folder's own `.pi` hold
  code pi would run outside the fence, as against words it reads:
  the one list a host pins by and a plain pi asks of a tree an
  agent cut before it trusts it.
- **`brought-code.ts`**: which files of a tree's `.pi` code a carry
  brought that the trunk its checkout tracks doesn't hold, by git,
  and the mark an arrival leaves of them, so a plain pi answers no
  only for a folder whose `.pi` still holds one and a `.pi` that is
  the repository's own loads as ever. The trunk is read as origin
  names it, never guessed; a mark only grows at an arrival, and only
  the person's `--approve` takes from it, for the folder it was
  given in. Its header lists what it doesn't tell apart.
- **`offload-exemption.ts`**: the fence's one exemption, a
  `nix-offload there` call let out to run as the person: what may go
  out, and the environment and git it is given there, through
  `nix-offload outside` where it has one.
