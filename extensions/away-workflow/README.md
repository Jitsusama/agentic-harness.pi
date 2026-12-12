# Away Workflow

Keeps a run working while you are away, without anything waiting on
you and without anything going out that you did not approve.

## Going Away

Tell the agent, the way you would tell a person: "I'm going to bed,
keep working through the subquests", "I'll be out this afternoon,
finish the plan". The agent calls the `away` tool with your goal in
your words. The footer then shows a quiet moon, `☾`, which turns the
warning colour with a count beside it, `☾ 3`, once something is
waiting for you.

The harness never switches away mode on from a phrase alone, because
pasted logs and quotes are full of them. When a message you typed
reads like a departure, it adds a one-line hint to the turn, and the
agent decides in context. `/away` exists as a fallback.

You are away from the machine, not from one window, so saying it
once is enough: every interactive pi session on the machine goes
away with the same goal, including ones started while you are gone.
Hosted conversations follow the absence even without a viewer, but
keep their own goals rather than taking another session's. Each keeps
its own held calls, decisions and follow-up turns, since only that
session can make them again.

A room, a worker machine of the mycelium, has nobody at its screen,
and you reach its sessions from windows joined to them. So a session
there stands as one at your own machine does: here, unless your own
machine says you left. Your machine keeps a one-word mark beside its
word, `here` or `away`, written when the side changes or you leave
anew and dated by when you said so, and each room's node hears it
over its link. A session there still on a harness from before the
mark writes the word alone, and any session that keeps the mark
carries that word to it. A room's session asks its node
for the mark as it starts and every fifteen seconds after: it goes
away from when the mark says you left, with no goal of its own, and
comes back when the mark says you are here. A node that can't be
asked, holds no mark or says what doesn't read changes nothing, so
no session goes away or comes back on a guess.

A room keeps no word of its own, since seats of unrelated work share
it. Saying you are leaving or back in a room's session moves that
session at once. Where your word is behind it, which is your
`/away` there or a line you typed in the run, the session says so
in its presence with when you said it, and never with your goal,
which stays that seat's own. A call the agent made by itself, in a
run a peer's message or a finished job woke, moves its seat alone.
Your own machine reads its rooms' seats once a minute and writes
the newest such word as its own, where it was said in the last ten
minutes, after what the machine last said, and changes it: that
you left is taken only where the machine doesn't say so already,
and that you are back only over an absence. Each word is taken
once and leaves a line in `from-seats.log` beside the machine's
word, naming the seat and its machine, and from there every
session follows it as any word of your machine. Any seat's word is
taken, and a word wrongly said costs an absence you end by typing.
An absence you said in a seat stays there until your machine says,
later, that you are here, or you type in it. A line you type in a
room's seat says nothing to your machine: it brings that seat back
alone,
and it stays back while the same leave stands at home; the brief its
start hands pi and a line a peer wrote do not. The agent passing on
that you are back is taken in a seat you typed nothing in for one
absence only: one its own call began in a run no line of yours
began or joined, which nobody said. It ends where the seat's node,
asked then, says your own machine marks you here; where the mark
says you left, the node holds none or gives no word, it stays and
the answer says which. That mark says only that you never said at
your machine that you left, so an absence your line or command
began in the seat, or that you said again, still ends only with a
line you type there, `/away off` or a later `here` from home. A
session started
under the earlier rule, which sent every room's session away as it
started, comes back once your machine's mark says you are here,
however long ago it was written, and says what it held. A call held
on a room is said as one held at your own machine is: it shows
where you see what needs you, in that session's own name, and the
model is no longer told to pass it on. A gate that names no guard,
refused while you are away, and a panel taken back where nobody
could be seen keep nothing for you, on a room as at your own
machine.

## While You Are Away

- **Every session is told.** The session you told hears it in the
  tool's answer, and once more as its next run starts. Any other,
  sent away by the machine's word or by your own machine's where
  it runs on a room, is told as its next run starts, and each is
  told the same way, once, when you are back. One that has not yet
  talked when you leave has it in its prompt instead. Before, a
  session that didn't hear you leave was told nothing until a run
  of its ended unmarked and was sent back; a compaction that
  dropped the tool's answer left the session it was said in the
  same way. A run under way when the word comes still hears
  nothing until it ends. It costs one short message a session each
  time you leave or return, and a line in its log beside it.
- **Approvals that block are held.** A Slack message, an email, or
  any approval you switched to block with `/guards` is not sent and
  opens no panel. The agent is told it is held as `#N`, to carry on
  with other work, and not to look for a way round the gate. A call
  it no longer wants it takes back by that number (`away` with
  `withdraw`), which takes it off what waits on you.
  Approvals that redirect (commits, PRs, the review tools by
  default) go ahead as they always do.
- **Sign-ins are held too.** If Slack or Google needs signing in,
  no sign-in panel or browser opens; the call fails, saying so,
  and the sign-in is listed for you.
- **Questions take the agent's recommendation.** `ask` opens no
  dialog; a question with a recommended option takes it, and one
  without is handed back for the agent to decide from the evidence.
  Every answer is kept for you.
- **The run keeps going until it is finished.** A run may end only
  with a last line starting `Done:` (the goal is met), `Blocked:`
  (everything left needs you) or `Waiting:` (everything left waits
  on a named peer, job or time, and nothing on you). Any other
  ending, whether a summary,
  a question or an error, is sent back with your goal, the focused
  plan's progress and what is held. A `Done:` with plan items still
  open is sent back once.
- **A blocked or waiting run rests only with something set to wake
  it.** Its own background jobs and watched checks count, as do
  calls held for you and, from the mesh, a hold it waits on, a
  question of its own still unanswered, a Needs You item it
  filed and a peer here that its line names, whose next word wakes
  it. With none of these, nothing gives it a turn when a pull
  request merges, main goes green or a time comes: from 8 to 10
  November 20 such runs sat half an hour or more, 124 hours in all.
  So it is sent back once for each `Blocked:` or `Waiting:` line,
  naming a background poll, a question to the peer or a Needs You
  item, or the plan's next item. The same `Blocked:` line again
  rests, since it reaches you. A `Waiting:` line reaches nobody, so
  it rests only on a waker; the bounds below end it otherwise, with
  the quiet note that it rests.

Two bounds keep this from spending all night on nothing: three runs
in a row with no tool calls stop the nudging, and so do fifty nudges
in one absence. Either stop is said in the transcript. A `Blocked:`
run after a stop still rests as an ask, so it reaches you.

A session that a host is releasing, or that is moving to a terminal,
is not sent back while the move waits for it. A move takes a session
only between runs, and each send-back started the next run as the
last settled, so a release could wait out its whole deadline. The
send-back is written into the session's log instead, and the move
finds it free. Whichever pi opens the log next, while you are still
away, sends it on as its first turn. If the move is called off, the
session sends it back itself within two seconds.

What needs you reaches your desktop. The first call held in an
absence puts a notification on your screen, naming the session's
plan, and the rest are listed when you are back. A run that ends
`Blocked:` shows what it is blocked on, once for each thing. A run
that ends `Waiting:` reaches nobody, and takes back a `Blocked:`
before it: on 30 November cells waiting only on a peer had written
"Blocked: nothing needs Joel", and showed as asks for him. A
session that stops being sent back says so quietly. Each session
carries on with what does not need you. This uses `notify-send` on
Linux and `osascript` on macOS, and does nothing where neither is
there. Where the mesh shows the session's wants in its presence, a
launcher posts the notice for each, so the session sends none of its
own for held calls, `Blocked:` or a question; only the quiet note
that it rests is still its own.

A notice leaves your screen once it no longer applies, so none sends
you to a session that has moved past it. Typing in the session takes
all of its notices back; coming back takes back what the absence
held; a run starting takes back the note that it rests; a call held
no longer takes back its notice; and the session ending, other than
by a reload, takes back everything it raised. An ending session waits
at most a second on the desktop for that, so a desktop that has stopped
answering, as in a reboot, never keeps it past the three seconds its
holder gives it. This works where the
desktop gives each notice an id (`notify-send` 0.7.10 or later, with
`busctl` or `gdbus` to close it); on macOS a notice stays until you
clear it.

Each session also says what it is waiting on you for, so a launcher
can mark it: calls held, a run ended `Blocked:`, a run that ended
asking you something, or a panel left unanswered. A panel counts
after five seconds where you may be at its window: a key, a click
or focus came there within the last minute, or the window holds
focus and one came within ten, or nothing watches the window, so
it can't tell. Elsewhere it counts at once.
They are said on the bus as `session:wants:v1`
(`lib/internal/session/wants.ts`), and the mesh writes the one
waiting longest into the session's presence file. Each ends when you
answer or type, and a held call when you come back; a `Blocked:`
outlives the absence it was said in, as below. The want for held
calls is an `approval` like a panel's, and says `held: true` beside
it, on the bus and in the presence, so a launcher that rings for an
approval open at a screen can leave one that nobody can answer
until you are back. It stands beneath an approval somebody can
answer now, so that one is what the want says while both stand. A
session that reloaded onto this code, not restarted, keeps the wants
it made before and says no `held` until its process starts again. A
run that ends
`Done:` or `Waiting:` asks
you nothing, even when its line ends in a question mark, and takes
back a question an earlier run asked, since a session you have no
window on would otherwise hold it for good.

A message saved as a draft for you to send asks you nothing, and
the model is taught so in a line of its own: on 8 December sessions
ended on `Needs you:` for a Slack draft and laid a row for it, and
a mail draft could end a run the same way. Whatever tool holds it,
it is yours to send when you like, so the run goes on by another
road and says it once, in the reply that ends the run, with where it
is and that nothing was sent; it is never a `Needs you:` line, a
`Blocked:` line or a closing question, and nothing asks later
whether you sent it. Work that needs its answer stays undone, and
the reply says so; an away run then ends `Done:`, naming what is
left, the one ending it rests on without asking you. A review's
draft is left out by name: it waits on your word to post. It is
taught, not refused: whether a reply's only ask is sending a draft
is a reading of prose, and a wrong reading would drop an ask you do
need to see.

A push of a branch asks you nothing either, and is taught in a
line of its own: on 8 December a session kept a commit back while
you were away and laid a wait on you over it, though no guard asks
before a plain push and the away hold keeps none. A branch pushed
to the remote its checkout fetches from needs nobody's word, away
or not, so it is pushed and said, and nothing is ended, asked or
laid over it. The line gives leave for that alone: a push a tool or
the remote refuses is done as its refusal says, and a push that
replaces what the remote holds, a push to trunk, a merge, a post in
your name and a go to production are as they were. It is taught,
not refused, for the draft's reason: a wait that names a push is
told from one that does not only by reading prose.

What counts as asking you, away or not (`here.ts`):

- **A line marked `Needs you:`,** which the model is taught to end
  on when a reply needs your go, choice or answer. It is read for
  certain, whatever the reply's prose (`asking.ts`): in its last two
  paragraphs, so a closing remark under it hides nothing, with what
  it needs on that line, on the lines under it or in the paragraph
  after it. A mark that says "nothing" asks nothing, and a quoted one
  is not the reply's own. As a reply's last line, `Needs you: nothing`
  is its word that nothing of it waits on you, and takes back a
  question an earlier reply left standing, as `Done:` and `Waiting:`
  do, away or not. On 9 December a seat's question was answered
  through a peer and its row stood on your list, since a session you
  are not away from is taught neither ending. It is read narrowly,
  since a model may close on it by habit:
  - Only a flat `nothing` or `none` counts, alone or with its reason
    set off after it ("nothing, a peer answered it."). "Nothing
    else", "nothing more" and "nothing yet" say the reply adds no
    ask and leave an earlier one standing, and so does a reason that
    holds something back ("nothing, but ...") or ends on a question.
  - Only the reply's last line counts, unquoted: a mark with a
    closing remark under it takes nothing back, and its row stands
    with no word why.
  - It ends no `Blocked:`, which costs most to lose, and no reply
    listed as answering you unseen, which the session never asked
    and cannot know stands.
  - What it takes back is written to the session's log as an
    `away-ask-taken-back` entry, with the line that took it.
  - A question taken back and asked again is the one that stood,
    dated from when it first did, so a launcher that knows an ask
    by its start rings nothing new. On 12 December a session took
    back a question ninety minutes old and asked it again twelve
    minutes on, as new. A run that ends `Done:` or `Waiting:`
    takes a question back as `Needs you: nothing` does, and is
    remembered the same way.
  - The two are one where their words are the same, case and
    marks aside; or where they open with the same whole words,
    through forty characters or through the whole of the shorter
    where that is sixteen at least, and half the longer's words
    at least are in the shorter. The opening alone would join two
    asks that begin with one formula and ask different things.
    Two asks in the very same words within the hour are still
    one, whatever each was about.
  - The ask taken back is kept in the session's file beside what
    stands, so it is known through a park as through a reload. It
    is remembered for an hour, and an ask keeps its first start
    for a day at most, however often it is taken back: past
    either, the ask is new. A word of yours between ends the
    memory, and so does any other question the session asks, or
    a roll onto a fresh log.
  - An ask taken for the one before is said in the session's log
    (`away-ask-asked-again`), with both lines and both times, so
    a launcher that stayed quiet can be explained afterwards.
  - Words of yours written while nothing stood, and taken after
    the ask was asked again, answer nothing: an ask asked again
    is answered only by what you write after that.

  The model is taught, in a line of its own, that an ask stands
  through replies that end unmarked, to write the line only once
  that ask no longer needs you, and never while it still does.
  Nothing but that line keeps a model from writing it of an ask
  that still waits, as it may after a compaction dropped the ask
  from what it reads; a peer's mark relayed unquoted as a reply's
  last line reads as the reply's own.
- **A question the reply ends on:** its last line, or the line its
  closing list of choices stands under. A question with anything else
  after it is taken as answered or rhetorical, and so are a quoted
  line, a line that only ends by quoting a question and a heading
  over a list, since a list that cries wolf is read by nobody. That
  misses choices that each run past a line, and an ask made in plain
  statements: on
  4 December five of six replies that put a deploy's go to you ended
  "say so, and I'll start it" or "Say go and I'll start.", and you
  found out by asking where things were. The mark and the last bullet
  here are what reach those.
- **A run that ends `Blocked:`,** which was listed only while you
  were away, though the machine's word of an absence stood wrong for
  23 hours that week. It stands until you write to the session or a
  later run ends `Done:` or `Waiting:`, past the end of the absence
  it was said in: back at the machine, you have still not given it
  what it needs. A later run that ends unmarked or on
  `Needs you: nothing`, as a reply to a peer's line does, leaves it
  standing.
- **A reply to a line you wrote, in a conversation no window shows**
  (`answered.ts`). Nothing in it is read: you wrote, the next run to
  end answered, and you were not looking, so it is listed as
  "Answered you: ..." with the reply whole. Its want says it is an
  answer (`answer: true`), so a launcher can tell it from an ask and
  sound it otherwise, and a question that takes its place is a want
  begun anew, so it sounds as a question does. A session reloaded
  onto this code says no such mark until it is restarted, so its
  answers sound as asks until then. A reply that asks in plain
  statements, with no line that marks its ask, is listed this way
  too, and so sounds as an answer. A later reply nobody sees
  is listed in its place, though never in place of a question the
  session itself asked, and a run that ends with no words changes
  nothing. A key or a click in its window takes it
  back, since reading it is all it asked, and so does a reply a window
  shows or one that ends `Done:` or `Waiting:`. A reply that closes
  on `Needs you: nothing` is listed by the line above the mark where
  it answers a line of yours, and otherwise leaves the answer listed
  as it was. A plain pi and a
  conversation a window views are left alone. Read in the launcher
  alone, it stays listed until you write to it or open it.

With you not away, a run that ends again on the line it last said,
a `Needs you:` or a `Blocked:` alike, with no word of yours since,
says nothing anew: the row stands as it first stood, with the reply
that first said it. On 9 December a seat ended eleven runs in
seventeen minutes on one `Needs you:` line, each started by a peer's
message, and you were told of the one ask eleven times. An ask whose
line changed by a word is another ask and is said, so a reply that
only rewords its ask still tells you again. Said as before: a reply
that answers a line of yours, a `Blocked:` that names nothing, and
a line nothing is saying though its file holds it.

The line is the ask's name. A reply that asks something else and
ends on the very line that stands is taken for the ask you have, and
its row keeps the first reply until you write. While you are away it
is the same for a `Blocked:` a run rests on: the line it last said is
not said anew, and its notice comes once. A reply to words you sent
from the launcher is said all the same, since those end no absence.

Your words from the launcher take these back as a typed line does,
unless they were written before the want first stood.
The question and the `Blocked:` are written to a file of the
session's own as they are said and as they end (`kept-wants.ts`,
`wants/<session>.json` beside the machine's word), and a session
starting says again what stands there, dated from when it first did:
a background conversation parks five minutes idle, and the process
that woke it knew of none. A file, not the session's log, since a
host shows its extensions the log plain pi would. It is scrubbed as
a presence is, only its owner may read it, and one nothing wrote to
in thirty days is removed. A session that rolls onto a fresh log
hands what stands to the roll's record, and the session that starts
on that log takes it up under its own name. A session carried to
another machine takes them along in its done file, and arriving
writes them as its file there before its log is placed, over
whatever an earlier stay left (`lib/internal/carry/arrived-wants.ts`).

## When You Just Stop Answering

You don't have to say you are leaving for work to carry on. When a
run that was working stops short with the focused plan in build and
items still open, and nobody types for 10 minutes, the session takes
the next item. If the run ended by asking you something, the question
stands, your desktop shows it once, and the session carries on with
what does not need the answer. It keeps doing this for as long as you
stay quiet, up to fifty times.

It never carries on a reply that only talked (such as "holding" after
you said wait), a run that ended `Done:`, `Blocked:` or `Waiting:`, or
one you stopped with Escape; if you asked it to stop, it is told to rest.
Anything you type resets it. Saying
you are away hands over to away mode. `PI_CARRY_ON=off` turns it off.

## When an Approval Panel Goes Unanswered

An approval panel waits for you, and the session behind it does
nothing else while it stands. A panel nobody answers in 10 minutes is
taken back: its call is not made, and the agent is told nobody
answered, to carry on with other work, and to make the call again
only once you show you are here, as a line you type does. Saying you
are away while a panel stands takes it back at once, and its call is
held for your return like any other. A gate with no guard behind it
(none in the package today) has nowhere to hold a call: asked while
you are away it is refused without a panel, keeps nothing for your
return, and says so.

The 10 minutes are counted for you, not for the panel:

- They start when the panel has the screen. One that waits its turn
  behind another approval panel hasn't been seen, and its wait there
  counts for nothing.
- Anything that shows you are there starts them again: a key
  pressed in the panel, and on a terminal a key, a click or a scroll
  anywhere in pi's window, the window gaining focus, a line you say
  to the session, or your return from an absence. So a panel you are
  reading, or one docked above the editor you are typing in, is
  never taken from under you. The pointer passing over the window,
  the window losing focus and the terminal's own answers to pi show
  nobody, and count for nothing.
- Once one panel has gone unanswered, the session takes it that
  nobody is there: a later call that would ask is refused at once,
  without a panel, until one of those shows you are. A session
  nobody sits at waits 10 minutes once, not once for every call.

`PI_TAKE_BACK=off` turns the 10 minutes off, and with them the
refusals that follow an unanswered panel: a panel then stands until
it is answered. Going away still takes it back.

What it doesn't do: a note half written in a panel is lost when the
panel is taken back; the 10 minutes can be turned off but not
changed; a panel taken back leaves nothing on your look list, only
the guard's report in the conversation; a slash command is not a
line you said, though the keys that typed it count on a terminal;
and a panel waiting behind something that is not an approval, a
question of `ask`'s for one, waits as long as that stands. What
shows you are there is told by two extensions, panel-lifecycle for
the window and this one for a line or a return: with either off, a
session falls back to the keys pressed in the panel itself.

Nothing is ever approved this way: a panel taken back is a call not
made. It covers the panels a guard or a gate opens to ask before
something leaves in your name or changes something: a commit, a
history rewrite, a pull request or issue, a review remark or merge,
a Slack message, an email or calendar event, a production cloud
change, the end of another session's hold. It doesn't cover a
sign-in, `secret_run`, or `ask`, which parks its own questions
(ask-workflow's README). `lib/guardian/unanswered.ts` holds it.

## When a Run Ends on a Job

A turn that ends while background work runs is what you read until
that work reports, which can be an hour. "Waiting on the eval tests
(j27)." tells you nothing you can act on: not what j27 is, how far it
has got, when it reports or what happens after. So, while one of its
jobs is running, a reply of 30 words or fewer that says it waits on
work ("waiting on", "reports on its own", "once it lands"), gives no
figure or time beside that wait, and names no job but one still
running, is sent back once. A reply that only uses a job's words, such
as "the dev server is running", is not a wait, nor is a wait on you. The
send-back names each running job and asks for where things stand,
what each is doing, when it reports and what follows, keeping any
`Done:`, `Blocked:` or `Waiting:` line. From 18 to 19 November one session's bare
endings ran 6 to 23 words, and the ones that said where things stood
33 and more.

The reply that answers is never sent back, so a model that answers
bare again rests. Away mode and carrying on then judge that answer,
with the bare run's tool calls counted in it, as one run. A reply
that asks you something, a run you stopped, a session nobody is at and
one a move waits for are left alone, and so, while you are away, is a
`Done:`, `Blocked:` or `Waiting:` ending, which keep-going already
rests on the job that will wake it. Anything you type withdraws a send-back not yet
said and starts afresh; one already said is still answered by the run
that reads it. `PI_JOB_WAIT=off` turns it off.

## Coming Back

Type anything. Your message goes through at once, since it might be
"stop", and a note goes to the agent with it listing what was held
and what was decided for you. Nothing held is approved by coming
back: the agent deals with what you said, then makes again any held
call still wanted, and you are asked in its own panel. Stopping a run
with Escape also ends away mode. A stop the harness makes itself does
not, since it comes from outside the window: a stop, pause, park, carry
or close sent to the session's steer inbox, a carry ordered over the
mesh, a move's cut, a pineapple park, a compaction stopping the run
under way, or a rollover stopping a turn on the log it left. The run
stays stopped and the absence goes on.

Typing or Escape brings back only the session you did it in, since
a line typed from bed is not a return: every other one stays away
until you say you are back, and its agent is told so. That same
absence never sends it away again, across a restart too; your next
leave does, said where you are typing: a session you came back to,
or the void. A session still away saying it again keeps the absence
it has. The void, the session you talk to from the launcher, never
goes away itself: leaving there sends every other session away, and
lines typed there end nothing.

Lines that prove more than one answer bring you back everywhere
without your saying so (`lib/internal/away/evidence.ts`): a sitting
of at least ten minutes at the desk. A sitting is lines typed, in
whichever sessions, each within the hour of the one before, so two
answers hours apart prove nothing, and a line typed within ten
minutes of your saying you are leaving is a parting word and no part
of one. The desk is known by the mark the desktop touches as a key or
touch comes (`someone-at-the-machine` in the login's runtime folder,
read only by a pi told of that folder in `XDG_RUNTIME_DIR`, which the
fence empties for what a session runs): only a line
that finds it touched within ten minutes is part of a sitting, so a
line typed over ssh with nobody at the desk proves nothing and
starts none, nor does one beside a mark whose keeper stopped. The
notice that ends away in that session says that nothing marks you at
the desk, or that the line couldn't be written down, so an absence
that stands through a day of typing says why in each session as it
comes back. A machine with a place for the mark that nothing keeps
ends an absence only on your word, a Linux one with no login folder
among them. So does a pi told of no runtime folder, or of a relative
one, on a machine that makes its login one, as one started over ssh
or from cron may be: the mark is then where its commands could touch
it, so it reads no mark, says so in its notice, and typing into it
at the desk brings you back in that session alone. What such a pi
runs can still touch the mark the others read, until the fence
covers it for that pi too. A machine with no place for the mark, a
Mac among them, asks instead that the sitting has lines in two
sessions. A record says that its
lines were typed at the desk, and one that doesn't, as a session not
yet reloaded writes, counts for nothing. A time in a record or on the mark
that can't be read, or lies further ahead of the clock than its rule
reaches behind, counts for nothing. Each session writes its sitting's
times to `typed/<session>.json` beside the machine's word, under the
time that word was last said, so saying you are leaving again starts
the count again. Lines in the void, lines on a room, lines in a
session with no window, a prompt pi was started with and your words
from the launcher are no such evidence. Where the proof holds and
the other sessions can't be told, the session you typed in comes
back alone. On 4 December the machine's word stood for 23 hours
while Joel typed into session after session, and every session he
hadn't typed into held its asks for someone it took to be gone. The
session says that it ended away mode everywhere and why, so say you
are leaving again if you still are.

You come back everywhere by running `/away off` (or `/away` while
away), or by telling the agent you are back, which calls the `away`
tool with `back`. The agent may only pass that on in a session you
typed in since you left, so text it reads elsewhere can't end your
absence. Words you send it from the launcher count as typed there,
the void's included, though like a line typed in the void they end
nothing by themselves. A session with no window, or one whose word can't be
written, can't tell the others, and says so. A session you did not
come back in is told you are
back only when something waited there, and is not told to deal with
what you said, since you said nothing to it.

A "keep going" message not yet sent when you come back is withdrawn,
so the agent is never told you are away after you returned.

## Limits

- Plain pi sessions nobody sits at, such as subagents and print-mode
  runs, neither follow the machine's absence nor start one. Hosted
  conversations follow it regardless of whether a viewer is attached.
- An approval panel nobody answers is taken back after 10 minutes, as
  above, but the session is not put away by it: later calls that
  would ask are refused, not held, and nothing is kept for your
  return. Say you are leaving, or let the machine's absence say it,
  for calls to be held.
- A restart while away comes back away, with what was held, and the
  first thing you type shows you what waited.
- A reload while a send-back is held for a move loses the look for
  the move being called off; the send-back then waits until the log
  next opens, or until you type.

## Where It Lives

The state is in `lib/internal/away/`, keyed by conversation on a host
and kept in the legacy global slot on plain pi, so
the Slack, Google and review gates, the commit, PR and issue
guardians, `ask` and quest-workflow read it without importing this
extension. Quest-workflow registers the focused plan's progress with
it. Whether you are away is shared between sessions through one file,
`~/.local/state/pi/agentic-harness.pi/away-workflow/machine.json`,
which each session watches and follows. The "keep going" message is a job, said through job-workflow.
