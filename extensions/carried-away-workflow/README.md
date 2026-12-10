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

- **It is on another machine.** A row of the node says it runs there,
  or that machine said its arrival came whole, or said one is under
  way, no longer ago than an arrival may take (twenty minutes, and
  a minute more for each MiB its carry's done file sizes, since a
  long log is that long crossing), since the join waits for one. A pi its holder runs itself names the carried join for that
  machine (`scripts/carried-join.ts`) as what its holder starts next,
  goes quiet and ends as a park, so the window shows the session where
  it lives. Any other pi says what is known of it there, no more than
  that, and the command that joins it, and ends with exit code 78, the
  code a start on a conversation a host holds ends with. It says so
  too where a prompt was given at start-up, which the join couldn't
  take on, or where its holder's files can't be written, adding why.
- **A machine was only last said to hold it.** The node lists it
  there, but as ended, out of reach, or with no words to join it by.
  The pi opens nothing and ends the same way, saying where it was
  last, the way through and the command that joins it there.
- **Its arrival said it didn't come whole.** No pi started there
  then, but the same carry's arrival is tried again, and one that
  then came whole would run beside a log opened here meanwhile. The
  pi opens nothing, saying what that machine said and the way
  through.
- **No machine says it holds it.** The pi opens nothing and ends the
  same way. Its line says what that keeps, that `mycelium sessions`
  says where each session runs, and the way through. For as long
  after its carry as an arrival may take, counted the same way, it
  says the arrival may still be under way. So a carry that died
  saying nothing is said to be under way that much longer, where it
  sent a long log.

The way through is `PI_CARRIED_OPEN_HERE=ID pi --session ID`, for a
session that runs nowhere. It opens the log here, with a line saying
that the variable opened it and what was known of where the session
is: the person typed it, so it isn't refused, and what it may cost is
said where it is read. The variable names one session, so a value
left in a shell opens no other. Where the carry it opens past is one
whose word that it failed was wrong, that start renames the carry's
file to `<session>.carry-opened.json`, which nothing reads, so the
starts after open without the variable: nothing the session takes
here outweighs such a carry, and he would be asked at each. Every
line that turns a start away for such a carry says a machine said the
session's arrival began there, that whatever the session took here on
the word is in its log here alone, and that the variable lets every
later start open here; the line that names a machine to join names
the variable too. A window its holder runs isn't handed to the join
for such a carry: the join would draw over that line, so the start
ends with it, the join's words last. The line of the start the
variable opens says the carry is set aside for good, where it is:
its node is asked in between, so the line says it of what stands
once the moves are made, and not where one is left to move or the
session reads as away still. It is settled as
that start opens, before anything is typed, so a start made only to
read the log settles it too. Where the file can't be moved, the start
says so and why, naming it. A start the variable opens also sets
aside the done file of any other carry of the session that failed, as
a start that was let in does.

A start that is turned away takes no prompt, a command typed with `!`
is refused before it runs, and any run another extension starts on it
is stopped as it begins. The process keeps
which sessions it turned away
(`lib/internal/session/turned-away.ts`), so a reload changes none of
this, and the mesh makes no peer of one: it would catch up on what the
session's copy is owed and answer it on the old log.

A host's conversation has no terminal of its own, so its host closes
it instead, the reason in the host's journal. One that is on another
machine first leaves a carried note, so each window viewing it joins
it there; none is left where its carry's word was wrong, since a
window joined there would show the copy and never that the log here
alone holds what the session took on that word, so its windows end
and the close says why. Where the close fails, the conversation stays open and
turned away, and says why at each prompt somebody gave it. What an
extension sent comes to nothing without a word, since nobody typed it
and a job's result is sent again every half minute.

A session carrying itself is turned away the same way by its own
carry (mesh-workflow's `carrying.ts`), and stays open, so it too says
why at each prompt somebody gave it, on standard error where it has
no screen:

- **While the carry is under way**, from the time its run is ended.
  The mark lasts as long as the carry's hold on the session, a quarter
  hour at most, so a carry that hangs never leaves a session that
  hasn't left taking nothing for good. A carry that fails puts back
  what the session was marked with before it, which is nothing for one
  that never left. A host's conversation closed part-way and opened
  again is marked anew as it starts, since its host freed the mark
  with the close, and is a peer as it was.
- **Once it has carried**, for as long as it stays open: its done file
  is written whatever becomes of its close. The mark lifts where its
  node then says that carry failed before anything started elsewhere
  (below): the session never left. The mark itself asks at each look,
  so a prompt and a talk from outside the window find it lifted
  together; a reload, a rollover's switch of logs and a park look at
  it themselves before they wait on the carry's hold, so a session
  nobody prompts keeps none of them shut. The carry says once, on
  its screen or on
  standard error, that the session takes prompts here again; or,
  where a carry asked since holds it by then, that it takes nothing
  until that one ends. Whoever latched the session as carried is
  told before that line is said, since a window whose close still
  hangs writes to nothing until then. The mark asks only where
  nothing had turned the session away before that carry began, and
  only of the carry the window made, by the stamp its done file held
  as the mark was made.

A talk sent to it from outside its window says it failed and why,
rather than standing at delivered, and an answer given from away is
said as lost rather than taken. What that keeps: no message is written
here later than the carry, which would be in no copy that left and
would have its next start read the session as living here.

## A Tree Its Arrival Left Unrecorded

A start that is let in also reads what the session's arrivals here
recorded (`lib/internal/carry/arrival-unrecorded.ts`). A carry takes
only the trees the work tool's records name its session on, and the
pi-carry that arrives writes that record or says why it didn't. A
machine can arrive a session with an older pi-carry than the harness
its pi runs, which writes no record and says nothing: the tree then
stands unrecorded, and a carry onward leaves it behind with what was
committed in it since.

So the session is told of each such tree in a message that starts no
turn and is steered into none: how many, the first five by place, and
to push what is committed in them before it is carried on. It is said
as the word of the arrival's record, which a command could have
written, with the session told to check each tree is its own. Each
arrival is looked at once. The session's log keeps which were, told
of or not, as state (`carry-unrecorded-looked`), which a host's view
of a log keeps through a compaction where a message goes.

What it gives: a session that would lose commits at its next carry
hears so while it can still push. What it costs: one look for a record
in each quest's scratch at a start; and, once for each arrival that
placed a tree which stands, one reading of the work tool's records
for the session's trees. That reading runs off the thread and removes
no record, and a start waits on it for two seconds at most. One still
running then runs on, asked as a carry asks the records, so a carry
of the session asked meanwhile shares it rather than being refused
for a reading the start cut short; the session is told when it lands,
at the end of the step under way. A reading two starts share tells
once. Records that can't be read, and a reading that lands once the
session is turned away here (its carry under way, or gone) or the pi
runs another session, tell it nothing and keep nothing, so the next
start looks again; a look that fails says why on the pi's output.
Nothing is said where the pi-carry is this harness's own.

The reading is given a minute, as any ask of those records is. One
that runs past it leaves the session's next ask refused until it
ends, five minutes at most, and that ask may be a carry's.

It says, and writes no record. The records are what a fence grants a
session its trees by, and an arrival's record lies in the quest's
scratch, where a fenced command can write one. So what a start does
for it is bounded: the places it names are made one, and only the
first twenty are looked at on disk. It can't keep such a command from
naming a folder of its choosing there, which the session is then told
to push from, or from removing the record, so nothing is told. Every
quest's scratch is read for the session's record, so a command of
another quest that knows the session's name can write one for it.

## Where It Doesn't Apply

- A session that came back: an arrival here was recorded since it
  left that doesn't say it failed to come whole, or another machine's
  done file for it lies here and its log here was placed since. An
  arrival places the log as a new file, so it is the one placed where
  it was made since that done file; a log only written to since, as
  by the entry pi adds when it starts with another thinking level, is
  still the old one.
- A session whose carry failed before it left. A carry closes the
  session before its node pushes and shares what it wrote, and where
  that push or share fails, or the start after them never leaves
  this machine, nothing starts anywhere, though the done file
  stands. The node then writes a word beside the done file
  (`lib/internal/carry/carry-failed.ts`) that quotes the stamp that
  done file holds, and a carry with such a word is none, unless a
  machine said home since that the session's arrival is under way or
  came whole: the
  session starts here as one never carried, and that start sets the
  done file aside as `<session>.carry-dropped.json`, so a later carry
  of its quest doesn't push it again. Each start names it once more
  for itself, under a name no other holds, and then as the file set
  aside; the word is read again, and only then its first name taken
  away, so the done file stands for as long as its word isn't sure;
  the word is read once more after, and one that went in between
  gives the done file its name again, from that start's own name of
  it (`lib/internal/carry/second-name.ts`). A name is taken away by
  moving it and judging what was moved, so a file that took the name
  in between keeps it, though it stands under no name for the
  instant between; and each start sees, as it ends, that the done
  file has its first name or its second, since another start that
  read the word otherwise may have taken away the one it left. Only
  a plain file is named again: a link or a folder under the done
  file's name stands as it is. What was named is judged, not what
  was read:
  where it isn't the done file the word quotes, as when the
  session's next carry wrote its own in between, it stands as it
  is. A carry staged for that handover whose process is gone is
  finished first, while the done file it is judged by still stands.
  Where it can't be moved, the
  start says so and why on its screen, or on standard error where
  it has none, naming the file; one another start of the session set
  aside a moment before is no failure. Set aside, it is
  still what the word answers, so a window that looks after that
  start still ends, and still what a machine's later word home is
  weighed against, so a word that was wrong stops letting starts in
  once that machine says a pi started there, whatever carry of the
  same quest came after it. The window its carry left stops
  waiting at the look that
  finds the word (`scripts/carried-join.ts`), says so and ends,
  starting nothing: its node starts the session here once no hold
  names it, under the fence it kept for it, which a pi the window
  started wouldn't run under. A session its close left open here
  takes prompts again once the word stands: its carry sets the done
  file aside as a start would, lets its hold on the session's doors
  go, so the node's next carry of it isn't refused as a second one,
  and tells both of what may have carried it, a person's Carry and
  an order, that the session is no longer closing, whichever did
  last, so its runs are no longer stopped and a later order is taken. A
  carry steered in, its node's next order or a person's Carry, looks
  at the mark before it is weighed, and a run looks at it as it
  starts, so none waits on a prompt to find the word. A word that
  lies there and isn't believed lets nothing in, and the start's
  refusal and the window's line as it gives up say why it didn't
  count: it names another session, answers another done file, names
  a step a start may follow, is a link or no plain file, doesn't
  read as a word, is longer than any word a node writes, whatever
  its start holds, couldn't be read (with the kernel's code for why,
  which says nothing of what it holds, so the start after may be
  let in), or lies beside a done file that holds no stamp for a
  word to answer. The reason is one of those eight, in this
  reader's own words and never a letter of the word's, since a
  command under a fence can write that name. Beside such a word, or
  one a machine's word home proved wrong, the refusal also says
  where a file named `pi-carry.failed.txt` lies in that handover
  folder, the name the node keeps all its last failed `pi-carry`
  said by: the path and nothing the file holds, and as what lies on
  the disk, not as the node's, since a command under a fence can
  write that name too. The word beside it is why the file may bear
  on this start and no proof of whose it is: a fenced command can
  write the word as well. It is said beside no other carry, since
  the file is whichever carry of the quest failed last, and for the
  same reason not beside a word that answers another done file,
  which is an earlier carry's; a link or a
  folder under that name is passed over, a file with a second name
  on the disk too, and the name wherever its folder is a link. A
  note the carry left a host's windows is taken back by whichever
  pi is let in on that word, a plain one too; opened by the
  person's variable, only a host takes it back, since the session
  may still run where the note says and a plain pi is none of what
  the host's windows view.
- A session whose log here holds a message later than its carry. It
  has run here since, as sessions carried before this extension did,
  so it lives here whatever a done file says. A run that was stopped
  as it began doesn't count. Nor does anything it took on a word that
  was wrong: a carry its node said failed, which a machine then said
  started a pi there, turns its starts away whatever its log holds,
  until the person's variable opens it once.
- A reload, which is of a session this pi already opened or already
  turned away, and a session with no log.

## What It Can't Tell

- A carry that failed at any other step than its push, its share
  or a start its node proved never left this machine has no word:
  something may have started there, so its start here
  is turned away as before, with the way through. Nor has a done
  file an older harness wrote, which holds no stamp for a word to
  quote. The steps believed are the word's `step` as `push`, `share`
  and `start-unsent`, and a session says them in its presence as
  `carryFailedSteps`, its last presence too: a node writes a step
  only where the session's harness names it, since a harness that
  doesn't know the step doubts the word and the session stays shut.
  Three cases the field can't cover, each ending with the session
  shut and none let in: a host started before the field was known
  rewrites a presence without it as it rests or wakes a session,
  until that host is restarted; a conversation a host closed leaves
  no presence once it has closed, so a node that reads the field
  only as it writes the word finds none, and has to read it while
  the session still runs; and after a roll
  back to a harness that doesn't know a step, a session parked
  since before it goes on naming the step until it is woken.
- A look at the mark that throws is said on the screen where a
  context still reads, and else on standard error, which a host
  keeps in its journal and a plain pi's screen draws over.
- The window is told of the session's newest carry alone. Where that
  one failed and an earlier carry of it, under another quest, still
  reads as not come back from, the window says its node starts the
  session here and the start is then turned away for the earlier
  carry, saying so.
- A session let in while it stays open keeps what was asked of it
  before the word came. A close already asked may still land and end
  it, and its node may start it again after; one that fails or hangs
  from then on says nothing more, and a window handed to the join is
  taken back. What the done file set
  aside named, its bundles and patches, stays in the handover: the
  session's next carry writes over those of the trees it still holds,
  and nothing here takes the rest out, which no done file names.
- A word that was wrong, for a carry that did start something
  elsewhere, lets the session in here until that machine says a word
  home. A session let in while it stays open is not turned away again
  by that word: only its next start is, and what it took here
  meanwhile is in no copy there. A start so turned away names the
  machine where the node's row does, or where that machine's word
  home still reads as arrived or arriving; past that it says only
  that a machine said the arrival began.
- Only a room says a word home. A carry to a machine a person sits
  at says none, so a word that was wrong of such a carry is unsaid
  by nothing here: the session is let in for good while its copy
  runs there. A room whose clock runs more than a minute behind this
  one's has its word read as an earlier carry's, with the same end.
  One whose clock runs ahead is believed however far: its word keeps
  the session shut, with the way through, and so does a word a
  fenced command stamps a year ahead, for every later carry of that
  quest that fails, until the word is removed.
- A carry is weighed from the earlier of its done file's stamp and
  that file's own time, so a done file put back by copy still has
  the words home said since its carry. A done file whose stamp was
  written early has older words home counted against it, which
  keeps the session shut.
- One word lets in both a session still open here and its node's
  start of the same session. Only the node keeps the two apart, by
  starting the session once no hold names it; whether a host's
  conversation whose close failed counts as such a hold is the
  node's to say, and nothing here refuses a start because the
  session is open in another process on this machine.
- A session reloaded while its mark stood, whose word comes after,
  takes prompts again but is no peer until it is reloaded once more:
  what is steered to it meanwhile waits in its inbox.
- A word home in the quest's outboxes since the carry that an arrival
  is under way or came whole, whichever machine wrote it, keeps a
  failed carry's session shut, with the way through. One that an
  arrival didn't come whole unsays nothing, since that arrival
  started no pi: the session is let in here though its done file
  reached that machine, and an arrival tried again there says it is
  under way, which turns the next start here away.
- One file is kept set aside for each quest. A machine's word home
  that comes only after a later carry of the same quest failed, and
  was set aside over the first, is weighed against nothing.
- The window says its node starts the session within a minute. That
  minute is a copy of the node's own wait, not read from it, and is
  counted from the time the word holds: past it, where the word
  holds no time, or where that time is more than two seconds ahead
  of this machine's clock, the window says instead that
  `pi --session ID`
  opens the session here where it runs nowhere, and says that a pi
  typed so runs under the fence of the shell it is typed in, not the
  one its node kept for the session. Its node starts
  nothing where a hold still named the session when the minute was
  over, and tries no failed carry again, so a window that found the
  word in time may still promise a start that doesn't come. While a
  start may still come the window ends at once, since its own hold
  would keep that start back, and the line is gone with a window
  that closes as the join ends. Once none is coming, a window under
  no holder stays until a key; left so, it names the session for as
  long as it stays, as any join does. A window under its own holder
  ends at once then too, and where its holder closes it as it ends,
  the line that says what opens the session goes with it:
  `mycelium sessions` then shows the session nowhere.
- A session that never left is told nothing to do. Where an order
  ended its run to carry it and the carry then failed, it rests
  until it is prompted or steered, whether its close landed and its
  node started it again or the close failed and it stayed open.
- A move, and a host's own restarts, ask a carry's hold as it
  stands: for a session that never left and that nothing has looked
  at, they wait out the hold's quarter hour. A look at the mark
  that throws before anything was moved answers that the session
  left, and the next look is made anew. A hosted session's
  follower looks at the mark twice as it hands a reload to its
  host; only the first of those looks is tested, the second being
  reached with a hold only where a carry began while git was asked.
- A session still open once it carried, carried again while it
  stayed open or by another pi once it ran here again, keeps its
  mark whatever its node says of the second carry. That carry's
  done file took the place of the first's, so a word that the second
  failed says nothing of the first, which went: the mark lifts only
  on a word of a carry whose done file holds the stamp the window's
  own did. A window whose done file couldn't be read as it was
  marked knows no stamp and keeps its mark. A start of it is judged
  by the files alone, and is let in on the second carry's word for
  as long as that stands.
- A done file set aside is believed as a done file is. A command
  under a fence that writes one, with a word home in an outbox of
  the quest, has every start of the session here turned away
  whatever its log holds, until the person's variable opens it.
- Setting a done file aside gives it a second name before its first
  is taken away, which a disk that takes no hard links refuses: the
  start is let in all the same, saying the file stands and why, and
  asking that it be renamed by hand to the name it was meant for and
  not removed: under that name alone a later word of the carry is
  weighed against it. Nothing checks that it was. That is asked
  only where the naming itself was refused and the file still reads
  as the carry's; for the name the variable's start gives, which
  nothing reads, it asks for the rename alone. Where the file
  wasn't moved for what its handover or the name it would take is
  (a link, another file, a folder that isn't empty), it asks only
  that he look at what stands there. A
  word that was wrong is then counted against that carry only while
  the word lies beside its done file: once its node takes the word
  back, what the session took here on it reads as its having run
  here since, and its next start opens here beside its copy.
- What a rename by hand is asked of was looked at as the line was
  composed and not since. A command under the quest's fence that
  puts a link under the name to take, or in the handover's place,
  before the person types the rename has the file land where the
  link leads. The line doesn't say to look first.
- A session still open whose failed carry's done file couldn't be
  set aside, with its next carry under way by then, is told to
  leave the file while that carry goes, and what to do should that
  carry be refused before it writes its own. Nothing says so again
  when it is refused: the line said then is the last of that file
  until the session's next start.
- A done file left under its second name alone, its word taken back
  in the same instant and its own name not given back, is said to
  lie there with the session possibly running elsewhere, and the
  session is let in all the same: nothing reads the file as a carry
  under that name, so nothing turns it away. That takes a link put
  over a start's own name mid-move, which a command that can do it
  could spare itself by writing a word.
- The name a start makes for itself is a hard link of what stands
  under the done file's name. What stands there is looked at first,
  and only a plain file is named; what was named is then held to be
  that same file. On a Mac a hard link follows a link, so a fenced
  command that swaps the done file for a link to a file its fence
  hides, between that look and the naming, has that file named in
  its quest's handover until the look after finds it another's and
  the name goes: an instant, not none, and a command that moves the
  name away in that instant keeps it. The start's own name lies in
  the handover too and is looked at again before each name made
  from it, so a link put over it has the same instant at each and
  no longer: the start then ends its move, saying where the file
  lies, which is under the name it was set aside as where its first
  name had gone by then. No look follows those later namings, so
  what a link followed in that instant led to keeps the name it was
  given until a person renames it. Nothing here ran on a Mac.
- The handover is asked whether it is a link once for each file set
  aside, not before each name made in it, and that holds on every
  system. A command under the quest's fence that puts a link to
  another quest's handover in that folder's place after the look has
  the names made there instead: a done file of the same session that
  lies there can be moved under the name of one set aside, or be left
  under a start's own name with nothing giving its first name back,
  and the start then says only that its own file couldn't be looked
  at.
- Those names of a start's own, three at most, are made in the
  handover and gone within the call, at any start that is let in and
  any look at an open session's mark, not only inside a carry. A
  push or a share that lists the folder in that moment finds a name
  that is gone when it opens it; what the node's push and the share
  make of that isn't read here.
- A look reads no done file where no word lies beside one, but any
  plain file under the word's name opens that: a command under a
  quest's fence that writes one beside a large done file has each
  look read it whole, as each start already did, on pi's one
  thread. That costs time and shows it nothing.
- A start that moves a newer carry's done file out of the name, to
  judge it, gives the name back. Where a file newer still took the
  name in that instant, that one keeps it and the one moved is
  gone, as a done file is once a newer carry's takes its place.
- A start killed between two of those steps leaves the names it made
  for itself, which nothing reads and the handover's next push
  carries: `<session>.carry-dropped.json.<id>`, or
  `<session>.carry-opened.json.<id>` from a start the variable
  opened, and beside either the same name ending `.next` or
  `.taken`. Killed in the instant after it moved a name that turned
  out to be another file's, it leaves that file under the name
  ending `.taken` alone, which may be a newer carry's done file.
- A machine's word home is its newest alone. Where an arrival there
  came whole and a later one of the same carry didn't, the later
  word is the one read, and a word that the carry failed is believed
  again; so is one a command under that machine's fence writes over
  its own.
- A carried hold made before a reload onto this change can't be told
  its session never left: it lapses by its own time, and until then
  refuses the node's next carry of the session as a second one.
- A session runs the extension its pi loaded as it started. A host
  that has been up since before this change still turns its node's
  start away, though a window that found the word has said the node
  starts it: hosts take this change before a node writes the word.
  An older harness reads no file set aside, so going back to one
  opens a session whose word was wrong beside its copy.
- A word is taken back by nothing here. Its node removes it before it
  pushes that handover again, and where it finds the session may run
  elsewhere after all; were a done file pushed again with its word
  still beside it, a start here would be let in until the other
  machine's first word of the arrival came home. A start let in on
  the word, and a session still open, look once more before they set
  the done file aside, and read the word again once it has its
  second name: where the word went in between, the done file stands
  under its own name, the start is turned away and the open session
  keeps its mark. A word taken back as the done file's own name
  goes is found by the look after, which gives the file that name
  again. One taken back after that look is past it, and its node
  takes every word back then: the file set aside says nothing
  without its word, so the session stays let in, and only its node's
  own hold on a second start keeps it from running twice.
- A done file names no machine. Until the machine a session went to
  says a word home, and for a carry to a machine the node can't see
  that says none, the session is known only as away, so its start is
  turned away with the way through.
- A resting session that `pi-carry` carries, which no pi runs, can be
  started by id while its bundle is written. What it then takes is a
  message later than the carry, so its next start opens here.
- A session being carried is a peer until its close lands. What a peer
  sends it in those moments is handed to it as a note of the harness's,
  which is no message: it is written here, in no copy that left, and
  starts no run that lasts.
- A carry that hangs past its hold and then ends after all may have
  written its bundle before what the session took once the hold
  lapsed, which is then in no copy that left. Its done file is written
  later still, so the session's next start is turned away.
- A command an extension registered, typed with `/`, isn't a prompt
  and is run. A reload is held off by the carry itself.
- The node's row for a session may be one a machine it passed through
  left behind. A row that says it runs is taken first, then a machine
  that said its arrival came whole, then one that said an arrival is
  under way; any other row only lists it.
- The way through sticks only where a person starts pi with it. A
  holder's wake, a launcher's row and a host can't be given it.
- A quest's scratch takes files from commands run under a fence. A
  done file is believed only where it reads as a handover of the
  session and isn't stamped ahead of this clock, but a command that
  writes one that does, or removes one, decides what a start here
  finds. The word that a carry failed lies in the same folder, so
  such a command can also have a session that did leave start here
  beside its copy, as it could by removing the done file; and, as
  removing it couldn't, have a session its close left open here take
  prompts again, let go its hold on its doors and set its done file
  aside, under whichever quest the command writes. The word
  starts nothing by itself: no window acts on it but to end, and one
  written with a newer done file under another quest ends the window
  that waits on a carry of the session, which then says its node
  starts it here though nothing does.
- Where the machine says no time a file was made, or says the time
  of its last change in its place, the log's last entry stands in:
  one stamped since the other machine's done file was added here. A
  placed log then reads as the old one once a pi here has added an
  entry to it that is no message, and the pi an arrival itself starts
  can be the one that adds it; so does one whose last entry the other
  machine stamped by a clock ahead of this one's. Such a start is
  turned away each time, since a start turned away takes no message:
  only the way through opens it. It matters only where the arrival's
  record couldn't be written.
- A session that comes back to another folder than it ran in, as one
  whose folder lies in no tree it brought, leaves its older log in the
  folder it ran in, where pi would open it before the one that came.
  A whole arrival renames it so pi lists it nowhere, and
  `pi --session <id>` typed there then finds the one placed in another
  project and asks whether to fork it: the session itself is started
  in the folder the arrival named. A start that names the older log by
  its path finds no file and opens an empty session. An older log
  that holds a message the log that came lacks, as one the person
  opened here meanwhile, is left and said, for the session to tell
  him: it holds what the copy that came never had. Each older log is
  held against the one that came, past their headers, and only a
  message past what the two share counts: entries of other kinds,
  as a pi that closes writes once its copy is cut, are no turn and
  are renamed with the log. Where the two couldn't be held against
  each other the log is left, and the word says that and not that
  it holds more; a line past 64 MiB is one never read, so its log
  counts as one that couldn't be. No time is asked, of a log or of
  a message: when the session left is a done file's word, which a
  fenced command in the quest's scratch can write and date. A log left once is left by each arrival after,
  until it is renamed by hand or a copy comes that holds its
  messages.
- A session that comes back to the folder it ran in is placed under
  the name its log there has, which writes over that log. Where the
  one there holds a message the log that came lacks, or the two
  can't be held against each other, that one is first given a
  second name, of the kind an older log is renamed to, and the last
  line names it under `before`; it is said on stderr and in the
  session's steer too, with that what it took here is in no other
  copy. It keeps its own name until the log that came takes it in
  one step, so a start in that folder meanwhile opens a log and an
  arrival killed between the two loses none; only on a disk that
  names no file twice is it renamed, and the folder then holds no
  log under that name until the copy is written. What it holds of
  other kinds past what the two share is written over with it.
  Where it can be given no other name, or names another session
  than the one that came, or the one that came names another than
  the arrival was asked for, nothing is placed and the arrival
  fails, saying why: a done file and the log beside it are a fenced
  command's to write, and on their word no other session's log is
  replaced. Where the log that came then couldn't be placed, the
  one kept is left as it was found; where that fails too, as where
  another file has its name by then, the arrival's failure and its
  last line say where it lies. An arrival that isn't whole tells of
  `before` all the same, on stderr and by the steer, since no later
  arrival finds that log again; the steer is withheld where a copy
  of the session here may answer on another log than the one that
  came, as one a pi here runs always is, and the log is then named
  under `untold` in the arrival's record, which each later arrival
  carries on and tells of once it can steer. It is written there
  the moment the log is kept, before the session's older logs are
  read, and again before any steer is, so an arrival killed after
  it kept one has it told twice rather than never; one killed
  between keeping it and writing that record leaves it named
  nowhere. Once a steer names it, the
  record keeps it under `told`, which is where a steer of more than
  five says the rest are named. That record lies in
  the quest's scratch, so it is read only as a plain file, never
  through a link or a pipe, and only a name of that kind, of a
  plain file in pi's store whose header names no other session, is
  taken from it, at most twenty; one that can't be looked at is
  left out by itself. A record whose lines would take it past a
  megabyte, the most that is read back, is written without the
  earliest of what its arrival said, with how many were left out
  under `saidLeftOut`, so that what it names untold is still
  read. A record removed
  or rewritten by the quest's own commands loses the word, and the
  log stays where it lies; so does the later of two arrivals of one
  session that write the record at once. Nothing asks first whether
  a pi here still writes the log at the placed path: pi writes its
  log by name, so what such a pi writes next lands in the log that
  came, after lines that lack the entries its own name as their
  parents, and the log kept holds what it wrote until then; the
  steer is withheld from it. The log that came is copied whole into
  pi's store first, where no fenced command writes, and that copy
  is the one held against the log that stands and then given its
  name. A copy that names another session than the file did when
  it was looked at is given no name: the arrival fails, saying the
  file changed as it was read. A message the standing log takes
  between that comparison
  and the rename is still written over. pi rewrites a log whole
  when it opens one of an older format, so a log one machine's pi
  rewrote reads as holding a message the other lacks, and is kept
  where it needn't be. Two arrivals that keep a log in the same
  millisecond each give it a name of its own; only on a disk that
  names no file twice may they give it one name, the second writing
  over the first. A done file that names another session
  than the one arriving still has that session's log placed where
  no log stands under its name; its older logs are left where
  they are, and nothing is said of them.
- An arrival that isn't whole leaves the older logs where they were
  and names none but the one under `before`. So does a whole one that can't tell that no pi here
  writes that log and no holder starts it by its path: the session is
  parked or on a host's roster, or a roster here or the park markers
  can't be read, or the realms this machine keeps records for can't
  all be named, or a record of it here, in whichever realm keeps one,
  is unreadable, or names a process that runs, or one that can't be
  asked after. A record closed by another than its own pi is read as
  an open one, its process asked after: a reader closes the record of
  a pi it found gone, and has done so to ones that ran. Every realm's
  record is asked, and a pi found running outranks whatever couldn't
  be told before it. A pi that recorded its own end is
  believed unless that process still runs, as one told to end does
  for a moment; where its pid was counted in another pid namespace
  than the one asked from, that process can't be seen, so its word is
  believed in those moments too. Where this machine's own look at
  that process failed, its word isn't enough and the log is left;
  where its record names another machine, whose process can never be
  asked after here, its word is all there is. A pi that parks writes
  its marker, records that it parked and stops, so its park is looked
  at again after any record that doesn't say a pi here runs the
  session. A process of another boot is gone,
  where its record names this machine by the name it has now; one
  that names another is said as one that can't be asked after, with
  both names. One of this boot is
  believed gone only where its record says its pid was counted in the
  pid namespace asked from, and that one can be read: a room's pi is
  counted in one of its own, and a record written before that was kept
  says none until its pi records itself again under this harness, so
  on Linux a session whose pi was killed under an older harness keeps
  its older log until a reboot, or until it is renamed by hand. That
  namespace stays in the session's record and out of the quest's
  README, which other machines read. Nothing looks at a log left
  again: until it is renamed by hand to end otherwise than `.jsonl`,
  it opens in place of the one that came, and a carry of the session
  at rest may take it for the session's log. Not seen: a pi that keeps
  no record of its session, as one run to print, and one started on
  the session in the moments its arrival runs, before it has opened
  its record. Nor these: on a Mac a process's start is read as local
  time with no zone, so a pi that runs reads as gone once the
  machine's time zone changed since it started, and its log is
  renamed under it; where two pis hold one session, the one that
  quits closes the record they share, which reads as ended until the
  other's next heartbeat, a minute at most, and for as long as the
  other runs where it was closed by a switch to another session
  (`/new`, `/resume`, a fork), which no heartbeat puts right and
  whose process is never asked after; a pid alive there under
  another start than the record names reads as gone, though only a
  misread start may tell them apart; a parked copy whose marker
  names a log that is gone or was passed by is woken on that path; a
  note that a session is
  moving to a host names its log by path and isn't asked after, so
  between the note and the host taking it up its log may be renamed;
  and the realms are listed once for their records and once for
  whether that listing can be trusted, so a fault of the moment at
  the first alone leaves another realm's record unasked.
- A log of the session under another name than pi gives one
  (`<time>_<id>.jsonl`), in another folder than the one that came is
  placed in, or one reached through a link, is passed by and not said,
  though pi started in its folder opens it. A folder of pi's store
  that is there and can't be listed may hold such a log, as may one
  that lists its names and lets none be looked at, and a file named
  for the session that can't be read may be one. Each is named, and
  why, under `unseen`, apart from the logs left: none is counted as
  a log, and the steer says of those what puts a place right. They
  are the store's and not the session's, so every arrival there says
  them, each one, with no bound on how many. The tests that make a
  place unseen skip as root, where no file's mode holds a look back,
  and three of the look at a pi's process need a pid namespace that
  can be read.
- Only a whole arrival's last line names the logs it renamed, under
  `aside`, and those it left, each with why, under `notAside`; the
  ones left are said on stderr too, and to the session that arrived,
  in one steer from the machine's pi-carry, since nothing else reads
  an arrival's words once its hold ends. The steer names five, each
  cut in its middle past 1000 characters and held to one line, though
  not marked as another's words, and says where the rest are:
  the arrival's record, where one was written. It says what puts a
  log right and leaves that to the session: nothing checks that what
  the session then renames is unused. No steer is given where a copy
  of the session here answers its address, or may: a pi here runs it,
  in whichever realm, or the process its record names runs though
  its pi wrote that it ended, as one of two pis on it does once the
  other quit, it is parked or on a roster, its park couldn't
  be looked at, or the look itself failed. That copy would take the
  steer in place of the one that came, and a kept one's holder would
  start it on the log left; standard error says so, naming the
  record. The steer of who carried it is held back too where such a
  copy may answer and a log was left, a place couldn't be looked at
  or the arrival looked at none of its logs, as one that placed no
  log does; with every older log put aside, the copy woken is on the
  log that came, and is steered. Held back, who carried it and why
  are said on standard error and kept in the arrival's record, under
  `carried`, whose `steer` says what became of that word: `given`,
  `withheld`, `failed` where it couldn't be given, or `none` by an
  arrival that didn't come whole, which asks after no copy and
  steers nothing. A pi that is only ending, its process
  not yet gone, reads as such a copy for those moments. A roster that
  couldn't be read leaves the log and holds no steer back: it is
  every session's on the machine, so read as a copy that may answer
  it kept each arrival here from telling its session, and a host
  that does keep the session then takes the steer. Nor is one held
  back where the record names a process that can't be seen from the
  pid namespace asked from, though a pi may run there: a record left
  behind is likelier than a copy that runs. An arrival told to stop
  once its logs were put aside ends not whole with them named in
  a line it said before that, and steers nothing: it starts no pi
  here, and a later arrival asks again. A stop is a signal, heard
  only where the arrival lets its process turn to what came in,
  which it does once the log is placed and what uses its older
  logs was asked, where a stop puts none aside, and again once
  they are put aside; one told while they are being read is heard
  only after. The line is kept under
  `arrivals/` in the quest's scratch until the session's next arrival
  writes over it, after which a log's `.aside-<time>` name is all
  that says it was renamed. A log kept before a copy was written
  over it is named `.kept-<time>`, a name no log put aside takes,
  so a record rewritten to name those put aside has none of them
  told as holding what the placed log lacks. That scratch is one a fenced command can
  write, so the record a steer names is the machine's word only as
  it was written, which the steer says; where the folder the records
  go in is a link, nothing is written through it, which the
  arrival says, and nothing is read through it, and where it
  became one while the record was written the
  record is named to nobody. Each log put aside is a whole copy that nothing removes or lists:
  `find ~/.pi/agent/sessions -name '*.jsonl.aside-*' -o -name
  '*.jsonl.kept-*'` names them and those kept first, and
  one is safe to remove once nothing in it is wanted that the
  session's log doesn't hold.
- A session that came back is recorded in the folder its log names
  once a pi here has started it, a whole path read from a log whose
  header names the session, whether a record here named it before or
  not, and only where that path is a folder on this machine: a log
  that names a folder removed since, or another machine's, leaves
  the record where it was, or in the folder its pi runs in where it
  had none, since Restore can start a session in neither. Until then
  its record names the
  folder it left, so Restore run before that start begins it there,
  where pi asks whether to fork the one that came. One resumed by its
  log's file and gone on with in another folder is recorded in its
  log's, with the folder its pi runs in kept beside it, so a sweep
  that holds the folders sessions work in by their records holds
  that one too.
- A log's last message is looked for in its last 64 MiB. Past that it
  reads as not run since to a start; an arrival asks no time of it,
  and holds it whole against the log that came.
- Under a holder, the window of a start that is turned away may close
  before its line is read. The line is in the system log.
