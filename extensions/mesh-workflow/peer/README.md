# Peer

One session as a peer on the mesh, split by what each part answers
for. The extension's `index.ts` makes the peer's state once as it
loads, then hands it to each part in turn; a part reads and changes
that state and calls only the parts made before it, so none imports
another in a circle.

- `mesh.ts`: the paths and settings a peer runs with, its shared
  state (`MeshState`), and the shapes its parts pass along.
- `state.ts`: the state as the extension loads, before any session
  starts: transport, presences, leases, and the helpers that pause,
  move and talk for it.
- `waits.ts`: the clocks over the holds a peer waits on and what it
  raised for the person.
- `handing.ts`: handing messages to the model, in full or as a
  glance, with a turn or without.
- `own-window.ts`: whether the session is its person's own window
  right now, where an agent's ask starts no turn.
- `steerer.ts`: the person's words and acts from outside the window,
  through the steer inboxes.
- `hearing.ts`: who is still there, taking each message once, judging
  the attention it gets, and chasing what went unanswered.
- `heavy.ts`: leasing the files, checkouts and heavy work a session's
  tool calls change and run.
- `start.ts`: a session starting as a peer: what every start
  resets, then each piece of a start in its order.
- `start-presence.ts`: the presence a session starts with.
- `start-kept.ts`: what a start picks up again of what the
  session noted and kept before it.
- `start-hearing.ts`: a start hearing afresh, its watch on the
  transport and the hub its tells go to.
- `start-looks.ts`: the clock a start sets over the person's
  looks.
- `start-catch-up.ts`: a start's catch-up, behind the steer
  inbox's first look.
- `runs.ts`: the session through its runs, and letting go as it
  shuts down.
- `bus.ts`: what other extensions say over pi's bus that the peer
  keeps, and what will wake it.
- `sensing.ts`: the session's sense watcher, announced on pi's bus
  for the watches other extensions run, and ended with its load.
- `commands.ts`: how the peer draws on screen, and its `/host` and
  `/mesh` commands.
- `local.ts`: what the mesh tools see of the peer.
- `looks.ts`: asking hosts about the person's looks, and resolving
  those whose change or quest ended.
- `looks-again.ts`: the looks a rollover's handing on left
  behind, tried again at each tick of the looks clock, and what
  the session is told of them.
- `carry-tells.ts`: how what a carry says reaches the session, as
  a note in its own conversation before that is carried.
- `own-landed.ts`: asking hosts how the changes a quest's own
  sessions proposed stand, a session a quest at a time and at once
  when one of them lands, for the count on the quest's strip. One
  ask a quest runs at a time in a session, with one more owed for a
  landing heard meanwhile, and a host that gives no answer has why
  kept beside the change.
