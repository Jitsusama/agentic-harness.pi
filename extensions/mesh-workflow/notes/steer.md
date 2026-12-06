# Steer

The person can speak to a session from outside its window, as
the launcher's Steer box does, through a folder per address
under `$XDG_STATE_HOME/pi/agentic-harness.pi/steer/`, or under
the folder `MYCELIUM_STEER_INBOXES` names where it is an absolute
path. A cloud room names one: its node runs as an account of its
own and writes steers there, in a folder its lanes' account
shares, since they can't read the node's home. No session sweeps
that folder's idle inboxes, which are the node's to tidy, and
there any lane on the room can write a steer too, as every lane
runs as the same account: a file
renamed into `steer/<ADDRESS>/` as `<unix-ms>-<random>.json`,
holding `{"text": "...", "at": "<ISO time>", "from": "joel"}`
(only `text` is needed), reaches the session going by that
address as the person's own message. That's a turn when idle.
A session at work reads Joel's talk from the launcher, `from`
`joel`, into the run under way once its current round of tools
ends, as typing in its window does (Joel, 26 November). A long
tool holds it that long, but a call that can move to the
background moves two seconds after it, as for a typed line.
The node's words on his word, `from` `person` (mycelium's
swarm `say`), and words naming nobody, wait for the run to end
unless they hold `"now": true` (swarm `say now`). A peer's or
the machine's words wait whatever they hold, so an agent that
names itself never breaks into another's task; the inbox can't
tell who wrote a file, so a writer naming nobody, or naming
Joel, is taken at its word. Only what runs as the person outside
every sandbox can write one: pi itself, the launcher and the
machine's node. No sandboxed command can, since the agent fence
keeps pi's state folder, the steer folder within it, read-only
(a Mac's fence hides it), and the strict sandbox reaches only the
command's own folder and its own cache and temporary folder, and
refuses a command's folder lying in or holding pi's state. So a
forged `from` is the work of something the person runs unfenced,
which could act as them anyway. Either way it reads as the
person asking from outside the window, to
be answered first in a line or two, since the launcher shows
that first answer; a machine's steer says it isn't the person's.
It isn't a mesh message, since peers read those as
another agent's context. The session takes each file by
renaming it, so it's delivered once, and sets one with no text
aside as `.bad`. It settles which folders it watches at every
look, since a quest's address comes and goes with the quest
([`lib/mesh/steer.ts`](../../../lib/mesh/steer.ts)).

A steer that also carries an `id` (letters, digits, `.`, `-`
and `_`, at most 64) opens a talk: what became of it goes, one
JSON line per change with its `at`, into
`steer/<ADDRESS>/replies/<id>.jsonl`, so the launcher can show
it as it goes and keep its history after the session ends. The
stages are `delivered` (with the person's words, `from` and
`sentAt`), `reading` (its step and how long, at most every 30
seconds), `replying` (the reply so far, at most every second),
then `replied` with the whole reply or `failed` with why: the
run was stopped or wrote nothing. A talk read into a run
already working is replied by the first text written after it,
since what follows is the run's own work; one that starts its
run is replied by its first text too, then again by the last
text that run writes when that differs, and a reader takes the
last. A reply another extension withholds once written, as the
session-ending guard does, is replied again by what stands in
its place, whichever of them pi ran first; a talk it closed
opens again, and one the stand-in reaches stays open, so the
run's next text replies it, unless a newer talk has opened
since. Only the run under way's talks are matched. A reply so far
is said again only once it changes. A quest or document that ends
afterwards, before the next talk opens, adds `came`, such as
`{"stage": "came", "what": "plan concluded", "ref": "PLAN-..."}`.
A replied talk gets `over`, with `why`, once the session moves
on from it: a newer talk to its address is replied (`a newer
talk was answered`), even after a reload or a rollover, or it
ends for good (`the session ended`), when pi quits with no park
or restart in place to bring it back. Its own work carrying on
doesn't count, nor does a reload, a park or a rollover. The
desktop appends `{"stage": "read", "by": "..."}` once the person
has read the reply; no session writes it. A steer that answers
an earlier talk in place carries `re` with that talk's id, and
its `delivered` keeps it. Each line is one object tagged by
`stage`; fields are only added, never renamed or retyped, so a
reader passes over what it doesn't know.
An inbox keeps its talks for 90 days or its newest 500,
whichever keeps more, pruned as each opens
([`lib/mesh/talk.ts`](../../../lib/mesh/talk.ts)).

A steer may instead carry an act ([A Steer's Acts](steer-acts.md)),
and one act comes from elsewhere ([An Ordered Carry](ordered-carry.md)).

A parked session reads its inbox only as it wakes, and `close`,
`carry`, `ordered-carry`, `move` and `resume` wait on it running
(a paused session that parked is paused still, and only a running
one lifts that). So each session, as it looks
about itself every minute, asks the holder of any parked peer
whose inbox holds one to wake it, as a sender does for a message
that would give it a turn ([`lib/mesh/parked.ts`](../../../lib/mesh/parked.ts)).
A pause or stop waits for its next start, since a parked session
has no run to end.

A run a steer ends, by a Stop or by a Pause landing mid-run,
leaves away mode on: the session marks the stop as from outside its
window (`stoppingFromOutside` in `lib/internal/away/state.ts`), so
it is not taken for the person pressing Escape.
