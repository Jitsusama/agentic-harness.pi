# Carried Away Workflow

Keeps a session's log from opening on the machine it was carried from,
so the log never runs beside its copy on the machine the session went
to.

## Why

A carry writes its done file and closes the session, but the log stays
where it was. `pi --session ID`, `pi -r`, a launcher's row and a
holder's wake all start a session by its id, and nothing asked whether
that session still lived here. Once sessions are carried while they
rest, such a start would run the old log beside the copy that runs
elsewhere: each takes lines the other never sees, and the next carry
writes one over the other, which is how lines and a session are lost.

## What It Does

At each session start it reads what the session's carries left on this
machine (`lib/internal/carry/went.ts`). A session no carry from here
names costs a few file times and nothing more. One that left and
hasn't come back is looked for in the machine's node, and then:

- **It runs on another machine**, or a machine said its arrival there
  is under way, no longer ago than an arrival may take, since the join
  waits for one. A pi its holder runs itself names the carried join
  for that machine (`scripts/carried-join.ts`) as what its holder
  starts next, goes quiet and ends as a park, so the window shows the
  session where it lives. Any other pi says where it runs
  and the command that joins it, takes no prompt, and ends with exit
  code 78, the code a start on a conversation a host holds ends with.
  It says so too where a prompt was given at start-up, which the join
  couldn't take on, or where its holder's files can't be written,
  adding why.
- **No machine says it holds it.** The pi opens nothing and ends the
  same way. Its line says what that keeps, that `mycelium sessions`
  says where each session runs, and the way through:
  `PI_CARRIED_OPEN_HERE=ID pi --session ID` opens the log here all the
  same, for a session that runs nowhere. The variable names one
  session, so a value left in a shell opens no other.
- **Its arrival never started it.** Where the machine it was carried
  to said home that the arrival didn't come whole, no pi started
  there, so the log here is the only one: it opens, with a line saying
  where it was carried and what that machine said.

A host's conversation has no terminal of its own, so its host closes
it instead, the reason in the host's journal. One that runs elsewhere
first leaves a carried note, so each window viewing it joins it there.

## Where It Doesn't Apply

- A session that came back: an arrival here was recorded since it
  left, or another machine's done file for it was written here since.
- A session whose log here holds a message later than its carry. It
  has run here since, as sessions carried before this extension did,
  so it lives here whatever a done file says.
- A reload, which is of a session this pi already opened, and a
  session with no log.

## What It Can't Tell

- A done file names no machine. Until the machine a session went to
  says a word home, and for a carry to a machine the node can't see
  that says none, the session is known only as away, so its start is
  turned away with the way through.
- A prompt typed into a session in the moments its carry closes it is
  a message later than the carry, so its next start opens here.
- The node's row for a session may be one a machine it passed through
  left behind. A row that says how to join the session is taken first,
  then a machine that said its arrival came whole, then one that said
  an arrival is under way, and only then a row with no such words.
- A start that is turned away still loads every other extension, so
  it is on the mesh for the moment before it ends.
