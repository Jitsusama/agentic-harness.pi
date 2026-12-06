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

Home refuses an ask, unseen by Joel, in this order
(`lib/internal/secrets/room-ask-command.ts`). The list is said
first: a program on no list, or a call the list holds, is refused
whatever else it is, and a program on no list is counted. Two things
are said ahead of the list's words: a change to a production project
that the production-cloud guard itself finds, so a room that tried
one is told so, and a shell handed anything but one plain command,
a word with more for it to fill in than the secret, or the secret
joined to a letter. sh, bash and dash, which a room wraps a call in,
are counted never: the line of one is counted for its program where
it is read as one plain command of a program written out, and for
none where it is not, a word the shell keeps for itself (`exec`,
`echo`) among them. The count names any other
shell, `env`, `timeout` and other programs that run their words,
which stay off the list all the same: such a call is written bare.
What a command would do to production
(`lib/internal/secrets/room-ask-production.ts`) is then read only
of a call the list lets by: one that would change a production
project, judged as the guard judges a command run there, is refused,
as is one that names a production project past quotes or capitals,
or anywhere but among the words given to its call (in the body of a
comment, say), since the guard says nothing of what it can't read.
A project's name is sought as well in what a word would be made into
(`lib/internal/secrets/room-ask-built.ts`): by a list or a run in
braces (`prod-{project,x}`) or a range in brackets (`projec[t-t]`),
whether or not anything would read the word so: a name shown to Joel
in pieces is not put to him.
A tool's or a shell's name among the words of such a call is a
mention and no call, since a listed program held to its own words
runs none of them: `gh api repos/docker/cli`, a comment that says
kubectl and `gh run watch` are asked. Until 5 December three rules
sought those names all the same (a cloud tool named where the guard
read no call of it, a word that may run the others as a script, a
cloud program run as more than the command's one call); they ran
only for a command the list refused anyway, and are gone. What is
let by is what it was. So the words after `kubectl exec`'s
`--` run in the pod, with the pod's reach, and are read as every
word of a listed call is: for a production naming, for what a shell
would fill in, for a path outside the ask's own folder and for the
plain spelling of a pod's token folder. A program the call itself
starts at home is no mention: gcloud's `ssh` and `scp` run as
Joel, on his keys, and run a room's words on another machine, so
gcloud's rows hold them and `gcloud compute ssh` is refused.

What the guard reads has to be what runs, so four things hold for
every ask from another machine (`lib/internal/secrets/room-ask-plain.ts`):

- No word of its command holds a backtick, or a `$` that isn't a read
  of the secret's own variable, whether or not a shell is named: a
  word may be a script to whatever it is handed to. That read stands
  beside no letter or digit, which an item with nothing in it would
  join into a name.
- A shell is the command itself, as `sh -c`, `bash -c` or `dash -c`
  of one plain command: a program and its words, quoted text and the
  secret in double quotes, with no operator, redirection, pattern,
  list in braces, variable set or word the shell keeps for itself
  (`eval`, `exec`), and its program is written out, not read from
  the secret. A shell named anywhere else, a program that runs its
  words as a script (`watch`, `ssh`, `script`, `flock`,
  `nix-shell`) and `env` are on no list, so each refuses the ask
  as the command's program; so nothing runs before a call to set it
  a home, a path or a program, and no second call rides with it.
- In a cloud program's call an option holds its own value
  (`--project=x`), is one the guard knows to take none (`-A`, `--quiet`), or is the call's
  last word, since the guard and the program may each take the word
  after it differently. curl and wget, whose options the guard reads
  itself, are written as they always are.
- The variable the secret is given in is `SECRET`, or is named as a
  credential is (ending in `TOKEN`, `KEY`, `SECRET`, `PASSWORD` or
  `PASSPHRASE`), since a program takes its settings from names too
  (`KUBECONFIG`, `CURL_HOME`).

A curl, wget, xh or httpie told what to do where the guard doesn't
read it is refused too: by a file of options (`-K`, `--config`, or a
`.curlrc`, `.wgetrc` or httpie's or xh's settings folder a call
names), from variables (`--variable`, `--expand-url`), by a line of
settings (`wget -e`), by a program it runs (`wget --use-askpass`), by
an option's name cut short (`--req`), or by a file named from parts
of its address (curl's `#1`). An image tool's verb is its first word past options
that hold their own value, or the word after `image`.
A read, and work on any other project, is put to Joel as any ask is.

A room asks only for a program on a list
(`lib/internal/secrets/room-ask-programs.ts`): curl, wget, xh, http,
https, gh, gcloud, gsutil, bq, kubectl, helm, crane, skopeo, and
docker, podman, nerdctl and buildah by their registry verbs. It is
named bare, as the command itself or as that one plain command, and
any other is refused by name. What a program does with its words is
its own to say, and six rounds of review each found another that made
a word into a call (git's alias, tmux, make, `timeout`), so the door
opens for what is known and not for what no rule has caught yet.
Of a listed program a room asks nothing that hands a credential of
Joel's back (`gcloud auth print-access-token`, a verb that makes one
such as `gcloud sql generate-login-token`, `gcloud storage sign-url`
or `kubectl create token`, the value of a secret printed by kubectl
or by Secret Manager's `versions access`, where a room may create or
delete a cluster's secret and list it with no output option, what a
key opens or signs (`gcloud kms decrypt`, `mac-sign`), a key or an
address put on Joel's own account, which signs in as him after the
ask (`gcloud compute os-login ssh-keys add`, `gh api user/keys` with
a method or a field, where a call with neither lists them), a key put
on a service account (`keys upload`), a token that registers a
runner (`gh api` on `actions/runners/registration-token`), a
release's objects printed whole by `helm get manifest`, `all` or
`hooks`, or by `helm status` with an output option (its `values`
and `notes` stay), or looked up by a chart rendered against the
cluster (`--dry-run=server`; a bare `--dry-run` asks no cluster), a
file's object printed whole by kubectl, `kubectl config view` with
an output option, `kubectl config view
--raw` or `--flatten`, `gh auth`, `curl --netrc`, `gsutil -D` or
`-d` before its command, an httpie `--session`), changes how it is set up at home (`gcloud config
set`, `get-credentials`, a `login`, `helm repo add`), runs a
program the command doesn't show (`helm --post-renderer`, gcloud's
`--ssh-flag` and words past `--`, its `app browse`, `spanner cli`
and every `compute diagnose` but `export-logs`, `gh pr checkout`,
`--web`, a first
word of gh's, kubectl's or helm's that isn't its own, which would run
an extension or a plugin), opens a port at home on Joel's access
(`kubectl proxy` and `port-forward`, gcloud's `proxy` and
`start-iap-tunnel`, `crane registry serve`), changes what stands
over every project and so names none for the production check to
see (a grant on the organization, a folder or a billing
account, and a write to what gcloud's `scc`, `resource-manager
tags`, `billing budgets`, `iam workforce-pools` and `identity`
keep there, each of which a room may list and describe; the rules
`compute firewall-policies`, `compute org-security-policies` and
`network-security org-address-groups` keep for an organization; any
other gcloud call that is no read and names an organization or a
folder by its number, or a billing account, at the start of a word,
or any of the three in a whole address before it names a project;
the value of `--role` aside, which may be an organization's own
role, and a call a row holds to a read; and the same made by its
address, where curl, wget, httpie or xh sends more than a GET or a
HEAD to one of Google's own that names an organization, a folder or
a billing account before it names a project, to the rules compute
keeps for one, to the service that keeps an organization's groups,
or to its people and groups by their path on any of Google's hosts
but those that keep objects, a POST that reads who may reach a
thing aside; what a program puts in the address is read as part of
it, curl's `--get` data and a `name==value` word of httpie's or xh's,
and such a write is refused where that is read from a file and what
follows the address's path is read at all; what the body of such a
call names is not read, so a write to one of Google's calls by its
RPC name, which names all it changes there, is refused) or names
the server it speaks to, which
would be sent what it keeps of Joel's (`kubectl --server`, `docker
--host`). A word after an option may be its value or the program's
next word, so a call is read both ways and held by each: `kubectl -n
get config view --raw` is refused, and a value is written against its
option.
A room writes only the options listed for a program
(`lib/internal/secrets/room-ask-options.ts`), each by its whole name,
a short one only where every command of the program takes it the same
way. Until 4 December an option no row named was let by, and the round
on #2758 found a dozen that showed a credential, named a server or ran
a program. A refusal names the option, and one is added by a word in
that file. The cost is a rewrite: an option not yet listed is refused,
and one that takes no value stands after the program's first words.
A program that fetches is asked only for an https address of a host
named with a dot that is none of home's
(`lib/internal/secrets/room-ask-reaches.ts`): no other scheme, no
address by its number, no `localhost`, `.local` or `.internal`. Https
alone, because a name anyone can register leads to home's loopback,
and over https the far end has shown it is the host named. So curl
follows a redirect only with `--proto =https`, wget is written with
`--max-redirect=0`, and httpie and xh follow none. wget is written
with `--no-netrc` and httpie and xh with `--ignore-netrc` as the
call's last word, since each signs a call with what home's `.netrc`
holds for its host, or for any host. None is given a `Host` header,
which a server may go by whatever host the address names, and none
asks for another method than the one it sends, by a header, a name
in the address or data put there, which Google's calls go by on a
read. A word httpie or xh puts in the address is read for that as
the address is, past a `;` or an `&` in it. httpie's and xh's words
after the address are read by their place: the program named `https` takes `Host:a@host.example` for an
address, and sends the same word after it as a header. curl reads no
header from a file. An address holds no line's
end, no tab and no space at an end, and for curl and wget a header's
value holds no line's end and a method is one plain word, since each
is sent as written. The name wget signs in with holds none either,
given by an option or before the host in its address, since wget
writes it into its answer to a server that asks for a digest; its
password is never sent as written. Nor does what httpie or xh signs
in with, a bearer's token or a form's boundary, which httpie writes
into a header as given. curl is given no list or range
in an address (`{a,b}`, `[1-3]`), of which it makes addresses the command doesn't show,
unless `--globoff` has it send the word as written (the
production guard reads a range all the same, so one of more than
sixty-four steps at a host of Google's is refused as a change it
can't read: a bracket meant as itself is written `%5B`), and sends no
file with `-T` to an address with no name at its end, to which it
may add the file's. No letter, digit or `-._~` of an address is
written by its number (`prod%2Dproject`), which a server reads as
the letter, so the letters of each name in it are the ones Joel
reads; almost no address needs one, and one that does (a part that
is a dot alone, a server that tells `%2E` from a dot, an address a
server signed with `%7E` in it) can't be asked for. wget is given
no escape of an escape (`%252D`), which it may read once before it
sends. The production check reads the words of the command's call
as a server does as well, so a production project is found right
after an escape an address does need (`projects%2Fprod-project`).
And whether a fetching program's call that names one is more than
a read is told by this list's reading of its options as well as
the production guard's, which reads a method by rules of its own
(a word of httpie's with a space in its name is no body to it). Any method
written that is no read is judged, a POST only where no other is;
curl's upload is a PUT; and a body under curl's or wget's written
GET is more than a read. httpie and xh send a POST where anything
is sent, so a call of theirs to production writes its method. A
project is read too as curl joins its data, in a body or in the
address, an empty file's piece between two or not, and as a JSON
body's `\u002d` and `\n` are read, a pair of backslashes as one,
each reading beside the one before it; a body in another dress (XML's `&#45;`, YAML's `\x2d`,
base64) is not read, nor is a name a JSON body's escapes spell by
percent (`acme\u00252Dprod`), which only a server that reads a
value by percent after it has parsed the JSON takes for the name.
A change the shell makes as it writes a heredoc's body, a
`$( )` under an unquoted name, is found as one whatever the
heredoc is fed to. kubectl's
`-f`, helm's chart and `--repo`, and `gh api` are held to an https address of such a host wherever a
word of theirs holds one, and an image tool to a registry that is
none of home's. kubectl, helm
and gh follow a redirect wherever it leads and can't be told not to,
so a road that hands the answer back is closed: gh speaks only to
GitHub's own hosts, by an address, `--hostname` or `-R`; kubectl
fetches a file only from a host listed for it, which sends no
redirect of a writer's choosing; and helm's `--values` and
`--set-file` take no address, since what they fetch is read back
from the release. A chart by its address, `--repo` and `oci://`
stay, and are said open: what comes back of them is a chart or an
error. docker is asked only for a registry listed for it in that
file, since its daemon speaks in the clear to any name that leads to
this machine.
No word names a path outside the ask's own folder, where
the room has no files: from the root or a home folder, through `..`,
or as a `file:` address, `/dev/null` and `/dev/stdin` let by. So
`gh api` takes `repos/o/r`, with no `/` before it.
A program is added by one line in the programs' file, with no rule
to write, and takes no option until some are listed for it.
What rooms asked for and were refused is counted by name in this
machine's state (`secret-run/room-asks-unlisted.json`,
`lib/internal/secrets/room-ask-unlisted.ts`), so the list grows from
what was asked: git, terraform, npm, cargo, cachix and nix are not on
it yet.
What stays unread is what a file in the ask's folder holds and Joel's
own settings: his line shows the whole command.
The door leans on the command's words being run as words: core's
daemon starts the first with the others as its arguments and no
shell between (`modules/passwords/src/asks.rs` in core.nix, read on
4 December), so a `;` or a `|` among them is a word the program is
given and starts nothing. A shell reads a line only where the room
names one as the command itself, which is held to `sh -c` of one
plain command.
What stays open is a secret read by a program the room starts where
the secret lives: a pod it makes with `kubectl run`, `apply` or
`debug` may mount a cluster's secret and print it, `kubectl exec`
reads what a pod already holds, and a Cloud Run job may be given one
with `--set-secrets`. So may one that kubectl shows on the way to
a deploy: `kubectl diff` of a file that names a secret may print
what the cluster holds of it, its last applied values where
`kubectl apply` made it and any value an earlier `patch` by a file
copied where diff shows it. The rule above
holds only what it names: a cluster's secret as `get`, `describe`
and the other verbs that name it print it, its labels among them
(`create` prints with an output option only what the room itself
gave, since no option of it that reads a file may be written), a
file's object printed whole, Secret Manager's `versions access`,
kms's verbs that decrypt, decapsulate or sign, and the plain
spelling of a pod's token folder. Who may start what in a cluster is that cluster's own access
rule.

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
