# `person_needs`

`person_needs`: read what waits on the person across the machine,
so every window he is in shows what the launcher shows (Joel, 24
November: "any interface i'm in should be directly engagable to a
meaningful level"). It lists every cell needing him, longest
waiting first, from `mycelium cells --standing needs-you -o json`
(`lib/mesh/needs.ts`), the one way the surfaces table names, then
his looks still standing, newest first, then what he said to
sessions from outside their windows in the last day, from
`mycelium said` (`lib/mesh/said-to.ts`), each answered, being
worked on, not taken up yet, ended with no answer, taken by nothing
(an answer of his that nothing waited for any more), put in its
prompt, or sent with its answers not followed here (a word whose talk
didn't open on this machine, which nothing here will mark), all cited
through
the result store ([`tools/person.ts`](../tools/person.ts)). It only
reads. A part it couldn't read (the node refused, its run was
stopped, its listing held no line it reads, or the look list was
unreadable) is said as unread, never as nothing waiting, and a
model sees only the first 80 characters of each thing he said.
`/needs`, which only he types, lists the same and takes the act he
picks ([`needs-command.ts`](../needs-command.ts)): a cell's want, or
something he said, goes
to that cell by the map's link, `mycelium:cell/<address>@<machine>/go`,
where he answers it, since the node takes a person's word from no
agent process. It says "Nothing waits on you." only when every
part was read, and warns of each part that wasn't. A look opens,
shown with its target, only by a web address for a pull request,
page or diff and by an absolute path for a file, marked opened as the launcher marks it,
or clears as "cleared by you", or goes to the cell that pointed.
`/cell ADDRESS [go|hold|wake]`, also typed only by him, goes to
another cell by the same link, on the machine the node says runs
it, or steers it a `pause` (hold once its turn ends) or a `resume`
(wake and carry on) through the node ([`cell-command.ts`](../cell-command.ts),
`lib/mesh/cell-steer.ts`). Those steers are signed with this
session's address, never as the person, which the node refuses from
an agent's process. The session one reaches takes it as a cell's
([A Steer's Acts](steer-acts.md)): a hold holds it, and a wake lifts
a hold a cell put, never a pause he put himself, which nothing sent
from a session can prove he typed. The wake is sent all the same,
and the cell says in its own window why it left one; where its
presence here names no cell as holding it, `/cell` adds that the
wake is left if he paused it himself, and to wake it from the
launcher or talk to it. A session on code from before a cell's steer
was taken sets either aside, and `/cell` can't tell. A resume wakes
a cell parked on this machine.
