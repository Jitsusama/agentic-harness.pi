# Retention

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
