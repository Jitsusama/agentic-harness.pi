# Context, Not a Prompt

A message never keeps a finished run going, and starts a turn
only for what an idle peer has to do something about (see
Act and Turn in [Attention, Never None](attention.md)), since otherwise its sender waits until
the person next speaks. While the agent works, pi holds what arrives and
appends it once the current step's tool results are in, so the
model reads it at its next call and carries on. While the
session is idle, it is appended with no turn, and the model
reads it when the person next speaks. What a peer catches up
on at start never starts a turn.

Every delivery ends by saying what to do with it: act now on a
question or a hold put to this peer, tell the person at once
anything they must act on (in the reply when talking with them,
and otherwise in its next reply, on a last line starting
`Needs you:`, or with `mesh_wait` while its run goes on or
they are away, whoever is above it; on a room, where nothing
lists it then, with a look of its own, `show_person` and its
choices; saying who it came from, what happened, why it
matters and the one thing to do),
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
