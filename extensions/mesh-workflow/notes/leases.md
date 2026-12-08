# Leases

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
  is changing goes ahead at once, its result says who, since
  when and their work, and the holder is sent an fyi. It was
  stopped once and went through when it reached again, which
  held the person's work for a second word and gave nothing
  the result can't say: in the day to 11-08, 549 edits were
  stopped, mostly on core.nix files every worktree touches,
  and 492 went through on the next try. When every peer
  changing it works in another worktree, whose copy of the
  file is its own, the result says a merge of the two may
  clash, and that holder is not told. A lease naming no
  checkout, from an older harness, is read as one in this
  checkout. The holder hears of it once an hour from
  this peer, whichever of its processes or hands reaches, and
  however often it retakes its own claim (`told/`). The holder
  itself is told nothing of its own claim. It
  lapses when the run ends, or ten minutes after the last edit.
  A `bash` call running git that rewrites a checkout's files
  (`checkout` or `switch` to another commit, `reset --hard`,
  `stash`, `rebase`, `merge`, `pull`, `restore`, `clean -f`,
  `cherry-pick`, `revert`, `am`) claims the whole checkout, by
  its path, so two worktrees are two checkouts. While another
  peer still there is changing files in that checkout, it
  runs at once, its result says who and what, and each such
  peer is sent an fyi. An edit in a checkout another peer
  rewrote in its run is said on its result the same way, since
  the files may not be what the editor read. A holder
  naming no address can be sent nothing, and the result says
  it could not be told. A note whose call another handler
  refused has no result to ride, so it rides the next one
  that comes: an overlap is said once, and dropped there
  the same call sent again met nothing.
  One stop is kept. A command that throws away uncommitted
  work (`restore` of the worktree, `checkout` of paths or
  forced, a forced `switch`, `reset --hard` or `--merge`,
  `clean -f`) in a checkout another peer changes files in
  is stopped once, and the same call again goes ahead. A
  note on its result would come after that peer's unsaved
  work was gone; what the stop gives is that another
  session's unsaved work is not thrown away unheard.
  Where the history guard's step stands before the command,
  a copy of that work is kept first, so the stop has nothing
  left to give: the command runs, and both are told a copy
  is kept and where, and that an untracked file a reset or
  checkout writes over is not kept. The step is known before
  a command that goes on only with where its output is sent
  or a comment. It is read off the command as it
  reaches this handler, and load order between extensions
  is nobody's choice: where this one reads the call before
  the guard has put the step, the stop holds once as before.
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
  ([`lib/internal/priority/only-waits.ts`](../../../lib/internal/priority/only-waits.ts)).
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
of the machine (see [Who Is Still There](who-is-still-there.md)). Holds and waits
outlive a reload; what a run claimed does not.

## The Leases Folder

Under `$XDG_STATE_HOME/pi/agentic-harness.pi/mesh-workflow/`,
beside the folders [the map](../README.md) lists under Where the
Mesh Lives, and not the source folder of the same name:

`leases/`: one file per peer, by session id, holding its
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
said no more until it changes. What it says is fitted to the
node's bounds (256 leases, 4,096 bytes each, 65,536 in all)
first, since the node refuses a list past any of them: a
lapsed lease is left unsaid; one over 4,096 bytes is said with
its reason cut to 120 characters, or left out where it is too
long even so; half a character in a lease's words is said as
U+FFFD, since the node's reader refuses the line otherwise;
and where the list is too long, what outlives a run (holds,
waits, heavy work) is said first and then the newest of a
run's. A lease left out so is still held by the session, and
no peer sees it through the node. Where the folder is its own
account's, the session still writes its own file there, its
list as it holds it. Where another account keeps the folder, as the node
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
go of a hand's lapsed file. Where the bounds are reached, what
outlives a run is kept before a run's leases, the session's own
before its hands' among each, and those that end last; a
hand's are kept ahead of the session's own run's only to a
quarter of each bound, since any lane of a room can lay a file
there. Whoever reads a session's file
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
