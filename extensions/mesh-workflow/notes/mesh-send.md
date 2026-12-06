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
With `realm`, it goes into that realm through the node
instead, if the node has a flow there (see Flow in [the map](../README.md)): refused
here, naming the realms it may send to, when it has none,
and refused with the node's why when the node won't carry
it. A peer
reads what it writes to: sending to a named group it does
not hear joins it, so the answers reach it. `re` names the
message it answers and `supersedes` one of this peer's own
it replaces, each by its id or short id. With `re` left out,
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
out and said. Five sends are refused for what they say: one to the home of a
peer that stopped this one (see [Stop](stop.md)), and a question to the
orchestrator that asks for the person's hands (a touch, a
paste, a sign-in, a sitting) without a line "his acts: N;
the fewest: M", with a reason when N is more
([`joels-hands.ts`](../joels-hands.ts)). One sitting on 14
November spread a paste over four approvals, uncounted.
And an orchestrator's pivot or question that limits a
verdict in the person's name (approve, block, request
changes, comment-only) without its source: his words
quoted just after his name, a message id, a standing rule
on something, a document or a skill by its name, or an
owner's ruling by address. A question, a draft review and
an outright ban on posting are left alone
([`unasked-limits.ts`](../../../lib/orchestration/unasked-limits.ts)).
On 16 November one told a review cell to post no approval
or block, which he had never asked. And a question to the
orchestrator asking for an act of his (a post, a review, an
approval, a merge) that its record already says is done:
the pull request or Slack place it names is read, each
probe within five seconds, and anything unread lets the
question through
([`done-acts.ts`](../../../lib/orchestration/done-acts.ts)).
On 16 November at 19:24 he was asked to post a draft he
had posted at 19:18. And a message stating why something
happened as settled fact, with no test behind it, here or
into another realm: the classifier judges each paragraph
and list item, after the refusals read from the message and
where it goes, and the send is refused, quoting what it
found, under the `untested-cause` guard
([`claims.ts`](../../../lib/prose/claims.ts)). A hold, and a
send ending one by answer or replacement, go unjudged,
since they must arrive on time. Finding the classifier and judging the parts take at
most 2.5 seconds each, so this check adds at most about 5
to a send. By default it redirects, so the same message
sent again to the same peers gets past it; the node across
a realm can still refuse it after that. No group holds it,
so setting `send` leaves it as it was, though setting
`form` or `all` reaches it. With no classifier nothing is
judged, and a `mesh-unjudged` entry in the session's log says
why, once for each kind of reason a session meets, with the
first line of what went wrong, its secrets scrubbed, as it
does for a slow or failing classifier or a text past 12
parts. A paragraph past 2000 characters is judged in
stretches of 2000, each a part; past 12 parts the
neighbours shortest together are joined, up to 2000
characters each, only until 12 are left, and a text
still past 12 has its first 11 and its last judged, its
middle not. A send the classifier judged in full lets each
be said again.
With the guard off a message is still judged and the person
shown what it would have refused. So every message's text goes to the
classifier's provider, one to a single peer's address or
into another realm too, which the peer hearing it never
judges; `PI_MESH_CLASSIFIER=off` stops that, with the
judging (see [Attention, Never None](attention.md)). On 20 November an untested cause went
from a cell to the orchestrator to the person, who knew it
was wrong.
