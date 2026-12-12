# `show_person`

`show_person`: point the person at something to look at (a pull
request, a page, a file, a diff, a terminal) rather than open it.
Each look is a file of its own in
`~/.local/state/pi/agentic-harness.pi/looks/` (`lib/mesh/looks/looks.ts`),
naming its session, what it is, what happened, why it matters to
him, the act on his button, and what follows each choice, which
the launcher shows and marks opened or cleared. The record keeps
version 1's why and ask too, made from those, for readers that
read only them. A look is refused that names a message's or
quest's id, a session's address, a path or code, or runs past its
limits, since he reads it hours later without the agents' context.
A look of any kind at a change the session or its quest proposed
is refused too, since he reviews no change his sessions put up
(24 November). What was proposed is read from the session's log and
from a record kept per quest beside the looks, written as
review_offer says each proposal on the bus, so a rollover, a /tree
or a codemode proposal is still caught; URLs are compared by case,
scheme, `www.` and `.diff` or `.patch` alike
(`lib/mesh/looks/own-changes.ts`). Since a hosted conversation
keeps only what came after its last compaction, the change's host
is asked too, over the bus (`lib/internal/session/authored.ts`),
answered by the review integration: a look at a web address is
refused when the account signed in to its host wrote the change,
which every session proposes under, so one opened with
`gh pr create` is caught as well. It is refused when the host can't
say who wrote it, and a pull request look is refused when nothing
answers within 20 seconds. Nothing here removes a look. A refusal
is answered with "Nothing was added." first and the refusal after
it; one for a part the look lacks or says another way than it is
laid out (its title, what happened, why it matters, its act, its
choices and what follows them), for running long, for naming what
he can't place or for what it opens ends on the call that takes
the look, naming the part to change, and one for a session's own
change ends on the calls that review it; where this pi keeps no
look list, or a taking back finds no look, the answer says who to
tell or what to send. The refusals of a look said in its first
form, which no session says through the tool, end on their rule.
Each refusal leaves a line in its quest's `harness.log`,
`show_person refused:` and the refusal's first clause, which holds
the rule and no word of the look, so which are met most can be
counted (`tools/look-refused.ts`). The line is written when a run
ends, never before the answer, and a refusal met again before
then adds to its line's count; a quest whose log can't be
written is tried once a run, so a held lock costs the run's end
one wait, and a session on no quest leaves none. A look
says whether it `asks` for
something back: it does when it has choices, wants his own words,
or has an act other than Just See, and a look kept without the
field counts as asking. Each names its `cell`, its session's own
address, which no other session on its quest shares, for the
launcher to read the cell it leads to rather than search every
session, which it doesn't yet; the cell stays once that session
ends, and the launcher's agents daemon is to lead an ended cell to
its quest's own session. Pointing again at the same
thing, from the session or another on its quest, replaces the look
in its place, naming the cell of the session that pointed last,
the older one's id and time kept: a pull request's tabs, a diff of
it and a fragment fold to the pull request, a page's fragment to
the page, and looks given the same `thread` fold whatever they
open; titles never fold, and any other look folded resolves as
"replaced". A look standing, waiting or opened, at a change
resolves itself, with `how` and `resolvedAt`, when a session
merges or closes that change through `review_offer`; its session,
or a later one on its quest, takes it back with `withdraw` once it
no longer applies ("taken back"); and it goes when its quest
concludes or retires ("its quest ended"), as that session ends it
or, from any session, within a minute. A look that asks nothing
back resolves as "seen" within a minute of the person opening it,
and carries an `expiresAt` a day after it was pointed at: past it,
a session of its own or of its quest marks it `expired` and tells
its agent which went ([`looks-clock.ts`](../looks-clock.ts)). A look that asks for a word back names its `choices`, at
most four short labels, kept as `choices: [{value, label}]`; the
launcher answers it with the steer act `answer` (see [A Steer's Acts](steer-acts.md)), and the
session resolves it ("answered: <label>", with `answer` and
`answeredAt`) and tells its agent what he picked. A look pointed
at again keeps its id and its place, so its record counts which
showing it is (`raised`), and an answer naming the showing it
read is taken by no later one. A session carried to another
machine takes its own standing looks with it: its done file names
the newest sixteen, and arriving writes each into the looks folder
there before its log is placed, as a record of a look's own parts:
held to what a presence would say of it across machines, to words
drawn whole, to an id of a look's shape, and to the carried
session's own quest and cell (`lib/internal/carry/looks-along.ts`).
A session whose log rolled over into a fresh one holds the looks
it pointed at before as its own: its start on the fresh log
writes each one still standing over to name its new id wherever
it named the earlier one, its own id and place kept
(`lib/mesh/looks/handed-on.ts`). That is its session and cell; its
address, where the session signed as itself; and what it opens,
where it is a look at the session's own window. So it says them,
takes them back, replaces them and carries them as any it pointed
at since, and a question it parked before the roll is taken back
as it carries on, as one parked since is, where the handing on has
landed by the turn that carries on; a turn that begins before it
leaves that question standing, as the taking back is tried once.
The start does not wait on this: the folder is listed off the
thread, each look's file is read again as it is written, so one
he answered or cleared meanwhile is left as he left it and one he
only opened is handed on opened, and only the session's first
word of its looks waits. A look that can't be read or written
over, as one whose file reads torn can't, stays the earlier
session's and is tried again each minute while the session runs
on this log, by its looks clock, and stays for good once the log
rolls over again; so is every look where the folder couldn't be
listed. The session is told how many stayed, or that none could
be read, once, and of each later try that made any its own, in
messages that begin no turn, where it still stands once the
handing on ends. A try lists the folder, its names twice, and
reads and writes each look still left, on the thread; none is
begun while one is out, and none once a try finds no look left.
One out as its clock is replaced still writes, and says nothing.
A fork takes none of its source's, though it copies a roll's
record from a source that rolled over: its log's header names
the log it was made of, not the one that rolled. A look pointed
at after the roll, by the earlier log opened again, stays that
session's, though one it points at again in a place from before
the roll keeps that place's time and is handed on again at the
fresh log's next start, or at its next try while any look
stays. Nothing is handed on where the roll's record says no time
or the log no header, nor to a hosted conversation holding only
the kept view of a log that rolled over, whose record there
names the log itself. The look on the machine it left
resolves, as "its session ended", once a turn of that machine's
looks clock, at most one every five minutes, hears the session's
presence on another machine say it; the carry's own leaving takes
none. A carry closes its session on the machine it leaves, which
that machine then hears as it hears any ending, so the clock asks
the carry's records before it takes a look of a session found gone
or unheard ([`closed-here.ts`](../../../lib/internal/carry/closed-here.ts)): where a carry closed the
session there and nothing has started it there since, the look
stays, whether the session runs elsewhere or its carry failed and
it waits to be opened again. Only another machine's word takes it
then: that the session ended there, or that look said as its own.
A session that left by a carry and arrived there again is heard,
until it says anything there, only by its closing as it left, so
an ending said before its newest arrival takes no look either.
And records that can't be read say nothing either way: the look
waits for a turn that can read them.
What that costs: a look of a session carried to a machine this
one never hears, or whose failed carry nobody opens again, stays
until he clears it, as every look that would go on an ending
does while the folder of every quest's scratch is there and
can't be read, or one name in it, a quest's or not, or the
handover below one can't be searched, whichever quest the
session was on; a look whose session's own
carry left a record that is there and can't be read stays as
long; and nothing says which folder or file it is. Each turn
lists that folder once for each session whose look is about to
go. A look just
written by an arrival is ended by nothing another machine said
before it was written, and counts as unheard only ten minutes
after. On a machine
whose node names a worker socket, as a cloud room's does, no
launcher reads its look list, so each look is also raised as an
approval want with its choices, or one saying it was seen, and so
crosses in presence to Needs You ([`look-want.ts`](../look-want.ts)). His pick comes
back as a steer answering the want, which is lowered, and the
session is told what he picked; taking the look back lowers it.
One want stands per kind, so a look that asks something and a
gate's approval waiting beside it say the newer of the two; once
that is answered or lowered, the want says the other again, its
choices with it. A look that asks nothing back stands beneath
whatever asks, the gate's approval or a question, and is said once
that is answered, since a launcher takes a session whose want only
shows something as wanting nothing. It waits the same way beneath
a mark that a panel went unanswered and beneath calls held while he
is away, which he answers at the session itself; the tool's answer
then says the look is kept behind what the session already asks,
never that it is on his list.

A look of kind `file` names a path only its own machine holds, so
the want carries the file's text beside it, as `text` in its look
([`text.ts`](../../../lib/mesh/looks/text.ts)), and a launcher on
another machine opens those words. It carries at most 32,000
characters, the head of a longer file with `cut` said; control and
format characters are dropped but for line breaks and tabs, and a
secret in it is scrubbed as the want's words are, before the cut,
so none is cut in two. The file is read in pi's own process, so it
is read only where the session's own read tool would read it: a
file its fence hides sends no text. Neither does one that is
empty, holds a zero byte or is not UTF-8, and each such look
crosses as it did, with nothing to open. A presence says an
approval at most twice, so it grows by at most twice the text
while the look stands, under 200 KB at the worst, well inside
what a node takes of one presence. A room's session log keeps its
presence at each reload, park and end, the text with it.

A diff named by a path is a file as much, and carries its words
the same way. Beside the words the look says the file's size as
`bytes`, and `binary: true` where it is not text, so a launcher
can say what it can't open rather than open nothing.

Words that are cut are not the file, so the look also says where
the whole of it lies ([`look-copy.ts`](../look-copy.ts),
[`copy.ts`](../../../lib/mesh/looks/copy.ts)): as `copy`, a quest's
id, a path within that quest's folder and the file's SHA-256. A
quest's record reaches the person's machine by the quest's share,
from a machine that holds the quest to write; one that holds it
only to read sends nothing back, and no session sees the share
happen, so the session is told the copy is written here and not
that the person has it. The reader joins the id and the path onto
its own quests folder and opens what it finds only where the hash
is the one said; the look never names a path on the reader's
machine. A file that already lies in a quest's record (its README,
a document, a day of its Journey, an attachment within the limits)
is said where it lies, text or not. Any other is copied whole into
the session's own quest, at `attachments/looks/` under the head of
its hash and one plain name, once however often it is pointed at.

The look's own record keeps the same `copy`, and its session's
presence says it with the look (`lib/mesh/presence-looks.ts`), so
a list of looks drawn from presences on another machine opens the
file as a launcher opens a want's. A presence carries no words, so
a file whose words go whole on its want is kept in the record
too, for the list alone: its want still says no `copy`. The place
is written to the look once its raise has kept the file, and the
presence is said again then; a look he opened or cleared in that
moment keeps none, nor one pointed at again, whose own raise
keeps its own. A presence says a `copy` only for a look that
names a file and only a path the secret scrub leaves as it is,
as a want does. The session is told where the whole of a short
file is kept, or why it is kept nowhere, since the list then has
nothing of it to open. A file that reads as holding nothing is
never copied.
The hash is the session's word: it ties the file to the look and
proves nothing of who wrote the file.

On a cloud room the session then asks its node to share the quest
that keeps the file ([`shared-look.ts`](../tools/shared-look.ts)),
by `mycelium share`, after the look is raised so a slow node holds
no look back, and stopped with the call. The tool's answer says
what the node said: that the machine that made the room takes the
quest up, or the node's own words where they don't say so, with
what asks again and who to ask where that answers the same. An ask
that was refused, went unanswered or could not be run says the
share is not known, never that the quest is unshared, since an
earlier ask may have shared it. Off a room nothing is asked.

A file said where it lies must be one its quest's carrier can
read. The node that carries a record reads it as the quest
folder's group, and a file written for its owner alone, as a
screenshot is, stayed behind unsaid. So where that folder lets
its group in and the group can't read the file, the file is
copied as one outside a quest is, by every guard below, and is
itself left as it was: pi changes no file's mode. A folder that
lets no group in is carried as its owner, and its files are said
where they lie.

The copy is pi's own write, outside any fence, into a folder
fenced commands read and the record carries elsewhere. So it is
made only of a plain file, its path folded as the session's tools
fold one, then found with each link followed and opened following
none; only of text an attachment may be, at most
1 MiB, or a picture by its name, at most 5 MiB, byte for byte;
never of text where the scrub would change a character;
never of one a fence would hide, whatever sandbox the session
asked; only where the session's own write tool may write; through
no link at `attachments`, at `looks` or at the name; looked for
and written under the quest's one lock; and never over a file of
other bytes. What is not kept is said to the
session with why.

The tool's answer tells the session what the person gets: the
words whole; their first 32,000 characters and where the whole
file lies, or why it is kept nowhere and what to point at
instead; or none of it, and that the row leads only to the
session's window, until the person's machine holds the copy. A
page, a change or a diff named by an address not `https` is said
to open nowhere else.

Known gaps. A room that holds a quest only to read sends
nothing home, so its copies are opened nowhere yet, and a room
whose node is from before a session could ask shares nothing; the
answer says so. Nothing
takes a copy away while its quest stands, and since a short
file is copied too, there are more of them. A file written
again after it is pointed at no longer has the hash said, and the
reader falls back to the carried words. The folders are looked at
and then written to, not held open, so a link laid in that moment
is written through.
