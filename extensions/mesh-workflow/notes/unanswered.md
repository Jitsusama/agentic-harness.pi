# Unanswered Questions

A question put to this peer that it hasn't answered (no message
from it with `re` set to the question, and none put to the asker
that names the question's short id) is asked again five
minutes after it was last handed over, with a turn, at most
twice and within the hour. The peer that asked it of named
addresses is told once, on screen and in a note, which of them
hasn't answered after five minutes. Both are kept in memory, so
a reload starts them again ([`lib/mesh/owed.ts`](../../../lib/mesh/owed.ts)).
`mesh_read` with `unanswered` lists every question on the mesh,
from any peer, still waiting on a peer it named in the last two
hours, oldest first with its age, and says which of those peers
have gone. A question waiting only on peers gone from the mesh is
counted in one line naming the oldest rather than listed, so a night
of moves leaves the oldest waits on live peers in view. A question
whose every peer still there has written to its asker in the last
half hour, though not in answer, is counted the same way, and such a
peer is marked in a listed line, so the list is the questions whose
peer has said nothing. A proposal, a line the mesh sent in a peer's
name and any line of a peer parked with its last wake refused are no
such writing. An answer anywhere in a question's thread counts, and an
asker's own follow-up question closes the one it answers. In this
view alone a message also answers each message its text names by its
short id, where it is itself `re` something or is put to the asker,
as a lane on a room does that answers its relay's copy. The reminders
above and an asker's turn take the narrower half of that: a line put
to the asker, from a peer the question named by address, that names
the question by a short id one recent message alone has, answers it,
so the asker's turn starts though the line was sent as an fyi, the
asker is told of nothing stuck, and the peer is not asked again
([`lib/mesh/named-answer.ts`](../../../lib/mesh/named-answer.ts)). The
id must stand alone, so the date in a quest's id names nothing. A line
put to somebody else answers nothing there, nor does one from a peer
the question didn't name, a proposal, a question or a hold of its own,
or a line naming more than sixteen ids. A question is answered so
once: a later line that names it again is news like any other. One
that has moved to its day's folder, six hours on, is answered by `re`
alone, as is what a session rests on. An
answer
that names no group goes back to whoever asked ([`lib/mesh/unanswered.ts`](../../../lib/mesh/unanswered.ts)).
