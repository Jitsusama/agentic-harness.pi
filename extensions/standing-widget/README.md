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
  than wrapped. A time from another day says its weekday. The
  strip's times are read as a clock in the person's zone reads them
  where the session's start names one in `PI_PERSON_ZONE`, as a start
  on a cloud room does, whose own clock runs in UTC; with none named,
  or a name that is no zone, the machine's clock is read. What a
  session is told of its lines' times stays on the machine's clock,
  as every other time in its context is.
- The Landed row also counts by itself (`count.ts`): "3 of 5 on
  main, last 14:02", of the changes the session's quest proposed,
  before what the session last said landed. The row was only a
  session's words, so it stood still between its turns and said
  nothing of a change a queue or another session merged. The mesh
  keeps how each change a quest proposed stands on its host
  (`lib/mesh/looks/own-landed.ts`), and the strip reads that record
  each half minute on a clock of its own, so the row moves in a
  window whose session is doing nothing. A change closed unmerged is
  in neither figure, and one merged beneath another change counts
  as proposed until the change it went into, among the quest's own,
  reaches trunk. What the count doesn't know it says: "last seen
  14:02" where a host gave no time for the newest, "1 merged beneath
  another" of one whose way to trunk isn't known, "2 not yet read"
  of changes no host was asked of yet, "1 unanswered" of one its
  host gave no answer for, and "read 13:40" once the open ones were
  last read more than twenty minutes ago. A record that can't be
  read leaves the count as it stood, rather than showing none. A
  session on no quest, or whose quest proposed nothing, shows the
  row as before, and the `standing` tool's answer says the count is
  there, so a session knows what its person sees.
- Each change is kept as a `standing` entry on the session, so a park,
  a rejoin or a reload, each of which starts the session again, shows
  the latest again. A session that never set it shows nothing.
- Each change, and each start, also says the strip whole over pi's
  bus (`lib/internal/session/strip.ts`), and the mesh keeps it in the
  session's presence. So whoever reads presences can read every
  window's three lines and their age without opening one, though
  nothing reads them yet: Joel had asked "where are we at" of three
  windows 28 to 34 times each in the fortnight to 5 December.
- It sits in the dock (`lib/ui/dock.ts`), which shares the rows above
  the input with a fleet's or a round's progress, and takes no keys.
- A line the person says after a stretch nobody attended has a note
  placed right behind it in what each request sends: answer what they
  said first, then say where things stand in three or four plain
  lines, with the strip's lines and their times handed in. Behind the
  line, never steered in beside it, so the two are read together
  however pi reads its steers (`lib/internal/session/said-behind.ts`);
  the line it stands behind is kept as a `standing-owed` entry, so a
  reload sends the same request again. A line typed into a run has
  job-workflow's answer-first note too, which stands nearest the line
  whichever is placed first; this one then asks for the standing after
  that one-line answer.
- A stretch is an hour since their last line here, or since the
  first message of a session they never spoke in, or ten minutes when
  a run went on with nobody attending. A run nobody's line started did
  when they were away as it began, went away during it or were away
  as it ended. A run their line started or was read into is theirs,
  away or not, since a line from the launcher ends no absence; it
  counts only when they left after that line. A run still under way
  when they speak into it is judged as far as it has got.
- On a cloud room only the hour counts. Its sessions are away always,
  so with unattended runs counted every line ten minutes after their
  last was told wherever a job's report had run between.
- Their line is a user message pi reads whose words are their own:
  typed at the window, sent by a client, or said from the launcher,
  which count from when they were written, though never from
  before the line read ahead of them, and only when the run they were
  sent to reads them. Words under the harness's header, as a reopen's
  or a spawn's brief, or in a peer's frame are not; neither is the
  sentence written for a bare Resume from the launcher, which is
  their act and no word of theirs, nor a line pi never reads. On a
  cloud room the words pi's command line gave it are not either: a
  seat's starter types that line there, never the person. pi reads
  each once, so the same words read again are a line typed, and a
  session started again in that pi, as a reload starts one, does not
  take them from its log for a line of theirs. A pi started anew
  does, as does a room's session under a host, whose first words
  come on no command line. When
  they last spoke is read from the session's log as it starts, a
  rollover carries it into a fresh log that may keep no line of
  theirs, and a move in its tree leaves it alone.
- A session that merged a change and let that turn and one more end
  with the Landed line neither naming the change nor said since is
  told once which change and when, read by its next request, or by
  its next run where the run ended there. A ticked plan item, which
  lands too, is never told.
- A Now line the session's own work has passed says so on the strip,
  before its words: "31 turns ago: ...". Work has passed it once
  thirty turns have ended since it was said and those turns worked
  twenty minutes between them: both, since a burst of quick turns on
  one task leaves the line true, and so does time the session sat. A
  turn's work runs from the later of the turn before it and the start
  of its run, five minutes at most, so a wait between runs adds none.
  The session is told once, in the run under way, or beside its next
  run where the thirtieth turn ended one: if the line still holds, say
  it again so its time moves, and if not, say what it does now. Saying
  the Now line clears the count. Said again in the same words after a
  telling, the next telling takes twice the work, up to eight times,
  so a session long on one task is asked less and less. A session with
  no Now line, or one that cleared it, is counted nothing: it claims
  nothing for work to pass, and the note behind a person's line
  already asks such a session for its standing. The count lives with
  the running session and starts again when it does or when it moves
  in its tree, since a log that rolled over keeps too few answers to
  count from. The note goes to a session with no terminal too, as the
  Landed note does: its standing is kept for whoever opens it next.
- A run's end is held to the strip (`ended.ts`). On 5 December three
  windows were each asked "where are we at?" with a strip 3 to 81
  minutes old, one with none, and each wrote a fresh one within 40 s
  of the ask: the strip was written once he had to ask. So a run that
  worked five turns over five minutes, or merged a change, and never
  said its Now line is sent back once to set it: by a job whose result
  starts the next turn, as away mode sends a run back, or beside the
  next run where no job host is loaded. It is judged once it settles,
  as away mode judges one, so a run that ends and goes on (a retry, a
  queued follow-up) is one run, and only where somebody reads the
  session. The run that reads the note is never sent back itself, so
  a strip left as it was costs one turn a run; and a Now line said
  again as it was after a send-back makes the next take twice the
  work, up to eight times, as the note of work past it does. A run the
  person stopped, or one that failed, is not sent back. A send-back
  still waiting to go out is taken back once the Now line is said and
  as the session shuts down, and no second waits beside it. The note
  asks for the strip and leaves the rest of the run be, since a run
  something else started may read it: away mode's own send-back, or a
  line the person queued. Not yet held off: a move waiting for the
  session, which a run holds up as away mode's send-backs no longer
  do.
- Each line the person says is written, as it is read, to one record
  (`lib/internal/session/own-lines.ts`): a file a day and machine in
  the realm's state folder `own-lines`, named
  `<date>-from-<machine>.jsonl`, each line a JSON object with `at`,
  `session`, `address`, `quest` (the one loaded then, or `null`),
  `machine`, `how` and `words`. A line was kept only in the log of
  the session it was said to, so an account of what the person asked
  for, and where, was rebuilt from thousands of logs by hand and came
  late. It is written here because this is where a line is told from
  the harness's own words, a peer's frame and a bare Resume, none of
  which is kept.
  - The date is the person's where the session's start names their
    zone, as a cloud room's does, and the machine's otherwise. The
    machine's name is read once a session.
  - `how` says how the line came, since not every word read as the
    person's is theirs. `typed`: at the window, or a client's plain
    line. `outside`: from the launcher, kept in the frame the harness
    puts round it. `look`: an answer picked from the look list, kept
    in the harness's sentence, whose title and ask are the session's
    own words. `skill`: a skill asked for by name, kept as
    `/skill:NAME` and what followed it, not as the skill's text.
    `start`: handed to pi on its command line, as a room's brief and
    a script's prompt are, which nobody at the machine typed.
  - Not kept: an answer picked in an ask, which goes back as the
    tool's answer; a talk held while the session is paused; an image
    said with a line; the typed form of a prompt template, which is
    kept as pi expanded it. A line pi reads twice is written twice.
  - It is an account to read, never a yes or a grant, and no proof of
    who wrote a line: any process of the account that can write the
    folder can add one, as it can to a session's log.
  - The folder is kept from other accounts (0700, its files 0600,
    narrowed where they stood wider), and a line is written through
    no link, to no file with a second name and to nothing that is no
    plain file, never waiting on a pipe. It is not hidden from a
    command run inside the fence on Linux, which can read it as it
    can a session's log, since the sessions that account for the
    person's asks run fenced and must read it. It is a second copy of
    any secret typed; nothing prunes it yet, and removing a session's
    log leaves its lines here.
  - A line that can't be written is dropped without failing the
    prompt, and the window is told once a session, with the reason.
    Nothing sends the record anywhere, so a machine's lines stay on
    it.
- A session asks how many lines the person said between two times,
  to which sessions and when, with the tool `person_said`, loaded on
  demand (`person-said.ts`). It answers from this machine's record
  with a count and never a line's words
  (`lib/internal/session/own-lines-count.ts`): a session that keeps
  a note for the person, or judges whether work was seen, needs to
  know whether they typed and where, and until 11 December only a
  session that could open the record, which holds every word, could
  say.
  - It counts a line only where its session, quest and machine read
    as ids, and names a file it passed over by its day alone, since
    the folder is the account's and anything laid there by another
    hand would otherwise go out through a count.
  - A line handed to pi as it started is counted apart, since nobody
    at the machine typed it.
  - It reads this machine's record alone and says so. A line said at
    another machine is in that machine's record, which nothing sends
    here yet.
- A fleet's subagent is never given the tool, since nobody watches its
  screen and its standing is its parent's to say; it is told none of
  the notes, is never sent back and has no line kept.

## Not Yet

Whether a run went unattended is known only for runs since the session
last started, so after a reload only the hour counts. Words from the
launcher count from when they were written only until a reload, after
which the log's time for them, when they were read, is what is known.
A merge the session was never told of is forgotten at a reload too,
though `lib/mesh/landing-history.ts` keeps it. Neither note is said to
a person who asks nothing: a window they only look at still has only
the strip. On a cloud room nothing says whether the person saw a run,
so a line within the hour has no note however long the session worked
alone. A log rolled before this was built carried nothing, and a host
that opens a compacted log holds it under a record of its own, which
carries nothing of this either: in both the person is taken to have
spoken when that record was made, which reads short, so a line within
the hour of a roll or a host's open has no note. The ask a session is
sent as its quest ends is told apart here by how it opens; job-workflow
still takes it for a line of theirs.
No case drives either note through pi itself on the paths answer-first
never used (a prompt, a follow-up, launcher words), and a revert once
sessions hold `standing-owed` entries costs each of them one rewrite
of its provider cache from its first noted line: to switch the note
off, stop recording and leave the placing.

Whether what a session does has changed is not read: the count says
only that work went by, so a session thirty turns into the one task
is told too, and says its line again. On 4 December the window Joel
asked "where are we at?" for the twenty-eighth time had set its strip
seventeen minutes before (85PKB2's read of its log), so a strip that
is current still doesn't always answer him; what he was looking for
there is not known. A turn that failed or was stopped counts as one of
work, and a note queued at the thirtieth turn can be read just after
the session said a new line, which is why it ends "nothing to do if
you have said it since". No real session has drawn the mark yet.

A run that ends on questions to the person when evidence at hand
decides them (Joel, 4 December, 14:07: "i need for you to figure this
shit out") can be seen as it ends, since a run's messages come with
`agent_end`, and could be sent back once as an unattended run is. It is
not built here: how often a reply ending on two questions is one only
he can answer is to be counted from the session logs first.

The count is on the session's own strip only: the presence the
launcher draws carries the session's words without it. It counts
changes proposed through the review tools on this machine, so one
put up by hand, or by a session on another machine, is not in it.

Whether a background host's screen draws it as a terminal does is to
be tested; the dock mounts only where pi draws to a terminal.
