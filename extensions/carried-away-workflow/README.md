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
  way, no longer ago than an arrival may take, since the join waits
  for one. A pi its holder runs itself names the carried join for that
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
  after its carry as an arrival may take, it says the arrival may
  still be under way.

The way through is `PI_CARRIED_OPEN_HERE=ID pi --session ID`, for a
session that runs nowhere. It opens the log here, with a line saying
that the variable opened it and what was known of where the session
is: the person typed it, so it isn't refused, and what it may cost is
said where it is read. The variable names one session, so a value
left in a shell opens no other.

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
it there. Where the close fails, the conversation stays open and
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
  is written whatever becomes of its close.

A talk sent to it from outside its window says it failed and why,
rather than standing at delivered, and an answer given from away is
said as lost rather than taken. What that keeps: no message is written
here later than the carry, which would be in no copy that left and
would have its next start read the session as living here.

## Where It Doesn't Apply

- A session that came back: an arrival here was recorded since it
  left that doesn't say it failed to come whole, or another machine's
  done file for it lies here and its log here was written since.
- A session whose log here holds a message later than its carry. It
  has run here since, as sessions carried before this extension did,
  so it lives here whatever a done file says. A run that was stopped
  as it began doesn't count.
- A reload, which is of a session this pi already opened or already
  turned away, and a session with no log.

## What It Can't Tell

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
  finds.
- While a carry back to this machine is arriving, a start here reads
  the old log as placed and opens it: pi adds an entry of its own to a
  log as it opens one, before anything can ask, and a log written
  since the done file landed is taken for the one its arrival placed.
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
  before any steer is, so an arrival that ends between the two has
  it told twice rather than never; once a steer names it, the
  record keeps it under `told`, which is where a steer of more than
  five says the rest are named. That record lies in
  the quest's scratch, so it is read only as a plain file, never
  through a link or a pipe, and only a name of that kind, of a
  plain file in pi's store whose header names no other session, is
  taken from it, at most twenty; one that can't be looked at is
  left out by itself. A record removed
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
  name; a message the standing log takes between that comparison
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
  here, and a later arrival asks again. The line is kept under
  `arrivals/` in the quest's scratch until the session's next arrival
  writes over it, after which a log's `.aside-<time>` name is all
  that says it was renamed. That scratch is one a fenced command can
  write, so the record a steer names is the machine's word only as
  it was written, which the steer says; where the folder the records
  go in is a link, nothing is written through it and the arrival
  says so, and where it became one while the record was written the
  record is named to nobody. Each log put aside is a whole copy that nothing removes or lists:
  `find ~/.pi/agent/sessions -name '*.jsonl.aside-*'` names them, and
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
