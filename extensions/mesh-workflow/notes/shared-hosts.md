# Shared Hosts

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
([A Steer's Acts](steer-acts.md)), keeping its session id, its log and so its addresses.
`scripts/host-cutover.ts` tells every live pi to move into the realm's
host and adopts each file as its pi ends; `scripts/host-release.ts`
tells hosted conversations to move back, and the launcher opens each
in plain pi as it leaves, unless a window viewing it carried it on;
restore.json offers any it didn't take until plain pi opens it. A
reload leaves the note its own move left as it ends. Which host a session goes to rests on its
presence's `driven`: true once a person's words reach it, typed, said
through the launcher or sent by a client, and read at start from the log
pi holds, so the cutover need read no log. It stays true for that session
in any process, and a new session starts without it, but for
the one a log rolls over into: the same conversation goes on
there, so the roll's record says it across, beside `started`.

A conversation whose host left its folder untrusted, with nobody there
to ask, stays untrusted in the plain pi that takes it up, rather than
waiting at pi's trust prompt. Its move leaves word in `carried-trust/`
of the package's state, and a pi started on that session in that
folder answers pi's `project_trust` no for itself alone, saving nothing,
until `/trust` saves a decision for the folder
([`carried-trust.ts`](../../../lib/internal/session/carried-trust.ts)).

`/host`, typed in a plain pi's own window, makes the same move from
inside it ([`host-command.ts`](../host-command.ts)): into the background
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
