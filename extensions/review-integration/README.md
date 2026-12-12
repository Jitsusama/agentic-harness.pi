# Review Integration

Hosts the [review substrate][substrate] for a session:
owns the provider registry, registers the providers this package
ships, and exposes reviewing as tools rather than as shell
commands.

## The Tools

| Tool | For |
|---|---|
| `review` | What the session is working on: attach, detach, next, prev, capabilities |
| `review_see` | Every read: change, diff, checks (with `watch`, waited on in the background), stack, changes, threads, reviews, messages |
| `review_say` | Saying something now: reply, comment, resolve, unresolve, react |
| `review_ask` | Putting the change to other models: council, start, judge, critique, audit, stack, runs, collect, retry, release |
| `review_offer` | Putting work up and moving it along: propose, edit, ready, draft, reviewers, close, reopen, merge |
| `review_draft` | Composing a review, seeing what publishing would do, then publishing or rendering it, and holding the findings you decided to fix rather than say |

Split by intent rather than by subject. The subject is nearly
always the change, so a subject-shaped split (`review_stack`,
`review_thread`) only asked the caller to guess which noun owned
which question. What actually varies is whether you are reading,
saying something now, or composing something to say later.

One tool per intent rather than one per verb. Twenty-five tools
would crowd out everything else in a session; one tool with
twenty-five actions is unreadable in a registry listing.

`review_offer` is the sixth, and the one that makes the set an
arc rather than a reading surface: it puts a branch up as a
change and moves it along to a merge. It asks the provider
whether an intent is possible before it asks the network,
because authoring has no graceful degradation the way an
unanchorable comment does.

A merge ends the branch it merged, in the same act, where its
provider says a merged branch is the merge's to end
(`endsMergedBranch`, GitHub's alone today). The branch goes from
origin under a lease naming the commit that merged, and from the
checkout where trunk has all of it, only for a change a tool on
this machine proposed with no open change based on it or
proposing it too. A branch another merged change was based on
or proposed stays as well: it is taken for one kept beyond this
change, a staging or release line, though a first change from
such a branch is not told from a topic's. Anything else stays,
and the answer's one line says why; one that went is named with
the commit it stood at, so a wrong one can be put back by it. A
branch that can't be ended never fails the merge, and its host
is waited on for twenty seconds a question, no longer.

A close ends its branch the same way, held to all of that, and
to one thing more, since a closed change's commits are on no
trunk: the branch goes from origin only where the change's host
keeps its head under a ref of the change's own (`keptHead`,
GitHub's `refs/pull/N/head`), and origin shows that ref at the
very head that closed. The checkout's own branch always stays:
nothing merged it. A reopen of a change that reads as closed
puts the branch back on origin from that ref first, since a host
opens no change whose branch is gone. It is held to what the
delete was: origin is the change's repository where the checkout
fetches and where it pushes, the ref stands at the change's own
head, and the push is taken only while origin has no such
branch. A change no tool here proposed has no branch looked for,
and one that merged has none put back. What became of the branch
is said even where the host then refuses the reopen. Each gate
says it before the yes: the close's that the branch may go, the
reopen's that it is put back.

## Whose Change It Is Decides What Is Posted

Every session posts under the person's own account, so what it
says on a colleague's change reads as the person's word. On a
change the person did not write, nothing is posted at all, no
verdict, finding, reply, reaction or comment, unless its author
is on a list the person keeps (`review.posting.authors`, under
Configuration), within the repository and paths the entry names.
With no list kept, that is every change but their own. A change
written by an account the person calls their own
(`review.posting.own`), as one their agents open changes under,
is their own here and for every act below, whoever is signed in.

Reading such a change and drafting a review of it stay as they
were, and `review_draft render` shows the draft as a document
for the person alone. So that no review is written toward a
publish that will be refused, `review_see change`, a draft's
`open` and the first words written into a draft say it in one
line, with the change. The refusal itself
is made by the tools that post, before they read, gate or send
anything (`posting.ts`): `review_say`, and `review_draft`'s
`plan`, `publish` and `publish-stack`, which asks of each
change with something to send. Nothing reads what a session
wrote to decide it: the same words post on the person's own
change. Where a host won't say who is signed in, or who wrote
the change, it can't be told from the person's own and nothing
is posted; the refusal carries the host's own reason, so a
passing fault isn't read as the rule.

The rule is there to stop a session posting with no word from the
person, so their own ask for a review is that word (`asked.ts`). A
line they type in the session's window that names a change, by its
link or as `owner/name#12`, and asks for a review of it ("review",
"feedback", "take a look at") lets that session publish its review
of that change when it is ready: any verdict, no showing first and
no second word. So do words that do nothing but point at it: "see",
"check" or "check out" and the change, with no other word but
"this" and a courtesy, on every line typed. Among other words ("see"
a change "for context"), beside another line of words, or as a
question, the same verb names a reference and asks nothing; and of
such an ask the tools say the line pointed, never that a review was
asked for, since whether one is wanted is the session's reading.
"Don't check" a change takes its review back. A line that asks the
same and names no change but
holds a link, as one to a message that asks them for a review, is
their ask for each change whose diff the session reads while
that line stands. Which change a message means is the session's
reading, so the program bounds when: the read begins after the
line was typed, and the line stands until a review has gone on
it and the run that sent it has ended, a day at most, or until
they say not to review or point at another link. Until 9 December
it ended with its own run and at whatever arrived first, a peer's
message among them; that day a review the person asked for took
several runs, with lines of theirs and a peer's word between
them, and then waited on "post it" from them, twice. So a
stack-mate read in a later run is covered, and one first read
after the run its review went in is not. Until its diff is read
nothing says they asked for a review of a change, and one they
said not to review is out of reach until they name it. A read of
a change the line may yet reach opens with their line and how its
review posts, under a mark of its own, and says after what
anything else there is held to: a session that read the refusal
first took it for the whole answer and never published. It opens
so only where a read of the diff would be taken in: not on a
change at no head, nor in a run another's words began unless what
the line points at names the change. A peer's
message read into a run their line began is not told apart, so a
change it speaks of may be read there. Words with no change and
no link ask for nothing, but for one case: in a session started with
words that are nobody's ask, as a cell another session started
for them is, a line they type there that asks for a review and
names nothing is their ask for what the start named or pointed
at, since the start's words say which and their line that a
review is wanted. A start that asked for no review gives such a
line nothing. The start is taken up once, and they are told in
their window as it is, with the start's words; a line that thanks
for a review, asks about one or says one is done takes up
nothing, and after "stop the review" no line does. A pointing
line's reach and a start's words live in the process: a pi that
starts again keeps neither, so the reach is the shorter of a day
and the time to the next start. A run that another session's
words began adds less to it: from there until the next line they
type in the session's window, a change first read is in the
line's reach only where its host puts it in the stack of a change
the line had read, or an answer to a read of the link the line
points at names it. Any other is said to be beyond the line, and
its review waits on a showing and their word as an unasked one
does (`begun.ts`). Another's words are a peer's message or steer,
the machine's steer and a start's words; a hold ending or a wait
on the person settling is the session's own work going on.
They are told in their window what is going and, after, the
verdict, how many remarks and the link. The program holds it to
the change named and no other; to one review, which settles every
ask of that change made before it, however the change is spelled
to the tool, so a remark sent with `review_say` still goes on
none; and to the head the session read, so a review posts only
once `review_see diff` has read the change's diff at the head it
still has, and after a push the session reads again, which asks
nothing of them. A change whose host says no head can be held to
no read, so an ask posts nothing on it. A later line that says not
to review a change ("don't review", "stop the review", "don't
look at" it) settles
every ask of it made before, with nothing posted, and one that
names no change settles every ask there is. A line that says not
to post ("don't post it yet", "review it, but don't post it")
settles asks the same way, since the ask is what posts with no
showing. A line that says not to review asks for nothing it
names, whatever else it says, and words of several lines ask
for nothing that any line of them turns down. The ask is one
the process heard itself, never one read from the session's log,
and it lapses after a day.

Once a review of a change has gone on a word they typed here, an
ask for it or a word to post one shown, that word reaches the
session's later reviews of the same change, a day from when they
typed it (`Went` in `asked.ts`). On 11 December a session whose
reviews had gone on a "post it" held its follow-up approval of one
of those changes for a second "post it", the third time that day
the person was rung for a word they had given. A later review
says which line it went on; they are told in their window what is
going, what it follows and what went; and the session is told to
say why the verdict changed. It is held to the head the session
read, as an ask is. It reaches no other change, no remark sent
with `review_say`, no other session, and nothing once the change
is merged or closed, and no change of the same name on another
host. A newer word of theirs for the change takes its place, a
day from that one; a review that goes on the word renews
nothing. A send that failed ends it, since it may have landed.
Any line of theirs that holds a post back ends it, read broadly
(`holds-a-post-back.ts`), since here a no that is missed would
post: one typed while a send is under way keeps nothing once it
lands. A review written in a run another's words began goes on
it as one written in their own run does, as on their ask.
Nothing of it is kept while pi starts again.

A typed ask outlives pi starting again (`asked-kept.ts`): the hosts
that hold sessions start again several times a day, and each start
cost the person a second word for a review already under way. What
a session was asked is written beside pi's state, and the same
session takes it back as pi starts. It comes back smaller than it
was held: the changes a line named or had read in answering it,
what was settled and turned down, and each ask's own time, never
renewed. No pointing line's reach comes back, so a change first
read after the start takes a new word; no head, so the session
reads the change again before it posts; and no words, so the ask
is said back as a line typed at its time. A change is written down
as posted on before anything is sent, so a start in between loses
a post and never makes one twice.

What holds a record to their word, since whatever could write one
could ask in their name: it is kept only on a machine whose fence
holds its folder read-only for a fenced session's commands, which
is Linux with no worker machine and the folder truly beneath the
home's `.local/state/pi`; a Mac and a room keep nothing, and a
start there forgets every ask, as before. One process alone holds
a record: it names the process that wrote it, and while that one
runs a second pi opening the same session takes nothing and keeps
nothing, so two never hold one ask. Reading one back takes it: the
pi that reads must win the making of a mark beside it, which a pi
started by a fenced command can't write, and of two that read the
same record one finds made. Only a start takes one back: a session
resumed, made new or reloaded writes down what its process holds,
so a record a run before left is never read by a start after. A
record is this machine's, so a carried session reads none; one
holding anything but what a record holds, or an ask typed later
than now, is dropped whole; and what is written is what is read
back, an ask the reader would refuse being left out.

Not held, each a choice: a session whose commands run unfenced can
write a record, as it can drive pi and load what it likes into
it, so keeping is not held to fenced sessions, which would take
the mend from every window a person opens themselves; a pi a
fenced command starts and types into is that command's own, with
a record or without; under a host a session left for another keeps
its record and takes it back if opened again within the day, as a
pi quit and started again does; a record that could be neither
written nor removed, as on a disk gone read-only, lies stale until
it can, and no post is held back for it; a session open in two pis
that both started with no record is kept by whichever wrote last;
and an ask a session was started with is not kept there: its
seat's own log keeps it (`seat.ts`).

Rolling this back: remove pi's `review/asked` folder with it. Code
from before never settles a record, so one left lying would bring
back, on rolling forward within the day, an ask whose review went
meanwhile.

The words a session was started with
are no ask: whoever started pi wrote them, and any session can
start one. A cell started for a review the person asked for
elsewhere waits for its node's own record of who asked, and until
that can be read its review goes by a showing and their word.

Where its node says the person asked the start, those words are
their ask for the seat's life (`seat.ts`). The seat posts its
review on it, and each reply and follow-up on a change the ask
names or the seat read in answering it, by `review_draft` or
`review_say` alike: they read no window there to ask again in. No
review sent settles it, and no clock ends it once taken. It ends
for a change that is merged or closed, for one they say not to
review, and whole when they say to stop or the session becomes
another. A remark sent by itself on an ask that points at a link
ends that ask's reach with its run, as a review does.

A pi that starts on the seat again takes the ask up from the seed
that start is handed, or the one the session's log kept, and its
node's word for that seed: the words are the seed's and whose they
are is the node's, at every start of a process, so a seat that
took its ask before any of this was kept takes it up too. A seed
the node refuses leaves words for a typed line to take up only
where the start was handed it, never where the log gave it. Where
the node can't be asked as pi starts, it is asked again when the
seat next posts. The seat's log keeps only what no node knows,
with the session that wrote it: what a pointing ask had read, what
they said not to review, whose words the run followed and whether
they said to stop. It counts only beside the ask it names; their
stop counts whatever else an entry holds.

A review typed for in one session and done by a seat that session
started has no start of theirs: the seat's first words are a
cell's. Joel, 11 December: "I'm still getting agents blocked from
posting when I told them to review something". So the session he
types to offers, with each start it makes, a claim of its newest
typed line (`lib/mesh/typed-claim.ts`): the line's hash, when it
was typed, and the changes it asks a review of, each as this
harness read it out of the line and never as a model said it. None
is offered for a line that asks a review of no change, in a run
another session's words began, or a day after it was typed. It is
the claim of the newest line that asked a review, and it rides
every start the session makes that day, not only the run the line
began: a seat started an hour on for other work is handed it too,
and can post on the changes that line named and no other. A line
typed since that asks for no review ends it, but for one read into
the run under way, which speaks to the work going; one that takes
a review back ends it wherever it is read. The
seat's node says which cell asked its start, how many of the
person's windows were joined to that cell, and the claim; the seat
takes the three together, only where one was joined, and only for
the changes handed on. A lane a session's own start began is
handed words on pi's command line and no seed, so its node's word
is held to those words as pi was handed them. Nothing in the
start's words names a change, points at a link or is said back,
and a list that holds anything out of the one shape a harness
writes (`lib/core/review/posting/handed.ts`) reaches none. A post
on it says whose word it stands on: the cell's reading of its own
window, and the node's of who asked and who was joined.
What that is worth is less than a start of theirs: whatever can
put a line into the cell's window as typed, or change the cell's
harness, can name changes they typed for no review of. And the
claim is one argument of the node's own start command, so a cell's
shell can say one as well as its harness can, wherever the node
does not tell the two apart: a node takes a claim only from where
it can, and on a machine whose commands run as the session itself,
in no fence, the claim is worth what that session is worth, which
there can already post past this gate from its shell.
Where the seat's node speaks of a cell's ask and it is not kept
(the words pi was handed are other than the node hashed, or the
ask is a day old or stamped at times that can't both be so), or
the node can't be asked, the refusal that follows says which. A
start whose mycelium is from before the claim is asked again
without it, and its answer says the claim went unsaid.
It reaches reviews and remarks alone, on changes the seat must
still read at their head, and every one is said to them with whose
word it went on.
Not held yet: a seat started on another machine than its asker's,
one started through a node's own socket, and a pi started again on
such a seat, each of which waits for their line as before.

Still refused: a change the ask did not name and the seat did not
read in answering it, a fork of the seat, and a session no start
of theirs was for. A seat moved to another machine runs in
another hold, whose node says nothing of that ask, so it takes
none up there.

Not held: on a machine that keeps a session's files where another
account can write them, the seat's log is that account's to write
too. It can't widen an ask that names its change; for one that
points at a link it can name changes as read, and for any it can
leave out a stop, since no node knows either. A second pi started
in the seat's hold takes the same ask up where it is handed the
seed on a session that restores a quest or has begun, or where its
session's log keeps the seed, as do two pis on one conversation.
A rollover ends the seat's ask: the session it becomes is handed
no seed and reads none another session kept.

For a review they did not ask for by name, one thing more lets it
go there: the person's own typed word (`typed.ts`). Once
`review_draft` has rendered a draft in the
session's window, a line the person then types there that says to
post, as "post them", "yes post it", "send those" or "go ahead",
lets that draft be published as it was shown, with the verdict it
was shown with, once. They name no change and no verdict. One line
reaches every draft shown before it; and, in the run it was typed
in or began, each draft that stood when it was typed and had been
shown in no form, as it is then shown: on 9 December a "post it"
typed while the batch that rendered two drafts was still running
was stamped before the showing, and the reviews waited for it a
second time. A draft they had read in another form, or one begun
after they typed, takes a line typed since its showing, but for a
line that itself says to post a review ("land a new review", "post
a review of it", "review it and post it"): that is their word for
the review the run that reads it writes, so it reaches a draft
that run shows of which they had read no form. On 10 December a
"land a new review" began the run that wrote and showed the
review, and its publish waited for a second line. A word to post
and a word for a review that merely share a line are not such a
line ("go ahead and review it"), nor is one that has them post it
or see it first ("I'll post the review myself", "post it once
I've read it"), there or on a line after it, nor one where the
review only names what is landed ("land the review fixes"). A run
another's words began is never the run that reads their line. And
a change keeps one draft for every review of it, so once
something of it is posted from the session, what it holds next
is another review, of which they have read no form. A line
that says not to, as
"don't post them yet" or "do not send those", opens nothing,
whatever else it says. As each review goes they are
told in their window which change it goes on, with which verdict
and on which line of theirs, and the tool's answer says the same.

What the program holds to is small, so the person types what they
would say to a person. The draft was rendered by the tool, in a
window a person has, and its own words have not changed since:
its remarks, its verdict and its summary
(`lib/core/review/posting/as-shown.ts`). One changed is shown
again first. The head of its change is no part of that: until
11 December a push by the change's author, or a head the showing
could not read, made a draft "changed" with not a word of it
different, and Joel typed "post both" three times for two
approvals. A review that goes on a later head than it was shown
against says so, to them and in the tool's answer. The render
says first, above
the document, what a publish sends that the document leaves out: the
verdict, and each thread it resolves or reopens and each reaction
(`renderSends`). The line is the last thing they typed here,
came after the showing or in the run that showed it, and holds a
word that says to post (post,
send, publish, submit, ship, go ahead, or land with a review as
what is landed), outside a quoted line; or, typed after the
showing, it is a yes and nothing else ("yes", "do it", "you have
my word": `lib/core/review/posting/plain-yes.ts`), since the
showing is the question it answers; or it asks why a review
was not posted: on 11 December "why the fuck did you not post?"
was read as a no, and they had to type "post it". That question
is read whole and narrowly (`why-not-posted.ts`): the line opens
with it, it is of the session's post and of a review, and nothing
after it keeps the post for them. A
later line of theirs without one closes it. Whether a line that
holds one is a question, or says not to, is the session's to read
as a person would: no list of words turns a line down. A remark
sent with `review_say` was shown to nobody, so it goes only on a
line of theirs that asks for one (below); with none, its refusal
says to put it in a draft and show that.

Only a line typed into the session's own window counts. A mesh
message, a steer, a relay and a host's first words are marked by
pi as not typed; the first input of a pi started with a message
or a file is what its command line gave it, until a run has
started in that process; a command opening with a slash or a bang
is said to pi; and nothing is heard in a session with no window,
in a subagent, under the harness's header or in another's steer.
What a session writes itself is never read. A program that types
into the session's terminal, or fills the prompt for the person
to send, is not told from their hand, and neither is a line they
paste from someone else.

The word is used for a draft once the call it lets through tries
a send, since a send that failed may have landed; a call that
tried none, as a plan, leaves it whole. It lapses after twelve
hours, and a session that becomes another, or a pi started again,
has heard and shown nothing. A change that can't be read is
posted on by nobody.

`review_offer` acts in the person's name beyond a change's
conversation: its `edit`, `ready`, `unready`, `close`, `reopen`,
`rerun`, `merge`, `reviewers` and `retarget-stack`. On a change
the person did not write those need a line of theirs, the list
not asked: the list was given for reviewing, and a merge or a
close is a larger act than a review. So does a `review_say`
comment of `/merge`, which queues a change to land where a host
reads it; the command spoken of inside a longer comment is a
comment. The refusal is made once the change is found and before
anything is gated or sent. Retargeting a stack asks of each
change it would move, and moves none where one is another's with
no line for it. Proposing a branch
is the person's own work and is untouched. A change a service
account opened reads as another's, since nothing on it says whom
it was opened for. A host that failed to say who is signed in
refuses the act until it answers; a provider with no way to say
it refuses every one, and says so.

The line that lets such an act go is one the person typed in the
session's own window, heard as above, among their last twenty and
under twelve hours old (`typedAsk` in `typed.ts`, read by
`lib/core/review/posting/asked-acts.ts`). On 7 December Joel
typed that a session make the edits on a change one of his
agents' accounts wrote; the edit was refused and the session
spent four turns on whether his word was enough. "you are NOT
allowed to block me from valid work." So the act goes on the
line, with no showing and no second word, and they are told in
their window which line it went on ("Going ahead with ... because
you typed: ..."). What the program reads the line for:

- It says the act in the words a person would ("make the edits",
  "take it out of draft", "ask robin to review it", "rerun the
  checks", "close it", "land it", "reply to Sam"), of the change
  it names or, naming none, of whichever the session is at. A
  line that names other changes alone says nothing of this one.
- Or it names the change, by its link, as `owner/name#12`, as
  `name#12` where the name is its repository's or as `PR#12`, and
  the act posts nothing and lands nothing: an edit, draft and
  ready, reviewers, a rerun, a reopen, a move in a stack.
- A merge, a close and a comment each take their own word, said
  of a change ("merge it", "close that one", "reply to the
  thread", "leave a comment"), to someone where a clause opens
  with it ("tell Robin", "reply to the author"), or as the
  command a clause opens with ("ok, merge"). Our own council
  read the first cut on 8 December: the act's word anywhere in a
  line was the ask, so "tell me what you find" let comments go
  on any author's change for twelve hours. A word said of
  something else ("close the file", "merged main into the
  branch") or of what is done ("it merged") now asks nothing,
  so a line asking for a look is never a go to land a change,
  end it or speak on it. Our security desk read that cut the
  same day: "reply briefly", "tell nobody" and "I'll tell Sam
  myself" were a go to comment, "I will merge it myself" and "I
  want it in draft" a go to merge, "drop it, I don't care" a go
  to close. So a word said back needs its "to", a merge or a
  close another does ("let Sam merge it", "ask me before you
  close it") asks nothing, "get it in" is the ask only where it
  ends its clause, and "drop", "kill", "scrap" and "retire" need
  the change named as a thing ("drop the PR").
- The newest line that speaks of the act decides, and one that
  says not to ("don't merge it yet", "hold off closing it", "it
  shouldn't be merged", "nobody should merge it", "avoid
  merging it", "merge it? no.") is heard over every older line.
  A line that asks nothing itself and opens "stop", "wait", "not
  yet", "no" or "never mind" takes back what an older line asked.
- What they did not say themselves says nothing: a quoted line
  (`>`), a fenced block, and a question that asks nothing done
  ("did you merge it?", "should we merge it?"). What they typed
  that names other changes alone speaks of those.

A line is not used up, since an act may take several calls. But
one that says a merge, a close or a comment of one change and
names none ("merge it", "reply to Sam") is held to the first
change it goes on, so typed of one change at ten it lands or
speaks on no other at noon; one that speaks of several ("merge
them", "land the stack", "reply on both PRs") is held to none.
With no such line the refusal says so and where to turn: to the
person, or to their steward as a question, naming the change and
the act. It never tells a session to have the person do it by
hand.

And their plain yes is their word for what was refused. On
11 December Joel typed "you have my word" to a session he had
started for three acts on a change another account wrote, was
refused again, and was handed a line to type that named each
act: "that is not my rule." The rule is that the word is theirs,
typed in the session's window, and never that it has a wording.
So an act refused for want of their word is kept
(`lib/guardian/wanted.ts`) and said to them there, once ("Held
for your word: merging ... A yes as your next line here does
it."), and the refusal tells the session so. That telling is a
question, and the next line they type there answers it. Where
it is a yes and nothing else ("yes", "do it", "go ahead", "you
have my word", "ok, do all three":
`lib/core/review/posting/plain-yes.ts`) it is their word for
each act held, and they are told what it took ("Your yes takes:
..."). Any other line ends the wait: the act, tried again, is
held and said again.

Our council and our security desk read the first cut the same
day. Its yes answered all that had been held in twelve hours,
whatever they had typed since, and a word of thanks was a yes:
"ok thanks" in the evening would have merged what a session
tried at noon. So a yes is narrow (a word that only
acknowledges, as "fine", "sounds good" or "ok thanks", is
none, nor is one with a condition beside it); it answers only
what waits as it is typed; and it stands for half an hour, as
often as the act takes, through a line typed into the run it
began, until a line of theirs begins other work or says no. A
merge, a close and a comment are each held by themselves; a yes
to any other act is a yes to every act on that change that lands
and posts nothing, as a line naming the change is. A refusal on
their own line that says not to is held for no yes. Nothing is
held in a session with no window: no yes can be typed there, so
none is promised.

The words of a start the person asked, where the session's node
says so, are read as a line typed in its window is, dated when
they asked, for an act that lands and posts nothing. A merge, a
close and a comment they ask for there are held for a yes typed
in the window: a start is theirs on a node's word, and on a
machine where a command can borrow that word it would otherwise
land a change on words nobody said. Not read at all where a cell
asked the start for a line it says they typed: the start's words
are then the cell's.

Not told apart: a thing pasted with no fence or quote mark reads
as their own words. Heard as an ask where it may be none: a
question with no question mark ("should we merge it or wait")
and a bare "merge?"; an order about a peer ("ask Sam to chase
the build") is heard as a go to comment, on one change; a
comment's word said of the person's own message or of code
("reply to this with the sha", "add a comment explaining the
regex"); and "drop the draft" as a go to close.
Not heard yet: "send it" is no merge; "drop it" is no close; a
bare "reply" or "respond" is no comment, which takes whom or
what it answers; a merge the person says they will do ("I want
to merge it", "I'm going to merge it") is theirs, and so is "it's
fine if you merge it" until they say "merge it";
"approve it" is no ask for a review, which goes by
the ask or the showing above; a line typed before a session
reloaded onto this is known only where it was the last; and an
ask typed in one session does not travel to another it hands the
work to.

Not asked either question yet: a shell command that posts or
merges. And the rule holds a session to the lists as they are
written, not the lists to the person: where a session can write
the package config, nothing here stops it adding an author or
calling an account the person's own, so keep the config where
sessions can't write it.

## Every Write Asks First

Anything that changes someone else's change opens a confirmation
gate showing what is about to happen. This is what lets the
authoring flows eventually stop leaning on the shell guardians:
the gate lives where the action is, instead of downstream of a
command line that has to be parsed back into intent.

Without a UI the gate approves. A tool running inside a subagent
has nobody to ask.

Each gate belongs to a guard: `review-offer` for proposing,
editing and merging a change, `review-say` for replies, comments
and reactions, and `review-publish` for a drafted review. All
three are approvals that redirect by default, so the write goes
ahead and what the gate would have shown lands in the transcript.
`/guards review block` makes every one of them ask again. See
[guard-policy-workflow](../guard-policy-workflow/README.md).

One renderer draws all of them, in four parts and a fixed order,
so the shape is learned once: where this is going, what it is
answering, what is being sent, and what follows. The payload is
never clipped, because it is the one thing the gate exists to
show, and it is drawn as markdown, because a review body is
written as markdown and every other gate in the package renders
its own that way. Quoted context is clipped, one remark at a
time rather than across the exchange, so a long opening cannot
push the reply that prompted all this off the bottom.

The panel wears the same nameplate as its neighbours: a Title
Case phrase naming the act, no question mark, since the panel is
already a question and its footer says so. A batch opens each
tab by saying which of how many it is. Both are held by
`tests/package/ui/gate-titles-read-alike.test.ts`, which exists
because the review gates went out looking like a different
application and no test could tell.

A gate can be argued with. `Shift+Escape` redirects and
`Shift+r` annotates a rejection, and both come back as a refusal
carrying what was said, for the model to read as an instruction.
A bare rejection keeps the tool's own wording, because the
person said no and nothing else.

## One Gate Per Intent

A gate interrupts once per human intent, never once per request,
and only when it can show something the transcript could not.

Answering a thread and closing it is one intent, so `reply`
carries `settleThread` and costs one call. Answering five is one
intent too, so `items` takes them all and opens one gate with a
tab each. A tab nobody touched is sent when the panel is
submitted, which diverges from the Slack gate deliberately: the
items were composed in one breath and are all on screen, so the
keypresses being saved decide nothing. A tab explicitly rejected
stays rejected, and a redirect anywhere abandons the batch,
since steering one item means composing them again.

## Publishing Is Planned Out Loud

`review_draft plan` narrates what will happen before anything is
sent: which requests will run, which items will land somewhere
other than where they were aimed and why, and which cannot land
at all. Degradation announced up front is a decision;
degradation discovered from a rejected request is a surprise.

`publish` keeps whatever failed in the draft, so a retry sends
the remainder rather than duplicating what already landed.

A review goes out in the person's name, so `publish` refuses one
carrying our workings (`in-his-name.ts`): a cell's or a
session's address, any review round's id, a fix-after, or talk
of our own open changes. `review_say` refuses a remark carrying
them the same way, before its gate. When the change's
description names other changes the review never mentions, the
plan tab asks whether they were read.

The gate itself gives every operation a tab and shows each
payload whole, with the plan leading. Rejecting a tab drops the
draft items behind it and the plan is compiled again without
them, so the gate is the last chance to drop a remark rather
than something you run `drop` for beforehand and then cannot see
what you dropped. Remarks are shown against the code they point
at, from the diff already fetched to judge degradation.

## A Round While It Runs

A council, judge, critique or audit docks a board above the
editor: one row per participant, its state, what it is doing and
how long it has been at it. The editor keeps focus, so a round of
a quarter of an hour does not stop anybody typing. Escape in the
editor stops the turn and so the round. `Ctrl+Alt+N` moves the
keys to the board, where `r` cancels the selected participant,
Escape cancels the round while the turn goes on, and the same
chord moves on to the next widget docked, or back to the
editor from the last.

The board leaves as the call returns, and the answer's card opens
with the same rows as they ended, so what each participant did
stays in the transcript after the board has gone.

Every round, a detached one included, is also said in its run
record, the mesh's `runs/` file the launcher reads under the
session that asked, until each participant has ended
(`run-records.ts`; the shape is in mesh-workflow's README).

A local range whose base names the trunk (origin's HEAD when it
names a plain branch, else `main`, else `master`), as
`origin/<trunk>` or as a commit the trunk holds, is read from the
later of the head's merge bases with the trunk and with the base,
so neither the trunk's commits nor the base's own unpushed ones are
read as the change's, and its description names both commits. A
head that parted from both, neither base holding the other, is
refused. A local branch of the trunk's name counts as the trunk
while it tracks origin's, and otherwise only as a commit the trunk
holds. The trunk is read at
`refs/prefetch/remotes/origin/<trunk>` when the repository has
one, fetching nothing, unless the tracking ref is newer; otherwise
the trunk alone is fetched first, for at most 60 seconds, and a
fetch that fails leaves the tracking ref read as it stands, which
the description says. A head the trunk already holds is read from
the base as named, and refused when the base already holds it,
since the range would be empty. A base off the trunk that the head
holds, such as a stack's parent, is read as named, or from its upstream's tip when the local
branch is only behind it. A base neither holds is refused before
anyone is asked, naming the merge base to ask with. A checkout with
no origin reads every base as named
(`lib/core/review/upstream-base.ts`).

No reviewer answers a prompt past 1,200,000 characters, and a
change of 884 files could once be put to no round at all. A round
on one change whose prompt would pass that leaves whole files'
lines out until it fits (`lib/core/review/ask/fit.ts`): the files
the change adds whole go first, the largest first, and a file it
only alters goes ahead of them only as far as they fall short. A
file lighter than its own note stays. A council a room would take
is fitted to what a room's start carries, which is less, so it is
not left too large for a room and refused by a machine that runs
no rounds. Each file left out keeps its place in the diff with a
note of its size, saying to read it in the tree, and the line
ahead of the diff says how many were left out. The round's run
records them (`given.unsent`), so its answer names them whenever
it is read, a collect's and a later session's too. A prompt still
too large with every file's lines left out is refused before
anyone is asked, saying that (`tooLargeFitted`), as a stack's
round is (`tooLargeToAsk` in `lib/core/review/ask/prompt.ts`),
which reads several changes and says to ask about fewer.

Every participant reads a change a stranger may have written, so
each runs under `PI_SANDBOX=strict` and loads the sandbox file
interceptor and the secret scrub, whatever its round. Its file
tools reach only what a fenced command could, and a credential
its tools turn up is scrubbed before a finding could quote it
onto the change. The setting is given to each run, wrap-up and
resume as it starts, never read from a run saved before.

## Word of a Change, Not a Look

A `review_see checks` watch and the look at changes sent to a merge
queue both wait on a change's forge, and each read it on a clock: the
watch every half minute for up to two hours, the look every five
minutes for up to a week. Where the machine's node senses changes,
each asks it for word of its change instead, through the session's
sense watcher (`lib/mesh/sense-watch.ts`, found on pi's bus), and
reads the forge when the node has word: the watch once the change's
checks no longer run or it is no longer open, the look once it is no
longer open (`lib/mesh/sensed-change.ts`). Both still look on a slow
clock, ten minutes and half an hour, as a fail-safe for word that
never came. Once word says a look is worth making, the forge may be
a moment behind the node, or the read may fail: the watch then looks
every half minute until it settles or word says the checks run
again, and the queued change is read at each five-minute look until
it lands or word says it is open. Word of one queued change reads
that change alone, never those no node tells of.

A change is named to the node by its provider, the changes facet's
`unit`: `changes/github.com/OWNER/NAME/NUMBER` for GitHub. A
provider that names none, a node that keeps no tray or refuses the
sense, and one that stops answering each leave the watch looking as
it did before. So does a reload, for a watch begun before it: the
watcher ends with its load.

## Waiting Through a Move

A detached round and a `review_see checks` watch both wait on work
outside the pi, so a move to a host (`/host`, or a wave) carries
them rather than waiting them out. The old pi stops looking and says
nothing; the host's review-integration takes each up under the job
id it had, on the `jobs:take-up:v1` bus (`lib/jobs/take-up.ts`).

- **A checks watch** is carried as its target, and the host binds
  it again through the provider that serves it. It keeps the start
  it had, so the two-hour cap holds across the move. When nothing
  there serves the change, the watch ends saying so.
- **A round** is carried as its run id, its reviewers and when it
  started, whose supervisors already outlive the session. The host
  watches the same run record and says when to collect, and the
  session's running note says the round since it started, not since
  the move.
- A watch from a caller that names no target, or a round with no
  reviewers named, still holds a move, as "a review watch".

## Configuration

The `review` section of
`~/.config/pi/agentic-harness.pi/config.json`:

```json
{
  "sections": {
    "review": {
      "repos": [
        { "match": "quay/world", "providers": ["meteorite", "github"] }
      ],
      "references": [
        {
          "pattern": "^cr/(?<repo>[^/]+)/(?<id>\\d+)$",
          "provider": "meteorite"
        }
      ],
      "posting": {
        "own": ["my-agent[bot]"],
        "authors": [
          { "author": "a-colleague" },
          {
            "author": "another",
            "repos": ["quay/world"],
            "paths": ["areas/platforms/their-project"]
          }
        ]
      }
    }
  }
}
```

`repos` pins a repo to providers in preference order, skipping
any that are not registered, which makes a mapping safe to write
before the provider ships. `references` teaches the substrate a
URL or short form no provider recognizes. Neither is required,
and nothing defaults: an unrecognized reference comes back as a
refusal naming the knob that would fix it.

`own` lists the repositories that are the person's own beyond
those their account owns, each as `owner/name` or as its whole
key (`github:owner/name`), in any case: a change there is opened
for review or marked ready with no council of ours started. An
entry written `{ "repo": "owner/name", "paths": ["a/folder/"] }`
keeps that to changes wholly under those paths, and to `ready`.
A list with an entry that doesn't read, as one with a key
misspelt or with no paths, is read as none.

`posting.own` lists the accounts, beyond the one signed in, whose
changes are the person's own: each a name as the host gives it,
in any case. A change one of them wrote is posted on and acted on
as the person's own. A list that is not all non-empty strings is
reported and read as none. Never list an account that other
people's agents open changes under too: every change it wrote, in
every repository, would then be the person's own for every act,
with no line of theirs. A change of such an account is acted on by
the line the person types.

`posting.authors` lists the authors whose changes a session may
post on in the person's name; nobody's but their own where it is
left out. `author` is as the host names them (a login on
GitHub), in any case. `repos` narrows an entry to the
repositories it names, each by its whole key
(`github:owner/name`) or by `owner/name` alone, in any case,
and `paths` to changes whose every touched path, a moved file's
old place too, lies in or under one of its folders; a change
that strays outside, or shows no paths, is not covered, and its
refusal says so. An entry that doesn't read, or that names a
key other than these three, is reported and dropped, never read
as wider than it was written, and a refusal names what was
dropped.

### What a Repo Says Before a Merge

`merge.gates`, in the package config's `sections.review` as every
snippet here is, names, by repo key, a command `review_offer merge`
runs before it asks to merge, with the head's full sha as its last
word, in the change's local checkout (or the `repo` the call names):

```json
{ "merge": { "gates": { "github:Jitsusama/core.nix": "merge-net ready" } } }
```

Exit 0 lets the merge go on. Any other exit refuses it, with what
the gate said; so does a gate that isn't on the machine or runs past
its time, since a gate skipped whenever it breaks guards nothing. It
came of four checks going red on core.nix's main on 8 November, each
from a branch that built before rebasing.

A repo this machine's config names no gate for merges with none
run, and says so twice: on top of what the person is asked, and in
the answer, after the commit it merged at or the word that a queue
took it: "No merge gate is named for `github:Jitsusama/core.nix` on
this machine, so none ran." Its details carry `mergeGate: "none"`.
A gate is named per machine, under the repo's key as the sentence
writes it, so a machine laid without the entry otherwise merges
unread in silence. On `github:`, which reads a repo's name without
case, a key that differs from the repo's only by case names the same
repo; two such keys that say the one gate are read as it, and two
whose gates differ are refused, since which is meant can't be told.
Other forges are read letter for letter. Settings out of shape
refuse the merge too, whatever repo is merging, never read as naming
no gate, so a slip of a key doesn't leave every merge unread: a
`review` section that is no object, or written at the file's root
rather than under `sections`; `merge` in another case, or `gates`
written straight under `review`; any key under `merge` other than
`gates`; and a key under `gates` with no forge before its colon or
with space around it, which can name no repo. Each refusal names the
file to mend. The file is read by every session on the machine, so a
key a later version reads under `merge` refuses merges in sessions
still running this one until they are reloaded.

Once the backend has answered that it merged a change, or that its
queue took it, the answer says so whatever follows: where the
attachment then can't be let go, or the change can't be noted as
queued, that is said after, with what it leaves to do, and the
details carry `stillAttached: true` or `noted: false`; the landing
is said on the bus all the same. So a merge the backend said went
through never reads as one that failed. A backend whose own answer
is lost after the forge merged still reads as a failure: read the
change to see.

A merge that asks for a `method` hands it to the gate in
`REVIEW_MERGE_METHOD`, and a merge that asks for none runs the gate
with that variable unset, so one left in pi's own environment never
reads as asked; merge-net reads it to merge each rider as asked. On
a `github:` repo a method other than `merge`, `squash` or `rebase` is
refused before the gate runs, since those are the only words its gate
acts on; another forge's gate is handed the method as asked, text a
model wrote, which that gate must treat as untrusted. A blank method
is none. With none asked the backend chooses (GitHub by the repo's
settings), so a gate that merges should take the same default as the
repo, not guess one. The gate runs before the person confirms, so a
gate that merges as it runs acts on a method nobody has approved yet.

A gate has five minutes unless it names its own, from 1 to 180:

```json
{ "merge": { "gates": { "github:Jitsusama/core.nix":
  { "command": "merge-net ready", "minutes": 30 } } } }
```

core.nix's gate builds the merge's net, about 13 minutes on 21
November, so the five minutes refused every merge there as late.
A key the gate doesn't read, such as a misspelt `minutes`, refuses
the merge rather than leaving the gate five, and a package config
that can't be parsed refuses every merge rather than reading as no
gate. A gate past its time, or a call stopped while it runs, ends
with everything it started; a gate exiting 124 or 130 itself is a
refusal like any other. Once the gate passes, the head and where
the base is on origin (`git ls-remote` in the checkout) are read
again, and a merge whose head or base moved while the gate ran is
refused: two gated merges overlapping would otherwise land a pair
nothing built. A backend that doesn't report the head can't be
gated, and says so before the gate runs. A push during the
confirmation after the gate is left to the backend's own guard:
the merge is held to the head the gate was handed. No backend
guards the base, so it is read once more after the merge is
approved, and one that moved meanwhile is refused too.

A forge that lands a change through a queue, such as Delta's Merge
Garden, puts it onto main's newest tip itself and runs its own
checks there, so comparing the base guards nothing; on World, whose
main moved 40 times in 140 seconds on 23 November, it would refuse
nearly every merge. Such a gate says its base is queued, and its
base is neither read nor compared, while its head is read again as
any gate's is:

```json
{ "merge": { "gates": { "delta:quay/world":
  { "command": "zone-gate ready", "base": "queued" } } } }
```

Only a forge known here to land every change through a queue may
say it, and today that is `delta` alone. On any other the gate is
refused as unreadable when a merge is asked, since the base its
gate read may be the one the change lands on. A queued change that
names no base is still refused.

A gate may fetch nothing and read the head from the checkout alone,
as one on a person's machine does, where a fetch pulls a large
repository's new history over their own line. Its refusal of a head
the checkout lacks says nothing of the change, so a refused head is
looked for in the checkout, by git told to fetch nothing, and where
it isn't there the refusal says so first: the merge goes to a
machine whose checkout holds the head, as a cloud room's does, and
is not got past by fetching here. On 7 December such a refusal read
as the gate's judgement and was got past by that fetch, over a home
line.

### The Person's Own Repositories

The wait for a council of ours is about asking other people to
look. In a repository of the person's own nobody else is asked,
so there `propose` without `draft`, `propose-stack` and `ready`
wait for none: the writer merges once its checks pass, and a
council reads the change after, its findings the next change
(`own.ts`). A repository is the person's own when its owner is
the account signed in to its host, or when `review.own` lists it.
Naming reviewers, there too, asks other people and still waits.

An entry of `review.own` may keep a repository to paths, for the
person's own corner of one an organisation holds. Then `ready`
waits for no council only where every file the change touches, a
moved file's old place too, lies under them; a change that
touches anything else asks other people and waits, as does one
whose files can't all be read: a diff refused or late, or a file
that shows no path. A list that doesn't read lifts nothing, and
the wait then says so. Proposing there still waits unless it
is a draft, since only a change already put up is read against
paths.

### Councils Mirrored From Another Machine

Proposing or merging waits for a council of ours. A round run on
another machine counts once its ledger is mirrored here, in the
review state's `runs-from/<node>/*.json`: the files of that
machine's `review/runs`, on local disk. The harness only reads it,
and only when this machine's ledger has no council for the change;
a unit outside the harness fills it. A refusal names the mirrors it
asked and any it couldn't read. Whatever fills the folder is
trusted as this machine's own ledger is.

### A Change the Checkout Doesn't Hold

The gate reads a change's commits from a checkout: the one `repo`
names, the repository's own, or the folder the session stands in.
Where that checkout can't read the range, as for a change
proposed from another clone or asked about in a folder that is
some other repository, the change's host is asked which commits
it holds (`commits` on a provider's changes; GitHub lists a pull
request's, at most 250). The change then goes through when a
council held on the change alone read one of them. A council
held on a bare range, or on another change, doesn't count there:
with no checkout to say which commits the change below holds too,
it would lend that one's council to this. Nor does a round on a
stack, which is kept on its tip with the head of every change
below: a tip that merges into the trunk lists those commits as
its own. Such a round still counts for the head it read, which
is judged before the checkout is. The host is asked only once a
council held on the change is on the ledgers, since nothing it
lists could let the change through otherwise, and the refusal
says how many commits it listed, never that the change holds no
commit a council read. Nothing is fetched or written. Where the
host has no such reading, can't be asked or lists none, the
refusal is the checkout's own, push the branch or pass `repo`,
and says the host was asked and what came of it. On 8 December a
move to ready the person had asked for was refused this way from
a folder that held none of the change's commits.

### A Round's Tree Is Given Back

A round reads a snapshot cut at the commit under review, and the
session that asked holds it like any tree it asked for. The call
that runs the round gives it back as it ends, however it ends, so
a session that runs rounds all day doesn't hold a tree for every
head it asked about. A round handed to a job after a minute is
still that call, and its tree goes back when its reviewers have
ended. What stays held:

- a started round's tree, since `start` answers at once and its
  reviewers read on; it goes back when the session ends;
- a tree that stood before the round asked, held by this session
  or left by an earlier life of it;
- a tree the session asked for again by another road, or was sent
  to by path, as attaching a change that names it does, while a
  round read it; listing the session's trees is no ask, and keeps
  none;
- a tree another round of the session still reads, until the last
  of them ends;
- a tree that went under the round, as a sweep takes one, and was
  cut again by another road;
- a tree left while any ask of the session for a tree is under
  way, since that ask may be handed it.

Which is which is counted, not dated: the working layer counts
what the session's asks made of each cutting of a tree, the rounds
count their own, and a tree goes back only where the two agree.
The count is the session's, so it holds through the session
starting again in its process while a round reads on. Keeping a
tree too long is what happened before; letting one go under a
reader breaks it, so the tree is judged and marked as leaving in
one step, and an ask made a moment later waits for it to go and
cuts it afresh.

Giving back is the working layer's release, so a snapshot another
session shares stays on disk for it, and a round that was stopped
gives its tree back all the same. The answer waits on it. The next
round cuts its tree again, a judge over a council included. A
give-back that fails is said at the end of the answer, with the
`work` release that does it by hand; the tree then stays until
that release or the session's end.

### Slow Calls Written Down

Every git and gh command the review tools run, every read of the
ledgers above, and the own-council gate as a whole, that takes five
seconds or more leaves one line in the review state's
`slow-calls.jsonl`: when it began, what ran and where (its first
eight arguments), how long it took and its exit code. A gate that
takes minutes to refuse then names the call that took them, or
shows its own time where many short calls did. A URL's user and
password, and anything shaped like a token, are taken out of the
arguments first. Nothing fast is written, and nothing is added once
the file passes 4 MB.

### How Long a Round's Transcripts Stay

Each round's reviewers leave their transcripts under the review
state's `transcripts`, megabytes apiece, and a session's start
sweeps them, awaited by nothing:

- a round open on a ledger stays until it is collected or stopped,
  since until then these files are the only copy of what its
  reviewers said;
- any other round goes a week on, finished or not, and a finished
  one sooner once a hundred newer finished rounds stand.

The week is read from the round's own folder, whose time moves
when a reviewer's folder is made or removed in it: the round's
start, in practice, and never a reviewer's later writing.

An unfinished round on no ledger was kept four weeks, as one
somebody might still recover. A round is recovered through its
ledger entry, and one open there is kept anyway: 249 of one
machine's 289 rounds on 10 December were unfinished and on no
ledger. What the shorter wait costs is a reviewer's transcript
that never finished, kept for whoever asks why, three weeks
less; a round collected after its week loses it at that start.
Nothing is swept while a ledger can't be read, since the rounds
it holds open can't then be told apart.

A sweep takes a bounded amount, the oldest first: once what it has
removed reaches 20,000 entries or 256 MiB it stops, and a start an
hour on or later takes up the rest. A stamp beside the rounds,
`.runs-swept.json`, holds when the last one began, and a start
inside the hour after that sweeps nothing. So a round past its week
may stand an hour longer, and a backlog goes over as many starts
as it has sweeps' worth: no timer runs one, only a session's
start. Processes that start in the same instant each read the
stamp before either writes it, and each may take a sweep's worth.

### When a Queued Change Lands

A merge that lands at once is said landed then, so the mesh keeps
it in the session's presence and its landings record. A change sent
to a queue lands later: a `review_offer merge` the backend answers
as enqueued, or a `review_say` comment of `/merge`, which is how
World's changes merge. Each is noted for the session that sent it,
looked at every five minutes, or on the node's word where it senses
the change (above), and said landed once it shows merged,
or closed once it shows closed; one still queued after a week is
let go. On 8 November the record held 320 landings and none of
World's.

### Who a Round Asks

A round works with no `ask` subsection at all. It then asks the
built-in roster: four reviewers, `correctness-and-tests`,
`test-skeptic`, `security-attacker` and `operational-safety`, and
a judge. Four lenses that each look for something different, and
small on purpose: a bigger council is a choice somebody makes.

Anything written under `ask` replaces it, and the roster is
chosen in layers, first match winning:

```jsonc
{
  "ask": {
    "sets": {
      "deep": {
        "reviewers": [
          { "persona": "correctness-and-tests" },
          { "persona": "architecture-hawk" },
          { "persona": "intent-fidelity" }
        ],
        "judge": { "id": "judge" }
      }
    },
    "quests": { "QEST-20261012-9JKNEV": "deep" },
    "projects": { "github:Jitsusama/agentic-harness.pi": "deep" },
    "reviewers": [{ "persona": "correctness-and-tests" }],
    "maxReviewers": 8
  }
}
```

| Layer | Chosen when |
|---|---|
| The round's `set` | The call names one; `built-in` names the package's own |
| `quests` | The session has that quest loaded |
| `projects` | The change belongs to that repository |
| `reviewers` and `judge` | Written straight under `ask` |
| Built-in | Nothing above applies |

Every answer says which layer chose, and `review_ask roster`
lists the choice, every set and its size. A project's set is
named here, by repository, rather than in a file inside the
repository: a file there is one the change under review could
edit.

A participant with no `model` runs on the session's model, written
out at dispatch, so a reviewer never silently falls back to pi's
`defaultModel`. One with no `thinkingLevel` thinks at `high`. A
round that would ask more than `maxReviewers` reviewers, eight by
default, is refused with the count and how to raise it.

A machine that should run no rounds of its own says so in
`notHere` under `ask`, as words naming where rounds run. A council,
stack round or critique asked there whose reviewers would run on that
machine is stopped at once with those words. One sent to a room
starts.

A round starts when it is asked. It waits on no other round, no gap
between starts and no reading of the machine, so rounds run side by
side. Until 4 December 2026 each round took a place in a line and
started once it was first, a gap had passed and the machine read no
memory or CPU short. That held rounds on machines with room for them:
755 of 773 starts waited a minute or more on 30 November, and on
4 December a round waited five minutes on a Mac's memory while Joel
watched. He ruled the waiting out that day. A machine that can't
carry its rounds sends their reviewers to a room (`room` under
`review`), and `notHere` turns rounds away from it outright.

A round whose reviewers run here still reads the machine once as it
starts, and its answer says what read short, so a machine that slowed
can be told why. On Linux that is the kernel's memory `full avg60` at
5 or more, `MemAvailable` under 16 GiB (half of all memory on a
machine with less than 32 GiB), or CPU `some avg60` at 20 or more on
the agents' slice or 2 or more on Joel's app and session slices, read
from `/proc/pressure`, `/proc/meminfo` and each slice's
`cpu.pressure` (`lib/internal/machine/room.ts`). Where a slice
can't be read, the machine's CPU `some avg60` reads short at 40. The
`MemAvailable` floor is read after 4 GiB is kept back for each round
still young, since its reviewers may not have loaded yet: a start
claims its round under the transcripts' `starting` as it takes it,
and the claim counts as a young round until its own round's folder
comes. A claim whose process is gone, that says it was taken more than
5 seconds ahead of the look, or with no folder 5 minutes on, counts no
more, and a round that gives its start back drops its claim. A Mac
keeps none of those figures, so it reads the rule the machine queue
reads there (`lib/core/review/ask/mac-room.ts`): short at the
kernel's warning pressure, after a swap-out within the last minute, or
with under 35% of its memory available. It reads only
`/usr/sbin/sysctl` and `/usr/bin/vm_stat`, each apart and without
blocking. A reading that fails says nothing, and holds nothing.

Four settings no longer do anything, and may be taken out of a
config: `startSpacingMinutes` under `ask`, and `roundsAtOnce`,
`youngRoundGB` and `freeFloorPercent` under `mac`. So does a mark
in the `urgent` file beside the record of starts.

A round that was already waiting when this install came keeps the
rule it loaded, and reads those settings still: it spaces itself from
the newest start, and every round started here moves that on, so it
waits longer rather than shorter. Ask it again from a session that has
loaded this install, which replaces the waiting ask, and take the
settings out only once no session runs the older one.

The record of starts (`line.json` beside the council-starts state)
keeps what a round still needs of it: its place from the moment it is
asked, so a round that fails before it opens stays there as failed
with why, and whom its start is owed to, who is told once if it fails
or comes past its promised time.

Persona charters are read from your persona directory first and
then from `personas/` here, which ships seven: the four above,
`architecture-hawk`, `clean-design` and `intent-fidelity`. A file
of yours with a built-in's name replaces it.

### What Bounds a Reviewer

The `ask` subsection holds three durations, in milliseconds, and
they answer three different questions:

| Key | Default | What it decides |
|---|---|---|
| `backstopMs` | 45 min | When a reviewer is stopped regardless |
| `idleMs` | 15 min | How long it may say nothing before it is wedged |
| `answerMs` | 5 min | How much of the backstop is kept back for its answer |

Only `idleMs` is a liveness guard. `backstopMs` is a last resort
for a reviewer nothing else will stop, and using a wall clock to
answer the liveness question is what killed working reviewers in
six consecutive rounds.

`answerMs` is the one that is not a limit. It is carved out of
`backstopMs` rather than added to it, so a reviewer with the
defaults investigates for forty minutes and is then asked, with
five minutes in hand, for what it has. Whatever is reserved is
what the wrap-up is allowed, so raising it buys a longer answer
and costs the same amount of investigation.

Zero switches it off: a reviewer then runs to the wall and is
asked afterwards, on time nobody budgeted, which is what this
did before the reserve existed. It is the only clock here where
zero is honoured rather than read as a typo, because for the
other two a zero would stop every reviewer the instant it
started.

A reserve at least half the backstop is ignored rather than
honoured, since a reviewer asked to wrap up before it has read
anything has nothing to wrap up.

### Clocks One Reviewer Keeps

The three above bound the round. Any of them can also be written
on a participant, and that one is then bounded by its own:

```jsonc
{
  "reviewers": [
    { "id": "hawk" },
    {
      "id": "opus",
      "model": "anthropic/claude-opus-5",
      "thinkingLevel": "xhigh",
      "backstopMs": 5400000
    }
  ]
}
```

A single number for a whole fan-out has to be sized for its
slowest member, so a roster mixing a small fast model with a
large one at high thinking either holds slots the fast reviewers
do not need or cuts the slow one off mid-thought. Each clock is
taken on its own: moving the wall for a reviewer with a lot to
read leaves its liveness guard where it was.

The same three can be passed per round through `who`, which is
the adjustment somebody makes right after being told a reviewer
ran out of time. A clock that could not be used is refused where
it is written rather than dropped, on either road.

## Registering a Provider

A provider registers over the event bus, so it can live in
another package entirely:

```ts
import {
  REVIEW_READY,
  REVIEW_REGISTER_PROVIDER,
} from "@jitsusama/agentic-harness.core/review";

// Both directions, so load order does not matter.
pi.events.on(REVIEW_READY, () => {
  pi.events.emit(REVIEW_REGISTER_PROVIDER, myProvider);
});
pi.events.emit(REVIEW_REGISTER_PROVIDER, myProvider);
```

A provider that specializes in one repo should claim at a lower
priority number than the generalist it needs to beat.

## Using the Substrate From Another Extension

A consumer needs the same two directions, for the opposite
reason. The bus does not replay, so an extension that loaded
after this one missed the announcement and cannot tell that it
happened. Asking is how it catches up:

```ts
import {
  REVIEW_READY,
  REVIEW_REQUEST_SUBSTRATE,
  type ReviewSubstrateApi,
} from "@jitsusama/agentic-harness.core/review";

let substrate: ReviewSubstrateApi | undefined;

pi.events.on(REVIEW_READY, (api) => {
  substrate = api as ReviewSubstrateApi;
});
// In case the host was already up when we loaded.
pi.events.emit(REVIEW_REQUEST_SUBSTRATE, undefined);
```

Take the engine from the api rather than building one. A private
engine sees only the providers it registered itself, so a
provider that arrived over the bus would be invisible to it, and
that provider is usually the whole reason the consumer cares.

```ts
const engine = await substrate.engine();
const bound = await engine.resolve("Harbour/world#2000970");
const threads = await bound.conversation?.threads(bound.target.change);
```

Two narrower questions are answered on the bus without the
substrate. Before a branch is published, the working layer asks
whether its change is queued to merge (`guard-publish.ts`). Before
a look goes on the person's list, the mesh asks who wrote the
change a URL names (`authored.ts`): the host that claims it reads
the change's author and the account signed in there, and a change
that account wrote is one of the person's own sessions'.

## Folders

- `personas/`: the persona charters the package ships, one
  Markdown file each. Every `.md` in it is read as a charter, so
  what the folder holds is said here rather than in a README
  there.

## Joy

The renderings use one glyph per concept, always the same one,
so the eye learns a vocabulary rather than decoding a new rebus
each time: 🌐 target, 🪜 stack, 🧵 thread, 📌 finding, 🎭
verdict, ✨ lands, 🌥 lands differently, 🚧 will not land, 📜
document.

None of them reach a forge. What gets posted is someone else's
surface.

[substrate]: https://github.com/Jitsusama/agentic-harness.core/tree/main/review
