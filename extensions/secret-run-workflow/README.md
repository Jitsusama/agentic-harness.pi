# Secret Run Workflow

Lets an agent ask Joel for one work secret, given to one command, without
ever holding the value. The `secret_run` tool takes a 1Password reference,
the command as words, why, the folder it runs in, the variable the value
goes in and how long it may run.

## Why

An agent that needs a token to publish a package today reads it from a
file or the environment, so the token sits in the agent's reach and, once
printed, in its model's context and its session log. Here the value goes
from 1Password straight to the command Joel said yes to, and the agent
hears only how it ended.

## How It Works

The tool writes an ask into `$XDG_RUNTIME_DIR/secret-asks/`, in the shape
core's passwords daemon reads, as the secret-asks daemon before it did
(`lib/internal/secrets/secret-ask.ts`). It's filed only where one of them
seems to answer: the secret-asks daemon's socket, which systemd leaves
in place when its unit stops until the login ends, or the passwords
daemon's `answering` sign beside the asks, naming a live pid whose
status says it's a program named `passwords` run by Joel's account. So a
sign a killed daemon left answers nothing, unless one of Joel's own
processes has since taken that pid and that name; such a pose, like a
socket left behind, gains only an ask nobody answers, which runs out.
The daemon draws it as a line in the launcher's Asks; Joel's key there
says yes or no. On a yes the daemon reads the item and runs the command
with it, then writes an answer beside the ask, which the tool reads for
its state, exit code, why and masked output alone.

The wait is handed off after a minute, as a long command is
(`lib/jobs/hand-off.ts`), so the session keeps hearing Joel and the mesh.
The ask is taken back the moment its call is stopped, its job is stopped
or its session ends, and once its answer is read.

## From Another Machine

A session that is a worker of a node elsewhere, on a machine where
nothing answers asks, sends its ask home rather than refusing it
(`lib/internal/secrets/ask-home.ts`). The ask stands as a want of kind
`secret-ask` whose whole ask is the JSON `scripts/pi-room-ask.ts` reads,
in plain ASCII so a want's cleaning can't change it. Its one line says
only that it's a secret ask, since agents on other machines list wants
and the item, command and why are this machine's text. The node at home
files it there, where Joel answers it in his launcher's Asks as any
other, and carries the line the script printed back as the want's
answer: the one act a session takes from the machine rather than the
person (`lib/mesh/steer.ts`), and only for a want of this kind. The command runs at home, in an empty folder with Joel's home
out of reach, never on the asking machine, so such an ask names no
folder and needs no fence around the asker. The want is lowered when
its answer comes, when it's stopped or when its time runs out, which is
home's sign to take the ask back. It's never shown among what waits on
Joel, since the ask itself is.

Such an ask is held to what an ask made on Joel's own machine is held
to (Joel, 10 December: a session on a cloud room is given what one on
his own machine is). Its command may run any program the daemon runs
for a local ask, one the machine's own profiles hold, with any
options, and his line is where it is judged, as a local ask's is.
Until that day home refused, unseen, an ask from another machine that
ran a program on no list, wrote an option no list held, fetched from
anything but an https address, named a path outside its folder, handed
a shell more than one plain command, named a production project, gave
the secret in a variable not named as a credential is, named an item
past 200 characters or ran past 8 KiB; all of that is gone. What home
counted of the programs rooms asked for went with it: a
`secret-run/room-asks-unlisted.json` left in this machine's state is
read by nothing and may be deleted.

Home reads the body as a stranger's all the same, and asks one thing
of it that a local ask has no body to ask of
(`lib/internal/secrets/room-ask.ts`): it holds its kind and the five
fields and no other.

Two bounds on the road stand, neither a judgement of the command: the
asking machine's want holds an ask of at most 4,000 characters
(`lib/internal/secrets/ask-home.ts`), and `scripts/pi-room-ask.ts`
reads at most 64 KiB.

What one yes hands such a command is less than a local ask's, by
core's passwords daemon (`modules/passwords/src/asks.rs` in core.nix,
read on 10 December at `c862442b`): it runs in bubblewrap with the
value as its one variable, in a folder made for it that is its home
too, the account's own home, its runtime folder, `/tmp` and `/dev/shm`
emptied and the rest of the disk read-only. So it reads no key,
settings, cache or tree of Joel's, and what it reaches is the network,
abstract sockets and what the machine keeps outside his home. Its
output goes back to the asking machine with the value masked. So the
command still can't use the asking machine's files: one that needs
them waits on a runner there that the session can't read.

Home also holds a machine to the two bounds a session holds itself to
below, one ask waiting at a time and none for the same item and command
within an hour of Joel's no (`lib/internal/secrets/room-ask-bounds.ts`).
His no stands from the moment it is answered: an ask lying answered
with his no says it until the filing that waited on it has kept it, and
for the hour from his answer where that filing was killed or couldn't
write it; the machine's next filing takes it away once the longest an
ask lives and that hour have both passed since the answer.
A session's own bounds live on its machine, and whatever reaches that
machine's worker socket can raise the want without them. Home's go by
the machine's name as its own node gives it, not by the session's
address, which is the other machine's word, so the sessions on one
machine share them.

What the daemon at home would refuse is refused where the ask is made,
before anything is sent. Nothing tells the asking machine whether home
carries secret asks yet, so where it doesn't, the ask isn't refused at
once: it waits its whole time, handed to the background after a minute
as any ask is, and ends saying no answer came back.

## What It Refuses

- Any ask filed on this machine while the session's commands run outside
  the agent fence, since the fence is what keeps an agent's command from
  the asks folder and the daemon's socket. An ask sent home is held to no
  fence here: this machine has no asks to keep, and its command runs at
  home in a home of its own, with nothing of Joel's account in reach.
- A call from inside a script, which can't hand the wait off.
- A second ask while one waits, so a looping agent can't stack lines on
  Joel's screen.
- The same item and command within an hour of Joel's no. His no is
  only the answer the asks' daemon writes in its own word for it,
  "refused by Joel". Any other refusal was made before a line reached
  him, by the daemon or on the way to it: it is told as one he never
  saw, with its why, and holds nothing for the hour, here or at home,
  once each end runs a version that reads it so: an older one at
  either end still holds it there.
  Until 12 December 2026 each of those was told as "Joel said no" and
  held for the hour in his name.
- Anything the daemon would refuse, before it's written: a variable a
  command's start reads, an empty command, more than 30 minutes, a why
  longer than one line.
- An ask, made here or sent home, a part of which holds a character
  that isn't shown as it is: a control, a carriage return among them,
  a line or paragraph separator, half of a surrogate pair, or one
  that draws as nothing (`lib/internal/unseen.ts`: a mark that turns
  the reading order or joins letters, so an emoji joined by U+200D, a
  filler, a variation selector). Its item, why, variable and folder
  are held to it, and each word of its command, where a line's end
  and a tab are let by, as a script needs them. The refusal names the
  part and the character. A quest's title is said as one short line
  with such characters taken out. So no mark changes what the line
  shows of the ask; how the launcher draws a word of many lines or a
  very long one is core's to say. Until 10 December only an ask sent
  home was held to it. An ask made here is held to it by the session
  that makes it, so one started before the change files as before
  until it is started again.
- Any ask on a machine where neither daemon answers asks, unless the
  session is a worker of a node elsewhere, whose ask goes home.
- An ask sent home that names a folder, runs past what a want's whole
  ask may hold, or holds words that read as a credential.
