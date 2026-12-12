# Mesh Workflow

The pi sessions on one machine as peers on a mesh, coordinating
in shared groups without typing into each other's terminals.
Typing into a terminal lands in whatever the person is typing,
and can answer a question or a gate left open on screen.

This note is the map: the language, the tools, the intents and
where the mesh lives. Each longer piece has a note of its own
under `notes/`, linked from its entry here or listed under The
Pieces, so a change to one piece touches that piece's note.

## The Language

- **Peer:** a session, addressed by the last six letters of
  the quest it has loaded (`P9R1KI`), so its address survives
  reloads. It also answers to older quests that list it and to
  the last eight characters of its session id.
- **Yield:** a peer leaving its quest's address to another live
  peer that already signs with it, and signing with its session
  id's eight characters until that peer ends (see Who Is Still
  There).
- **Message:** what a peer sends, signed with its address and
  stamped by the mesh with an id and a time. Its short id is
  the id's last part, shown in brackets (`[2f95756a]`).
- **Reply:** a message that answers another (`re`). An answer
  to a peer's own message is taken as sent to it, wherever it
  went, and its depth is how many answers down the thread it
  is.
- **Supersede:** a message that replaces one its sender sent
  earlier, to withdraw or correct it. It goes wherever that
  one went, so everyone who heard it hears this.
- **Intent:** what a message asks of whoever it reaches: hold,
  question, finding or fyi.
- **Group:** where every message goes. There are no direct
  messages: a peer is reached through its home group, written
  as its address (`P9R1KI`, or `@P9R1KI`), which anyone may
  join to follow it. `#machine` (which `#all` still names) is
  the machine's group, and takes only holds and the answers
  that end them: a question, finding or fyi sent there is
  refused with where to send it, and one the mesh routes there
  goes to the sender's own work's groups. On 2026-10-25 the
  Karst and walgit sessions heard the mission's progress and
  questions in `#all`, none of it their work. Named
  groups (`#harness`, `#optimus/power`) nest: a member of
  `#optimus/power` also hears `#optimus`.
- **Realm:** a session's mesh is its realm's (see
  `lib/internal/machine/realm.ts`), and a machine in two realms keeps
  two meshes that share nothing, with one exception. A hold
  sent to `#machine` also reaches each other realm's
  `#machine`, from `MACHINE`, in one fixed sentence holding
  none of the sender's words. It ends there in fixed words
  too, when its holder answers or replaces it, or the person
  ends it, since a switch or a reboot takes every realm's
  sessions alike (`lib/mesh/crossing.ts`).
- **Flow:** a one-way road the node is told of, in Nix, from
  its realm into another (`lib/mesh/flow.ts`). The session
  asks its node for its flows as it starts and again each
  time the node counts it present anew, as after a restart; a
  node too old to know them has none. A message sent along
  one goes only through the node, text only, to peers there
  by address, and leaves no copy here. One that crossed in
  carries `fromRealm`, is shown with it, and can't be
  answered on the mesh, since nothing reaches back; one
  waiting to cross elsewhere (`forRealm`) is shown to nobody.
- **Scope:** a group a peer is in because of its work rather
  than because it joined: its quest's, named down the parent
  chain from the root (`#quest/5gv2ah/luq49e`), each
  repository's its work is in (`#repo/agentic-harness-pi`),
  and each orchestration's it is in
  (`#orchestration/wcjqsg`). A message to `#quest/5gv2ah`
  reaches every peer on that quest or under it. Scopes follow
  the work and are not left while it is there.
- **Orchestration:** a quest marked `orchestrator: true`, played
  by the session with it loaded, which orchestrates every quest
  below it up to the next marked one
  ([Orchestration](notes/orchestration.md)).
- **Steward:** a quest marked `steward: true` carries what needs
  the person from every quest below it, up to the next steward
  ([Steward](notes/steward.md)).
- **Ask:** what needs the person, written once as an `omni.ask/1`
  record ([Ask](notes/ask.md)).
- **Joined:** the groups a peer chose, kept across a reload.
- **Presence:** what a peer publishes about itself: its
  addresses, its groups, what it works on and what it owns,
  whether it is mid-run, what it waits on its person for, and
  the process holding it ([Presence](notes/presence.md)).
- **Want:** what a peer waits on its person for: a question
  it asked, an approval it is held at, an unattended run
  that ended blocked, or something only they can do, said
  with `mesh_wait`.
- **Liveness:** whether a peer is still there, asked of the
  machine through the process its presence names.
- **Present:** a session's one connection to its machine's
  mycelium node, held open while its process runs, so the
  node hears it end the moment it does, a crash included. A
  reload keeps it; `--no-session` runs make none.
- **Attention:** what a message gets from the peer it reaches,
  decided by that peer and never none: a glance, a note, an
  act or a turn.
- **Damping:** the peer's limits on that attention, enforced by
  the mesh rather than asked of senders.
- **Stop:** a peer telling another to stop reaching it, which
  only it can lift and which is absolute while it stands.
- **Lease:** an expiring claim a peer holds on what it is in
  the middle of: a file it is changing, a question it is
  answering, a hold it sent, a hold it waits on, or heavy work
  it runs. Presence first, never a lock.
- **Board:** where every peer's leases are kept, for every
  peer to read.
- **Hand:** a fleet's subagent, on the mesh only as the hands
  of the peer that started it: what it claims is that peer's,
  and it hears only the holds that reach that peer.
- **Retention:** how long the mesh keeps what it holds before
  it lets go.
- **Routing:** the groups the mesh picks for a message whose
  sender named none.
- **Transport:** where messages travel and rest.

## Tools

- `mesh_send`: send a message with an intent to the groups
  named in `to`, or, with `to` left out, to those routing
  picks ([`mesh_send`](notes/mesh-send.md)).
- `mesh_read`: the latest messages this peer hears, and what
  it sent, for catching up after a reload or a compaction, or
  for reading a glance in full. Under each message it sent, it
  says which peers have it and which not yet, and under each
  one withdrawn, what replaced it. Under each question it
  asked, it says who answered and in which message, who is
  answering, or for how long it has gone unanswered. Under each
  pivot it sent, it says who can't take it up (a session asks a
  question re it), who has it by read marker or by anything else
  it sent re the pivot, who not yet, and whose take-up is
  unknown, being on another machine, whose marker stays there.
  It keeps
  the newest that fit in 12 KB, at most 50, and names the
  oldest shown, so `before` with that id reads on.
- `mesh_join`, `mesh_leave` and `mesh_groups`: the groups this
  peer is in, and who is in each. `mesh_groups` also lists
  each other peer still there, one line each, saying its own
  quest (apart from the groups it joined, which any peer may),
  whether it is busy or idle and what it works on, and the leases of
  the peers still there. Last, it lists the peers this one is
  tied to, as the machine's mycelium node keeps ties from who
  talked with whom in the last day (its `tie` kind): at most
  twelve, strongest first, each faded to now (one a message,
  halving every two hours) with what each end said on it this
  hour and today. A message ties its sender to each peer its
  `to` names and to the one it answers; one only to groups ties
  no one. With no node, or one before ties, it says nothing of
  them. A bare name joins a peer's
  home group when some peer goes by it, and a named group
  otherwise; joining a group nobody is in makes it. A join
  answers with the group's last ten messages, a line each, so
  a peer starts from where its talk stands.
  `mesh_join` with `invite` brings other peers in without
  asking: each is sent a message to its home group carrying
  the group, joins on receipt, and may leave.
- `mesh_bearing`: read the one bearing a named group keeps, or
  lay the next (`lib/mesh/bearing.ts`). A bearing is the group's
  direction and the rules its members hold to: a version, its
  keeper, when it was laid and its words whole, at most 12,000
  characters. Laying one replaces it whole, never adds to it,
  and says it whole in the group, so every member hears it again
  each time its version moves; each machine a member is on keeps
  what it heard, and a join there answers with it whole, once,
  before the group's last ten messages: said to be its keeper's
  words and not the harness's, with what a terminal would hide
  left out, and whether its keeper is still on the mesh. A peer
  already in the group, and one brought into it, is told its
  version and keeper and reads it with the tool. The first to
  lay one keeps it. Only its keeper, under any of its addresses,
  replaces it while that keeper is on the mesh, so it stays one
  text rather than the group's talk again; the answer names the
  keeper to send a change to. Once the keeper's session has
  ended, the next peer to lay one keeps it, and each machine
  takes that laying where it was laid later than the one it
  keeps, whatever its version. Two peers that laid the same
  version end as one everywhere: the keeper whose address sorts
  first. It is said before it is kept, so a saying that fails
  keeps nothing. A bearing is kept only for a group the hearer
  is in that keeps one, and never from a peer it stopped.
  Loaded on demand.
- `mesh_stop`: stop a peer reaching this one, or with `lift`,
  lift that stop. The stopped peer is told, with why.
- `mesh_end`: for an orchestrator, end a session of its
  orchestration on this machine by address (`lib/mesh/end.ts`), as
  Joel asked on 4 November: "make sure we are closing any pi
  processes and/or kitty windows that are no longer needed". Its pi
  gets SIGTERM, which pi takes as a closed window, and the window
  closes with it; the pid is signalled only while its start still
  matches the presence's. Anyone else is refused, as is a session
  on another machine. A conversation a pi host holds may also end
  itself by its own address, orchestrator or not: the host closes
  it once the turn that asked ends (`selfEndTarget`). Loaded on
  demand.
- `mesh_sprout`: start new work as a cell of its own, in one
  step, from words or a link (`lib/mesh/sprout.ts`). It runs
  `mycelium sprout` from the session's folder, as the launcher's
  Start New Work and a terminal do, rather than asking the node's
  socket itself: the program judges the folder on this disk first,
  refuses home, and falls back to a plain start on an older node.
  A sprout naming no machine says it needs a cloud machine
  (`--need=cloud`), since a node weighs how new a machine's kit is
  only for work that needs one. Where the node refuses that, it is
  asked again as plain work and the answer says the node's line and
  the machine it fell to; a mycelium that takes no need on a sprout
  is asked again likewise. An ask that failed any other way is not
  asked twice.
  The new session makes its own quest, asking the map to tie it
  to this cell by `--from`, and runs in no window; the answer says
  how to join it, and that the tie is there only once the map
  shows it.
  A session whose node is reached through the worker socket
  (`MYCELIUM_WORKER_SOCKET`), as a cloud room's is, asks less:
  mycelium refuses its whole ask where it names `--from`, since
  its node ties the lane to the session's own cell itself. On a
  machine beside its own it asks under a name (`--once`), the
  call's `name` or a fresh one, and waits five minutes, not two,
  for that machine to cut a tree. The answer is the lane's hold
  and machine, each taken only in a name's shape, and wherever
  mycelium ran under a name, that name: asked again under it, a
  lane that did begin is joined and none begun twice. A start
  below its own hold is answered before the lane's program
  stands, so it is said to be asked, not begun, and the node's
  finding says if it ends at once. A call that
  brings a name where none is taken starts nothing, since
  mycelium would drop it without a word and the start would read
  as safe to ask again. Loaded on demand.
- `mesh_sense`: ask for word of something outside the machine
  rather than polling it ([`mesh_sense`](notes/mesh-sense.md)).
  Loaded on demand.
- `mesh_wait`: say that this session's quest has something
  waiting on the person that only they can do, or with `done`
  that it no longer waits ([`mesh_wait`](notes/mesh-wait.md)).
- `show_person`: point the person at something to look at (a
  pull request, a page, a file, a diff, a terminal) rather than
  open it ([`show_person`](notes/show-person.md)).
- `person_needs`: read what waits on the person across the
  machine ([`person_needs`](notes/person-needs.md)).

## Intents

- **hold:** do not start what it names until its sender says
  the hold is over. If it holds up work of this peer's, or this
  peer cannot hold, answer it, saying what; otherwise no reply.
- **question:** answer its sender, briefly.
- **finding:** for whoever owns what it is about, saying what
  the sender checked it against; the owner checks it against
  the source, then notes it in their plan or journal. No reply.
  It wakes nobody: the owner reads it with its next turn.
- **fyi:** context only, read with the next turn and waking
  nobody. No reply and no action.

A message with no intent, or one this version does not know,
is an fyi. Only what changes what another peer should do, or
concerns something it owns, is worth sending; progress,
acknowledgements and thanks are not.

What an intent asks is said by the harness under the peer's
words, in plain text, so a peer's line could read as the
harness's own. Where a line of a message, or of a hold as a
peer or a hand is told of it, opens as a sentence a delivery
says itself, it is delivered with «(in its words) » before it
(`delivery.ts`): a heading, a hold's end and how it closes, the
standing advisory, what an intent asks, the crossed realm's
sentence, a receptor's frame, and the glances' headings and
lines. What an intent asks is marked after a sentence's end
too, where the harness sets a second one. An opening is read
whatever its case, whatever blanks part its words, behind any
blank or unseen mark the mesh folds out of a line, and after
any way a line's end is written. No message is refused for it,
and no other byte changes. Any other of them further into a
line, or one behind a sign of quoting, is left as sent.

Known wrong: a peer can type the mark itself, which lessens
only its own words; another extension's standing sentences are
not among the openings; a heading's own fields (who from, who
to, the realm) are set down as the node gave them; and the hold
the person is shown before ending it carries its words bare.

## The Pieces

- `notes/`: a note for each longer piece of the mesh. The
  Language, Tools and Where the Mesh Lives link the notes of
  their own entries, and every other note is listed after this
  line.

- [Context, Not a Prompt](notes/context.md): a message never
  keeps a finished run going, and starts a turn only for what an
  idle peer has to do something about.
- [Attention, Never None](notes/attention.md): each message to a
  group is judged against what the receiving peer works on, and
  gets a glance, a note, an act or a turn.
- [Unanswered Questions](notes/unanswered.md): a question a peer
  hasn't answered is asked again, and `mesh_read` with
  `unanswered` lists those still waiting.
- [Subjects](notes/subjects.md): the subjects a session says it
  works on, which a need is routed by.
- [Quiet](notes/quiet.md): attention decides what the model
  reads; quiet decides only what the person sees.
- [Damping](notes/damping.md): what a message is worth is held
  to what the receiving peer can afford.
- [Stop](notes/stop.md): a peer telling another to stop reaching
  it.
- [Leases](notes/leases.md): an expiring claim a peer holds on
  what it is in the middle of, and the folder its leases are
  kept in.
- [A Session's Hands](notes/hands.md): a fleet's subagent, on
  the mesh only as the hands of the peer that started it.
- [Routing](notes/routing.md): the groups the mesh picks for a
  message whose sender named none.
- [Steer](notes/steer.md): the person speaking to a session from
  outside its window.
- [A Steer's Acts](notes/steer-acts.md): stop, pause, resume,
  park, close, carry, fill, move and answer.
- [Pause](notes/pause.md): what a pause holds, one left for a
  session that isn't running, and a cell's hold.
- [The Person's Own Window](notes/own-window.md): where an
  agent's question, hold or pivot starts no turn, and what its
  sender is told.
- [An Ordered Carry](notes/ordered-carry.md): the one act that
  comes from elsewhere than the person: a carry its steer says
  an orchestrator, or this machine's node, ordered.
- [A Quest's Shared Folder](notes/shared-folder.md): the folder
  a quest's sessions share, and how presence says it.
- [Retention](notes/retention.md): how long the mesh keeps what
  it holds before it lets go.
- [Who Is Still There](notes/who-is-still-there.md): whether a
  peer is still there, asked of the machine through the process
  its presence names.
- [What a Peer Waits On](notes/what-a-peer-waits-on.md): what a
  peer waits on its person for, said in its presence as `wants`;
  with what wakes a resting session, the address a spawn signs
  with, the `landings` presence carries and the landing note
  the mesh sends to its repository's network.
- [Shared Hosts](notes/shared-hosts.md): each conversation in a
  shared host publishes its own presence; with how `mesh_end`
  closes one, the move between plain pi and a host, and the
  `/host` command.

## Where the Mesh Lives

Under `$XDG_STATE_HOME/pi/agentic-harness.pi/mesh-workflow/`:

- `messages/`: one JSON file per message, written to a
  dot-file and renamed into place. A peer of the home realm
  hears them through the machine's node, hosted or in a
  terminal of its own, and watches the folder with `fs.watch`
  only while no node answers (`lib/mesh/node-transport.ts`).
  `PI_MESH_NODE=off` makes a pi hear by the folder alone,
  leaving the node running. The envelope is
  `{ v, id, at, from, to, intent, text, pid }`, with `re`,
  `supersedes` and `invite` when they apply; a reader ignores
  fields it does not know. A `.read-<address>` marker
  per peer records the last message it was handed, so a reload
  catches up on what arrived while it was away; a peer that
  has never read catches up on the last hour. A catch-up lists
  the day folders only from the day of where it starts, since
  a message settles into the day it was stamped on and the
  days before hold nothing newer. It lists and reads them off
  the thread, a few files at a time, since a host's every
  conversation waits on it. Each message it lists is taken on
  the read front before it is read, so what the watcher takes
  meanwhile is routed at once and the read marker still never
  passes a message being read; the minute's look waits until
  the catch-up is done. A peer watches
  before it catches up, so what lands between the two is not
  missed, and looks in the folder again once a minute and as
  each run ends for anything its watcher never reported, since
  the kernel drops watch events when its queue fills. A file
  that look reads as no message, one torn or waiting to cross
  into another realm, it reads again only once the file's
  inode, ctime or size has changed, so one caught half written
  is still taken once it is whole, one refused is read once
  its mode lets it be, and one it couldn't read for a passing
  reason is read again at the next. One the catch-up
  held as couldn't be read now is let go once a look reads it
  as no message, its file gone since. The minute's tick is
  passed over when a look ended within half a minute before
  it, so a look that holds the thread past its minute is never
  followed at once by another. On a
  machine whose node names a worker socket, as a cloud room's
  does, a session writes no file of a message it sends: it
  stamps the message, holds it in memory for its own reads and
  hands it to the node, whose write is the only one
  (`lib/mesh/worker-sends.ts`). There the folder is the node's
  own store, and a file the session wrote first lay in it for
  every session on the room whatever the node then said of the
  send. A send the node refuses, or that never reaches it, is
  held no longer and told to the session, naming it and saying
  that nobody has it; one still unanswered when the session
  reloads or ends is in no folder.
- `bearings/`: one file per named group that keeps a bearing,
  `{ group, version, keeper, when, text }`, named for the group
  with a dot for each `/`, written whole and renamed into place
  by the session that laid it or first heard it laid here
  (`lib/mesh/bearing.ts`). No node keeps a record of it.
- `presence/`: one file per peer, by session id, so its groups
  survive a reload and a restore
  ([Presence](notes/presence.md)).
- `leases/`: one file per peer, by session id, holding its
  current leases, so each peer writes only its own
  ([Leases](notes/leases.md)).
- `runs/`: one file per fleet or review round, written by the
  session that started it (through subagent-workflow and
  review-integration, not this extension), so the launcher
  reads a session's runs through the node as `run:<id>`. Each
  holds `{ v: 1, runs: [run] }`, the list being what the
  node's folder source reads. A run has its `id`, unique on
  the machine (`fleet.` or `review.` and its run id), its
  `kind` (`fleet`, `council`, `judge`, `critique`, `audit` or
  `stack`), said again as `run.kind` since the node serves
  every record with `kind` set to its own kind, `run`, its
  `parent` session id, what it is `about` (the
  change's label, or the fleet's run id), its `state`
  (`running`, `done`, `failed` or `stopped`), `since`, `ended`
  once it has, `at`, `pi.cost.usd`, and its `members`. Each
  member has its `id`, its supervisor's `state` (`queued`,
  `running`, or the state it ended in), `model`, `persona`,
  `usage` in the four `gen_ai.usage` token names and
  `pi.cost.usd` once it has ended, `answer` (its result's
  path), `since` and `ended`. A file is rewritten when what it
  says changes, looked at every 5 seconds while the run goes
  on, and goes a day after its run ends, or a day after it was
  last written for a run whose session ended under it.
- `told/`: one file per overlap a peer told another of, by
  teller, holder, kind and subject, so every process of the
  teller, its hands among them, sends that fyi once an hour.
  Files past their hour are removed as another is written.

A session with `PI_MESH=off` stays off the mesh altogether, as
one kept nowhere does: it joins no group, hears nothing and
claims nothing. A session on a small personal plan runs so, since
the machine's holds and questions could otherwise start turns on
its allowance.

## Not Yet

- A group's bearing is kept only on machines where a peer laid
  it or heard it laid: a peer joining on a machine where nobody
  was in the group is handed none, and nothing asks the keeper
  for it. A peer its work puts in a group, which never joins,
  is handed none either, though a join names it. Two machines
  that each missed the other's laying can keep different
  versions, and a keeper laying from a machine that is behind
  lays a version the others drop: nothing heals that but its
  next laying from a machine that heard the last. Two sessions
  laying at once on one machine take no lock, so the later
  write stands there. A peer that writes a bearing's opening by
  hand, in its own name, at the kept version, replaces it where
  its address sorts first: the tool lays no such thing, and
  nothing stops a message that does.
- On a cloud room a session still writes the node's store beside
  its messages: its read markers, its leases, the runs, landings
  and led areas it keeps, each group's bearing, and its presence
  before the node writes that again. A subagent's hand and the
  pineapple's holds send through the folder too, with no word to
  the node, and a machine hold is mirrored into each other
  realm's folder the same way.
  Each wants a place of the session's own, or a word on the worker
  socket, before the store can be closed to a worker's writes.
- A node that holds a worker's connection and never answers a
  send leaves it undelivered and untold for as long as it does:
  the link has no clock on a reply.
- A change lease covers files, not a pull request in progress.
- A stop is set with `mesh_stop`, not yet read from plain
  words such as "please stop".
- Damping has no floor: nothing gives a turn to a peer that rests too
  early.
