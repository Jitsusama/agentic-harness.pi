# End-to-End Host Tests

A whole host as its own process, started as systemd starts it, under a
sealed HOME, XDG folders and TMPDIR, driven over its control socket. It
mirrors no source folder: what it checks spans the engine, the service
and every conversation's harness. These are the integration checks E1
to E8 of the keying design, and the ground they stand on.

Many entries because each case starts a whole host in a seal of its
own, or for E33 a plain pi alone, so each is a file the process lane runs alone, and a split into
folders would only part cases that share the seal in `support/`.

sealed-host.test.ts proves that ground on a fake engine: two
conversations served from the seal, one ended at close with the other
kept, both back under their ids after a kill, and both parked at a stop
signal and resumed at the next start.

screens.test.ts holds hosted conversations to pi's own screen. A sealed
host process composes hostScreens, createEngine and serveHost as the
host program does, on a pi built with the host's patches answering from
pi's scripted provider. Viewers attach through its socket as mycelium's
client does, and each one's screen is read through xterm's headless
terminal. Each case is something a person relies on at pi's own screen.
It runs on the host's pi as E1 to E8 do (The Host's Pi, below), so
`pnpm test:host` runs it with them. Run it alone before merging a change
to host/screen, lib/core/viewer or the host's composition:

```sh
PI_HOST_PACKAGE_DIR=<root> pnpm exec vitest run --project process \
  tests/host/end-to-end/screens.test.ts
```

The root is the pi-monorepo folder of the work host's piHostRuntime (its
lib/node_modules/pi-monorepo), or core's hostedPi.

The host asks pi's startup questions as the program does, so a
conversation in a folder with its own .pi/extensions asks whether to
trust it, on its screen. The trust cases answer it yes, no, from a
second viewer, and not at all when the conversation closes, and check
whether the folder's extension loaded. Each case allows the code it
writes into a folder first, as a person's yes would, since the host
loads a folder's code only as it was allowed (the engine's planted-code
step proves that). Every other case's folder is
trusted in pi's store before it opens, so it asks nothing: pi counts any
.agents/skills above a folder but HOME's as the project's, and a quest's
TMPDIR is a link into a home that holds one. An extension that asks the
person before the first words go on answers the open at once, so a
viewer can attach to reply, whether it asks through one of pi's dialogs
or a component of its own, over the screen or in the editor's place.
The component cases need a pi from core.nix#2853 or later.

keys.test.ts holds the keys and the mouse a person uses at pi's own
screen to that same host: scrolling a long answer with the wheel and by
key, jumping between prompts, searching it, stopping a turn, opening
the tree, clearing the editor, queueing a follow-up and taking it back,
breaking a line, killing, yanking and undoing in the editor, expanding
a tool's output and thinking, picking a model, and copying a drag. Each viewer sends what kitty sends
under the keyboard protocol pi asks for. The host's scripted model
holds an answer named "hold until <file>" until the turn is stopped or
the file appears in HOME, so a case can act during a run. Run it as
screens.test.ts is run, naming it instead.

screen-faults.test.ts gives one of two conversations on that host a
footer that throws on every frame, as a stale extension's once did,
ending every conversation in its host. The throw stays in its own
conversation: its extensions' screen comes down, then a second throw
closes it, while the other conversation answers throughout. Run it as
screens.test.ts is run, naming it instead.

attach-client.test.ts runs mycelium's own attach client in a real
terminal against the same sealed host: an interactive bash under
script(1)'s pseudo-terminal, which joins a conversation as the
launcher's Go To does, its screen read through xterm's headless
terminal. Ctrl+G runs a scripted editor in that terminal, and Ctrl+Z
stops the client by bash's own job control until fg. Closing the window
only leaves the conversation. Its folders are trusted in pi's store as
the screen cases' are. It runs on the host's pi as E1 to E8 do (The
Host's Pi, below), with script(1) and a mycelium whose client edits and
suspends (mycelium#112), named by MYCELIUM_BIN or else on the PATH:

```sh
PI_HOST_PACKAGE_DIR=<root> MYCELIUM_BIN=<mycelium>/bin/mycelium \
  pnpm exec vitest run --project process \
  tests/host/end-to-end/attach-client.test.ts
```

mesh.test.ts is E1: two conversations in one host, on H1's engine and
pi's own runtime with this harness loaded and a scripted model, play
ping-pong over the mesh. One is told to ping the other's address; the
other is handed the question, which starts its turn, and answers pong.

steer.test.ts is E2: a mycelium node of the sealed realm sees both
conversations idle, a steer it delivers from a named asker reaches the
one it names and no other, the person's own steer does the same where
the node takes it and leaves nothing where the node refuses it as an
agent's (as it must on a cloud room, where every run is one), and once
that conversation is closed the node no longer holds it while the other
stays idle. A hosted conversation forgets its presence as it
closes, since its host lives on (the keying design's 2.5).

budgets.test.ts is E3: two conversations in one host, each opened on
its own quest whose budget names its own file of variables, and each on
its own scripted model, run one command and commit once. Each command
sees only its own budget, variable, session and commit credit, and each
commit credits only its own model.

restart.test.ts is E4: one conversation stores a query's rows under a
handle, the host is killed outright, and once a new host has resumed
both, a steer to the old address reaches it and its query of the old
handle answers. Neither is ever started twice, with the host dead or
back: the next boot's restore file marks both hosted, so the launcher's
Reopen Them All opens only a viewer of each, giving it its window back
with no second pi, and `quest reopen-sessions` names neither. E34, in
the same file, removes a held conversation's engine folder while its
host is dead, as the sweep's pass over engine folders removes one
nothing has held for a week: the new host resumes it idle on its log,
makes its store anew, and the handle cited before still answers.

rollback.test.ts is E5, the rollback drill: one conversation is closed
in the host and its log opened in a plain `pi --session`, which
publishes the same session under the same address as a pi of its own,
not a hosted one. It pings the other conversation, still in the host,
and hears pong. The plain pi loads the scripted model as an extension.

spawn.test.ts is E6, a quest's session spawned into a host: a plain pi
orchestrating a parent quest spawns its child quest's session into the
realm's attended host. The child's first words arrive, its presence and
the node show it as the orchestration's, the orchestrator's `mesh_end`
closes it alone through the host's socket, and `/quest-resume`, the
first words of a conversation opened on the child quest, has the host
adopt it again under the same id. Beside E6, a plain `quest spawn` that
names no host, under the quest-workflow spawnHost setting, lands in the
realm's background host's list, its first words arriving.

subagents.test.ts is E7: a hosted conversation runs two subagents, each
with the scripted model loaded, and each answers with the pid, node and
arguments of the `pi --mode json` it runs in, read inside the child,
since pi titles itself `pi` and so hides them from ps. Both are the
host's node running the host runtime's own `dist/bundle/cli.js`.

pausing.test.ts is E8, the launcher's Stop and Close on a hosted row,
which reach the conversation as steers: a Stop sent while it is busy
in a long tool cuts that tool short and leaves it listening, a Close
ends it, and the host drops it alone, its neighbour answering
throughout.

stop-all.test.ts is Joel's `pineapple stop all`, before a demo, as two
conversations in one host meet it: written as core's pineapple writes
it, the stop parks both within its minute, the busy one once its tool
has run out and the idle one as it stands. A peer's question then
gets no answer from the parked one, and a spawn in Joel's own words is
refused. Once he resumes, the one whose run the stop ended carries on
and the idle one stays idle.

cutover.test.ts is E9, wave 3's cutover and its rollback as
`scripts/host-cutover.ts` and `scripts/host-release.ts` run them: ten
plain pis, five a person prompted and five only a peer's message woke,
move into the attended and background hosts by who drives them, keeping
their sessions and addresses, and each answers there. A stand-in `qs` on
PATH answers the cutover's keepPlace, so the windows it couldn't put
back are listed. The release hands all ten back: restore.json offers
each as released, the first one's quest journal says what only the
host held, and each answers again in plain pi from the same file, the
set in less than 45 minutes. Each plain pi runs in a terminal
of its own under script(1) (support/terminal-pi.ts), as Joel's do,
since pi over RPC holds a session's ending for its client's next
command.

follow-install.test.ts is E10: the host's conversations load the
harness from an install kept as pi-packages keeps one, a `current`
link onto a folder of versions. Once the link moves, a steer's run ends
with the host reloading the conversation, and its new runtime says the
move was its own and that it runs the new version.

reload-frees.test.ts reloads a hosted conversation onto new versions
of such an install and reads the sealed host through its inspector:
the heap after forced collections stays within a bound of the first
reload, and one copy of mesh-workflow's teller and timer still runs, so
each old runtime lets its copy of the harness go.

screen-reload.test.ts reloads a hosted conversation through its host,
as the follower does, on the screen host: its screen draws the new
load's footer, takes a resize and the next words, and the host stays
up. The fixture's footer reads its load as it draws, and each load asks
for a frame before setting its own, so a screen still drawing the old
load's footer throws, as the background host did on 11 November.

quit.test.ts types pi's quit in one viewer of a hosted conversation. On
11 November script(1), its input ended, typed Ctrl+D into a check's
window, and the conversation closed for everyone with no word in the
journal. Here a window whose input ends leaves it running. A lone
viewer's Ctrl+D, /quit or Ctrl+C twice closes it as plain pi does,
under Joel's own Ctrl+D bindings, and a Ctrl+D typed into words deletes
forward and never quits. With another viewer watching, the viewer that
typed the quit is asked alone: y closes it for everyone, anything else
lets only that viewer go. Each end is a line in the host's journal
naming the viewer or the caller that asked.

footer.test.ts reads pi's own footer on hosted screens: each
conversation's folder and git branch, not the host's, redrawn when the
branch moves; a status line an extension sets, changes and clears, on
every viewer; and the model and thinking level as Ctrl+P, Ctrl+Shift+P
and Shift+Tab cycle them.

park.test.ts parks three conversations on the screen host by the
harness's own park-workflow, the switch naming each, and has the host
weigh itself (SIGHUP, with its garbage collected): no parked
conversation's session is left in memory, and V8's heap is smaller.
Its PSS is only recorded, since it keeps pages V8 hasn't given back.
Each wakes in place a different way: keys typed in its window, all of
them read once it wakes; a window opening on it; and the wake file its
marker names, written as the mesh writes it. It waits out the rule's
two minutes and its minute between looks once, for all three.

killed-busy.test.ts is E11: three conversations share a host, one
mid-turn in a tool that never ends by itself, when the host is killed
outright. A new host resumes all three under their ids, each log keeps
what it held before the kill and holds only whole entries, the killed
run is taken up again (and stopped) or answered, and then all three
answer.

listed-busy.test.ts has a conversation leave a background job running
past its turn: the host lists it busy while the job runs, and idle once
the job's result is said and answered, so a watcher outside the host
never reads it as settled.

release-all.test.ts is E12, item 11's rollback drill: `host-release.ts
--all --offer` (the seal has no launcher to reopen them) from both hosts, holding two conversations each, one mid-run.
The release waits on the busy one until a Stop, then both hosts are
empty and restore.json offers all four. Each log is whole and keeps
what it held, and reopened from its file each runs in one plain pi
under its addresses, and answers.

release-parked.test.ts is E18: the release of a conversation its host
holds parked, as an hour idle leaves most overnight. Nothing else in
the seal runs, so no other pi's mesh look wakes it to read the move:
the release wakes it, it closes with its note, its log keeps what it
held, and restore.json offers it. It runs on the screen host, since
only a conversation with a screen parks, with the mesh loaded beside
the fixture's extensions (`startScreenHost`'s third argument). E12
reopens a released one in plain pi.

release-queued.test.ts is E27: a release as a conversation's next
prompts follow its run's end at once, as away mode's send-back queues
them. Two steers and a peer's mesh question queue behind a tool that
ends by itself, and `host-release.ts --all` starts. Whether the host
answers them first or plain pi answers them after, from the same file,
each is answered once, and the log stays whole and keeps what it held.
E28, in the same file, releases a conversation away mode keeps sending
back, each send-back running a tool: it is let go within the release's
deadline, and in plain pi, from the same file, it carries on by itself.

release-reopen.test.ts is E29: a release without `--offer`, its
launcher a stand-in `qs` on the PATH that writes down what it is asked
and says it took it. Of two hosted conversations, one whose folder went
while hosted, as a given-back worktree goes, is only offered, with the
`pi --session` that opens it in place; the launcher is asked for the
other alone, and plain pi opened on it there answers. E30, in the same
file, releases a conversation mid-run while its install moves, so the
run's end both lets the move go and asks to reload it, in whichever
order the race takes: it still leaves its note, is offered, and
answers in plain pi. E31 releases a conversation
the background host ran in a folder nobody trusted: opened in plain pi,
it starts and answers without pi's trust prompt, and pi saves no
decision for the folder.

early-attach.test.ts attaches a viewer to a conversation the screen
host lists but hasn't yet given a screen, its folder's own extension
holding its start between the two. On 11 November a window moving in
place attached that soon, was answered, found no screen and closed.
Here the attach is answered only once the screen exists, and shows it.

host-command.test.ts is E13, `/host` typed in a plain pi's own
window: the pi runs in a terminal a stand-in holder's record says it
runs itself, as mycelium's hold runs Joel's, with no flag a restart
would lose, so the scripted model loads from the seal's settings. /host
names the join as the holder's next command and ends, and the take-up
it started has the background host adopt the log: the host lists the
same session, its log keeps what the pi held, and it answers there
under the same address.

launched-spawn.test.ts is E14, a spawn from a spawner on code from
before spawnHost: the old spawner's first words are left under a
fresh id, and a terminal pi starts as the launcher's window starts
one, with `--session-id` and the quest to load, under spawnHost
`background`. It ends cleanly before drawing anything, the background
host lists a conversation in its folder that was told those words and
answered, and the words are recorded as taken by that conversation.
The same file holds E15, the launcher's headless decider,
`scripts/spawn-decide.ts`, run in the spawn's folder and environment:
with no host up it exits 3 saying why and leaves the words waiting;
once the background host is up it prints `opening` and `hosted` with
the session the host opened, exits 0, and that session is told the
words and answers.

subagent-key.test.ts is E16: a hosted conversation's subagents answer
on the host's gateway key. Each child loads the scripted model on
`$LAUNCHER_KEY` (support/keyed-provider.ts), a variable the seal's
config names in the host section's `keyVariables`, as a machine whose
launcher has a variable of its own does, while the host holds no key
in its own environment, so a child the host hands no key under that
name refuses with "No API key found".

job-carry.test.ts is E17, a move that doesn't wait for a session's own
background command: a plain pi, held as in E13, starts a command that
runs until the case ends it, and /host moves it within 30 s while the
command and the shell kept for it run on. The background host lists
the session, and the case then releases the command's follow by
writing a file, sending no signal. The command's own end, a plain exit
0 and its last word, is said in the host's log under the same job id,
not a loss, and nothing the shell kept of the command is left in its
state once that's said. A command that ended itself could end before a
loaded lender's turn and move did, as about half of E17's runs there
once failed, and a follow ended by a signal had bash print
`Terminated` into its end. Where the system's profile has pi-spawner,
the plain pi starts the command through it, as a machine's pis do, and
the case holds that its shell's parent is pi-spawner. Where it has
none, the plain pi starts the command apart from its own tracking
(kept-apart.ts): from pi 1.6 a quit kills each shell pi tracks, and on
htt66 that took E17's kept shell with the pi that had just handed it
on.

E19, in the same file, goes the other way: a conversation the
background host holds starts the same command, and `host-release.ts
--all` releases it without waiting. The host spares the command as it
closes the conversation, its kept shell running on, and a plain pi
opened on the same file, as Reopen Them All opens it, says the
command's end under the same job id, its own end as in E17, leaving
nothing kept.

launcher-verbs.test.ts is E20, the launcher's Stop and Close where E8
leaves them unproved. A Stop sent while both conversations are
mid-turn cuts only the one it names: its neighbour's tool, which ends
by itself, is still running when the Stop lands and runs to its own
end. A Close sent while a viewer is attached, on the screen host with
the mesh loaded, lets the viewer go told the conversation closed; the
host keeps no screen or session of it, refuses a new attach to it, and
its other conversation still answers its viewer.

fleet-carry.test.ts is E21, E17 for a background fleet: a held plain
pi dispatches two subagents in the background, one that ends within
the move and one 50 s on, and /host moves it while both run. The
background host lists the session and says the fleet's summary in its
log under the same job id and run id, both subagents complete.

E22, in the same file, is the move that fails: the host admits only
the conversation it already holds (`startHost`'s `admitsOne`), so it
refuses the log. The case does what the window's join does, waiting
its grace and taking the move back, then opens plain pi on the same
log, which says the fleet's summary the same way.

restart-carry.test.ts is E23, a host's own restart that doesn't wait
for a hosted conversation's background command: the host is told a
restart is coming and stops, as systemd's restart stops it, while the
command runs on. The host started after resumes the conversation and
says the command's end in it under the same job id, leaving nothing
kept. E24, in the same file, kills the command's shell while no host
runs, and the next host says the job was lost rather than dropping it.
E32, in the same file too, kills the host outright while the command
runs, as systemd killed one whose stop outran 60 s on 17 November, so
nothing is carried through the log. The conversation's record of the
command spares it from the next host's reap, and the conversation,
resumed, says the command's end under the same job id. The kill lands
well inside the command's 45 s, and the end must come after them, so
a reap at the next host's start fails the case.

steer-wake.test.ts is E25: a conversation its host holds parked wakes
as the person's talk lands in its steer inbox, as Super+S leaves one,
within a tenth of the minute a running pi's look would take, and takes
the talk. The seal runs nothing else, so only the host's watch of the
inbox can wake it that soon.

restart-notice.test.ts is E26, a host's own restart with two
conversations mid-tool. The next host carries each run on, and the one
whose run it carried is told nothing more of the restart. The other,
whose log is given a dead job while no host runs, since every job the
scripted model starts carries, is told of that job alone, never that
nothing resumed it.

guards-counted.test.ts is E33, the one case here that starts no host.
It is here for the seal, the scripted model and the terminal pi, which
live in `support/`. A plain pi in a terminal is told to pause by
spinning, the harness's sleep guard refuses the command, and
/guards, typed in the same window, opens on that one refusal, in
every guard's sum and
beside the guard's name as the one that reported most. Nothing seeds
the tally, so the count on the screen crossed the guard, its report,
the day file under the seal's state folder and the panel. The merge
gate runs this suite for a change to what a host runs or its cases
drive, and the guards command, the tally and the sleep guard are not
among those. A change to them runs E33 by hand, on the host's pi:
`pnpm exec vitest run tests/host/end-to-end/guards-counted.test.ts`.

Each seal serves a realm of its own, since a host starting reaps what a
dead host under its key left running. A seal goes under the run's temp
folder only when its host's longest child socket fits the 103 bytes a
Mac allows, and else under the run's short folder in /tmp, so a quest
session's TMPDIR or a Mac's own doesn't leave a host without children.

Every file here is in the process lane, since each spawns node from
node.

## The Host's Pi

E1 to E8 run on a pi built with the host's patches, which an ordinary
check can't build. `pnpm test:host` is the host's one gate: it runs
every file here, with the engine's own (tests/host/engine) and the
parity test (tests/host/parity), on the pi
`PI_HOST_PACKAGE_DIR` names (a pi-monorepo folder), else on the one under
the link H2 keeps to the latest piHostRuntime build,
`$XDG_STATE_HOME/pi-host/runtime`, a GC root. It fails rather than
skips when neither holds one, since no CI runs these. To make one, `tec
build //home/joel-gerber/dotfiles:piHostRuntime` and link it there.

A test run sandboxes every XDG folder, so a check can't see the link
itself: `pnpm test:host` resolves it in its shell and passes it in as
`PI_HOST_RUNTIME`. An ordinary run, with no pi named, skips each check
saying how to run it. Under `pnpm test:host` any case that skips, for
whatever reason, fails the run: its reporter
(support/every-case-ran.mts) lists each with its note. The one skip it
lets by is a case only Linux can run, written with `itOnlyOn("linux",
...)` (support/only-on.mts), skipped on a Mac: there the cases that read
Linux's /proc are listed as let by, and the run proves the rest. On
Linux, where merges are gated, nothing is let by.

A cloud room's merge gate has `pnpm test:host` ask a failed case once
more in the same run (`PI_HOST_ASKS_TWICE=1`, read as
`HOST_CASE_RETRIES` in vitest.config.ts), since a timing case that
failed off its head cost the whole gate run again: 25 minutes on 12
December 2026, with three finished heads standing behind it. A case
that passes at its second asking fails no run and is never hidden.
The reporter names each in one block, last, with the first line of
what its first asking failed with. The gate says that block in its
own lines, the first twenty names, and keeps each with its commit and
the time in `asked-twice.log` under its state folder
(`gate_here_twice`, scripts/gate-here.sh), since a merge throws a
passing gate's lines away. A case named there often is one to mend,
not one to live with; this counts them:

```sh
cut -d' ' -f3- asked-twice.log | sort | uniq -c | sort -rn
```

A failed run shows what failed and names the cases asked twice after
it.

Only the gate asks twice. A runtime's proof, a lent builder's run and
`pnpm test:fenced` keep nothing of a second asking, so there a failed
case fails, as before. A soak's case is asked once anywhere
(`SOAK_CASE`, tests/host/soak/soaked.ts): it is ten minutes of two
hosts. Known wrong: a second asking passes a rare real fault as
readily as a moment's lateness, which is what the record is for; a
head that fails for cause runs each failed case twice before the gate
refuses it; and a gate asked from another machine removes the room's
state folder as it ends, so there the names are said and not kept.

A case asked again runs beside what its first asking left, on the
host its file shares. A case that opens a conversation and reads the
host's list for it takes the one listed now and not before
(`support/listed-since.ts`), and lets a held start go however its
held part ended.

The rollout runs `pnpm test:host` against the re-pinned piHostRuntime
before any machine names a realm for a host.

E2 also needs `mycelium` on the PATH, for a node of the sealed realm;
without it the check skips, or fails under `pnpm test:host`, saying so.

- `fixtures/`: programs a test runs as a process of its own: the screen
  host, and E9's stand-in mycelium.
- `support/`: the seal, a host process and its control requests, the
  host's pi as the checks find it, what every case on it shares (a
  session file and its tools' answers read as they grow, a steer written
  into an inbox), a sealed mycelium node, and the engines a host imports
  by path: the fake one, and H1's createEngine with the scripted model;
  the scripted model itself, the extension that gives a plain pi the
  same model, a plain pi driven over RPC, and what the launcher would
  offer to reopen from the seal's session records; the screen host's
  process, working folders and the trust store that judges them, a
  screen drawn and read back, a viewer reading its screen through the
  socket, and a shell in a terminal of its own; what a quiet child's
  collection says it took off, read from its line, with the falls
  child.test.ts holds it to; and the gate's reporter, failing a run in
  which any case skipped.
