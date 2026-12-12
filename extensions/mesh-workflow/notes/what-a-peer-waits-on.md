# What a Peer Waits On

A peer that has asked its person something, is held at an
approval, or ended an unattended run blocked can do nothing
until he answers, and its presence would say only that it is
idle. So while it waits, its presence carries `wants`:

```json
{
  "id": "question@2026-10-22T08:00:00.000Z",
  "kind": "question",
  "since": "2026-10-22T08:00:00.000Z",
  "said": "Which launcher?"
}
```

`kind` is `question`, `approval` or `blocked`; `since` is when
it began waiting; `said` is what it asked or said, on one line
of at most 120 characters. `id` is its kind and `since`, which
stay put while `said` changes with a count of calls held, so a
launcher keys its notice by `id` and posts it once. `asked`, where
there is more to say than the line holds, is the whole of what it
asked, its paragraphs and indentation kept: the reply a run ended
asking or blocked on, the ask tool's questions, or the calls held
while the person was away. It is at most 4000 characters; a longer
one keeps its start and its end, where the questions are, and says
how many characters its middle cut. A credential it quotes is put
out of sight before it is said, since every peer reads a presence.
A reader shows it in full and falls back to `said`; an older
harness leaves it out, and a reader ignores one past 4000. `held`,
present only as `true`, says an `approval` is calls held while the
person is away, which nobody can answer until they are back: a
launcher that rings for an approval can leave it be. It comes and
goes under one `id` as an approval somebody can answer is raised
over it and lowered, and an older harness says such a want with no
`held`. `answer`, present only as `true` and only on a `question`,
says the want is a reply that answered a line the person wrote and
asks only to be read: a launcher can sound it otherwise than an
ask. An ask raised over it is a want begun anew, with a start and an
`id` of its own, and the answer is said again as it was once that
ask ends; a session that asks anything else says that one first. An
older harness, and a session reloaded onto this code and not yet
restarted, says an answer with no `answer`. Each kind stands until it is
settled, and while more than one stands, presence holds the
one that has stood longest. The field is absent when nothing
waits. The desktop reads it to mark a session that wants Joel, and
posts the one notice for it;
a peer can read it, and `mesh_groups` lists it, so none is
waited on as though it were free.

Beside it, `wanting` lists every want standing, oldest first,
each with `forPerson`. Every want is the person's but a secret
ask sent home, which their own machine answers. Until 10
December an orchestrated session's question was listed with
`forPerson` false, as its orchestrator's to answer, and never
made `wants` or the `waiting` state; the person asked that each
session speak for itself, so it is theirs to see whoever is
above the session.

The session says each want as it starts and ends, over the bus
(`session:wants:v1`, see `lib/internal/session/wants.ts`): a
panel left unanswered (after five seconds where somebody may be
at its window, at once where its window says nobody is), calls
held while away,
an away run ended blocked, or a run ending on a question. A
want is never read back from a presence file, only heard from
the process that raised it, so a session restarted waits on
nothing. The mesh listens from the moment it loads and holds
what it heard until its peer is made, since a reload with a
panel still open says its wants again as the session starts.

A session about to rest an unattended run blocked asks what will
wake it (`session:wakers-ask:v1`, see
`lib/internal/session/wakers.ts`), and the mesh names what of its
own is out ([`wakers.ts`](../wakers.ts)): a hold it waits on, a question it asked
in the last two hours that a peer it named has yet to answer, and
a Needs You item it filed that is not yet settled. Away mode sends
a blocked run with none of these, and no job of its own, back once.

A spawn that has its machine's node start a session tells the node
which cell asked, by the address the spawning session signs with.
Only the mesh knows that address, so the spawn asks for it
(`session:signing-ask:v1`, see `lib/internal/session/signing.ts`)
and the mesh says its peer's, read afresh, before the ask returns:
its quest's while it holds it, and its own where another live
session of the quest does.

What a session lands is its status, so presence keeps it
rather than leaving it to be sent. Each change merged through
`review_offer merge` and each plan item ticked with `quest tick`
is said over the bus (`session:landed:v1`, see
`lib/internal/session/landings.ts`), and presence carries the
newest five from the last day as `landings`:

```json
[{ "at": "2026-11-01T15:00:00.000Z", "ref": "agentic-harness.pi#920", "what": "Carry Background Jobs Across a Rollover" }]
```

`ref` names a change as `repo#number` or a plan item as
`DOCUMENT#item`; `what` is one line; an optional `person` says
what it means to the session's person, which a merge carries
when `review_offer merge` is given `person`; and an optional
`url` is where a person opens it, which a merge fills with the
change's web page, since `ref` drops its owner. A ref landing again takes
the earlier one's place, and an unticked plan item is taken back
(`session:unlanded:v1`). Landings are read back from the
session's own presence at start, and from the one it rolled over
from, so they outlast a reload and a rollover. An fyi to the
session heading an orchestration that names one of its sender's
landings, by `#number`, `PR number` or the document's id, reaches
it as a glance unless it answers that session: the orchestrator
can read it in presence instead.

A change merged is also told, once, by the mesh itself, to its
repository's network: `agentic-harness.pi#920` goes to
`#repo/agentic-harness-pi` as one fyi naming the change, what it
is, the `person` line and the `url`, signed by the session that
merged it ([`landing-notes.ts`](../landing-notes.ts)). The sessions working in that
repository are the ones who rebase over it, so they hear it,
rather than an orchestrator above them all; the person reads it
in the launcher's Landed. A ref already in presence tells nobody
again, a landing said before the peer starts is kept but not
told, and a plan item ticked tells nobody.
