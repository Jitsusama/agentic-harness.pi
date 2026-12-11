# `mesh_send`

`mesh_send`: send a message with an intent to the groups
named in `to`, or, with `to` left out, to those routing
picks (see [Routing](routing.md)). It says which peers the message goes
to, which addressed peers have ended or wait on their
person, and which named groups nobody else is in yet. An
address no session in this realm goes by, there or ended,
is left out and said, and a send left with nowhere to go is
refused, since realms are kept apart and nobody would read
it; an answer still goes to whoever wrote what it answers.
So does a send to an address that spoke in this realm within
the hour, unless the node has kept its session as gone for
two minutes since: a presence can be missing for a moment
while its session lives, so such a send is written and said
as read once that peer is back, and by nobody if it has
ended. An answer to a question is held to the same two
minutes. Words that crossed in from another realm don't
count. Where a node keeps the presence folder, as on a room,
a send first reads the folder again, up to four times 300 ms
apart, while an address it may be written to shows no
presence and said nothing lately: the node takes a presence
file away and makes it again while its session lives. A send
that was not sent, for any reason, is the tool's error and
not its answer, with the same words.
With `realm`, it goes into that realm through the node
instead, if the node has a flow there (see Flow in [the map](../README.md)): refused
here, naming the realms it may send to, when it has none,
and refused with the node's why when the node won't carry
it. A peer
reads what it writes to: sending to a named group it does
not hear joins it, so the answers reach it. `re` names the
message it answers and `supersedes` one of this peer's own
it replaces, each by its id or short id. One this machine's
folder lacks, as after the session was carried here from the
machine that holds it, is looked for in the session's own
log (what it was handed in full, glanced or sent), and goes
with its whole id for that machine to match; the send says
so. A log rolled over since leaves older ones out, and such
an id names nothing, as one nobody has. With `re` left out,
an fyi or a finding answers the one question this peer's run
took up that was asked by the peer it goes to, or in the
group it goes to, and says so; with two such questions it
answers neither. Named for more than one place it answers
none either, whatever became of the places, since news told
to several seats is no answer to a question one of them
happened to ask, and it says which question `re` would
name. A send that names no place, which routing places, is
judged by where it goes. An answer that names nothing reads to
every other peer as no answer, so each goes on to answer the
question too. A send is not refused
for a field that doesn't hold: an id nobody has, another
peer's message to replace, or what cannot be a group is left
out and said. Four sends are refused for what they say: one to the home of a
peer that stopped this one (see [Stop](stop.md)), and a question to the
orchestrator that asks for the person's hands (a touch, a
paste, a sign-in, a sitting) without a line "his acts: N;
the fewest: M", with a reason when N is more
([`joels-hands.ts`](../joels-hands.ts)). One sitting on 14
November spread a paste over four approvals, uncounted.
And a question to the
orchestrator asking for an act of his (a post, a review, an
approval, a merge) that its record already says is done:
the pull request or Slack place it names is read, each
probe within five seconds, and anything unread lets the
question through
([`done-acts.ts`](../../../lib/orchestration/done-acts.ts)).
On 16 November at 19:24 he was asked to post a draft he
had posted at 19:18. And a question with a named group in
where it goes, named by its sender or picked by routing: a
question starts a turn in every member of a named group,
whoever else it names, and on 11 December one put to a group
of seven woke each to say it was not theirs. The refusal says
to leave the group out where peers are named beside it, and
otherwise to name the peer that must answer or send to
`need`; it keeps what the send had found by then. A question
under a hold goes where the hold went, a question put right
by a replacement where it went, and the machine's group says
its own refusal
([`askedWhole`](../../../lib/mesh/thread.ts)).

One send goes and is said to its sender: an orchestrator's
pivot or question that limits a verdict in the person's
name (approve, block, request changes, comment-only)
without its source: his words quoted just after his name, a
message id, a standing rule on something, a document or a
skill by its name, or an owner's ruling by address. The
answer names the sentence, for a second message to mend. A
question, a draft review and an outright ban on posting are
left alone
([`unasked-limits.ts`](../../../lib/orchestration/unasked-limits.ts)).
On 16 November one told a review cell to post no approval
or block, which he had never asked. Until 8 December such a
send was refused whole; on 7 December that held back a
pivot carrying a rule of the person's own, a turn lost
while he watched.

A message stating why something happened is never refused
for how it says it. Until 6 December a classifier judged
each send for a cause told as settled fact and refused it
once; in the week before, it refused 2,372 sends in 237
sessions, each a reading said plainly as the writer's, and
none of them a save. The rule is said up front instead, in
the prose standard's Causes Told as Fact, and a message
goes whole.
