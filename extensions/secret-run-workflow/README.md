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
a cloud program's call (in a script for python, say, or among the
words `docker run` hands the program in an image or helm hands a
post-renderer), since the guard says nothing of what it can't read.

What the guard reads has to be what runs, so three things hold for
every ask from another machine (`lib/internal/secrets/room-ask-plain.ts`):

- A command that names a shell (`sh`, `bash` or `dash`; any other
  is refused) may have it fill in the secret's own variable and
  nothing else: no other `$`, no backtick, in or out of quotes. A
  command that names no shell is run as its words, and may hold
  either.
- A cloud program the guard reads a call of is the command's one
  call: its first word, named bare, or `sh -c` of one plain line that
  starts with it (words, quoted text and the secret, with no operator,
  redirection, pattern or variable set). So nothing runs before it to
  set it a home, a path or a program, and no second call rides with
  it.
- In that call an option holds its own value (`--project=x`) or
  stands before another option or the call's end, since the guard
  takes the word after an option for its value and the next for the
  verb. curl and wget, whose options the guard reads itself, are
  written as they always are.

A curl, wget, xh or httpie told what to do where the guard doesn't
read it is refused too: by a file of options (`-K`, `--config`, or a
`.curlrc`, `.wgetrc` or `config.json` the call names), from variables
(`--variable`, `--expand-url`), by a line of settings (`wget -e`), by
a program it runs (`wget --use-askpass`), or by an option's name cut
short (`--req`). An image tool's verb is its first word past options
that hold their own value, or the word after `image`.
A read, and work on any other project, is put to Joel as any ask is.
What stays unread is another program's own text and what a file
holds, Joel's own settings among them: his line shows the whole
command.

