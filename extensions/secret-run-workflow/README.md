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

Home refuses, unseen by Joel, an ask whose command would change a
production project, judged as the production-cloud guard judges a
command run there (`lib/internal/secrets/room-ask-production.ts`). It
refuses as
well one that names a cloud tool where the guard finds no call of it
(`kubectl-1.29` and `helm3` name theirs), a production project past
quotes or capitals, or one named anywhere but among the words given to
a cloud program its command starts with (in a script for python, say,
whatever cloud word follows it, to a program run through `env` or by a
path, or among the words `docker run` hands the program in an image or
helm hands a post-renderer), since the guard says nothing of what it
can't read. An image tool's verb is its first word past options that
hold their own value (`--context=x`), or the word after `image`; an
option written apart from its value leaves the verb untold, and a
production project named after it refuses the ask. A curl, wget, xh or
httpie told what to do where the guard doesn't read it is refused too:
by a file of options (`-K`, `--config`, a `CURL_HOME`, `HOME`,
`WGETRC` or `HTTPIE_CONFIG_DIR` the command names as more than a read
of it, or a `.curlrc`, `.wgetrc` or `config.json` it names), from
variables (`--variable`, `--expand-url`), by a line of settings
(`wget -e`), by a program it runs (`wget --use-askpass`), by an
option's name cut short (`--req`), or by a changing method after an
option of xh's or httpie's. So is a command that runs a cloud program
and names `PATH` as more than a read of it, since a bare name then
runs whatever lies there. A tool's own settings variable
(`KUBECONFIG`, `CLOUDSDK_CONFIG`, `DOCKER_CONFIG`) is read by
nothing: it names a file, and what a file holds the guard reads on no
machine.
A read, and work on any other project, is put to Joel as any ask is.
What a shell builds as it runs is read by nothing: a call may hold the
secret's own variable, so `curl $M` is a read whatever `$M` holds, and
Joel's line shows the whole command.

Home also holds a machine to the two bounds a session holds itself to
below, one ask waiting at a time and none for the same item and command
within an hour of Joel's no (`lib/internal/secrets/room-ask-bounds.ts`).
His no stands from the moment it is answered: an ask lying answered
"refused" says it until the filing that waited on it has kept it, and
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
  fence here: this machine has no asks to keep, and home holds what
  arrives as a stranger's.
- A call from inside a script, which can't hand the wait off.
- A second ask while one waits, so a looping agent can't stack lines on
  Joel's screen.
- The same item and command within an hour of Joel's no.
- Anything the daemon would refuse, before it's written: a variable a
  command's start reads, an empty command, more than 30 minutes, a why
  longer than one line.
- Any ask on a machine where neither daemon answers asks, unless the
  session is a worker of a node elsewhere, whose ask goes home.
- An ask sent home that names a folder, runs past what a want's whole
  ask may hold, or holds words that read as a credential.
