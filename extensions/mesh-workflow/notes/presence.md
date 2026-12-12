# Presence

**Presence:** what a peer publishes about itself: its
addresses, its groups, what it works on and what it owns,
whether it is mid-run, what it waits on its person for, and
the process holding it. Its `state` says the same for the
desktop in one word: `listening` when idle, `busy` mid-run
(with `since`, when the run began, and `step`, the tool it
runs, said at most every 30 seconds so the watched folder
is not woken on every call), `waiting` when idle with a
want standing, or `paused` when its person paused it, or a
cell's steer did (then `pausedBy` names the cell the steer
claimed), over all the rest but `parked`: ended idle to hold no memory
(park-workflow). A paused session that parks says `parked` with
`paused: true` beside it, and `pausedBy` where a cell held it,
so the start that wakes it is still paused, and no message wakes
it: a steer that wakes any parked session does, a Resume or a talk
among them, and so does its window. What was sent meanwhile it reads
as it catches up, for as long as the mesh keeps a message and its
read marker, which is a week. Its `changed` is when it last went from
idle to a run or back, or when its peer was made, at a
process's start or a reload; nothing else stamps it, so a
node can tell a lane that moved between two looks from one
that only said a step. A host that rests a child parked
whose pi never ended its run stamps it for that end. Its
`strip` is the three lines above its session's input (what
landed, what it does now, what it waits on), each with when
it was said, as the standing widget says them over the bus
(`lib/mesh/presence-strip.ts`): a reader holds each to one
line of 200 characters, with the mark of a cut after a longer
one, and a time with its zone. A line's secrets are scrubbed
as it is said, and a strip said for another session is not
taken. Its `footer` is pi's one line along the bottom as its
parts (`lib/mesh/presence-footer.ts`), for a window that
frames the session to draw the one line itself: `drawn`,
whether its pi draws the line too, and `left` and `right`,
each a list of at most twelve parts in the line's order. A
part has its `text`, one line of at most 80 characters with
its secrets scrubbed and never empty, and its `rank`, a whole
number from 0 to 255: the part of the greatest rank gives way
first, and of two alike the later, a right side's after a
left's. A part that can't be said so is left out, never the
footer: half a character is taken out of a part, a part past
640 characters is left out, and of a side only its first 48
parts are read at all. A session that ended says none, and
neither does a parked one, whose pi has gone until it is
woken. It is said as a strip is, and kept for each session
that said one until its peer is made. Its `looks` are the
looks it or its quest has standing on the person's list
(`lib/mesh/presence-looks.ts`), longest
standing first, said on every machine so a list of looks is
drawn from presences alone. Each has the look's own `id`,
kept when it is pointed at again, `at` when it was laid, its
`state` (`waiting` or `opened`), whether it `asks` anything
back, its `kind`, `target` and `title`, and where it has
them its `thread`, `raised` count, `happened`, `matters`,
`act`, `choices` (each a `value`, a `label` and where it has
one a `description`), `words` when he may answer in his
own, and for a file kept whole in a quest's record its `copy`
(the quest's id, a `path` within that quest's folder and the
file's `sha256`; see [show-person.md](show-person.md)). A look
is no want: it rings nothing. One he cleared,
one resolved without him and one past its time are left
out; the newest 16 are said; an ended session says none, and
none is said of a quest kept home, judged by that quest's
README. A look is held to what a want's look is held to as
it is said and again as it is read: a target its kind opens
and nothing in its id or target a list wouldn't show; a
reader takes one look for one id from the first 64 entries.
They are said as a session starts, the moment `show_person`
lays one or takes one back, and within a minute of anything
else: what the person does to one, a parked question laid
or left, a change that merged. On a machine whose looks
cross as wants, a look is a want too, naming the same `kind`
and `target`, so a reader of both folds them by those, and
there the want rings. Known wrong: a parked session's looks
stay as it last said them until it wakes, since no clock of
its own runs. Its `code` is what its harness runs and whether
it follows its install, as the reload workflow's follower says
them over the bus (`lib/mesh/presence-code.ts`): `runs`, the
version, a commit or the name of the folder it was loaded
from; `follow`, one of `following`, `waiting` and `cannot`,
missing from a session that follows nothing and from a room's
seat, whose room follows for it; `why` it waits
or cannot; `since` when it has stood so; and `loaded`, when
the code it runs was loaded. A rollover or a resume leaves
`loaded` and a reload moves it; a change of `follow` moves
`since` and leaves `loaded`, so reloads are timed by
`loaded`: on 7 December one session's `since` sat 68.8
seconds after its load, and a count of reloads close together
read a pair that never was. A presence has no `loaded` when
its session runs a version before it was said, or when an
older holder (a host's child from before it) wrote the
presence last, at a park or a wake; that mends as each such
child is started again. Who runs what is
counted from these, one small read a session, where it was
once read out of the end of each log. It is held as a strip's
line is, said as of the session's last publish, so a parked
session's is what it ran, and gone once the session ends.
Its `screen` is whether the window showing it has its
person's keyboard focus and since when ([`screen.ts`](../screen.ts),
`lib/mesh/presence-screen.ts`): `focused`, and `since`, the
time focus last changed, which telling it the same again
never moves. A machine's node reads it to tell a session its
person has on screen from one they left, and puts to sleep
or carries only the second. It is said from the terminal's
focus reports, which pi asks for in fullscreen; a key or a
click counts as focus only once the terminal has reported
any, since a terminal that reports none never says focus
left. It is focus, not sight: a window in plain view beside
the one typed in says it has none. It is left out while that
is unknown: before the first report, with no terminal, and as
a session starts again after a park, shown wherever it is
opened next. A reload keeps it, where the process is the same
one by its start as well as its pid, and a report that comes
while the session is off the mesh in a reload is said by the
presence it makes next.

Saying no focus of a window in front of its person is the
costly mistake, since a node acts on it, so it says nothing
wherever the last word heard may be of another window than
the one showing it. A hosted conversation's windows all send
down one stream, which doesn't say which spoke, and a window
joining reports nothing until its focus changes: so from what
its windows send it says it has focus or says nothing. That it
has none comes from its host, asked at each look of the clock
(once a minute): where the host says no window views it, it
says no focus, since the first look that found it so. A window
that closes sends nothing, so until 11 December a conversation
that ran on after its last window went said the focus that
window last reported, or nothing, and a node read it as in
front of its person. What a look said is unsaid three ways,
since a window joining may or may not have focus: by the next
look that finds a window on it, by the first thing a window
sends once the host no longer says none views it, and by a
park that begins with one on it. So a window that joins and
sends nothing reads as out of focus for up to a minute. A
look's no focus makes no terminal one known to report focus,
so a key after it says nothing. No look is taken once a park
has begun, since a host parking a conversation holds no screen
for it a while and answers as if no window viewed it; and a
host that can't say what its windows view, or whose answer
throws, changes nothing. A held session is shown by
whichever terminal joins it, a resize being the one sign of a
join, after which a window that had lost focus is unsaid.

As a session parks it says no focus, since the park, in two
cases only: the park closed every window showing it, each
found unfocused as it went (park-workflow says so on the bus,
after it says the park), or its host says no window views it.
Anywhere else the last focus heard stands, so a window left
open in front of its person is never said to be out of sight.
A park taken back puts back what stood before it, nothing
included. An ended session says none.
A parked peer is taken as there while its
marker stands, so what is sent to it waits on disk, and a
message that would give it a turn wakes it through its
holder. Its presence names that holder's `wake` file, so
a mycelium node steering it can wake it with no live
session on the machine. A session ending for good (put
down or switched away from, never reloaded or parked)
stamps `ended` with the time as its last word, so the
presence it leaves for a day reads apart from a crashed
one's. A pi host that refused its last
wake keeps why beside that file until it next starts, and
mesh_send, mesh_groups and the unanswered list say so
([`refusals.ts`](../refusals.ts)), reading it again only once
it changes. The process holding a presence also holds its
session's log open, read-only, while it owns it (a host for
each it hosts), so the node believes a claim to a session
only where its owner holds that log
([`held-log.ts`](../held-log.ts)). That says the process owns
it, never proves it: any of the person's processes could
open the log.

A quest whose README says `stands-at-top: {name, keywords}`
puts `standsAtTop` in its session's presence, so the launcher's
Agents shows that session at its top under the name, never
folded, found by the keywords; an optional `what`, a sentence,
says in its drawer what it is for. Presence leaves the key out
otherwise.

Its `trees` are the trees its session holds, as the work
broker's records say. Its `refusesRooms` is why a carry to any
room would be refused for one of them, on one line, in the
words the carry refuses with
(`lib/mesh/presence-rooms.ts`, `lib/internal/carry/room-takes.ts`):
`it holds ~/src/app, which no room takes`, the first such tree
by its path and how many more. A carry passes a tree for a room
only in the work broker's trees, or at `~/world/trees` by its
name or as its `src`, which a room makes in the trees its
sessions share: a room puts one nowhere else, so a session
holding one anywhere else could arrive without it; the carry is
refused where it stands, and whoever chooses what to move to a
room reads here that it stays without ordering one. A room on a
harness from before its arrival made trees there still refuses
such a tree on arrival, as does one whose store doesn't hold the
tree's repository or a commit it needs yet, which a session can't
see from here. It is written again as the
trees change and stands through a park. The key is absent,
never `null`, where no room would refuse it, where the records
folder is out of reach, which reads as holding nothing, and
from a harness that doesn't say, so absent says nothing either
way and the refusal at the ask is the answer. A process just
started says what its presence last said until its first read
of the records lands, a refusal among it. The same trees are
judged once in half a minute, so a tree that came or went on
disk is said as it was for that long. It is judged by this
machine's own folders: a room whose broker keeps its trees
elsewhere than under home may still refuse what reads clear
here. A tree gone from this machine is not named, since a
carry leaves it; one on no branch still is, though a carry
leaves that too, since only the carry asks git.

A carry takes its quest's trees with it, all or none, so they
are judged too: the trees the quest's README lists on this
machine, each by the folder its checkout stands in, and those
the records say a session the README lists holds. Where every
tree of its own is one a room takes and one of those is not,
it says
`its quest holds ~/src/app, which no room takes, and a carry takes its quest's trees too`,
its own tree first where both refuse, since that is the one
its person can release. The quest is read as each refresh
last read its README, and judged again when the README lists
other trees or sessions or the half minute is up; a tree
another session of the quest took up or let go, and what a room
keeps of the quest's sessions beside the README, are seen that
late. Only where a tree lies is judged, never whether git can
carry it.

This line is the only word of a quest's trees before a carry.
Nothing at the ask judges them: a person's Carry, or an ordered
one, is refused where it stands only for the session's own
trees, so a session this line names for its quest's tree still
goes when asked, and what becomes of that tree is settled on
arrival, after the session has ended where it left. The line
may say more than a room would refuse: it judges a place with
no room's own folders in hand, so a tree under a room's shared
trees reads as one no room takes though a room that keeps that
folder takes it, and a tree on no branch is named though a
carry leaves it here. Two kinds of
session the carry counts as the quest's are not counted here,
since finding them would read every session's record at each
judging: one whose record names the quest and that the README
doesn't list, and one that moved on to another quest. Their
trees are settled on arrival too. A quest kept home says this
line as any other: the path of a tree, never its README's
words. A README is a file a share brings and any session of
the quest edits, so a path it lists is named only whole, from
the root, and where something is seen to stand at it. The line
still tells its reader that such a path stands, and it is read
from afar and said for every session of the quest on the
machine: whoever edits the README, from any machine, learns
whether a path of their choosing stands here, whether a
checkout lies in its `src`, and by the count how many of a list
do, and chooses up to the line's length of words said in those
sessions' presence. Listing a path no room takes keeps the
quest's sessions here, which is what the carry itself would do
with such a tree. The sessions the README lists are taken as
its quest's on its word too: listing the id of a session of
another quest names a tree that session holds here outside the
places a room takes, and counts the rest, in this quest's
sessions' presence. And the line
stands only while the quest's README reads: one that can't be
read at a refresh drops what was said of the quest's trees
until it reads again, and nothing is said of them before the
process has first read the records.

## The Presence Folder

Under `$XDG_STATE_HOME/pi/agentic-harness.pi/mesh-workflow/`,
beside the folders [the map](../README.md) lists under Where the
Mesh Lives:

`presence/`: one file per peer, by session id, so its groups
survive a reload and a restore. It is written when something
in it changes (the quest, the groups, a run starting or
ending), never on a clock. Where a worker socket is named and
another account keeps this folder, as the node does on a cloud
room, a session writes nothing in it: it says each presence to
the node, whose write is the only one, answers its own from
memory, alone and in every listing, reads one it forgets as gone
at once, and leaves removing and sweeping to the node, which
removes a session's file as its connection closes
(`lib/mesh/worker-presences.ts`). A reload closes it, so there
the session leaves the presence it last said in its log as its
runtime ends (`mesh-presence-kept`), and its next start takes
its groups, stops and the rest from that where the folder holds
no file of it; said to nobody, it is listed nowhere until the
session says itself again. It is kept as the end would have
left a file: as said through a reload or a park, saying it ended
where a plain pi ended, and not at all where a hosted
conversation closed. It counts on the machine that kept it, for
a day, or a week where it holds stops, and once: a start marks
what it found taken, so a process that dies without ending its
session comes back from nothing, never from a shutdown before
it. A log rolling over keeps nothing so. On a room
the node answers a
presence with the groups it counts the session out of and why
(`lib/mesh/worker-uncounted.ts`), and the session is shown
them without a turn when the words differ from what it was
last shown, which its log keeps through a reload
([`uncounted-told.ts`](../uncounted-told.ts)): a lane in a group beyond a worker's
reach, as its repository's is, heard nothing sent there and
was told nothing. A reply that names none after one that named
some is shown as that, not as every group counting, since an
older node answers the same bare word. Its `title` is the exact window
title pi sets, so the desktop finds a peer's window by it
rather than by parsing the title, which carries no address.
Its `questInfo` is the loaded quest as the launcher draws it
(`id`, `title`, `short` and `status`), beside `quest`, which
stays the id alone; `cwd` is its folder and `repo` the
repository that folder is a checkout of. The launcher reads
these rather than the quest's README or the session's log.
Its `doing` is what quest-workflow last said the session is
doing (`plan`, the next `item` and its text as `next`, the
newest Journey line as `chose`, and `at`), read from
quest-workflow's `doing/` folder at each publish and left
out with no focused plan, so a map shows what each part is
deciding without reading every plan.
While a run goes on, `step` stays the bare tool name, or
`thinking`, and `stepDetail` says it in full: `kind` is
`tool`, `thinking` or `waiting` (on its person, mid-run),
`name` the tool or the want's kind, `detail` what the call is
about (a command's first line, a path, a query) cut to 80
characters, and `since` when the step began. A command's
detail is shared wherever presence is, so it is cut short
rather than said whole. `usage` is what its model calls took,
under OpenTelemetry's `gen_ai` names: the models and provider,
the tokens of the `last` call and of `today`, the `context` in
use and its limit, the `turns` made today and the last one's
timing, and `pi.cost.usd` at pi's list prices. Today is the
local `day`; it carries across a reload, a restart and a
rollover, and a session with none for today counts its own
log from midnight. Usage is said with the next write, never
one of its own, so it is at most 30 seconds old while a run
goes on and current once it ends. `waits` is the jobs it has
running, each its `job` id, `label`, `since` and, for a
command with a time limit, `until`, as job-workflow's running
note names them; it is said as soon as the note changes, and
left out while none runs, so a node judging whether a lane is
idle sees what it waits on, across a link too. At most 12 are
said, each label with its credentials scrubbed, on one line
and cut to 80 characters, since a command's label is the
command as typed; an ended session says none.
