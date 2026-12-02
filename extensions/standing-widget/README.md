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
- A fleet's subagent is never given the tool, since nobody watches its
  screen and its standing is its parent's to say.

## Not Yet

Whether a background host's screen draws it as a terminal does is to
be tested; the dock mounts only where pi draws to a terminal.
