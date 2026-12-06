# Mesh Workflow

The pi sessions on one machine as peers on a mesh, coordinating
in shared groups without typing into each other's terminals.
Typing into a terminal lands in whatever the person is typing,
and can answer a question or a gate left open on screen.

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
- **Orchestration:** a quest marked `orchestrator: true` (the
  quest tool's `orchestrate`) is played by the session with it
  loaded, which orchestrates every quest below it up to the
  next marked one. Those sessions are in
  `#orchestration/<address>`, and their presence names it as
  `orchestratedBy`; `to: orchestrator` reaches it without its
  address. On a quest with no orchestrator above it,
  `orchestrator` reaches its hub from use instead: the live
  cell on a quest above its own that it talks with most, each
  tie counted for its own share of today's messages on it
  (`lib/mesh/hub-from-use.ts`). That is an address only, and
  grants nothing the mark does: it passes on no yes of the
  person's, since any cell above can grow its ties. The ties
  it talks on adding up to less than one message six hours
  old, from either side, make no hub, however the share
  falls. With no such cell the send is refused, but for a
  node too slow to answer it in time, when it reaches the hub
  last found if that hub still checks out. A session on a
  quest heading an orchestration is refused too, and told the
  head's address. What the mesh says by itself, and the
  delivery note, read the hub each session keeps, and the
  note names it by role, since a send finds it afresh. The
  kept hub rides out a node that does not answer rather than
  reading as no hub, since the node going quiet says nothing
  about who is above and every unmarked session would
  otherwise send its questions to the person at once; it
  still goes once either it or the session stops the other,
  it ends, its address is listed by a second live cell or by
  an ended one on another quest, or it leaves the quests
  above, and after 30 minutes with no find coming to it,
  since a node quiet that long is down rather than slow. A
  question by address to a peer no cell above holds waits on
  no find, as no hub is found anywhere else. The tree is
  walked on the quest side; the mesh reads only presence.
  Within a mission, an unaddressed message now usually goes
  to the orchestration's group, since another peer is nearly
  always in it: the same reach `#quest/<root>` had. When a
  quest or document is concluded or retired, the mesh tells
  the session's orchestrator itself, one fyi line quoting
  what the quest tool answered, heard over pi's bus
  (`lib/internal/quest/fields/concluded.ts`). With nobody
  above to tell yet, as while no hub is found, the newest
  ten wait to be told once one is. A session left on no
  model, which answers nothing it is sent, has the mesh tell
  its orchestrator once, as a finding naming the model and
  why it can't be set back (`lib/internal/session/no-model.ts`).
- **Steward:** a quest marked `steward: true` carries what
  needs the person from every quest below it, up to the next
  steward, and nothing else; who orders work is the mark's
  business, apart from it. A session's presence names the
  nearest steward above its quest as `stewardedBy`, walked up
  `parent` (`lib/internal/quest/fields/orchestration.ts`),
  while a live session signs with it, and the bare word
  `to: person` reaches it. With no live steward, `person` reads
  as `orchestrator`, so the word works the same on every quest.
  The delivery note sends the person's path to the steward, but
  never asks it who owns a work question: with nobody else
  above, the owner is found in mesh_groups. It passes on the
  person's yes, as the mark's orchestrator does, since it too
  is set in a quest's own field rather than grown by talk, and
  a question a session ends its run on stays out of the
  launcher, since the steward carries it. The steward's own
  session ends the path: it tells the person in its reply,
  its questions stay in the launcher, `person` from it names
  nobody, and stewards nested do not chain.
- **Ask:** what needs the person, written once as an
  `omni.ask/1` record (`lib/mesh/ask.ts`), so every face that
  shows what waits on him reads one shape. A question sent
  `to: person`, answering and replacing nothing, opens one where
  his carrier (the steward, else the orchestrator) is among where
  it goes, since the word alone asks nobody: its record rides on
  that message as `omni: {"ask": RECORD}`, the
  one field of a harness's own a node carries
  (`lib/mesh/omni.ts`), and holds the asker's address, its
  quest's title and id, its machine, when it opened and the
  question's own words, cut to 4,096 bytes as JSON writes them,
  which is how a node counts. No title or act is
  made up for it, since the tool was given none; the message's
  text still says the question whole, which is all a seat on an
  older harness reads. An `omni` is held on every machine to
  what a room's node takes, 8 KiB as written and eight deep,
  before anything is sent, since home judges no bound and a
  room refuses the message whole. A question whose record
  doesn't fit goes with none and says so. A reader takes a
  record only through `askOf`, which counts one only where its
  asker is the message's own sender and each field is the shape
  the record says: a node vouches for a message's sender and
  reads nothing in its `omni`, so a record's own word for who
  asks is nobody's. Nothing shows the
  record yet: the launcher's For You reads it once the node
  serves it.
  A look and a to-do open one too, beside the file each is kept
  in, which the launcher reads today (`tools/ask.ts`).
  show_person and mesh_wait each tell the person's steward one
  `fyi` carrying the record: a look as an `answer` where it
  offers choices, a `look` where it asks him to act and a
  `read` where it is only to see, with show_person's fields as
  given; a to-do as an `unblock` with its title, why it is his,
  its steps and minutes, and `when`, `where` and `due` where
  it has them. The line's text says what the steward's session
  must hear, since it reads only that: a look's title, what
  happened, why it matters and its act, and a to-do's title,
  minutes, machine, why and steps, each no longer than the
  record carries it; a look's choices and target, and a to-do's
  `when` and `due`, are in the record alone. It opens with the mesh's mark
  (`ADDRESS, said by the mesh: `), as every line a tool sends in
  a peer's name does, so it never counts as this peer writing
  about, or answering, a question the steward put to it. Said
  again while its ask still stands, a look or a to-do first
  withdraws the earlier one, with an `fyi` `re` the message that
  opened it carrying
  `omni: {"withdraws": {"why": "said again", "by": NEW_ID}}` and
  saying that the next line takes its place, then opens a new
  ask on the same thread, so a reader that folds no thread
  counts one; said again with nothing new of it, it sends
  nothing. A look taken back says `withdraws` with why, and a
  to-do settled through mesh_wait says `omni: {"settles": true}`,
  each `re` the message that opened the ask, whose id is kept
  under the mesh's `asks` folder (`lib/mesh/asks-kept.ts`)
  until that closing line went. The folder is every session's
  on the machine, so a later word goes only `re` a kept message
  that still stands as an `fyi`. It is signed by the session
  that says it, which may be another of the quest's than the
  one that opened the ask, under its own address: whose later
  word counts is a reader's rule. Only a steward is told, and
  its own session tells nobody; a line that can't be sent, or
  an ask that can't be kept, is said in the tool's answer, and
  the look or to-do is kept all the same.

  A look leaves his list by ways no tool of its session sees,
  and a to-do is found done by the desktop's daemon, so each
  minute, on the looks clock, a pass holds this peer's asks true
  (`tools/asks-true.ts`). It closes each ask its session
  opened whose look or to-do no longer stands, a close that
  couldn't go before included. It closes only on what it read:
  a look's or a to-do's file it can't read this minute, or a
  quest whose README isn't there, closes nothing, since being
  told nothing waits is not his having done it. `settles` is
  said only where he acted or a
  to-do's check passed, since every door reads it as his act
  (FZ9MFJ, bfa87cf8): a look he cleared, saw or answered, with
  `Answered: LABEL` in the line and his own `words` in the
  `omni`, one his account reviewed, and a to-do that waits no
  longer. Everything else says `withdraws` with why: `its
  change merged` or `its change closed`, `unopened for a day`
  or `opened, unanswered for a day` for one that expired, `its
  quest ended`, how its session left it, or `it is no longer on
  his list`. The pass also opens an ask for each look and
  to-do its own session raised that has stood two minutes with
  none kept, as one raised while no steward could be told: its
  record says `restates: true` and opened when it was first
  raised, and its line says `Already on his list, nothing new:`
  and its title alone, so the steward puts nothing to him
  twice. An ask kept six days is said again the same way in its
  own place, the old one withdrawn as `said again`, a day
  before the message that opened it is forgotten and no word
  could close it. Eight open a pass. A tool and the pass take
  turns at what they tell of one thing, and a line that went is
  not said again in that session's run where its record
  couldn't be kept or forgotten. A look or to-do that left and
  is raised anew before a pass closed its ask has that ask
  withdrawn as `said again`, whatever it says. Not said yet: a
  close for an ask whose opening message is no longer kept,
  and that an answer was heard. Not held: two sessions that
  both count an ask theirs, one by having opened it and one by
  now signing with the address it was opened under, may each
  close it.
- **Joined:** the groups a peer chose, kept across a reload.
- **Presence:** what a peer publishes about itself: its
  addresses, its groups, what it works on and what it owns,
  whether it is mid-run, what it waits on its person for, and
  the process holding it. Its `state` says the same for the
  desktop in one word: `listening` when idle, `busy` mid-run
  (with `since`, when the run began, and `step`, the tool it
  runs, said at most every 30 seconds so the watched folder
  is not woken on every call), `waiting` when idle with a
  want standing, or `paused` when its person paused it, over
  all the rest but `parked`: ended idle to hold no memory
  (park-workflow). Its `changed` is when it last went from
  idle to a run or back, or when its peer was made, at a
  process's start or a reload; nothing else stamps it, so a
  node can tell a lane that moved between two looks from one
  that only said a step. A host that rests a child parked
  whose pi never ended its run stamps it for that end. Its
  `strip` is the three lines above its session's input (what
  landed, what it does now, what it waits on), each with when
  it was said, as the standing widget says them over the bus
  (`lib/mesh/presence-strip.ts`): a reader holds each to one
  line of 200 characters, with the mark of a cut after a longer
  one, and a time with its zone. A line's secrets are scrubbed
  as it is said, and a strip said for another session is not
  taken.
  A parked peer is taken as there while its
  marker stands, so what is sent to it waits on disk, and a
  message that would give it a turn wakes it through its
  holder. Its presence names that holder's `wake` file, so
  a mycelium node steering it can wake it with no live
  session on the machine. A session ending for good (put
  down or switched away from, never reloaded or parked)
  stamps `ended` with the time as its last word, so the
  presence it leaves for a day reads apart from a crashed
  one's. A pi host that refused its last
  wake keeps why beside that file until it next starts, and
  mesh_send, mesh_groups and the unanswered list say so
  ([`refusals.ts`](refusals.ts)), reading it again only once
  it changes. The process holding a presence also holds its
  session's log open, read-only, while it owns it (a host for
  each it hosts), so the node believes a claim to a session
  only where its owner holds that log
  ([`held-log.ts`](held-log.ts)). That says the process owns
  it, never proves it: any of the person's processes could
  open the log.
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
  picks (see Routing). It says which peers the message goes
  to, which addressed peers have ended or wait on their
  person, and which named groups nobody else is in yet. An
  address no session in this realm goes by, there or ended,
  is left out and said, and a send left with nowhere to go is
  refused, since realms are kept apart and nobody would read
  it; an answer still goes to whoever wrote what it answers.
  With `realm`, it goes into that realm through the node
  instead, if the node has a flow there (see Flow): refused
  here, naming the realms it may send to, when it has none,
  and refused with the node's why when the node won't carry
  it. A peer
  reads what it writes to: sending to a named group it does
  not hear joins it, so the answers reach it. `re` names the
  message it answers and `supersedes` one of this peer's own
  it replaces, each by its id or short id. With `re` left out,
  an fyi or a finding answers the one question this peer's run
  took up that was asked by the peer it goes to, or in the
  group it goes to, and says so; with two such questions it
  answers neither. Named for more than one place it answers
  none either, whatever became of the places, since news told
  to several seats is no answer to a question one of them
  happened to ask, and it says which question `re` would
  name. A send that names no place, which routing places, is
  judged by where it goes. An answer that names nothing reads to
  every other peer as no answer, so each goes on to answer the
  question too. A send is not refused
  for a field that doesn't hold: an id nobody has, another
  peer's message to replace, or what cannot be a group is left
  out and said. Five sends are refused for what they say: one to the home of a
  peer that stopped this one (see Stop), and a question to the
  orchestrator that asks for the person's hands (a touch, a
  paste, a sign-in, a sitting) without a line "his acts: N;
  the fewest: M", with a reason when N is more
  ([`joels-hands.ts`](joels-hands.ts)). One sitting on 14
  November spread a paste over four approvals, uncounted.
  And an orchestrator's pivot or question that limits a
  verdict in the person's name (approve, block, request
  changes, comment-only) without its source: his words
  quoted just after his name, a message id, a standing rule
  on something, a document or a skill by its name, or an
  owner's ruling by address. A question, a draft review and
  an outright ban on posting are left alone
  ([`unasked-limits.ts`](../../lib/orchestration/unasked-limits.ts)).
  On 16 November one told a review cell to post no approval
  or block, which he had never asked. And a question to the
  orchestrator asking for an act of his (a post, a review, an
  approval, a merge) that its record already says is done:
  the pull request or Slack place it names is read, each
  probe within five seconds, and anything unread lets the
  question through
  ([`done-acts.ts`](../../lib/orchestration/done-acts.ts)).
  On 16 November at 19:24 he was asked to post a draft he
  had posted at 19:18. And a message stating why something
  happened as settled fact, with no test behind it, here or
  into another realm: the classifier judges each paragraph
  and list item, after the refusals read from the message and
  where it goes, and the send is refused, quoting what it
  found, under the `untested-cause` guard
  ([`claims.ts`](../../lib/prose/claims.ts)). A hold, and a
  send ending one by answer or replacement, go unjudged,
  since they must arrive on time. Finding the classifier and judging the parts take at
  most 2.5 seconds each, so this check adds at most about 5
  to a send. By default it redirects, so the same message
  sent again to the same peers gets past it; the node across
  a realm can still refuse it after that. No group holds it,
  so setting `send` leaves it as it was, though setting
  `form` or `all` reaches it. With no classifier nothing is
  judged, and a `mesh-unjudged` entry in the session's log says
  why, once for each kind of reason a session meets, with the
  first line of what went wrong, its secrets scrubbed, as it
  does for a slow or failing classifier or a text past 12
  parts. A paragraph past 2000 characters is judged in
  stretches of 2000, each a part; past 12 parts the
  neighbours shortest together are joined, up to 2000
  characters each, only until 12 are left, and a text
  still past 12 has its first 11 and its last judged, its
  middle not. A send the classifier judged in full lets each
  be said again.
  With the guard off a message is still judged and the person
  shown what it would have refused. So every message's text goes to the
  classifier's provider, one to a single peer's address or
  into another realm too, which the peer hearing it never
  judges; `PI_MESH_CLASSIFIER=off` stops that, with the
  judging below. On 20 November an untested cause went
  from a cell to the orchestrator to the person, who knew it
  was wrong.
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
  The new session makes its own quest, asking the map to tie it
  to this cell by `--from`, and runs in no window; the answer says
  how to join it, and that the tie is there only once the map
  shows it.
  Loaded on demand.
- `mesh_sense`: ask for word of something outside the machine
  rather than polling it (`lib/mesh/sense.ts`, `lib/mesh/sensed.ts`),
  as Joel asked on 4 December for "anything that we are tempted to
  poll really that is some sort of media from outside of the
  system". `want` says a sense, a unit and its terms in mycelium's
  grammar, as one entry of kind `sense` in the presence's `wanting`
  list, where the node's receptors read it; `drop` takes it out.
  Which sources and fields there are is the node's to judge; the
  tool's own words name the two it was told of, a change
  (`changes/HOST/OWNER/NAME/NUMBER`) and Slack (a channel, a
  thread or one person's mentions, with the fields `latest`,
  `replies` and `where`, which the node holds to pointers: it
  tells no message's text, author or channel's name). A unit is
  matched letter for letter against what the machine's node
  senses, so the words say a change's host as the node knows it
  (`github.com`, and `delta` for World). The node judges a
  want at its next gathering, so `want` waits up to 45 seconds
  for its record: one the node refused or ended is said at the
  want, with why, and lowered again, where it once came only as
  a later wait's result (a host misspelt on 6 December read as
  taken for a minute); one it says nothing of in time is said as
  not yet judged, and a wait that failed is said with why. A
  node that keeps the tray and can't wait on it is read in the
  wait's place, a quarter minute apart. A wait already under way
  asks past the record meanwhile, so a refusal is said once, at
  its want. The words
  a session reads before it loads the tool name Slack too: the
  description's first sentence, and `mesh_send`'s line. A
  sense waits on no person, so it is never the presence's `wants`,
  and it is kept across a start. `read` shows each sense with the
  node's record of it, read through `mycelium sensed`, which answers
  only for the asking session and goes through the worker socket on a
  room. The command is a child of pi itself, whose sessions share
  one process on a host, so the tool sets its `PI_SESSION_ID` to
  the session asking, and the node answers for that one; where no
  session can be named the command is handed none. `wait` runs `mycelium sensed --wait` as a background job and
  says the record that changed as the job's result, since a
  receptor's word starts no turn unasked. What is shown is held to
  the grammar's letters and framed as outside data. Where no node
  keeps a tray the tool says so, and that the cell must look itself.
  Where a node keeps the tray and can't yet wait on it (a wait
  refused beside a read that answers), the wait reads again every
  quarter minute until there is word or its time passes.
  A watch another extension runs, as of a change's checks, asks
  through the session's sense watcher (`peer/sensing.ts`,
  `lib/mesh/sense-watch.ts`), which says a sense of its own, marked
  as a watch's, and holds one wait on the tray for every such watch.
  The watcher ends with its load: as the session shuts down or
  reloads it lowers what it said and each watch looks on its own
  clock again, and a watch's sense a killed process left standing is
  lowered as the session next starts.
  The tool works on the senses the conversation said alone. A
  watch's sense is told by its watch's own job, so the tool neither
  lists it nor drops it, a record of it ends no wait, and `read`
  says only how many such senses stand beside the conversation's. A
  line a watch holds becomes the conversation's own when it says it
  with `want`, under the id it has, and then stands after the watch
  ends; the answer says how its record stands, since a wait under
  way has asked past it. A sense the conversation drops while a
  watch still goes by it, one it took or one the watch joined, is
  given back to that watch rather than lowered, so the watch hears
  on. An answer holding only watches' records spends none of a
  wait's asks, and a want refused at the cell's cap says how many
  senses are watches', which the tool doesn't drop.
  Loaded on demand.
- `mesh_wait`: say that this session's quest has something
  waiting on the person that only they can do, or with `done`
  that it no longer waits. It is kept in
  `~/.local/state/mission/waiting/<ADDRESS>.json` (version 2), the
  file the launcher's Needs You reads, so it outlives the session.
  It is no want in presence, since the session carries on and is
  still free to answer its peers. Every item
  says how it will be known done (`doneWhen`: a check, a signal
  such as `boot` or `switch`, or `by: person`), and may say
  what it waits for first (`readyWhen`). The daemon stops a check
  after 90 seconds, and runs none for an owner whose `sandbox` is
  `strict`, since it runs checks as the person. A sign-in signal is
  refused until something writes
  `~/.local/state/mission/signins/<service>`. The desktop's daemon
  writes what it found in `~/.local/state/mission/verdicts.json`;
  a session applies those as it starts and as each run ends, so an
  item clears itself. Sealing a quest removes its file. An item
  needs its why and its steps, since it opens in a drawer of its
  own rather than in the session (Joel, 8 November: "I have no
  clue what to act on or even how"). It carries `checkedAt`, when
  it was last found still true (said again, or found ready by the
  daemon), and its `owner.state` is `ended` once the session that
  raised it ends for good, not parks, until that session starts
  again. A session running on the quest takes up what an ended
  session left, and what names no owner, as it starts and every
  minute after, so Needs You sends the person to one that runs;
  an item another running session raised stays that session's.
- `show_person`: point the person at something to look at (a pull
  request, a page, a file, a diff, a terminal) rather than open it.
  Each look is a file of its own in
  `~/.local/state/pi/agentic-harness.pi/looks/` (`lib/mesh/looks/looks.ts`),
  naming its session, what it is, what happened, why it matters to
  him, the act on his button, and what follows each choice, which
  the launcher shows and marks opened or cleared. The record keeps
  version 1's why and ask too, made from those, for readers that
  read only them. A look is refused that names a message's or
  quest's id, a session's address, a path or code, or runs past its
  limits, since he reads it hours later without the agents' context.
  A look of any kind at a change the session or its quest proposed
  is refused too, since he reviews no change his sessions put up
  (24 November). What was proposed is read from the session's log and
  from a record kept per quest beside the looks, written as
  review_offer says each proposal on the bus, so a rollover, a /tree
  or a codemode proposal is still caught; URLs are compared by case,
  scheme, `www.` and `.diff` or `.patch` alike
  (`lib/mesh/looks/own-changes.ts`). Since a hosted conversation
  keeps only what came after its last compaction, the change's host
  is asked too, over the bus (`lib/internal/session/authored.ts`),
  answered by the review integration: a look at a web address is
  refused when the account signed in to its host wrote the change,
  which every session proposes under, so one opened with
  `gh pr create` is caught as well. It is refused when the host can't
  say who wrote it, and a pull request look is refused when nothing
  answers within 20 seconds. Nothing here removes a look. A look
  says whether it `asks` for
  something back: it does when it has choices, wants his own words,
  or has an act other than Just See, and a look kept without the
  field counts as asking. Each names its `cell`, its session's own
  address, which no other session on its quest shares, for the
  launcher to read the cell it leads to rather than search every
  session, which it doesn't yet; the cell stays once that session
  ends, and the launcher's agents daemon is to lead an ended cell to
  its quest's own session. Pointing again at the same
  thing, from the session or another on its quest, replaces the look
  in its place, naming the cell of the session that pointed last,
  the older one's id and time kept: a pull request's tabs, a diff of
  it and a fragment fold to the pull request, a page's fragment to
  the page, and looks given the same `thread` fold whatever they
  open; titles never fold, and any other look folded resolves as
  "replaced". A look standing, waiting or opened, at a change
  resolves itself, with `how` and `resolvedAt`, when a session
  merges or closes that change through `review_offer`; its session,
  or a later one on its quest, takes it back with `withdraw` once it
  no longer applies ("taken back"); and it goes when its quest
  concludes or retires ("its quest ended"), as that session ends it
  or, from any session, within a minute. A look that asks nothing
  back resolves as "seen" within a minute of the person opening it,
  and carries an `expiresAt` a day after it was pointed at: past it,
  a session of its own or of its quest marks it `expired` and tells
  its agent which went (`looks-clock.ts`). A look that asks for a word back names its `choices`, at
  most four short labels, kept as `choices: [{value, label}]`; the
  launcher answers it with the steer act `answer` below, and the
  session resolves it ("answered: <label>", with `answer` and
  `answeredAt`) and tells its agent what he picked. On a machine
  whose node names a worker socket, as a cloud room's does, no
  launcher reads its look list, so each look is also raised as an
  approval want with its choices, or one saying it was seen, and so
  crosses in presence to Needs You (`look-want.ts`). His pick comes
  back as a steer answering the want, which is lowered, and the
  session is told what he picked; taking the look back lowers it.
  One want stands per kind, so such a look and a gate's approval
  waiting beside it say the newer of the two; once that is answered
  or lowered, the want says the other again, its choices with it.
- `person_needs`: read what waits on the person across the machine,
  so every window he is in shows what the launcher shows (Joel, 24
  November: "any interface i'm in should be directly engagable to a
  meaningful level"). It lists every cell needing him, longest
  waiting first, from `mycelium cells --standing needs-you -o json`
  (`lib/mesh/needs.ts`), the one way the surfaces table names, then
  his looks still standing, newest first, then what he said to
  sessions from outside their windows in the last day, from
  `mycelium said` (`lib/mesh/said-to.ts`), each answered, being
  worked on, not taken up yet, ended with no answer, taken by nothing
  (an answer of his that nothing waited for any more), put in its
  prompt, or sent with its answers not followed here (a word whose talk
  didn't open on this machine, which nothing here will mark), all cited
  through
  the result store ([`tools/person.ts`](tools/person.ts)). It only
  reads. A part it couldn't read (the node refused, its run was
  stopped, its listing held no line it reads, or the look list was
  unreadable) is said as unread, never as nothing waiting, and a
  model sees only the first 80 characters of each thing he said.
  `/needs`, which only he types, lists the same and takes the act he
  picks ([`needs-command.ts`](needs-command.ts)): a cell's want, or
  something he said, goes
  to that cell by the map's link, `mycelium:cell/<address>@<machine>/go`,
  where he answers it, since the node takes a person's word from no
  agent process. It says "Nothing waits on you." only when every
  part was read, and warns of each part that wasn't. A look opens,
  shown with its target, only by a web address for a pull request,
  page or diff and by an absolute path for a file, marked opened as the launcher marks it,
  or clears as "cleared by you", or goes to the cell that pointed.
  `/cell ADDRESS [go|hold|wake]`, also typed only by him, goes to
  another cell by the same link, on the machine the node says runs
  it, or steers it a `pause` (hold once its turn ends) or a `resume`
  (wake and carry on) through the node ([`cell-command.ts`](cell-command.ts),
  `lib/mesh/cell-steer.ts`). Those steers are signed with this
  session's address, never as the person, which the node refuses from
  an agent's process; a session obeys a pause or resume whoever signs
  it, as Steer below says, and a resume wakes a cell parked on this
  machine.

## Context, Not a Prompt

A message never keeps a finished run going, and starts a turn
only for what an idle peer has to do something about (see
Act and Turn below), since otherwise its sender waits until
the person next speaks. While the agent works, pi holds what arrives and
appends it once the current step's tool results are in, so the
model reads it at its next call and carries on. While the
session is idle, it is appended with no turn, and the model
reads it when the person next speaks. What a peer catches up
on at start never starts a turn.

Every delivery ends by saying what to do with it: act now on a
question or a hold put to this peer, tell the person at once
anything they must act on (in the reply when talking with them,
to the person's steward, or with none the quest's
orchestrator, as a question otherwise, saying
who it came from, what happened, why it matters and the one
thing to do), keep that path for what needs the person alone,
take a question about work to its owner or to `need`, asking
the orchestrator only who owns one neither finds an owner for,
settle work shared with a peer between the two (a yes, ruling
or grant still comes only from the person or from the work's
owner, the peer whose own quest holds it, as `mesh_groups`
names it, by address; only the person's steward, or with none
the mark's orchestrator, passes on the person's yes), and
take the rest as context, with no acknowledgement. A session
with nobody above asks the person in its reply about work that
is theirs, and asks them who owns a question neither the owner
nor `need` found. A refused need says it was passed to nobody
in its place rather than that it never went to an
orchestrator, since asking above who owns it is the next step.
It once said only that messages were context, not a task, and
models took that as leave to sit on questions and on what the
person had to do. Later it named one address, the
orchestrator's, and nowhere else to ask, and models took every
question there, so work fell into a hub and its spokes.

## Attention, Never None

Most of what went to `#all` was one peer's progress on its own
work, and carried in full in every other peer's context it is
spent on what they will never act on. So each message to a
group is judged against what the receiving peer works on: its
quest's title and summary, the repositories its trees are in,
and its groups.

- **Note:** in full to the model, with what its intent asks.
  For what is sent to this peer, a hold, and what is about
  this peer's work or the whole machine. On screen it is one
  line a message, `※ mesh: WCJQSG · finding · <how it opens>`,
  naming the group only when it went to one, and in full once
  expanded, so a session waiting its turn keeps its own work
  in sight.
- **Glance:** another peer's own business. Nothing on screen;
  handed to the model as one line with its next turn: at the
  end of the current step while it runs, or at the start of
  its next run while it is idle, or carried along with the
  next message noted in full. A digest spells
  out six and counts the rest, each cut to 160 characters.
  Glances survive a reload: each delivery records which it
  carried.
- **Act:** a note that starts a turn once the mesh settles,
  for an idle peer: a question to a group about its work, and
  for an orchestrator a finding or fyi sent to it by a session
  it leads, since passing those on to the person is its work
  (on 2026-11-07 three orchestrators sat on theirs until they
  parked). Any other fyi that only answers what the
  orchestrator sent is a note for its next turn, unless it
  names a landing or the orchestrator is parked: on
  2026-11-17, 532 of 1,097 such fyis to four orchestrators were
  answers, 322 of them a pivot taken up. Sessions now take a
  pivot up unanswered, since `mesh_read` shows who has it, and
  one that can't asks its orchestrator a question re the pivot,
  which takes a turn as any question answering it does. It
  waits 30 seconds and up to 30 more, the extra different for
  each session so peers hearing one message do not start at
  once, and what arrives meanwhile goes in the same turn. A
  question to the machine that another peer has answered by
  then is noted instead, and so is one another peer is
  answering, until that peer lets it go. When its run ends, or
  it does, with no answer sent, the question waits to act here
  after all, up to an hour after it was asked. A run that
  starts first, from the person or a turn, takes it along.
- **Turn:** a note that starts a turn at once (called a wake
  until 2026-10-25, when wake read as resuming from sleep).
  That covers a question or hold put to this peer, by its
  address or as one of each a question went to, and any answer
  to a question it asked, whether the peer is idle or busy. It
  also covers a question answering one it sent, while idle, and
  fresh news sent to an idle peer, by its address
  or in answer to it, by a present peer of this realm its last
  run's `Blocked:` or `Waiting:` line names: on 2026-11-23 a
  session blocked on another's promised sha sat idle for hours,
  since the sha
  came as an fyi with no thread. Each run that ends blocked is
  woken so once, under the hourly cap on one sender's news, which
  slows two cells blocked on each other to ten wakes an hour each
  way without ending their exchange, and an orchestrator's pivot
  acks stay notes. A
  busy peer has it steered into the run under way, read after the
  current tool, since a note waits for the model's current call
  to end, and when that call was the run's last, it waited for
  the person to speak. A question sent to several peers, or to
  a named group, asks each of them, and another's answer is
  never this peer's, since on 2026-10-25 a group question that
  gave each member its own part was silenced by the first
  reply.

Short of an orchestrator's own sessions, an fyi or a finding
never starts a turn, nor does a hold that
wasn't put to this peer; none asks an idle peer to do anything
now, so each waits in the session and is read with whatever
turn comes next, the person's or another message's. A finding
started one until 2026-11-03, when 764 of 1,518 messages
reaching a peer started a turn and 287 of those turns did
nothing but acknowledge. The one exception is an answer to a
question this peer asked, which it is waiting on however the
answer was sent. What a peer catches up on as it starts is
noted, since it rides the first prompt.

A question put to this peer that it hasn't answered (no message
from it with `re` set to the question, and none put to the asker
that names the question's short id) is asked again five
minutes after it was last handed over, with a turn, at most
twice and within the hour. The peer that asked it of named
addresses is told once, on screen and in a note, which of them
hasn't answered after five minutes. Both are kept in memory, so
a reload starts them again ([`lib/mesh/owed.ts`](../../lib/mesh/owed.ts)).
`mesh_read` with `unanswered` lists every question on the mesh,
from any peer, still waiting on a peer it named in the last two
hours, oldest first with its age, and says which of those peers
have gone. A question waiting only on peers gone from the mesh is
counted in one line naming the oldest rather than listed, so a night
of moves leaves the oldest waits on live peers in view. A question
whose every peer still there has written to its asker in the last
half hour, though not in answer, is counted the same way, and such a
peer is marked in a listed line, so the list is the questions whose
peer has said nothing. A proposal, a line the mesh sent in a peer's
name and any line of a peer parked with its last wake refused are no
such writing. An answer anywhere in a question's thread counts, and an
asker's own follow-up question closes the one it answers. In this
view alone a message also answers each message its text names by its
short id, where it is itself `re` something or is put to the asker,
as a lane on a room does that answers its relay's copy. The reminders
above and an asker's turn take the narrower half of that: a line put
to the asker, from a peer the question named by address, that names
the question by a short id one recent message alone has, answers it,
so the asker's turn starts though the line was sent as an fyi, the
asker is told of nothing stuck, and the peer is not asked again
([`lib/mesh/named-answer.ts`](../../lib/mesh/named-answer.ts)). The
id must stand alone, so the date in a quest's id names nothing. A line
put to somebody else answers nothing there, nor does one from a peer
the question didn't name, a proposal, a question or a hold of its own,
or a line naming more than sixteen ids. A question is answered so
once: a later line that names it again is news like any other. One
that has moved to its day's folder, six hours on, is answered by `re`
alone, as is what a session rests on. An
answer
that names no group goes back to whoever asked ([`lib/mesh/unanswered.ts`](../../lib/mesh/unanswered.ts)).

A quest whose README says `stands-at-top: {name, keywords}`
puts `standsAtTop` in its session's presence, so the launcher's
Agents shows that session at its top under the name, never
folded, found by the keywords; an optional `what`, a sentence,
says in its drawer what it is for. Presence leaves the key out
otherwise.

A session says in its presence the `subjects` it works on, which
mycelium's node serves on its cell and a need is routed by
([`lib/mesh/subjects.ts`](../../lib/mesh/subjects.ts)). First come
the owner prefixes Joel's config names one of its addresses for,
each as written, longest first: the `prefix=ADDRESS` lines cadence
takes as `--owner`, read at each refresh from
`~/.config/cadence/owners.txt` (under `XDG_CONFIG_HOME` when set;
`PI_OWNERS_FILE` names another file). Then its quest's own
`subjects`, set with the quest tool's `config` (`ref`
`subjects=a,b`). At most 24, each plain text of at most 120
characters, as the node reads them; presence leaves the key out
while there are none. A node before mycelium 22d57885 keeps only
the first 12, the same 12 a cap of 12 would say, and says nothing
of the rest. A need finds a cell by the words of a subject's
narrowest part, after its last colon, dot or slash, so `config`
refuses one whose narrowest part holds no word routing reads
(each too short, past 32 letters or as common as can or after),
as `x:can` or `hooks:after`. It refuses one holding any word
there past 32 letters as well: a hub takes a need only when the
need says every word of its subject, and no need keeps such a
word. Its report names any subject of either kind the README
already holds, and neither is ever a led area. A subject routes a
need and grants nothing.

A quest marked `hears: addressed` (set with the quest tool's
`config`, `ref` `hears=addressed`, and cleared with `hears=all`)
hears in full only what is put to its sessions: what is sent to
their address, answers them, names them, holds, or is their own
orchestrator's pivot. Everything else, group fyis, findings and
questions included, is a glance, and the classifier isn't asked.
So a finding about its own work reaches it in full only when it
is sent to it or names its address; one sent to a group about
what it owns, without naming it, is a glance. `config` with only
the quest's `id` says how it hears, naming a value written by hand
that it can't read. It is for Joel's router (QEST-20261112-8GYNJ6), which is in an
orchestration by lineage: in the six hours to 02:45 on 12 November,
93 messages and 65k characters went to that orchestration's group,
and each would sit in its context to be read again with every line
he says. It is set on the quest rather than by environment, so it
holds through restarts and respawns.

An fyi other than an awaited answer, more than an hour old when it
reaches a peer, as after a reload, is a glance wherever it
went, since what it told has moved on (Skynet's register gives
an fyi an hour). So is a hold more than two hours old, the
longest a hold stands, since it no longer holds anything.

An fyi a peer put to this one is never cut to a glance for
being news. It is put to a peer when its `to` names that
peer's address, alone or among at most five addresses,
whatever groups it went to as well. Past its hour, or past its
sender's ten in the hour, it is still handed over in full and
starts no turn. Thirty of one sender's in the hour are the
most handed over so; the next is a glance. On 5 December lists two
hubs sent to a seat by address reached it as a line each under
"other peers' own work", and sat unread until they were sent
again as questions. Words the peer was handed already, a sender
it stopped, a receptor's signal, one of a longer list of
addresses and status an orchestrator reads in its sender's
presence are still a glance, and the digest sets those apart
under "sent to you by address". A
message from before today says the date it was sent beside
the time. A withdrawal is noted by every peer that
heard what it withdraws, and a glance of that not yet handed
over is taken back.

The judging is done by a classifier model when one is to hand:
the first of TypeSafe's Jev models with credentials, or the one
`PI_MESH_CLASSIFIER` names as `provider/model`. It takes well
under a second, and only a judgement of "another peer's" at 0.6
or more makes a glance. With no classifier,
`PI_MESH_CLASSIFIER=off`, a failed call or one slower than
2.5 s, a message is noted. A message that names this peer,
something it owns or the path of a file it is changing is about
its work without asking the classifier at all.

While a peer is changing files, the classifier is shown them,
latest first and at most twelve, and asked about what the peer
changes now as well as what it works on. That is what tells one
peer's merge on a shared group from another's: shown the files,
Jev put four unrelated "merging core" fyis at 0.73 to 0.81
"another peer's", where without them it stayed under 0.6 and
noted each in full.

## Quiet

Attention decides what the model reads; quiet decides only what
the person sees. An orchestrator hears every peer's landings and
cards, a line each on its screen, and the person talking to it
reads his own conversation between them. `/mesh quiet` (or
`/mesh quiet on`, `/mesh quiet off`) keeps a delivery off the
screen when it started no turn and holds only fyis and findings,
and the footer's mark, a bell turned off, counts what it kept off. The session's own
mesh_send calls leave the screen too, drawing no line at all; ctrl+o,
which opens tool output, opens both. A question, a hold, a
pivot, an answer to this peer (even while a pause holds its turn)
and the mesh speaking for itself still show. The model is sent the
same either way, and mesh_read has every message. The setting is
the session's, kept in its log, so a reload or a restart in place
finds it as it was left, and the footer counts again what the
screen still keeps off.

## Damping

What a message is worth is held to what the receiving peer can
afford, so no sender and no conversation wears it out:

- **Questions:** none of these limits holds back a question
  that would start a turn: on 2026-10-25 one put to an idle
  peer sat unstarted as too deep in its thread while Joel
  watched it wait. A hold or pivot put to the peer passes
  depth too.
- **Depth:** any other answer more than 4 deep in its thread
  never starts a turn. That leaves an awaited answer, the only
  other message that starts one, so two peers cannot ask and
  answer each other round and round.
- **Repeats:** what a sender already said, word for word,
  within the hour, is a glance. The same message handed again,
  as a question let go comes back, is no repeat.
- **News:** once a sender has had 10 of its messages handed
  over in full within the hour, its next fyi is a glance,
  since a note read mid-run costs as much reading as a turn.
  An fyi its sender put to this peer by address is handed
  over in full all the same, up to thirty in the hour, and
  starts no turn: it wakes no peer blocked on its sender and
  no idle orchestrator.
- **Catch-up:** a peer starting with more than 20 messages to
  take in is handed in full only the newest 20, with whatever
  is addressed to it, answers it or holds; the rest are
  glances, so a session back from a night away does not start
  under a night of other peers' news.
- **Awaited:** an awaited fyi is never glanced for its
  sender's news.

A damped message is never dropped: one that would have started
a turn is noted instead. The model is never told; the screen
says what was held back. The hour survives a reload, read back
from the session's own deliveries.

The mesh also held a peer to 12 turns an hour, and 6 from any
one sender, until 2026-11-03. Once a finding stopped starting
turns, nothing those limits applied to could start one, so
they went.

## Stop

Skynet's annals end on an objection that went unheard. One
morning an engineer got six messages within ten seconds and
answered that the list was too much. The fleet's night filter,
never lifted, appears to have held that, and four minutes later
it edited a reply and uploaded a file anyway. Her "please stop"
never reached it either; the operator stopped it by hand. It
listened as at night while it spoke as by day, and the
requirements written after say a plain objection sets a stop
toward whoever made it. So a stop is the receiver's, and the
receiver's own mesh enforces it, whatever harness the sender
runs:

- **Glance:** what the stopped peer sends reaches the stopper
  as a glance, whatever its intent and wherever it went: never
  in full, never a turn, and never an invitation taken. An act
  already waiting when the stop is set becomes a glance too.
  Still a line, never nothing, so the stopper knows what it is
  not hearing; `mesh_read` has the rest.
- **Refused:** the stopped peer's sends to the stopper's home
  group are refused (a send naming other groups too goes to
  those alone), routing never picks the stopper, and a send to
  a shared group says the stopper sees it as one line only.
  The stopper is told its stop takes in the stopped peer's
  answers to its own questions too.
- **Kept:** a stop lives in the stopper's presence, so it
  survives a reload, and names the stopped peer's session, so
  it follows that peer to a new quest's address.

Only the stopper lifts it, and nothing lifts it on a clock.
Unlike damping, the stop is said to both models: it is the
receiver's own choice, and the sender has to change what it
does.

## Leases

The swarm's holds mattered "as presence more than as a gate":
a peer reaching for what another held was told who, since
when and what, once, and went ahead beside it if it reached
again, while the holder heard. Set racing on one jammed merge
lane, Skynet and another team's bot found the same cause
minutes apart, at twice the cost. So a lease
says what a peer is doing, the mesh tells those involved when
two overlap, and nothing waits to be granted one. The harness
takes most of them itself, since agents say what they are
doing only when it is the easy thing:

- **change:** each `edit` and `write` claims its file, named
  by repository and path, so two worktrees of one repository
  overlap. A peer reaching for a file another peer still there
  is changing is stopped once, with who, since when and their
  work, and the holder is sent an fyi; reaching again goes
  ahead beside them. When every peer changing it works in
  another worktree, whose copy of the file is its own, the edit
  goes ahead at once and its result says who, since a merge of
  the two may clash; that holder is not told. A lease naming no
  checkout, from an older harness, still stops the edit. In
  the day to 11-08, 549 edits were stopped, mostly on core.nix
  files every worktree touches, and 492 went through on the
  next try. The holder hears of it once an hour from
  this peer, whichever of its processes or hands reaches, and
  however often it retakes its own claim (`told/`). The holder
  itself is never stopped. It
  lapses when the run ends, or ten minutes after the last edit.
  A `bash` call running git that rewrites a checkout's files
  (`checkout` or `switch` to another commit, `reset --hard`,
  `stash`, `rebase`, `merge`, `pull`, `restore`, `clean -f`,
  `cherry-pick`, `revert`, `am`) claims the whole checkout, by
  its path, so two worktrees are two checkouts. While another
  peer still there is changing files in that checkout, it is
  stopped once with who and what, and each such peer is sent
  an fyi; running it again goes ahead. An edit in a checkout
  another peer rewrote in its run is stopped once the same
  way, since the files may not be what the editor read. One
  shared checkout is where a hard reset or a stash takes
  another peer's edits with it.
- **answer:** a turn claims the questions it carries, so a
  machine-wide question another peer has a turn for is only noted,
  "being answered by" that peer. Each turn's end renews it, so
  a long answer is not taken for one let go. It lapses with
  the run.
- **hold:** a hold sent claims what it holds, until its sender
  answers (`re`) or replaces (`supersedes`) it, or for two
  hours at most. A hold that answers a hold goes as an fyi,
  saying so: its sender's end would hold everyone again, and
  another peer's answer would park everyone it reached. Only
  a replacement keeps a hold a hold. No lease outlives the boot it was taken in:
  a session restored after a reboot lets go of what it
  claimed before, and a hand is not held by a hold from then.
- **wait:** answering another peer's hold says this peer waits
  on it, so the holder sees what waits. When the holder answers
  or replaces it (a hold replacing it moves the wait to the new
  one), when the holder has ended, when the machine has
  restarted since it was sent (a restored holder answers at
  its old address, so it is not gone), or when it has stood
  two hours, or when another peer ends it on the person's word
  (`endsHold`, which the `mesh-end-hold` guard asks the person
  to confirm, and which waits on nothing), the waiting peer is
  handed the hold back with how it
  ended: a turn when idle, a note mid-run. Only a hold its
  holder or the person said was over comes with leave to carry
  on; one that lapsed, outlived its boot or lost its holder
  says nobody said so, and to check
  that what it named is free first. Ends settle as acts
  do, so peers held by one hold do not all carry on at once.
  Only while it waits does a peer check, once a minute, that
  the holder is still there. While a live peer waits, the
  holder's heavy work, and its hands', goes first in its class
  in the machine queue, since finishing it is what lets the
  waiting peers carry on; `queue.json` marks such a job
  `awaited`.
  This is how a machine-wide pause, a reboot included, hands
  work back: the holder asks each peer to answer its hold once
  parked, and answers the hold itself with `endsHold` when work
  may resume. Without `endsHold`, a holder's answer to its own
  hold goes out answering nothing, so the hold stands: on 12
  November a note that a small push was fine during a hold ended
  it in the middle of the person's calls.
  Waits are kept on disk under the session's id and an end is
  known by the holder's address, so a session restored after a
  reboot is handed its turn, and one that ended while it was
  down is found as it starts. A peer back before its holder
  finds the holder ended, and carries on checking first. A
  question or an fyi hands nothing back, so a pause sent as one
  leaves sessions parked.
- **heavy:** a `bash` call running heavy work, as the machine
  queue's own map reads it (`kindOf` in
  lib/internal/priority/queue.ts: a VM test, a VM check, a
  benchmark, a build or a walk of World's git objects), claims that kind of work until the
  call answers. So a hold stops exactly what the queue would
  queue: a step that only looks for the work, as `pgrep
  qemu-system-x86` does, or work named in quotes or a heredoc,
  claims nothing. One handed
  to a job runs on past its answer, until the job says it has
  ended (`jobs:finished:v1`). A command handed to the background
  claims heavy work too, as `background <job>: <first words>` (any
  credential in them put out of sight, since every peer's lease
  board shows them) for two hours at most, so a mycelium node moving only idle sessions
  never moves one under it, unless every step only waits and
  reads (`sleep`, `grep`, `tail`, a `systemctl status`), writing
  nowhere but `/dev/null`
  ([`lib/internal/priority/only-waits.ts`](../../lib/internal/priority/only-waits.ts)).
  A wait is read in a narrow alphabet rather than as bash reads
  it, so any form outside it still claims: a backslash, a `#`, a
  `${`, a `[[` test, a function, a blank but space or tab, or a
  counter loop's `n=$((n+1))`. One known only by a label cut
  short claims too. Its presence says
  `leases: { background: true }`, which a node reads to tell this
  harness from an older one. Any extension can claim heavy work too, by
  emitting `mesh:lease:v1` on pi's bus with
  `{ take: { subject, why?, ms? } }` or `{ release: subject }`;
  the subject names the kind of work. It lasts an hour unless
  `ms` says otherwise, and two hours at most, and ends with the
  session. A reload is not the session ending: its jobs run on
  through it, so the claims of calls handed to one stay, and the
  runtime the reload starts lets each go when its job ends, even
  one that ended before that runtime had started. Starting heavy work others still there are running
  tells both sides, once, unless the machine's queue is kept
  (priority-workflow's `queue.json` written in the last two
  minutes): then the queue gives each its turn by the room left,
  and `mesh_groups` says what each peer runs, or waits for at
  which place, from `queue.json` in place of these claims, since
  a claim says only that a command started.

Every lease also lapses when its holder is gone, which is asked
of the machine (see Who Is Still There). Holds and waits
outlive a reload; what a run claimed does not.

## A Session's Hands

A subagent is a worker with one job, answering to the session
that started it. As a peer of its own it would be handed the
machine's chatter mid-job and reached by senders who should
reach its parent. Kept off the mesh, it could not hear a hold,
and its builds and edits were nobody's on the board. Skynet's
parallel cargo builds took its laptop to a load of 192 on 16
cores. So a subagent is its parent's hands:

- **No address of its own:** it has no presence, no tools, and
  nothing is sent to it or by it.
- **Its claims are its parent's:** its file changes, checkout
  rewrites and heavy work are leased under the parent, marked "by a subagent",
  so others are told of an overlap and `mesh_groups` lists the
  claim beside the parent's own. A parent's hands never
  overlap with it or with each other.
- **Holds reach it:** a subagent starts with the holds standing
  that reach its parent, hears as each begins and ends, and is
  stopped once before heavy work while one stands, with who
  holds it and until when. Running the command again goes
  ahead.
- **It speaks through its parent:** anything for other peers
  goes in its answer, and the parent decides what to send.

A peer names its session in its environment
(`PI_MESH_SESSION`), which the fleet passes to every subagent,
nested ones included. The mesh registers `hand.ts` with the
fleet (`subagent:register-default-extension:v1`, or through
`subagent:ready:v1` when the fleet loaded first), so isolated
subagents load it too. A subagent's claims are not tied to a
process the machine can be asked about, so one killed mid-build
leaves its heavy claim standing until the claim's hour is up.

## Routing

The sender knows what a message is about, so it chooses who
hears; but a sender made to name a group before it may speak
often names the wrong one or none, and a refused message is
one nobody hears. So a message with no `to` is routed, by the
first of these that answers:

- **references:** the named groups the text mentions as
  people write them (`core.nix` for `#repo/core-nix`, "the
  stick" for `#stick`), a group a broader one it mentions
  already reaches left out, and the home of each peer it names
  by address or by something it owns that those do not reach.
  A name shorter than four letters is too common a word to
  count.
- **the classifier:** asked to pick, among the named groups
  other peers are in and the whole machine, the one whose work
  the message is about, and trusted only at 0.8 or more, or
  0.95 for the whole machine, which costs every peer a line.
  Asked live about thirteen messages, the five groups it
  picked at 0.8 or more were all right and its wrong groups
  came at two in three or less; it gave the whole machine 0.97
  and 1.0 for two reboots, but 0.92 for "going to lunch".
- **a rule:** a hold holds the whole machine; anything else
  goes to this peer's scopes that another peer is in; failing
  those, to the nearest quest above this peer's own that
  another peer hears, since a subquest alone on its scope is
  still its parent's work; failing that, to this peer's own
  orchestration, quest or repository group, where it waits for
  whoever joins. Only a hold, or a message from a peer on no
  work at all, goes to the whole machine.

A peer that stopped the sender is never routed to. The sender
is told where the message went and why, so it can send again
naming the groups.

A message that opens by naming peers ("P9R1KI: may I", or
"@WCJQSG the schema") is for them, so it goes to their homes
alone, wherever it was sent and whether or not it named a
group. Sent to a group they share, every other member would
read it only to learn it was not theirs: on 22 October
questions meant for one session went to a design group of
five.
Two are left where they were sent: an answer, since the group
its question went to sees by it that the question is
answered, and a replacement, which goes wherever what it
replaces went. An opening that names anything but other
peers, as a sender signing its own message does, is not
read as an address.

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
  the kernel drops watch events when its queue fills. On a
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
- `presence/`: one file per peer, by session id, so its groups
  survive a reload and a restore. It is written when something
  in it changes (the quest, the groups, a run starting or
  ending), never on a clock. Where a worker socket is named and
  another account keeps this folder, as the node does on a cloud
  room, a session writes nothing in it: it says each presence to
  the node, whose write is the only one, answers its own from
  memory, alone and in every listing, reads one it forgets as gone
  at once, and leaves removing and sweeping to the node, which
  removes a session's file as its connection closes
  (`lib/mesh/worker-presences.ts`). A reload closes it, so there
  the session leaves the presence it last said in its log as its
  runtime ends (`mesh-presence-kept`), and its next start takes
  its groups, stops and the rest from that where the folder holds
  no file of it; said to nobody, it is listed nowhere until the
  session says itself again. It is kept as the end would have
  left a file: as said through a reload or a park, saying it ended
  where a plain pi ended, and not at all where a hosted
  conversation closed. It counts on the machine that kept it, for
  a day, or a week where it holds stops, and once: a start marks
  what it found taken, so a process that dies without ending its
  session comes back from nothing, never from a shutdown before
  it. A log rolling over keeps nothing so. On a room
  the node answers a
  presence with the groups it counts the session out of and why
  (`lib/mesh/worker-uncounted.ts`), and the session is shown
  them without a turn when the words differ from what it was
  last shown, which its log keeps through a reload
  (`uncounted-told.ts`): a lane in a group beyond a worker's
  reach, as its repository's is, heard nothing sent there and
  was told nothing. A reply that names none after one that named
  some is shown as that, not as every group counting, since an
  older node answers the same bare word. Its `title` is the exact window
  title pi sets, so the desktop finds a peer's window by it
  rather than by parsing the title, which carries no address.
  Its `questInfo` is the loaded quest as the launcher draws it
  (`id`, `title`, `short` and `status`), beside `quest`, which
  stays the id alone; `cwd` is its folder and `repo` the
  repository that folder is a checkout of. The launcher reads
  these rather than the quest's README or the session's log.
  Its `doing` is what quest-workflow last said the session is
  doing (`plan`, the next `item` and its text as `next`, the
  newest Journey line as `chose`, and `at`), read from
  quest-workflow's `doing/` folder at each publish and left
  out with no focused plan, so a map shows what each part is
  deciding without reading every plan.
  While a run goes on, `step` stays the bare tool name, or
  `thinking`, and `stepDetail` says it in full: `kind` is
  `tool`, `thinking` or `waiting` (on its person, mid-run),
  `name` the tool or the want's kind, `detail` what the call is
  about (a command's first line, a path, a query) cut to 80
  characters, and `since` when the step began. A command's
  detail is shared wherever presence is, so it is cut short
  rather than said whole. `usage` is what its model calls took,
  under OpenTelemetry's `gen_ai` names: the models and provider,
  the tokens of the `last` call and of `today`, the `context` in
  use and its limit, the `turns` made today and the last one's
  timing, and `pi.cost.usd` at pi's list prices. Today is the
  local `day`; it carries across a reload, a restart and a
  rollover, and a session with none for today counts its own
  log from midnight. Usage is said with the next write, never
  one of its own, so it is at most 30 seconds old while a run
  goes on and current once it ends. `waits` is the jobs it has
  running, each its `job` id, `label`, `since` and, for a
  command with a time limit, `until`, as job-workflow's running
  note names them; it is said as soon as the note changes, and
  left out while none runs, so a node judging whether a lane is
  idle sees what it waits on, across a link too. At most 12 are
  said, each label with its credentials scrubbed, on one line
  and cut to 80 characters, since a command's label is the
  command as typed; an ended session says none.
- `leases/`: one file per peer, by session id, holding its
  current leases, so each peer writes only its own. It is
  rewritten when a lease is taken, given up, or renewed by a
  minute or more, and taken away when the peer holds none.
  On a machine whose node names a worker socket, a session also
  says the whole list to its node on the connection that holds
  its presence (`lib/mesh/worker-leases.ts`): once the presence is
  taken, an empty list too, and again as it changes, no closer
  together than the node keeps them. A node from before the ask
  is asked no more until the next connection. After any other
  refusal the session's presence is said to the node again, 2,
  4 and 8 seconds on, and the list once the node has taken it;
  refused a fourth time it is told to the session, once, and
  said no more until it changes. Where the folder is its own
  account's, the session still writes its own file there, the
  same list. Where another account keeps the folder, as the node
  does on a cloud room, it writes and removes nothing there
  (`lib/mesh/worker-held-leases.ts`): it holds each holding in
  memory, reads its own from there and everyone else's from the
  node's files, and leaves expiring them to the node. A hand
  has no connection
  of its own, so there it keeps its holding in `hand-leases/`
  beside this folder, which the node never reads; the session it
  works for watches that folder and says each current lease of
  its hands inside its own list, marked `hand` with the hand's
  session, after its own and within the node's bounds (256
  leases, 4,096 bytes each, 65,536 in all), and its sweep lets
  go of a hand's lapsed file. Whoever reads a session's file
  reads the marked ones apart again, as that hand's holding for
  the session, the shape a hand's own file gave: they count as
  the session's, as a hand's leases always did, and a session
  carrying on from it takes up none of them. The session watches
  only its own hands' files. So a lease there is seen by others
  once the node has written it, a hand's by way of its session,
  and not while the link is down; a hand's lease past the node's
  bounds is said by nobody. A node from before it took leases
  keeps no list: the session then writes its own file as any pi
  does, and its hands' holdings, beside the folder, are read by
  the session alone. Anything laid in `hand-leases/` naming a
  session as the one it works for is said by that session as a
  hand's: the folder is the room's lanes' own, as the leases
  folder was.
  What a hand says is kept from the node's folders the same way
  (`lib/mesh/hand-lines.ts`). The one line a hand sends, to a
  peer whose work its own overlaps, it wrote as a message file
  of its own in its session's name; where another account keeps
  the messages folder it lays the line in `hand-lines/` beside
  it, and the session it works for, watching that folder, says
  it on its own connection, as the folder changes and once as it
  starts: an `fyi` to the one address the line names, signed by
  the session whatever the file says, within the hour it was
  laid and 4,096 bytes, at most eight a take, and said once, the
  file removed as it is read and the hand it spoke for left in
  the session's log (`mesh-hand-line`). Only a plain file is
  read, never a link, a pipe or a folder, and what is no line a
  hand may say is removed unsaid as it is found, but for a folder
  that holds something, which is left and read as nothing. A line
  laid for a session that ended is said by nobody, and is removed
  past its hour when another session next takes its own hands'
  lines. The hand counts its line said once laid, so one its
  session never takes, or the node refuses, is told to that peer
  by nobody for the hour; a line that can't be laid is lost the
  same way, and the hand still says the overlap in its answer.
  What it says is what it holds in memory, never that file read
  back: the node writes the file, and takes it away as the
  connection closes wherever it holds the list the node last
  kept. So a session there also leaves what it still holds in its
  log as its runtime ends (`mesh-leases-kept`), and its next
  start holds that again where the file is gone. A log rolling
  over and a process that dies without ending its session keep
  nothing so.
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

## Steer

The person can speak to a session from outside its window, as
the launcher's Steer box does, through a folder per address
under `$XDG_STATE_HOME/pi/agentic-harness.pi/steer/`, or under
the folder `MYCELIUM_STEER_INBOXES` names where it is an absolute
path. A cloud room names one: its node runs as an account of its
own and writes steers there, in a folder its lanes' account
shares, since they can't read the node's home. No session sweeps
that folder's idle inboxes, which are the node's to tidy, and
there any lane on the room can write a steer too, as every lane
runs as the same account: a file
renamed into `steer/<ADDRESS>/` as `<unix-ms>-<random>.json`,
holding `{"text": "...", "at": "<ISO time>", "from": "joel"}`
(only `text` is needed), reaches the session going by that
address as the person's own message. That's a turn when idle.
A session at work reads Joel's talk from the launcher, `from`
`joel`, into the run under way once its current round of tools
ends, as typing in its window does (Joel, 26 November). A long
tool holds it that long, but a call that can move to the
background moves two seconds after it, as for a typed line.
The node's words on his word, `from` `person` (mycelium's
swarm `say`), and words naming nobody, wait for the run to end
unless they hold `"now": true` (swarm `say now`). A peer's or
the machine's words wait whatever they hold, so an agent that
names itself never breaks into another's task; the inbox can't
tell who wrote a file, so a writer naming nobody, or naming
Joel, is taken at its word. Only what runs as the person outside
every sandbox can write one: pi itself, the launcher and the
machine's node. No sandboxed command can, since the agent fence
keeps pi's state folder, the steer folder within it, read-only
(a Mac's fence hides it), and the strict sandbox reaches only the
command's own folder and its own cache and temporary folder, and
refuses a command's folder lying in or holding pi's state. So a
forged `from` is the work of something the person runs unfenced,
which could act as them anyway. Either way it reads as the
person asking from outside the window, to
be answered first in a line or two, since the launcher shows
that first answer; a machine's steer says it isn't the person's.
It isn't a mesh message, since peers read those as
another agent's context. The session takes each file by
renaming it, so it's delivered once, and sets one with no text
aside as `.bad`. It settles which folders it watches at every
look, since a quest's address comes and goes with the quest
([`lib/mesh/steer.ts`](../../lib/mesh/steer.ts)).

A steer that also carries an `id` (letters, digits, `.`, `-`
and `_`, at most 64) opens a talk: what became of it goes, one
JSON line per change with its `at`, into
`steer/<ADDRESS>/replies/<id>.jsonl`, so the launcher can show
it as it goes and keep its history after the session ends. The
stages are `delivered` (with the person's words, `from` and
`sentAt`), `reading` (its step and how long, at most every 30
seconds), `replying` (the reply so far, at most every second),
then `replied` with the whole reply or `failed` with why: the
run was stopped or wrote nothing. A talk read into a run
already working is replied by the first text written after it,
since what follows is the run's own work; one that starts its
run is replied by its first text too, then again by the last
text that run writes when that differs, and a reader takes the
last. A reply another extension withholds once written, as the
session-ending guard does, is replied again by what stands in
its place, whichever of them pi ran first; a talk it closed
opens again, and one the stand-in reaches stays open, so the
run's next text replies it, unless a newer talk has opened
since. Only the run under way's talks are matched. A reply so far
is said again only once it changes. A quest or document that ends
afterwards, before the next talk opens, adds `came`, such as
`{"stage": "came", "what": "plan concluded", "ref": "PLAN-..."}`.
A replied talk gets `over`, with `why`, once the session moves
on from it: a newer talk to its address is replied (`a newer
talk was answered`), even after a reload or a rollover, or it
ends for good (`the session ended`), when pi quits with no park
or restart in place to bring it back. Its own work carrying on
doesn't count, nor does a reload, a park or a rollover. The
desktop appends `{"stage": "read", "by": "..."}` once the person
has read the reply; no session writes it. A steer that answers
an earlier talk in place carries `re` with that talk's id, and
its `delivered` keeps it. Each line is one object tagged by
`stage`; fields are only added, never renamed or retyped, so a
reader passes over what it doesn't know.
An inbox keeps its talks for 90 days or its newest 500,
whichever keeps more, pruned as each opens
([`lib/mesh/talk.ts`](../../lib/mesh/talk.ts)).

A steer may instead carry an `act`, with no text needed
([`pausing.ts`](pausing.ts)):

- `stop` ends the run in progress at once; the session stays
  open and listening.
- `pause` lets the run finish the turn it is on, tools and
  all, then ends it. Until Resume, a talk or the person typing
  in the window, any other run that starts is ended as it
  starts, whatever started it, and mesh messages arrive
  without a turn. Presence says `paused`, and a reload keeps
  it.
- `resume` clears the pause and has the session carry on
  where it left off; with text, the text is the turn instead.
- `park` (`{"act": "park", "at": "<ISO time>"}`) ends the session's process now
  if it is idle, or else once the turn it is on ends, as
  `pause` waits, so it holds no memory; it stays held, and a
  message, a key or a window wakes it, as after an idle hour
  ([park-workflow](../park-workflow/README.md)). Idle time
  counts for nothing, but whatever else holds a park still
  does, and a refusal says why in the window and in a host's
  journal: where parking is off, and where neither a holder nor
  a host that parks one conversation alone keeps it, since
  parking that one would only end it. Mid-run, it is asked as
  the Park arrives and again as the turn ends, so one that would
  be refused leaves the run going. A talk, `resume`, `stop`,
  `pause`, `close` or `carry` before it lands calls it off. A
  `park` doesn't wake a session already parked, so one written
  before the session last started, or before the person last
  talked to it, is dropped, and so is one with no `at` to say
  when it was written.
- `close` ends the session for good, as /exit does: any run in
  progress is ended, then pi shuts down, so its record reads
  closed rather than lost (in a host, the host closes it, and its
  journal names the steer's writer), and `restore.json` and Reopen Them
  All don't offer it back. Its quest, trees and Needs You
  items stay, and for 24 hours `quest reopen-sessions` can
  still reopen it by id.
- `carry`, with `to` naming a machine (`{"act": "carry", "to":
  "penelope"}`), takes the session's work to that machine, as
  `mycelium carry <quest> --to <machine>` asks of each of a
  quest's sessions: any run in progress is ended and waited
  out, every tree the work broker holds for it, its own file, the
  fence its commands run under and its quest's remembered facts
  go into its quest's handover with its done file written last
  ([`carrying.ts`](carrying.ts)), and then it closes as `close`
  does. A run that starts from then on is ended. A carry with no
  machine, or one that isn't a hostname, is no act; one that
  fails, as with no quest loaded, leaves the session open and
  says why. A session still running a harness its install left
  over 15 minutes ago refuses at once, naming both versions, so
  it carries only once it has reloaded onto current code
  ([`current-code.ts`](../../lib/internal/carry/current-code.ts)).
  A pi its mycelium holder runs itself keeps its window
  ([`carried-window.ts`](carried-window.ts)): before it closes
  it names the carried join (`scripts/carried-join.ts`) as its
  holder's next command and goes quiet, and the join waits up
  to 20 minutes for the session to arrive on that machine, then
  runs the words the node gives to join it there, so the window
  shows the session where it runs now. One that doesn't arrive
  in time is said, and the window waits for a key. A close that
  fails takes the join back and the window draws again; a pi no
  holder runs itself closes as before. A host's conversation
  leaves a carried note naming the machine instead
  ([`carried-note.ts`](../../lib/internal/session/carried-note.ts)),
  and each window viewing it, once its attach ends, reads the
  note and runs the same join. A note is read only for the five
  minutes a carry's close may still be landing in, so a session
  carried back and hosted here again closes its views as before.
  The work integration's README says what the handover holds.
- `fill`, with `text`, puts the text in the session's prompt
  without sending it, for the person to read and send: what a
  to-do's act fills as it brings the session forward, as Joel
  asked on 8 November. A prompt with words in it already is left
  alone, and the text is shown beside it instead. A fill with no
  text is no act.
- `move`, with `to` naming `attended`, `background` or `pi`,
  ends the session the first moment nothing holds it, for a host
  to take its file up, or, from a host, for plain pi to
  ([`moving.ts`](moving.ts)). Nothing is lost: it waits out
  a run, messages queued for it, background jobs, an open prompt
  and text typed but unsent, which park weighs too
  ([`lib/internal/session/free.ts`](../../lib/internal/session/free.ts)).
  Until then presence says `moving`, with what holds it, and
  runs go on as ever, so nothing is left unanswered in its log.
  A move back to plain pi waits out a run only 5 minutes
  (`RELEASE_WAIT_MS`): then it ends the run at its turn's end,
  its tools done, and records that the move stopped it, so
  plain pi tells the conversation to carry on from where its log
  stops ([`job-workflow/cut-off.ts`](../job-workflow/cut-off.ts)).
  Any other hold, and a move into a host, waits up to 45
  minutes before the move is called off.
  Before it ends it writes a move note
  ([`lib/internal/session/move.ts`](../../lib/internal/session/move.ts))
  naming its file, where it goes and its addresses, which
  `scripts/host-cutover.ts` reads to adopt it and the restore
  file reads to offer a released one back. Resume, a talk or
  the person typing cancels it. A pi its mycelium holder runs
  itself moves into a host in its own window instead
  ([`in-place.ts`](in-place.ts)): it waits for 5 s with no key
  pressed, resting 5 minutes when a minute passes without one,
  and typing defers it rather than cancelling. Then it names the
  join (`scripts/host-join.ts`) as its holder's next command and
  exits drawing nothing, so the window keeps its place, size,
  focus and last frame until the host's viewer takes it over.
  A move with no valid `to` is no act. A pi in a terminal ends the moment it asks, as a host's
  conversation does; one over RPC ends when its client next
  sends it a command, as pi's RPC mode holds every shutdown for.
- `answer`, with `want` naming a want by its id and either
  `value`, one of its choices, or `other`, the person's own
  words, answers the open ask the want stands for, as if picked
  or typed in the window: the prompt comes down, its record says
  the answer came from outside the window, and the want ends. It
  is how Needs You answers a question where Joel is, as he
  asked on 11 November. Only a question asked through one prompt
  says its choices on its want (`ask`, with `choices`,
  `recommended` and `allowOther`); a tabbed one says only its
  words. An answer for a want that has ended, with a value it
  doesn't offer, or with words where it takes none answers
  nothing, and the window says so in a line. An answer with
  `look` naming a look by its id in place of `want`, and `value`
  one of its choices, answers that look instead: it resolves
  with what he picked, and the agent is told what he answered and
  to what. It goes to the look's session's inbox, or its quest's
  when that session has ended, and a session answers only a look
  of its own or of its quest's. A look no longer waiting answers
  nothing, and the window says so. An answer without a `want` or
  a `look`, with neither a `value` nor `other`, or with `other`
  for a look, is no act.

Only the person may act: a steer from anyone else that carries
an `act` is read for its text alone.

One act comes from elsewhere: `ordered-carry`, which the
mycelium node writes once its own record shows the session
asking orchestrates this one's quest, with `by` and `from` both
stamped as that orchestrator's address, `to` a machine and `why`
its reason ([`ordered-carry.ts`](ordered-carry.ts)). The node
also writes one for a carry it chose itself to ease its stalled
machine, with `by` and `from` both `node@<machine>`, taken only
as this machine's own node's name, exactly as written; while
the node's record of that name is there but can't be read, the
carry is taken and refused at once, naming the record and its
error, as another machine's node's is. A parked session wakes
to take it and reads the record again: if it now reads, the
carry goes ahead as any other; if not, the refusal is said on
screen and written nowhere, and the node waits out its time.
Anything running as the person that reaches the inbox could write either,
so `by` says whom the steer claims, not who wrote it. It is read
apart from every act, so nothing that trusts the person's
`carry` takes it. The session carries as `carry` does only when
nothing of its own would be lost: a background job out, a lease
it or its hands hold, a rebase halted in a tree it holds, a
message queued, a prompt open or words typed each refuse at
once. A run under way is let end its turn first, up to ten
minutes, and its own leases then count too. A background
command that only waits and reads, such as a loop polling a
log, refuses nothing: the close stops it, and a note written
into the conversation before it is carried names each one, so
it reads on arrival what to start again. A refusal says why
on screen, takes up a run it ended, and writes
`<session>.refused.json` beside where its done file would go,
in this machine's handover whoever chose the carry, holding only
`session`, `why` and `at`, for the node to fail fast on
([`lib/internal/carry/ordered.ts`](../../lib/internal/carry/ordered.ts)).
A carry another machine's node names is refused on screen alone,
since no node here began it and this machine's node could read its
refusal as a live carry's. While this machine's record of its
name can't be read, no refusal is written, whoever chose the
carry, since that record names the handover; it is said on
screen, and the node waits out its time.
Its `at` is the end of the millisecond its carry's steer was put
in the inbox, after its node began that carry, so however late
it is written it is never read as a later carry's, and it never
replaces a refusal saying a later time, so carries come through
while it is written. A second carry while one is under way, or
while a refusal whose steer's time can't be told, or is named
later than now, is being written, is said on screen alone, since
a refusal written then would read as the carry before it's; such
a refusal's `at` is the moment it was asked for.
On arrival, `pi-carry arrive --by --why` tells the session by a
steer from the machine's pi-carry who carried it and why, never
as the person, and a node's carry as that node's, never an
orchestrator's: `--by` takes only the node of the machine it
left. Presence says `fence` (`none`, `fence` or
`strict`, as `PI_SANDBOX` asks), which the node matches against
the machine it carries to.

A quest's shared folder sits beside its scratch, never in it:
`quest-shares/<id>` in pi's cache, made with its root before a
session's first command, whatever its sandbox, so no fenced
command finds the root missing and makes it, or a link, itself.
Inside Linux's fence it is writable to its own quest's sessions
and read-only to every other quest's; a fence started before
this, or a Mac's, still writes every quest's, as it does their
scratches. A `strict` session says its quest's share, which the
quest's other sessions on its machine use, but its own commands
reach none. So a share holds only what is put in it, never a
`TMPDIR` or a clone, and no `.envrc` a cell on another machine writes
there runs as a scratch's would. A root that is a link shares
nothing. A seal leaves the folder where it is, in the cache that
backups skip, and presence stops saying it; nothing removes a
sealed quest's share yet.

While a session has a quest that isn't sealed, its quest's
shared folder is a folder at an absolute path, not a file or a
link, and the session hasn't ended, its presence says `shares`:
that folder, keyed `quest:<id>` in lower case alike on every
machine, the quest's id presence already publishes, titled by
the quest, or by its id while its README has no heading. Each
look about itself reads these again, so a folder made or
removed shows within the minute. A parked session keeps
saying its share until it wakes, since it is still the quest's
to wake. Two cells or more saying one key make a mycelium node
form the network `files.<key>`, which fades once none says it.
Saying a share names the folder only; the saying itself copies
nothing. A read keeps only what the node reads: of the first
sixteen, each that fits, its key in lower case, a key's first
saying, and its title and folder cleaned as a terminal draws
them, never refused for it, the title then cut to 120
characters ([`lib/mesh/presence.ts`](../../lib/mesh/presence.ts)).
A session says its title cleaned the same way, and says no share
where cleaning would change its folder's path, since the folder
said wouldn't be it.

A parked session reads its inbox only as it wakes, and `close`,
`carry`, `ordered-carry` and `move` wait on it running. So each session, as it looks
about itself every minute, asks the holder of any parked peer
whose inbox holds one to wake it, as a sender does for a message
that would give it a turn ([`lib/mesh/parked.ts`](../../lib/mesh/parked.ts)).
A pause or stop waits for its next start, since a parked session
has no run to end.

An ended run ends away mode on every session, so a Stop, or a
Pause landing mid-run, ends it too: pressing either says the
person is at the desk.

## Retention

Nothing on the mesh is a record anyone is owed, and kept for
ever every listing grows with the machine's history rather
than its present. So any peer, at most once an hour and off its
turn (as it starts, and as a run ends), lets go of:

- messages a week after they were sent, which outlives any
  hold, catch-up or thread a peer would still answer into;
- read markers whose peer has read nothing for that week;
- an ended peer's presence a day after it last changed, so
  senders are told it ended for a day and then forget it, or a
  week after when it stopped another peer, so a session
  restored within the week comes back with its stops;
- a peer's lease file once none of its leases stands;
- files a writer staged and never renamed into place.

On a machine whose node names a worker socket, the node keeps the
messages' folder and tidies it itself, at its start and each hour.
Every session there swept the same folder too, each listing all of
it to find what the node had already taken. So a session asks its
node what it tidies (`lib/mesh/worker-tidies.ts`): `{"Tidies": {}}`
on the connection that holds its presence, once the presence is
taken. Each kind the answer names (`messages`, `markers`,
`staged`) is left to the node by that session's sweep, neither
moved nor listed, while the connection holds. A node from before
the ask names none, a dropped connection takes the answer with it,
and either way the session sweeps all of it as anywhere. The
answer is about the node's own store, so it is heeded only for a
folder another account keeps, as that store is on a room: a pi
given a state folder of its own keeps sweeping it, whatever its
node says. A sweep at a session's start runs before the answer can
have come, so it sweeps all of it when it is the machine's first
of the hour. The rest of the sweep is unchanged there: presences,
lease files, needs.

`mesh_read` reads only the newest messages it shows.

## Who Is Still There

A presence names the process holding it (pid, start time and
boot), and the core's process module says whether that process
still runs, so a new process wearing an old pid is not taken
for the peer. It is the answer the fleet sweep and review
leases give too. Within one boot the presence's start in the
kernel's ticks decides, where the machine keeps them: core's
start time is wall-clock milliseconds, which suspends move, and
after a 100-cycle suspend soak it had moved four seconds, past
its two-second tolerance, so every peer read as ended. There is
no heartbeat: Skynet's showed a timer
becomes pressure to post, and one died unnoticed for an hour
and forty-six minutes. A pi holds one session at a time, so of
the presences one process holds, only its latest is there. A
presence naming no process, when the machine would not say
which holds it, cannot be judged and counts as there, since
telling a sender a peer is gone when it is not costs the
message, and the reverse a line. Ended peers are left out of
`mesh_groups` and of who a message goes to, and named when
addressed; their presence is kept for a day (see Retention), so
a session restored by then is back in its groups.

A session on a linked machine that has gone leaves no presence,
ended or not: the node removes its stub and keeps its last body
for seven days in its claims folder, one `<machine>.gone` file a
linked machine, in the shape mycelium's PROTOCOL.md pins. An
answer to an asker no presence holds is refused to its sender
when such a file names that address and the node let it go after
the asker spoke, and still goes to whoever else it names. The
claims folder is the node's state's `claims`, or the folder
`MYCELIUM_CLAIMS` names where it is an absolute path: a room's
node runs as an account of its own, whose home its lanes can't
read.

A session whose log rolls over into a fresh one (see the
rollover workflow) carries on as the same peer under a new
session id. The old log names its session as it goes, and the
fresh one takes that session's presence and leases as its own:
its addresses, including the old session id's eight
characters, the groups it joined, the stops it set, and the
holds and waits it stood on. The old presence is then
forgotten, so nobody else signs with those addresses and a
hold nobody has let go of does not read as its holder ending.
Should the old log start again in the same process, it joins
nothing: no presence, no catch-up and no turns, since on
2026-11-03 one took 13 messages the fresh session never got.

Two sessions can have one quest loaded at once, which happens
often, as when a second session is opened on it.
Both signing with its address, each took the other's messages
for its own and heard none, and one read marker served both.
So the address is one live peer's. A peer starting while
another live peer signs with it yields: it signs with its
session id's eight characters, and keeps its own read marker.
Two that both sign with it settle by who has held it longer,
and two that took it at once by session id, the lower
keeping it, so neither flips back and forth. A holder keeps
its time through a park, and through a kill only if it said
something in its last ten minutes. A hosted conversation
closed and reopened, or rolled over, within ten minutes keeps
it too: a hosted
conversation's presence goes as it ends, so its host's
process keeps the time for its next start. One that starts
again in another process starts afresh: handed to a plain pi,
or reopened by a host that runs each conversation in a child
of its own, since the child ends as it closes. The holder is
told on the mesh and the one yielding is told in its session,
each asked to agree which part of the quest it takes, since two
sessions on one quest are how work gets done twice. Both still
hear the quest's group; its address reaches only the holder.
Who is still there is counted at start and once a minute, so a
peer takes the address back within a minute of its holder
ending, and a holder that ended never keeps it from anyone.

A holder on a machine this one can't see is known only by a
node's word. A room links to some machines, so a lane may sign
with its quest's address while another machine's session holds
it, and a node between them then takes its words no further and
says so to the lane's session address. On that word the lane
signs with its session address until it starts or reloads
again, so what it says is taken, and goes on answering to its
quest's address, so what is put there still arrives. It says
so once in its log (`mesh-held-elsewhere`). It does not give
the address up on such a word: on 5 December a room started
with an old store told eight live seats their names were
another's, each gave its name up whole, and lines put to those
names reached nobody. Two lanes on machines that can't see each
other may so both take what is put to their quest's address,
which is said twice rather than to nobody. On one machine it
still holds the address as before: its presence lists its own
address first and the quest's next, which every rule for the
one holder of an address reads as holding it, so a second
session of the quest there leaves it the address, and it still
says what it orchestrates. A line signed with the address
after that is the other holder's, and is heard. The same goes
for an older quest's address a session with no quest loaded
signs with. The lane's own node
refusing its presence is another matter: that node sees the
other holder, so the lane answers to the address no longer and
offers it again, after a minute and then on a doubling wait up
to fifteen.

A peer has a message once its read marker passes it, which is
when it is handed to the peer's model, at whatever attention.
The marker never passes one still waiting to act, so a reload
in that minute hands it over at the next start instead of
losing it; what the session's own entries show it handed over
beside it is not handed over again.
A pi that keeps no session, such as a reload's load check,
stays off the mesh.

## What a Peer Waits On

A peer that has asked its person something, is held at an
approval, or ended an unattended run blocked can do nothing
until he answers, and its presence would say only that it is
idle. So while it waits, its presence carries `wants`:

```json
{
  "id": "question@2026-10-22T08:00:00.000Z",
  "kind": "question",
  "since": "2026-10-22T08:00:00.000Z",
  "said": "Which launcher?"
}
```

`kind` is `question`, `approval` or `blocked`; `since` is when
it began waiting; `said` is what it asked or said, on one line
of at most 120 characters. `id` is its kind and `since`, which
stay put while `said` changes with a count of calls held, so a
launcher keys its notice by `id` and posts it once. `asked`, where
there is more to say than the line holds, is the whole of what it
asked, its paragraphs and indentation kept: the reply a run ended
asking or blocked on, the ask tool's questions, or the calls held
while the person was away. It is at most 4000 characters; a longer
one keeps its start and its end, where the questions are, and says
how many characters its middle cut. A credential it quotes is put
out of sight before it is said, since every peer reads a presence.
A reader shows it in full and falls back to `said`; an older
harness leaves it out, and a reader ignores one past 4000. Each kind stands until it is
settled, and while more than one stands, presence holds the
one that has stood longest. The field is absent when nothing
waits. The desktop reads it to mark a session that wants Joel, and
posts the one notice for it;
a peer can read it, and `mesh_groups` lists it, so none is
waited on as though it were free.

Beside it, `wanting` lists every want standing, oldest first,
each with `forPerson`. An orchestrated session's question is
its orchestrator's to answer, so it is listed with `forPerson`
false and never makes `wants` or the `waiting` state; every
other want is the person's.

The session says each want as it starts and ends, over the bus
(`session:wants:v1`, see `lib/internal/session/wants.ts`): a
panel left unanswered for five seconds, calls held while away,
an away run ended blocked, or a run ending on a question. A
want is never read back from a presence file, only heard from
the process that raised it, so a session restarted waits on
nothing. The mesh listens from the moment it loads and holds
what it heard until its peer is made, since a reload with a
panel still open says its wants again as the session starts.

A session about to rest an unattended run blocked asks what will
wake it (`session:wakers-ask:v1`, see
`lib/internal/session/wakers.ts`), and the mesh names what of its
own is out (`wakers.ts`): a hold it waits on, a question it asked
in the last two hours that a peer it named has yet to answer, and
a Needs You item it filed that is not yet settled. Away mode sends
a blocked run with none of these, and no job of its own, back once.

A spawn that has its machine's node start a session tells the node
which cell asked, by the address the spawning session signs with.
Only the mesh knows that address, so the spawn asks for it
(`session:signing-ask:v1`, see `lib/internal/session/signing.ts`)
and the mesh says its peer's, read afresh, before the ask returns:
its quest's while it holds it, and its own where another live
session of the quest does.

What a session lands is its status, so presence keeps it
rather than leaving it to be sent. Each change merged through
`review_offer merge` and each plan item ticked with `quest tick`
is said over the bus (`session:landed:v1`, see
`lib/internal/session/landings.ts`), and presence carries the
newest five from the last day as `landings`:

```json
[{ "at": "2026-11-01T15:00:00.000Z", "ref": "agentic-harness.pi#920", "what": "Carry Background Jobs Across a Rollover" }]
```

`ref` names a change as `repo#number` or a plan item as
`DOCUMENT#item`; `what` is one line; an optional `person` says
what it means to the session's person, which a merge carries
when `review_offer merge` is given `person`; and an optional
`url` is where a person opens it, which a merge fills with the
change's web page, since `ref` drops its owner. A ref landing again takes
the earlier one's place, and an unticked plan item is taken back
(`session:unlanded:v1`). Landings are read back from the
session's own presence at start, and from the one it rolled over
from, so they outlast a reload and a rollover. An fyi to the
session heading an orchestration that names one of its sender's
landings, by `#number`, `PR number` or the document's id, reaches
it as a glance unless it answers that session: the orchestrator
can read it in presence instead.

A change merged is also told, once, by the mesh itself, to its
repository's network: `agentic-harness.pi#920` goes to
`#repo/agentic-harness-pi` as one fyi naming the change, what it
is, the `person` line and the `url`, signed by the session that
merged it (`landing-notes.ts`). The sessions working in that
repository are the ones who rebase over it, so they hear it,
rather than an orchestrator above them all; the person reads it
in the launcher's Landed. A ref already in presence tells nobody
again, a landing said before the peer starts is kept but not
told, and a plan item ticked tells nobody.

## Shared Hosts

In a shared host, each conversation publishes its own presence with
hosted.host and hosted.conversation beside the process owner, and
hosted.openedAt, when the host opened or reloaded it, in epoch ms,
which says of a conversation what the owner's start says of a pi of
its own. The census
judges each conversation independently through the session seam rather
than keeping only the newest presence from a process. A true close
forgets that presence; a reload keeps it. Trailing step publication stops
when its runtime shuts down, so it cannot bring a closed peer back.

Hosted messages carry hosted: true. Sender checks use addresses alone
when either side is hosted, so a sibling sharing the pid can hear a
question but cannot replace its words or end its hold as the sender.
Plain pi keeps its pid fallback. A hosted peer keeps its child session
hint and heavy-call carry in its own environment and slot; command paths
come from the calling conversation rather than the host directory.

mesh_end closes just the addressed conversation when it belongs to the
installed host. A hosted owner in another process, once its host's list
still holds the conversation, is closed through that host's control
socket, `pi-host/<realm>-<kind>.sock` in the runtime folder
(AGENTS_RUNTIME_DIR, else XDG_RUNTIME_DIR, else a Mac's cache
folder), named by the host
key `<realm>-<kind>`. The request carries the host's whole process
identity as expectedHost, so a successor on the same socket refuses it,
and says who asked (`by`, as `mesh_end from <address>`), which the
host's journal writes as it lets the conversation go; a move's release
says the move the same way.
A conversation ending itself goes the same way, its `by` saying `of
itself`, but only after its turn's `agent_end`, run detached. The host's
close runs in the conversation's own control turn and waits for it, so
a close sent from inside the tool call could wait on itself. A plain pi
is refused its own end, which would be its own SIGTERM.
An unreachable socket, a refusal or a lost reply leaves the conversation
alone and is never retried; the shared pid is never signalled. Plain pi
still receives SIGTERM after its process identity is checked. The steer
inbox taker remains a process id: each peer has its own address directory,
so it identifies a process taking one inbox, not a conversation.

A session moves between plain pi and a host by the steer act `move`
(see Steer), keeping its session id, its log and so its addresses.
`scripts/host-cutover.ts` tells every live pi to move into the realm's
host and adopts each file as its pi ends; `scripts/host-release.ts`
tells hosted conversations to move back, and the launcher opens each
in plain pi as it leaves, unless a window viewing it carried it on;
restore.json offers any it didn't take until plain pi opens it. A
reload leaves the note its own move left as it ends. Which host a session goes to rests on its
presence's `driven`: true once a person's words reach it, typed, said
through the launcher or sent by a client, and read at start from the log
pi holds, so the cutover need read no log. It stays true for that session
in any process, and a new session starts without it.

A conversation whose host left its folder untrusted, with nobody there
to ask, stays untrusted in the plain pi that takes it up, rather than
waiting at pi's trust prompt. Its move leaves word in `carried-trust/`
of the package's state, and a pi started on that session in that
folder answers pi's `project_trust` no for itself alone, saving nothing,
until `/trust` saves a decision for the folder
([`carried-trust.ts`](../../lib/internal/session/carried-trust.ts)).

`/host`, typed in a plain pi's own window, makes the same move from
inside it ([`host-command.ts`](host-command.ts)): into the background
host, or with `/host attended` the attended one, in place, so the window
stays where it is and the host's viewer takes over the same terminal. It
waits as any move does, saying at once what it waits for first, such as
a run under way. Since no cutover runs to adopt the log once its pi
ends, it first starts `scripts/host-take-up.ts` on its own, which waits
for that session's note alone, has the host adopt the log once the pi
has gone, and ends if the move is called off, the pi goes without a
note, or an hour passes, after which a move that goes at last is taken
back by the join and the window runs plain pi again; what it says goes to `take-up/<session>.log` beside the
presences. It refuses, saying why and changing nothing, a conversation
hosted already, a move already waiting, a session with no log yet, a
window its mycelium holder doesn't run itself (the move would close it),
a realm whose node starts another agent than pi, as Joel's personal one
starts pi-claude, and a host that isn't listening. Once it may go, it
tells its holder the join before noting the move, so a holder whose
files can't be written calls the move off, its window staying open and
saying why.

## Not Yet

- On a cloud room a session still writes the node's store beside
  its messages: its read markers, its leases, the runs, landings
  and led areas it keeps, and its presence before the node writes
  that again. A subagent's hand and the pineapple's holds send
  through the folder too, with no word to the node, and a machine
  hold is mirrored into each other realm's folder the same way.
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
