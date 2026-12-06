# Pause

A `pause` is one of a steer's acts
([A Steer's Acts](steer-acts.md)), and `resume` is the act that
lifts it ([`pausing.ts`](../pausing.ts)). This note says what a
pause holds, what becomes of one left for a session that isn't
running, and how far a cell's own pause and resume reach.

## What a Pause Holds

A `pause` lets the run finish the turn it is on, tools and all,
then ends it. Until Resume, a talk or the person typing in the
window, any other run that starts is ended as it starts,
whatever started it, and mesh messages arrive without a turn.
Presence says `paused`, and a reload or a park keeps it.

## Left for a Session That Isn't Running

A pause left for a session that isn't running waits in its
inbox, which a session first takes three seconds after it
starts; its start reads what waits there before it hands
anything over, so a message that woke it starts no run either.

One gone by that first look, taken back or taken by another
session of the address, held nothing: the session is then asked
one turn over what was handed over meanwhile, where any of it
asked a turn. It is asked none where that look couldn't read an
inbox, which may hold the Pause still, where a Resume or a talk
taken at the look started a turn of its own, or once the
session has ended.

## Resume

A `resume` clears the pause and has the session carry on where
it left off; with text, the text is the turn instead.

## A Cell's Hold

A cell may hold another or wake it: a `pause` or a `resume`
whose `from` is a cell's address, as `/cell` sends through the
node, which passes it as it was said. So the address is whom the
steer claims, and what it does is bounded where it lands
([`pausing.ts`](../pausing.ts)).

A cell's pause holds the session as the person's does, says who
signed it in the window and in a host's journal, and presence
names the cell as `pausedBy`; it adds nothing to a pause the
person put. A cell's resume carries none of its words, lifts a
hold a cell put, and has the session carry on under the
harness's header, never as the person's words. Where the person
paused the session it is left, saying why: only they lift that,
from the launcher, by a talk or by typing in its window. A
cell's resume calls off no move the person asked.

Anyone else's words end a cell's hold, saying so, and leave the
person's pause standing: those words start no run and are
handed over with no turn, to read once the person resumes it,
which the window and a host's journal say, a talk they came as
says `failed` with why, since no reply is coming, and that the
words are kept, and a Park the person asked stays asked.

Parked, such a session is not woken by another's words or
resume: they wait in its inbox. Its host's journal says each
once for as long as it rests there, and a talk the words came as
says `failed` with why and that they wait, until its next start
takes them and the talk goes on. The person's own steers wake
it, as do a
carry an orchestrator ordered or this machine's node chose and
the machine's answer to a secret ask. What waits in the inbox
counts in the order written: behind the person's own Stop
another's words wake it, and behind a Pause of theirs left
since it parked they don't.
