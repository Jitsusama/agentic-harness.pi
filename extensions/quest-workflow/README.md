# quest-workflow

The quest extension: one hierarchy of quests. Replaces the
old asks/sidequests/issues/PR-notes substrate with a single
quest model: campaigns (quests), subquests under them and
free-standing sidequests, with plan, research, brief and
report documents living underneath.

## Tool

One tool, `quest`, with action verbs. Every verb below is
shipped and tested.

- **Lifecycle**: `create`, `load`, `unload`, `show`, `list`,
  `tree`, `expand`, `reopen`, `reclassify`. `reopen` returns a
  concluded or retired quest to active: the loaded one, or with an
  `id` another where it lies, the session staying on its own.
  A reopen by id is one `undo` takes back, and its answer names
  the priority the seal left, which it doesn't restore.
  A `create` on a cloud room asks the room's node to share the
  new quest, the quests above it first and the top one first
  (`mycelium share` with the id alone), so the machine that made
  the room takes it up and a file of the quest opens there. It
  asks once the create's turn has ended, so a slow node holds no
  other conversation's quest calls, and its answer is said after
  the create's own: shared, with the node's sentence; not yet,
  where the room's mycelium is from before a session could ask;
  not known, where the node gave no answer in ten seconds or the
  call was stopped; or what came back, quoted last and in marks,
  beside the command that asks again. The quest is made whatever
  the node says, off a room nothing is asked, and
  `PI_QUEST_SHARE=off` asks nothing anywhere
  (`verbs/shared-where-made.ts`). A quest a sprout's start makes
  is asked for the same way, once its marks and tie are written,
  and its first words say what came of it, naming what stands in
  marks a report. Its own quest replayed is asked for again, since
  the start that made it may have ended first; a live quest it
  joined is not asked for by that start, being its maker's. A
  quest made on a room before either asked is asked for by the
  first start of a session on it, on screen or hosted, a sprout's
  later starts among them: off the start's own path, with nothing
  said in the conversation, and kept in the session's log, with
  the room, once it and every quest above it are heard shared, so
  no later start of that session on that room asks again
  (`sessions/shared-at-start.ts`). A room from before a session
  could ask is asked again at the next start; a refusal is one
  line, in a host's log or as a notice on a screen; the session's
  end stops an ask under way.
- **Document stage**: `think`, `draft`, `build`,
  `conclude`, `retire`, `focus`, `unfocus`. `draft` accepts a
  `kind` override to correct a document kind before its id is
  minted.
- **Priority and rank**: `promote`, `demote`, `drive`,
  `park`, `defer`, `top`, `bottom`, `bump`, `sink`,
  `before`, `after`, `renumber`.
- **The machine's queue**: `queue-first` marks the quest `id`
  names with `queue: first`, so its sessions' builds and checks go
  ahead of other agents' bulk work; `queue-normal` takes it off.
  Either works on any quest, loaded or not, and journals it.
  Priority could not say this: 14 quests sat at driving on 25
  October when one lab's builds were to go ahead.
- **Structural edits**: `reparent` (single or comma-
  separated batch), the `conclude` / `retire` sweep (an
  `id` naming quests not loaded here), and `undo`. All
  structural edits are atomic and journalled so `undo` can
  reverse them, but for the sweep's removal of each quest's
  scratch folder: its `undo` restores status and priority
  only, and both its answer and its dry run name each
  folder that goes. `reparent` and the sweep take a `dryRun`
  preview; `undo` has none, and given one it refuses and
  says what it would reverse. Every session shares the one
  journal, and each entry says whose it is, so `undo`
  reverses only the calling session's own newest change.
  It refuses when the session has none, or when another
  session has changed one of its quests since; an `id`, if
  given, must be one that change touched.
- **Dry runs**: an action that can't preview refuses
  `dryRun: true` and does nothing, rather than dropping it
  and acting for real. That includes `conclude` and
  `retire` of the loaded quest or a document, which only
  the sweep previews. The list of actions that preview is
  in `dry-run.ts`.
- **Aliases**: `alias-add`, `alias-remove`.
- **Orchestration**: `orchestrate` and `unorchestrate` set or
  clear the `orchestrator` mark on the quest `id` names, else
  the loaded one. The session with a marked quest loaded
  orchestrates every quest below it, up to the next marked one;
  those sessions join `#orchestration/<address>` and name it in
  presence as `orchestratedBy`, with nothing else wired. Each
  of those sessions starts with the marked quest's Context
  section in its prompt, as its standing rules, and is told
  once when that section changes. A quest whose README says
  `context-stands: true` adds its own Context after them.
  Until Monday 16 November 2026, half of WCJQSG's builders
  (an odd second-to-last hex digit in the session id, all
  but WCJQSG and 16V6F4) also hear one habit line, sending
  independent looks in one step, as a trial
  (`batching-trial.ts`). A quest id on its own line in
  `mission/trials/batching-out` under the state folder takes
  that quest's sessions out at their next turn, and
  `PI_BATCHING_TRIAL=off` ends it everywhere. Every
  open marked quest is listed, parents first, in
  `orchestrators.json` in quest-workflow's state folder (its
  id, address, short name, title and parent), looked at again
  after each quest action and at session start, so the
  desktop can offer one that has no session.
- **Steward**: `config` with `ref` `steward=true` makes the
  quest `id` names the person's steward, and `steward=false`
  clears it. Its session carries what needs the person from
  every quest below it, up to the next steward, apart from who
  orders their work; while a live session signs with its
  address, each of those sessions names it in presence as
  `stewardedBy`, and the mesh's `person` reaches it.

- **The node's record of an orchestration**: a session with an
  open marked quest loaded tells the mycelium node it heads that
  quest and orchestrates each open quest it is nearest above
  (`mycelium orchestrates`, `orchestration/claim.ts`), at session
  start, after each quest action, and at a turn's start once the
  quest changed, or five minutes after it last sent a claim or a forget, by
  a turn or a timer that looks each minute, when it says the claim
  again in case the node let it lapse. Between those, a claim the node last recorded for
  this session is not asked again, and one it refused or never
  answered waits five minutes, each ask on its own wait. Loading a
  quest that orchestrates nothing forgets the claim, so does a
  conversation ending by a quit or a swap (not a reload or a park),
  whose end sends that forget at once, beside any ask still in
  flight, and waits up to 1.5 s for its answer, and a session that
  starts with nothing to claim forgets once, for a claim made before
  a reload. A refusal leaves the node holding what it held, so a
  quest headed before, or one an earlier session claimed, is then
  forgotten, and the claim asked again once an earlier session's is.
  A keeper's first claim, refused, forgets what it held before and
  is asked once more at the first turn or tick from half a minute
  on, so within about a minute and a half, since a swap's successor
  can reach the node ahead of its predecessor's forget. The node
  refuses a quest another session heads or lists, and each refusal
  is logged once, on one line, as a warning in the system journal,
  tagged `pi`. The node takes the session from the asking process's
  `PI_SESSION_ID`, so any process of the account, an agent's shell
  among them, could claim or forget for another session: the claim
  routes messages, and is no lock. Asks run one at a time with the
  session's own environment, from `/` rather than the session's
  folder, at most one waiting, and none after the session shuts
  down. Without a node socket nothing is asked.
- **What a session is doing**: after each quest action, each
  write to the focused plan and each start, it says (through
  `lib/internal/quest/sessions/doing.ts`)
  the focused plan's next item and the quest's newest Journey
  line in `doing/<session>.json` under the state folder,
  rewritten only when either changes, removed with no focused
  plan or at the session's end. The mesh puts it on the
  session's presence as `doing`, for the map.
- **Quest index**: every open quest is listed the same way in
  `quests.json` beside it, for the launcher's Agents place:
  its id, address, short name, title, Summary, kind, status,
  priority, rank, parent, the address of its orchestrator, its
  documents with their stages, its attached sessions, `resume`
  (the session a closed quest reopens in, its folder, and `at`,
  when it was last live by its log or its presence), `start`
  (the folder `spawn` would open it in) and `updated`. What a
  session is doing stays in presence. A session started with
  `QUEST_WORKFLOW_ORCHESTRATE=1` beside
  `QUEST_WORKFLOW_AUTOLOAD_ID` marks the quest it loads as
  orchestrating, which is how the launcher starts an
  orchestrator for a quest that never had one.
- **Sessions**: `session-attach`, `session-detach`,
  `session-rename`, `session-audit` (report any session active on
  more than one quest). Loading a quest, and each start on one,
  detaches the session from every other quest it still reads active
  on, as a straggler of an earlier run. A `session-attach` marks its
  record `deliberate`, so that one stays active beside the loaded
  quest through a reload or resume, and the audit doesn't count it;
  any detach clears the mark. A session that detaches itself from
  the quest it has loaded, or still waits to load, puts that quest
  down too, since each start attaches a session to the quest it has
  loaded. Its log then says which quest it left, so a later start
  standing in that quest's folder or tree leaves it down; loading
  any quest, or a spawn for that one, takes the word back.
- **Working trees**: `tree-add`, `tree-adopt`, `tree-list`,
  `tree-release`, `tree-expand`. `tree-add` scaffolds a fresh
  worktree the quest owns and auto-prunes on conclude; `tree-adopt`
  registers an existing tree the quest only references and never
  auto-prunes. A session's record that is detached blocks neither
  a prune nor a `tree-release`, unless a pi on this machine still
  runs that session or may, as one does whose session loaded
  another quest, was swapped for another or is held parked (asked
  by the process its record names and by the session's id, as a
  carry's arrival asks; what can't be told keeps the tree); one
  still attached within the tree blocks both, the sealing
  session's own included. The refusal says why each stands and the
  road that takes the tree: once each such session has ended,
  `tree-release` from a session outside it, and `session-detach`
  for an attached record whose session is already gone. A
  `tree-release` reads every quest afresh, so on a host whose disk
  is slow it is refused until the read answers. A conclude or a retire of the
  loaded quest tells the provider of each tree it prunes that the
  tree's work has `ended`, and so does a `tree-release` with no
  force of a tree whose quest reads sealed (`verbs/tree-ended.ts`):
  a provider that would refuse a tree holding uncommitted work may
  then keep that work whole somewhere of its own and remove the
  tree. What it says it did (`say`) is written to the Journey as it
  is said, at most eight lines a tree, and repeated in the answer;
  `say` throws where the Journey can't take a line, on a ninth,
  and on one that says nothing. The word goes
  only to the provider the tree's record names, of a tree no other
  live quest tracks, with the quest's sessions read whole, and only
  once the machine says nothing else stands within the tree,
  whoever's quest it is (`verbs/tree-stood-in.ts`). A live session
  there keeps the tree, as one of the quest's own does: one, of any
  realm, whose record names a folder in it and that a pi here runs,
  a holder keeps parked or a host keeps on its roster, or one of
  this machine on the mesh with its folder there. So a cell
  sprouted into a tree another quest cut keeps its folder and the
  work it holds there, and the answer names it. The word alone is
  withheld, and the tree goes as it always did where it holds no
  work, for a session of another quest that has ended and that a
  restore or a wake brings back (nobody closed it, or it was lost
  or parked within a day of the later of that and the boot; the
  answer says until when); for a process of this account that works
  in the tree, runs a program kept in it or holds a file of it
  open, read as the sweep reads them before it takes a tree
  (`lib/core/work/busy-among.ts`); and for a read that failed, a
  session nothing can be told of, or processes that can't be read
  at all, as from a room's pi or a fenced command, which count
  theirs in a namespace of their own. A release that then fails
  says which, and what frees the tree. One session record this
  harness doesn't read withholds the word only for a tree it names
  a folder in, or for every tree where it doesn't say its folder,
  until the file is mended or removed. The asking walks every
  process, so the quest's own record and the stop are read again
  once it has answered. A live quest's `tree-release` says neither,
  and the built-in provider reads neither. `tree-adopt`'s
  answer says that adopting wrote no tree record,
  so unless a tree record names this session on the tree, a carry
  of the session to another machine is to be counted on leaving
  it behind; that its branch is pushed first; and that what stays
  goes only with a carry of the whole quest, where it is on a
  branch and has an origin. Both accept a `cwd` parameter, so you
  scaffold or adopt from any session without changing its
  directory: point
  `cwd` at the repo to scaffold from, or at a path inside the tree
  to adopt. `tree-release` and `tree-expand` take `cwd` the same way,
  as a path inside the tree to act on; with several trees on the
  quest they refuse rather than pick one, and a path that names
  none of them is refused with the list. `tree-expand` pointed at
  a git tree the quest has no record of adopts it first, as
  `tree-adopt` would, refusing one another quest holds or a
  repository's main checkout, since adding a zone changes nothing
  already checked out.
- **Terminal spawn**: `spawn`, `spawn-tab`, `spawn-pane`,
  `spawn-window`, and `reopen-sessions` with `force`. Each takes
  `terminal`, `layout` and `nesting` for the call and
  `dryRun` to see the decision without opening anything;
  otherwise the person's `terminal` settings decide, by
  quest, by project or by default, and the answer names the
  layer that chose. The command is typed into a login shell
  so the person's startup files put the right pi on PATH.
  A spawn that reopens a session (`pi --session`, given or
  picked) opens where that session ran, even over a `cwd`
  the call names, since pi finds a session by id only among
  the logs of the folder it starts in. Any other opens in the quest's newest tree, else its latest
  live session's folder, else a tree's repo, else the
  checkout a parent quest's newest tree was cut from, else
  the spawning session's folder when it is in a repo (its
  checkout, when that is a linked worktree), and only then
  home. It never opens in the quest store or inside a parent
  quest's tree, which is that quest's alone, and says which
  chose: pi loads a repo's
  AGENTS.md only when it starts inside it, and a new builder
  subquest has nothing of its own yet.
  `reopen-sessions` gathers tabs with no window to hold them into one
  new window, and counts a session reopened only once its pi
  has started. A lost session pi never saved, since it was
  lost before its first message, has nothing to resume:
  it starts a fresh pi on its quest in its folder
  instead, says so, and stops offering it once a session is
  running in its place. See the terminal library's README for
  the settings.
- **Sixteen at a call**: `reopen-sessions` with `force` opens
  the first sixteen lost sessions and names any left by id,
  with their lines; a call given those ids opens them, and
  retakes none of the first sixteen still on their way back.
  Until 8 December it opened none past sixteen and handed
  every line back.
- **Replaces a window, never adds one**: before `reopen-sessions`
  with `force`, or a `spawn` that resumes a session, opens anything,
  it asks the machine's node what it holds (`mycelium held`). A
  session a holder still runs is left alone; one held parked is
  woken in its own window, and one a running pi host holds parked,
  for an idle park or because its process ended, is woken through
  its park's wake file and answered as one the host holds open,
  never refused (#2483); and for the rest, every window still
  showing it with no pi left under it is closed: the holder's, and
  any kitty window marked `pi_session=<id>`. A window it opens
  itself ends with its pi (`exec`), carries that mark, and sits
  on its orchestrator's workspace, the orchestrator's window first
  and its sessions after it by title (`window-place.ts`). Off
  Linux, and with `PI_SETTLE=off`, as the tests set, it settles
  nothing.
- **Reopen through the launcher**: `reopen-sessions` with `force`
  first hands the sessions pi saved to the desktop's launcher
  (`qs ipc call sessions reopen`), which opens them one at a
  time, each back on its workspace in its place, so one placer
  orders the screen. It doesn't when the call names a terminal,
  layout or nesting, in a realm other than the machine's home
  one, or with `PI_LAUNCHER=off`, as the tests set. What the
  launcher doesn't take, every one when it doesn't answer, and
  a session pi never saved open as above, two seconds apart.
- **Spawn through the launcher**: a `spawn` the settings would
  open as a kitty window of plain pi, on this machine, goes to
  the launcher the same way, so it places that window too: a
  resumed session by its id, a new one marked fresh with an id
  minted for it and its quest, which the launcher starts with
  `pi --session-id`. A restart's `command`, `pi --session <id>`
  alone or with `--model <model>`, goes too, with that model, and
  so does a new `pi --model <model>`.
- **On the spawner's model**: a spawn that starts pi by itself,
  new or resumed, starts it with `--model` set to the asking
  session's model and thinking level, so it never falls to
  whatever pi's default says. A `command` the call gives, or an
  agent a realm starts in pi's place, keeps its own.
  The same cases as reopen-sessions' leave it out, and so do
  another terminal or layout, any other command and another
  machine; a launcher that doesn't take it leaves the window to
  open as above. A dry run asks it nothing.
- **Without taking focus**: every session reopen-sessions and
  spawn hand the launcher goes with `focus: false`, its quest and
  the session that asked, so its window opens unfocused where its
  quest's sessions are. A session reopened or resumed also says
  `replaces`, its own id, so it opens where its window was; one
  they open themselves leaves focus where it is (lib/terminal). Only the person's own press focuses a window.
- **Sets to work by itself**: a session a spawn starts running
  pi, fresh, resumed or with flags the call's `command` gives it
  (`pi --model ...`), or behind a holder's `--`
  (`mycelium --realm work hold -- pi ...`), is told first to carry on with its quest
  from its README and focused plan, and, when the spawn gives
  `note`, what it was started for. The spawn leaves the words in
  the quest workflow's state folder, named by the session's id for
  the launcher and by a token in the new pi's environment
  otherwise; the session takes them as it starts and sends them
  as an automated turn, unless its command line already gave pi a
  first prompt. Words wait 15 minutes at most. A session held on
  another machine can't reach them and starts without.
- **Or its spawner hears**: a minute after a spawn that left
  words, the spawning session looks for the new session's first
  turn: the record it left of taking its words, and a user
  message in its log. While the words still wait and a process
  names the session, its pi is taken to be starting, and it looks
  again each minute for up to 5 minutes. When there is none it
  starts its own turn,
  naming the session, the quest and what the records show; when
  the session ran, it says nothing.
- **Says when trust waits**: a pi started in a folder pi will ask
  to trust (resources its trust gates, no saved decision, the
  default `ask`, and no `--approve` or `--no-approve`) stops at
  that prompt before it reads its words. The spawn's answer says
  so, and the look a minute on tells at once, naming the folder,
  rather than waiting 5 minutes for a slow start. A tree the
  work tool cut is trusted by the harness itself
  (work-integration), so a spawn there never waits on it.
- **Behind a lock**: a session handed to the launcher while the
  screen is locked starts behind the lock and goes to its place
  once the lock is gone.
- **Spawn on a machine**: `spawn` with `machine` asks this
  machine's mycelium node to start the session held on that
  machine, through that machine's own node when it is another,
  then opens the usual terminal here on the words the node
  answers that join it. Closing that window leaves the session
  running, and the words join it again from any terminal; the
  answer names the machine and the held id. On another machine
  it begins in the same folder under that machine's home, or in
  its home when there is none there or the folder is outside
  home, and it starts fresh, since a session's history is saved
  on its own machine. A dry run asks the node nothing. A held
  session runs under its holder, not kitty, so a session it
  spawns in turn opens beside the window the node says it is
  shown in (see the terminal library's README). `reopen-sessions`
  refuses `machine` and `needs`: it reopens this machine's saved
  sessions.
- **Held by default**: a plain `spawn` naming no machine or needs
  asks the node where work needing nothing goes, and starts held
  there, this machine included, so a session runs as a cell of the
  node rather than in a bare window or a pi host (Joel, 1 December:
  agents "need to be running in mycelium, not stranded pi hosts on
  this local machine"). A spawn that resumes a live session, or names
  a `host` or a `command`, goes as it says. An idle session it
  reopens, or any command that resumes a log, landing here, reopens as
  before, its holder settled first, since a second pi on one log would
  split it. A fresh pi it starts held runs under an id minted for it
  (`pi --session-id`), named in the answer, so a later restart finds
  that holder. A start that names or resumes a session and gave no
  answer may still land, so for ten minutes from that answer the
  same start from the same session is refused rather than asked
  again, even when the node hung up before reading it: a second start
  could put two pis on its log. Past them, a fresh pi starts under a
  new name, and a resume is asked again on the same log. Only this
  session's memory keeps the refusal, so another session, a reload,
  or a start that differs from it, as by machine, folder or command,
  is asked as usual. A start placed here opens in a window in its place only
  when no node was reached to ask and no earlier start under its name
  may still land; a start the node refuses in its own words, such as
  no seat being free, is refused, naming `host` and `command` as the
  spawns that go as they say.
- **Spawn into a host**: `spawn` with `host` set to `attended` or
  `background` asks this realm's shared pi host, over its control
  socket, to hold the session rather than opening a terminal. The
  realm and socket come from the asking conversation's environment,
  never the host process's. A fresh session is opened with its quest,
  the spawner's model and its first words in the one request; a
  resumable one is adopted from its log and told nothing, so a note
  beside it is refused, as is adopting a session still live. It goes
  alone: `terminal`, `layout`, a `spawn-*` verb, `nesting`,
  `machine`, `needs` and `command` are refused beside it, and so is a
  quest whose needs place it on another machine. A host that refuses
  names its code; one that never answers, or answers something
  unreadable, leaves the outcome unknown, and nothing is retried or
  opened in its place. A dry run calls nothing. `reopen-sessions`
  refuses `host`. An attended host's answer gives the words that
  view the session: `mycelium --realm <realm> attach --host <key>
  --session <id>`.
- **Spawn into a host by default**: `spawnHost` in the config's
  `quest-workflow` section (`off`, the default, `attended` or
  `background`) sends a plain `spawn` to that host as if it named
  `host`, read at each spawn, so it takes with no reload. A spawn
  naming a host, `terminal`, `layout`, `nesting`, `machine`, `needs`
  or `command`, or a `spawn-*` verb, goes as it says. A spawn the
  node placed here starts held instead, and says why. It opens in a
  terminal, and says why, when the quest's needs place it on another
  machine, the realm starts an agent other than pi (a personal realm's
  pi-claude), or no host of the kind is there: no realm, no socket, or
  nothing listening, which a `list` asks, in a dry run too. A host
  that is there and refuses opens nothing else, as with `host`. A
  setting it can't read is said and left off. The pi the desktop's
  launcher starts for a spawn reads the setting again before it draws
  (`launched-spawn.ts`), so a spawner that hasn't reloaded since the
  setting came still lands in the host: the pi opens the conversation
  there with the spawn's first words and ends, and its window closes
  with no frame drawn, after a blink while the window's shell starts.
  The host names that session itself, so the spawn's own id is
  recorded as taken by it, which is how the spawner's look for its
  first turn finds it started. When the host isn't there or turns it
  away, the pi stays in its window, says why, and starts as usual;
  each one leaves a line in `launched-spawns.log` in the extension's
  state folder.
- **Decide before any window opens**: to take out that blink, the
  launcher first runs `scripts/spawn-decide.ts --session-id ID
  [--model M]` headless, in the spawn's folder and environment. It
  loads no pi, and prints only on stdout. It prints `opening <host>`
  once the open is sent, from when the launcher waits for its answer
  rather than open a window that would start a second session. It
  exits 0 with `hosted <host> <session>`, and nothing opens; or 3 with
  why it stays, empty when `spawnHost` is off or it isn't a spawn, and
  the launcher opens the window with `QUEST_WORKFLOW_SPAWN_STAYED` set
  to that, which its pi says once up rather than decide again. Any
  other exit opens the window as before, whose pi decides itself, and
  so does no `opening` within 3 s, once the launcher has ended the
  decider. After `opening` the answer can take up to 120 s, since the
  host loads pi and the harness for the conversation before it answers;
  a spawn's open waits that long anywhere, rather than leave its
  outcome unknown. Its log lines end `(headless, N ms)`.
- **Start into a host**: `startHost` in the same section (`off`, the
  default, or `attended`) sends the launcher's own Start a Session and
  Orchestrate to the attended host, apart from `spawnHost`, since a
  person's own sessions move only by their choice. The launcher asks
  `scripts/spawn-decide.ts --start [--orchestrate] [--model M]` in the
  quest's folder with the quest to load, with the same lines and exits
  as a spawn's. A start goes to the host only with the setting on and
  the host listening; the conversation opens idle on its quest,
  orchestrating for Orchestrate, told nothing, since the person types
  first. On `hosted <host> <session>` the launcher opens its viewer at
  once (`mycelium --realm <realm> attach --host <host> --session
  <session>`). Otherwise it opens the window as ever.
- **Resume in a host**: `/quest-resume <id>` switches pi to a
  session attached to the loaded quest. A hosted conversation can't
  switch its log, which its host owns, so there it asks the realm's
  attended host what it holds: a session already held is only
  pointed at, and any other is adopted from its log with spawn's
  refusals. The answer is a notice and a `quest-resume` message in
  the conversation, whose details say `sessionId`, `host`, `adopted`
  and the `attach` words, since a host with no viewer keeps no
  notice. A session a host ran comes back through that host,
  so `reopen-sessions`, the start-up count of lost sessions and the
  restore at boot all leave it out, and its `restore.json` entry is
  marked `hosted` for the launcher to skip: a terminal over its log
  as well would be two pi on one log.
- **Windows on another machine's sessions**: a session another
  machine holds keeps running through this machine's power-off, so
  what the boot takes away is only the window joined to it.
  `scripts/windows-elsewhere.ts`, run each minute by a user timer,
  notes each window here whose foreground command is such a
  session's attach words, as the mycelium node gives them, in
  `windows-elsewhere.json` beside the session records. The next
  boot's `restore.json` offers each as an entry with `machine` and
  `attach`, for the launcher to rejoin, and `reopen-sessions` lists the
  words. A session joined again in a window now drops out.
  A session pi never saved is offered too, marked `fresh`, which
  the launcher starts afresh under its id with `pi --session-id`,
  its quest autoloaded, since there is no file to resume.
- **Spawn where it fits**: `spawn` with `needs`, each in
  mycelium's own words (`reach=home`, `system=macos`,
  `tool=gcloud`, or `cloud` alone for any machine a provider
  made), asks the node where such work goes before
  anything else, since resuming holds only on this machine. The
  node chooses among the machines its realm links, ranking down
  one on battery or short of memory or disk, and the session
  starts held there as above, the chosen machine named in the
  start so a machine that changed in between refuses rather than
  taking it. `machine` beside `needs` is one more need. A
  refusal gives the node's reasons for each machine; a dry run
  asks only where it would go.
- **What a quest needs of a machine**: `need-add` and
  `need-remove` keep a quest's `needs` in its front matter, in
  the same words (`kind=value`, or `cloud`), each checked as
  the node reads it, on the quest `id` names or the loaded one. `spawn` given
  neither `machine` nor `needs` places by the spawned quest's
  own needs; either one named replaces them. A quest with none
  asks the node for a `cloud` machine, since a node weighs how
  new a machine's kit is only for work that needs one; where
  none takes it, it goes wherever the node places work needing
  nothing, this machine included, and the answer says the
  node's reasons whole and the machine it fell to. An idle
  session it would reopen is placed as work needing nothing. A
  subquest takes no needs from its parent.
- **The fence a spawn declares**: every spawn tells the node
  the fence it runs in, which the node judges where it may go
  by: `fence` on the spawn, else the quest's own, else what
  it truly runs, which the node never trusts to lower
  anything. `need-add` and `need-remove` given `fence` (never
  with `ref`) keep the quest's as `fence` beside its `needs`.
  A fresh session starts with `PI_SANDBOX` set to a declared
  fence, here or on a host, and an undeclared spawn made from
  inside a sandbox, fence or strict, is handed its spawner's,
  or the stricter of that and what was declared for it;
  a reopened one gets only that, and any other is left to the
  fence's stage. From inside a sandbox a spawn that lands on
  another machine is refused unless it is for the quest the session
  was started on (`sessions/started-on.ts`; never the one it has
  loaded, which is its own to move), since landing there gives that
  machine the quest, from outside the sandbox. From inside a sandbox a spawn starts pi alone,
  by its name and no path, on one plain line, with no word but
  its model, its thinking level and the session it carries on:
  any other command is refused, since a command word runs outside every
  sandbox. `fence` is right only
  when the work needs none of the desktop's own credentials and
  reads no stranger's text.
- **A pi on a cloud room**: a room starts every session at
  its own fence level and none strict: handed strict, it ends
  the session as it begins, after its start answered as
  started, or starts it at fence all the same. So a pi that
  would start strict on one (a `cloud` need, or a machine a
  provider named), declared so or undeclared under a strict
  spawner, is refused here before its node is asked, naming
  `fence: "fence"` and the two tests. One handed no fence
  starts, and the answer says it runs at the room's fence
  level. The room's launcher starts a session only for a
  command whose first word, after `env` and its variables, is
  `pi`, so a room's pi is told word for word, through no
  shell, and one whose words a shell would read as more than
  themselves is refused here. A command of the caller's own
  starts as before, through `sh`. The room's node can't enter
  its worker's home, and a room begins a session only under
  its trees, so a pi's start names a folder there: one under
  `/world/trees` the call itself chose (the folder it named,
  or the one the session it reopens ran in), or else a folder
  of the lane's own, made first through `mycelium run` and
  named for the quest and the start, for work in a repository
  too, whose checkout the room may not hold. A lane spawn
  resolved by itself is the asker's own on the room it asks
  from, which no other machine holds, so it is named to none:
  another room's pi gets a lane of its own, a command of the
  caller's begins in `/world/trees`, and a machine that is no
  room begins it in its home. The answer, a plan's too, names
  the folder left out and says a folder given as `cwd` is
  named as it is. One that can't be made
  leaves the start in `/world/trees`, said in the answer, and
  the lane is told to make its own. Its quest is shared to the
  room with `mycelium share --seat`, so what the lane writes
  of its record comes home and no more than a read share's
  files go out; a mycelium that doesn't know the word shares
  it to read alone, and the answer says so. It is never asked
  for `--write`, which sends the quest's whole scratch. Where
  the share lifted a taking back of the quest from that
  machine, as the node's line says, the answer says so and
  when it was made, and so does the quest's journal. Where the
  line gives no time for a lift, as an older node's gives none,
  mycelium's words to the person on its stderr are quoted, and
  so is why a share failed: each between two marks drawn after
  the words were read, so nothing in them reads as the answer's
  own.
- **What a quest's model calls draw on**: `budget` with `ref`
  names a quest's budget (`none` for the session's default,
  `inherit` to take its own away), and without `ref` says what
  it draws on and which quest named it. A subquest draws on its
  nearest ancestor's. The workflow hosts the budget providers
  (`lib/budget/`): when the session starts, after each quest
  action and at each turn's end, it asks them what the loaded
  quest's budget means and lays the variables they answer over
  the session's own environment, keeping what they replaced and
  putting it back when the quest draws on none or is put down.
  Model providers read their keys as each request is made, so
  the next one draws on it, and the commands and subagents the
  session starts afterwards inherit it. A session spawned for
  another quest does not: its terminal starts with the
  environment as it was before any budget, and it draws on its
  own quest's. The footer says the budget drawn on, through
  spend-workflow, which hears it on the bus (`budget:settled:v1`)
  each time it settles. A name no provider knows, or one it can't
  draw on yet, leaves the session on what it inherited (the budget
  it was started on, or else the default) and says so, naming the
  budget and what's missing: in a notice once a name, in the
  system's journal at warning, and in the log's `budget` entry
  (`"unresolved": {"budget": "delta", "missing": ...}`), which
  draws a line in the session. Started on the very budget the quest
  names, with its keys listed in `PI_BUDGET_KEYS`, nothing is missed
  and nothing is said; its name alone bills the host's key, so that
  is a miss. A missed budget is
  asked for again at the next keep, since a restart's load has mostly
  passed by then; a retry that misses waits a minute before the next,
  doubling each miss to 16 minutes, and says nothing new. Each retry
  holds its turn for up to the providers' 5 s. An unresolved entry
  doesn't always mean the person's key: its `name` says what the
  calls drew on, so spend-watch counts by `name` and reads
  `unresolved` as which budget was missed. A provider ranked above
  the answer that fails or is late saying a folder's budget is
  journalled too. Nothing of it reaches the prompt.
  The session's log says it too: a `budget` entry
  (`{"v": 1, "name": "delta", "label": ..., "provider": ...}`,
  `name` null for the default) at start and each time what it
  draws on changes, read from `PI_BUDGET`, which is laid with the
  budget's variables. So whatever prices the log (spend-watch,
  the ledger) gives each request the budget of the nearest entry
  before it on its branch, and a session started under a budget
  with no quest of its own records the one it inherited.
  A provider has 5 s to answer before it counts as unavailable,
  and the session waits on it only before a model call, never at
  start. Switching budgets mid-session costs one full cache
  write on the next turn, since the new key's cache is cold.
  A reload or a session switch ends the old load's keeping: an
  answer still on its way when it lands is dropped, laying and
  writing nothing, rather than read with a context that now
  throws, and the next load asks again.
  A quest made, or spawned, with no budget named anywhere above
  it (`none` counts as named) takes the one a provider's
  optional `budgetFor` says the folder's work draws on: the
  creating session's folder for `create`, the folder a spawn
  starts in for `spawn`, which names it before the session
  starts. The answer's first line says which budget and whose
  word it was, and the Journey says it too; `quest budget`
  names another. A dry run names nothing, and a provider that
  fails or takes more than 5 s is passed over.
  A `create` no folder names one for either is judged: a
  provider's optional `budgetForWork` is handed its title,
  summary, folder and seeded link, with the session's classifier
  (the first Jev with credentials, or the one
  `PI_BUDGET_CLASSIFIER` names as `provider/model`, `off` for
  none). A sure judgement names the budget; a sure `none` names
  nothing, so the quests under it still ask their folders; an
  unsure one names nothing. The first line and the Journey say
  which, whose and why either way. A provider has 20 s to judge.
  `budget-sweep` does the same for every live quest with nothing
  named on or above it, from the folder its newest session ran
  in, four at a time, and says what it named, judged personal
  and was unsure of; with `dryRun` it writes nothing. Its
  judging is the sweeping session's classifier calls, so it
  bills the budget that session draws on, and the answer says
  which.
  A session on no quest draws on what its folder names, else on
  what a sure judgement of its folder and first prompt names,
  asked before that prompt's model call, and says so once. Only a
  person's words are judged, in an interactive or hosted
  conversation: a print or JSON run, as a subagent is, keeps the
  budget it inherited or its folder's, and one started by a quest
  whose budget is `none` keeps to none. A session that has been on
  a quest isn't judged once it leaves it, since its first words
  were the quest's. A judged session's first prompt, up to 1,500
  characters, goes to the classifier the session lends.
- **The realm's own agent**: a spawn that runs pi, fresh or
  resuming, runs instead the command the chosen machine's node
  declares for the session's realm (`declared.agents`), here or
  held. On the desktop the personal realm declares `pi-claude`, so a
  session spawned there stays on Joel's Claude plan and off the
  work mesh. A command the call names, a machine that declares
  none, and a node that doesn't answer keep plain pi.
- **Queries**: `find`, `who`, `links`, `locate` (the inverse
  index: resolve a document id, alias ref or session id to the
  quest that owns it), `ancestors` (trace a quest's parent chain
  up to the root), `sessions` (the sessions at work right now,
  one row each, live first; `workspace`, its old name, is still
  taken).

Destructive verbs take typed parameters, not free-form
prose:

- `tree-release` takes `force: true` to override safety
  refusals.

An action renamed to the glossary's word is still taken under
its old name, so a skill or habit that says `tree-prune` gets
`tree-release`; the schema offers only the new name.

The `note` parameter is plain prose attached to a Journey
entry; it never triggers behaviour.

Quest calls run one at a time, even when pi runs a batch of
tool calls concurrently: every verb reads the quest, waits on
something, then writes it back, and two interleaved calls would
each act on what the other had already changed. A call stopped
while it waits its turn leaves without running.

## What It Owns

- The loaded quest and focused document state.
- The stage machine for the focused document (subsumes the
  prior plan-workflow's stage machine, generalised across
  document kinds).
- Discipline: a classification gate over every write, edit
  and bash redirect. While a focused plan is in `think` or
  `draft`, only edits to already-tracked code in the
  quest's trees defer to build, or in any tree while the
  quest tracks none. In `build`, writes flow inside any tree
  the quest tracks, into any quest's record and into any
  quest's scratch folder; a write inside an untracked git tree
  adopts that tree and goes ahead, and a homeless write goes
  ahead and is noted for the quest. Across stages, `/dev` nodes
  always flow. The agent's commands run with `TMPDIR` set
  to `$XDG_RUNTIME_DIR/pi-quest-<ID>` on Linux, where that folder
  is the account's alone, and to `/tmp/pi-quest-<ID>` elsewhere: a
  link to the loaded quest's scratch folder's `tmp/`, out of a
  `/tmp` anything may empty, and laid alone in the fence's runtime
  folder, so nothing fenced plants another. `GOCACHE` and
  `GOMODCACHE` lie in the scratch folder's `cache/`. Conclude and retire remove the whole scratch
  folder, unless a process still works in it, which leaves it to the
  disk guard; a path named in system temp is refused with that remedy. Bash targets resolve as the shell
  would, so `~` is the home directory and a `cd` counts.
- Sharing the machine by quest: the agent's commands and
  subagents carry `PI_QUEST`, the loaded quest's id, and on
  Linux every session keeps `$XDG_RUNTIME_DIR/jobs/quests.json`,
  each open quest's id to a cgroup weight by its priority
  (driving 400, active 200, queued 100, bench 50, someday 25),
  rewritten at session start and after a quest action when it
  would change. A machine that sorts work into a cgroup per
  quest reads both; elsewhere nothing reads them. Beside it,
  `first.json` lists the open quests marked `queue: first`, which
  the machine's queue reads (see priority-workflow), and
  `parents.json` maps each open subquest to its parent's id, so
  a sorter placing work by tier walks a quest up to the nearest
  ancestor its tier map names.
- Edits to a document's body: `journal` adds a dated
  Journey entry, to the quest `id` names or else the loaded
  one, in this machine's file for the day under
  `attachments/journey/` (the README's Journey section only
  points there, and every Journey writer, core's verbs
  included, writes that file alone),
  `tick` and `untick` set a checkbox item by
  its number, its text or a unique start of it, and `section` replaces
  one `##` section. Each reads and writes under the quest
  lock and leaves the front matter byte for byte, since the
  workflow rewrites these files between a hand edit's read
  and its write. A hand edit that changes a field the
  workflow owns (a document's `stage`, `id`, `kind` or
  `quest`, a quest's `id`, `kind` or `status`) is refused
  with the verb that changes it.
- Reads of a document's body: `show` given a document's id
  answers its outline (each `##` section with its size, the
  open checkbox items and the next), and with `title` one
  section, or, where no `##` section bears the name, a
  deeper heading up to the next at its level, or with
  `query` one item and the notes nested
  under it, matched as `section` and `tick` match them. Words
  in `query` that no item reads list the lines holding them
  instead (`a|b` for either), each with its section and its
  number in the file for a `read` with an offset; a bare
  number is only ever an item. With
  neither an id nor either of those, `show` projects the
  quest as before. Plans grow past 400 KB, mostly as notes
  under done items, and sessions hunted them with grep and
  sed instead. A shell command that searches or prints a
  document, or a `read` of a whole one, is refused with the
  `show` call that answers it (`quest-document-read`, in
  redirect: asked again, it goes through). A codemode
  script's read goes through at once, since only what the
  script returns reaches the context.
- A quest a room wasn't given (`verbs/far.ts`): a room's own
  files are the quests it was given, and any other is kept by
  the machine the room hangs from. Where the machine names a
  node's worker socket and its files hold nothing by an id,
  `show` asks the node for that one quest
  (`lib/mesh/hyphae.ts`, mycelium's hyphae ask), which asks
  that machine in turn: it answers the quest's record, its
  documents by name and its README's outline, one section or
  item with `title` or `query`, and a document of a quest
  shown this way by that document's id. Nothing is laid on the
  room's disk and no verb that edits takes such an id; `load`
  keeps its own refusal and says where such a quest is read,
  asking nothing, and names word for word the share that lets
  a session work on it there (`mycelium share ID --to MACHINE
  --seat`), since a share without `--seat` gives it to read
  only. The ask is made after the tool's shared
  turn, since a node may wait a minute and three quarters on
  the machine it hangs from, and a stopped call ends it. A
  refusal says the node's own words, on one line; a node from
  before the ask leaves the room's own refusal as it was. A
  list or a `find` is still the room's own files alone. On a
  machine that names no worker socket nothing is asked.
- The gates are guards under the guard policy:
  `quest-record`, `quest-owned-fields` and
  `quest-plan-stage` block. `quest-document-read` and
  `quest-temp` redirect: the agent hears the refusal
  and its remedy, and the same write made again goes
  through as an override you see. `quest-homeless` redirects
  by letting the write through and noting it, said once per
  session, since nearly every write it refused was made
  again; `/guards quest-homeless block` restores the refusal.
  Each path those let
  through, outside every tree, is noted in the quest's
  scratch folder (`outside-writes.jsonl`), and `conclude` names
  them in its message and Journey, so a quest accounts for
  everything it touched. A path already noted there flows
  from then on, since the quest has accounted for it.
  `quest-untracked-tree`
  redirects by adopting the tree. A
  main checkout cannot be adopted without force, so a write
  into one goes ahead untracked, said once per session.
  `/guards quest-untracked-tree block` restores the refusal
  with `tree-adopt` guidance. See
  [guard-policy-workflow](../guard-policy-workflow/README.md).
- The quest's one line above the editor: its kind and status
  glyphs, its title, the focused document's stage, the step
  count and the next item, with the quest id right-aligned and
  dimmed. Short of room, the next item goes first, then the
  document, then the title shortens; the glyphs, the step count
  and the id always stay.
- Auto-load on session start when the cwd is inside a
  quest's directory tree.
- A session on screen ends itself once its quest has ended
  (`ends-with-quest.ts`), as Joel asked on 4 November: "make
  sure we are closing any pi processes and/or kitty windows
  that are no longer needed". Once a minute it reads its loaded
  quest's status afresh, since another session may have
  concluded it; when the quest is concluded or retired and, at
  two looks in a row, no turn runs, no message waits and nothing
  is typed in the prompt, it shuts pi down and its window closes
  with it. In a host, the host closes it, and its journal names
  the quest that ended it. A session with no quest loaded, or one that loaded
  another, is left running. Concluding or retiring a quest wakes each
  session parked with it loaded, which then ends itself the same way,
  and a session whose quest has ended may not park again first.
  `mesh_end` on a parked session wakes it rather than signalling
  nothing. Before it ends, the session is asked once to write its
  necromass line, `necromass: {"learnt": [...], "undone": [...]}`
  alone on a line of its reply, for the next cell on its quest,
  unless its log already ends on one. The ask starts a turn, and
  the session ends only at two quiet looks after it, line or none,
  so words typed meanwhile still keep it; a quest reopened
  meanwhile ends nothing, and its next end asks afresh.
- A session starting on a quest with no turns yet reads, as one
  message shown to the person, the newest necromass core's sweep
  keeps for that quest in this machine's humus
  (`sessions/first-read.ts`): how and when the last cell ended, its
  tip, what it learnt and left undone, held to the sweep's limits
  and framed as that cell's notes rather than instructions.
  `necromass` lists every one from the humus's newest 14 days,
  newest first (`limit`, default 5), as `omni necromass show`
  does.
- Telling the model which quest and document it is on. The
  line is frozen into the system prompt the first time a
  session renders it, and a later load, focus or stage change
  is said once as an appended message, so a quest action
  never rewrites the cached conversation. What was frozen and
  last said is persisted, so a reload renders the same bytes;
  a compaction resets it so a changed state is said again.
- What's on top: a few quests the person put first, why in
  their words, and until when, read from
  `$XDG_STATE_HOME/mission/top.json` (`wiring/on-top.ts`). Nothing
  here writes it yet: the orchestrator writes it by hand until a
  `quest top` action lands, as `{"quests": [{"id", "title"}],
  "why", "until": "YYYY-MM-DD" or null, "at", "by"}`, and every
  session hears it as a standing context at its next turn, so
  telling them costs no turn of its own. It lapses after its
  `until` day, and a file that doesn't parse leaves the last
  one standing, while a whole file naming no quest takes it
  down. Each session that reads a top leaves its id under
  `mission/top-reads/<at>/`, so the count is the receipt; a new
  top takes the older tops' reads away.

## What It Doesn't Own

- The on-disk format. That's the `quest-format` skill plus
  the `lib/quest/` library.
- The methodology. That's the `quest-convention` and
  `planning-guide` skills.
- URL fetching, people resolution and ref parsing. Those
  are the `lib/refs/`, `lib/people/` libraries.
- Terminal launching. That's `lib/terminal/`.

## Storage

Quest directories live under the `questsRoot`. The default
is `~/.local/share/pi/agentic-harness.pi/quest-workflow/quests/`
(per XDG); override it by setting `questsRoot` in the
`quest-workflow` section of the package config file at
`~/.config/pi/agentic-harness.pi/config.json`. The same section
takes `spawnHost` (see Spawn into a host by default),
`startHost` (see Start into a host) and `budgetWhenCapped`: the
budget a session drawing on none moves to when the person's own key
is refused for its cap, a budget's name (letters, digits, dots,
dashes and underscores, at most 64). The move lasts an hour by the
wall clock, then the session draws on its own key again, and moves
back if the cap still refuses. It is written into the log's `budget`
entry with a `because`, and said once in the session. Unset, a cap
refusal ends the turn; a config that can't be read ends it too, with
a line in the journal saying why.

```json
{ "sections": { "quest-workflow": { "spawnHost": "background", "startHost": "attended", "budgetWhenCapped": "tidewater" } } }
```

### A Room's Sessions Lie Beside the README

On a room (a machine whose environment names mycelium's worker
socket) a quest is a copy shared from the machine that holds it,
and a file changed on both ends is kept aside rather than taken
(mycelium's PROTOCOL.md). A seat that attached itself in the
README's `sessions:` changed its copy in its first minute, while
home's moves on all day, so the node kept the room's copy aside
and the ticks and sections a seat wrote never showed at home
(seen on 5 December). So on a room
the sessions a seat attaches, renames or detaches are written to
`attachments/sessions-from-<machine>.json` in the quest's folder
(`lib/internal/quest/sessions/seat-sessions.ts`), and the README is
written only when something else in it changes, with the sessions
it already held. The file holds the room's `sessions`, in the
README's own shape, and `gone`, the ids the README names that the
room took out. Every read lays it over the README's list: the
index, which feeds the record the node reads for which quest a
session is on, the tree verbs' own read, `pi-carry`'s read of what
a quest has here, and the mesh's search for the quests a session
answered to before. The file is opened as any machine's file beside
a record is (`lib/internal/carry/beside-record.ts`): a link or a
pipe under its name reads as none kept, and nothing is written
through an `attachments` that is a link. One that is there and
can't be opened refuses the write, README and all, since writing
would replace the sessions it holds. A transform that changes
nothing still stamps the README's `updated`, as it does at home. A
machine that is no room writes the README as before.
