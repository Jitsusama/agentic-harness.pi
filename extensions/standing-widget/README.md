# Standing Widget

Pins three lines above a session's input: what last landed, what it
does now and what it waits on, each with the time it was said.

## Why It Exists

On 1 December at 22:56 Joel asked a session "where are we at?" for the
twentieth time in a fortnight, at its window. Sessions had been asked
to keep their standing as the last thing on screen, and it failed
three times for one cause: the next mesh note or short turn printed
below it and scrolled it away. A row above the input is where nothing
scrolls it.

By 4 December he had asked it twenty-six times. The strip answers a
person looking at the window, and two things it didn't answer. A
person back after hours reads the reply to what they typed, which
took their line as the whole of the matter. And a strip is only as
true as its last call: a session that merged a change and went on
left Landed naming the change before.

## What It Does

- The `standing` tool takes `landed`, `now` and `waitingOn`, each a few
  plain words. A line given is stamped with the time; a line given as
  empty is cleared; a line left out stays as it was, time and all.
- The strip shows only the lines said, one row each, led by a mark and
  name in its kind's colour, the time muted, cut to the width rather
  than wrapped. A time from another day says its weekday.
- Each change is kept as a `standing` entry on the session, so a park,
  a rejoin or a reload, each of which starts the session again, shows
  the latest again. A session that never set it shows nothing.
- It sits in the dock (`lib/ui/dock.ts`), which shares the rows above
  the input with a fleet's or a round's progress, and takes no keys.
- A line the person says after a stretch nobody attended is told, in a
  note beside its turn, to open the reply with where things stand in
  three or four plain lines, with the strip's lines and their times
  handed in. A stretch is an hour since their last line here (or since
  the first run of a session they never spoke in), or ten minutes when
  a run began or ended while they were away. Their line is one typed at
  the window or their own words from the launcher; a mesh message, or
  an extension's, is not. Each line's time is kept as a
  `standing-person-line` entry, so a park or a reload still knows it.
- A turn that follows a change the session merged, with the Landed line
  still older than the merge, is told once which change landed and
  when. The session gets one turn of its own to set the line first, and
  a ticked plan item, which lands too, is never told.
- A fleet's subagent is never given the tool, since nobody watches its
  screen and its standing is its parent's to say; it is told neither
  note.

## Not Yet

Whether an absence ran is known only for runs since the session last
started, so a reload between a run while away and the person's line
falls back on the hour. A merge the session never told of is forgotten
at a reload too, though `lib/mesh/landing-history.ts` keeps it. Neither
note is said to a person who asks nothing: a window they only look at
still has only the strip.

A run that ends on questions to the person when evidence at hand
decides them (Joel, 4 December, 14:07: "i need for you to figure this
shit out") can be seen as it ends, since a run's messages come with
`agent_end`, and could be sent back once as an unattended run is. It is
not built here: how often a reply ending on two questions is one only
he can answer is to be counted from the session logs first.

Whether a background host's screen draws it as a terminal does is to
be tested; the dock mounts only where pi draws to a terminal.
