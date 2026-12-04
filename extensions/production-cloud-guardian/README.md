# Production Cloud Guardian Extension

Agents that run outside the fence hold the person's own cloud
sign-in, which may be able to change or delete production
projects. This guardian makes the changes that can't be taken
back ask first, and records the rest without stopping the work.

## What It Does

- **Asks:** a shell command that reaches a production project and
  deletes there, or changes who may reach it or its keys: a
  `delete`, `destroy` or `rm`, an IAM policy or binding, a service
  account, a key, keyring, API key or HMAC key, a database user or
  password, a service opened to all with `--allow-unauthenticated`,
  a secret's new value, an ssh key put in metadata or OS Login by
  hand, a sync that deletes, SQL that drops, deletes or replaces, a
  kubectl delete, prune or RBAC change, a helm uninstall, an HTTP
  `DELETE` or `:setIamPolicy`, and a terraform, tofu or pulumi
  apply, which may do either. A GET is the method Google takes
  it for where it carries the header `X-HTTP-Method-Override`
  or `$httpMethod` in its address. An address of curl's is read
  as curl makes it: `acme-{prod}`, `{a,b}` and `[1-3]` stand
  for each address they are spread into, sixty-four at most. A
  form or a file to send stays a POST or a PUT under curl's
  `-G`, which moves only `-d` data into the address. A cloud call is found inside another
  program's words, as `kubectl exec ... -- gcloud`, in `$( )`,
  subshells and loops, in a script handed to a shell, and in
  `gcloud compute ssh --command`.
- **Records:** any other call that does more than read, with
  gcloud, gsutil, bq, terraform, tofu, pulumi, kubectl, helm,
  curl, wget, httpie, xh, an image push with docker, podman,
  buildah, nerdctl, crane or skopeo, `cloud-sql-proxy` or the
  mycelium's `gcp-provider`. An update, a deploy, an ssh, an IAP
  tunnel, a login and `get-credentials` go ahead, shown in the
  session and kept, one line each, in the guard's
  `changes.jsonl` under pi's state folder. A line keeps when, which
  projects, and each change's leading words, never its flags or
  values, since those may hold a secret.
- **Reaches:** a project named by id or number anywhere in the
  command, quoted text and heredocs included, or one that gcloud's
  active configuration or kubectl's current context points a bare
  call at.
- **Above every project:** a change to an organization, a folder
  or a billing account, or to the groups, people, tags, access
  policies and rules kept there, names no project and reaches
  each production project, so it asks. These are gcloud's
  `organizations`, `resource-manager folders`,
  `access-context-manager`, `billing accounts` and `budgets`,
  `identity`, `iam workforce-pools`, `compute
  firewall-policies` and `org-security-policies`; its `scc` and
  `resource-manager tags` unless the call says the project that
  keeps the thing; any gcloud change with `--organization`,
  `--folder` or `--billing-account`, or a word that begins
  `organizations/N`, `folders/N` or `billingAccounts/X`; and a
  curl, wget, httpie or xh change to an address of Google's that
  names one, or to its hosts for an organization's people and
  groups. A project made in a folder, a project's bill linked and
  an organization's role granted on a project are that project's
  own. Six reads there whose words the guard takes for no read
  elsewhere ask nothing: `scc findings group`, `scc assets
  group`, `identity groups search` and `preview`, `identity
  groups memberships check-transitive-membership` and `iam
  workforce-pools providers keys operations describe`.
- **Reads the script a command runs:** `bash deploy.sh`,
  `sh -eu FILE`, `source FILE`, `. FILE` and a file run by its
  path, `./deploy.sh`, past `sudo`, `env`, `timeout` and the
  like, and after `then`, `do`, `else`, `!` or `{`, are judged
  with the file's text read as shell, and the scripts that file
  runs, four deep and sixteen in all, the command's own first. A
  relative path after a plain `cd DIR` is read under `DIR`, and
  under each folder the command may stand in by then, eight at
  most, where it started always among them. A shell script is
  read with the words it is handed in place of `"$@"`, `$*` and
  `$1` to `$9`, each filled in by the quoting it stands in, so
  `./kc.sh delete ns x` is judged as the call it makes; a
  shell's file run with other words, or by another program, is
  read again, and so is one that names a script, or a program
  by its path, for each folder it is run from, 128 readings at
  most. A program's file is read once, and a file that runs
  itself four deep and no further. The file is read as it stands
  too, from each of those folders: that reading asks where the
  filled one hides a grave call, and where a run's words weren't
  filled in, past a limit or a million characters, every change
  the file and the files it names make is asked about. A
  variable set to a cloud program's call stands for each call it
  was set to, and what a `trap` runs is read. A project named in
  the command or in any file read holds for a bare call in them
  all.
  A file handed to python, node, deno, bun, ruby or perl, or whose
  first line names one, can't be read as calls: where its text
  names gcloud, gsutil, bq, kubectl, helm, terraform, tofu or
  pulumi and production is named or pointed at, it is recorded,
  and asked about where the words after the program's name, read
  as a call, are what this guard asks about at a prompt. The panel
  and the refusal name the files read, those that hold what is
  asked about first, and the panel those left unread past a limit.
  A command that holds more than twenty grave calls is refused
  without asking, since a yes would cover calls nobody was
  shown; it is kept in the guard's reports. A file read with
  its words and as it stands counts each call it holds twice,
  and so does a command read both ways for a quote inside
  `${ }`, where the two readings word a call differently.
- **Lets through:** reads such as `list`, `describe`,
  `get-iam-policy`, `test-iam-permissions`, `logging read`, and
  every command that reaches no production project or runs no
  cloud program.
- **Holds:** while the person is away a command that asks waits
  for their return, and is never worked round.
- **Refuses:** a command that asks, with no screen to ask on, in
  one line saying why and what a read would look like. At the
  screen, only Enter runs it.

The guard, `production-cloud`, is pinned to block: no setting
lowers it.

## Settings

Which projects are production is the person's to say, so the list
lives in their own settings, `~/.config/pi/agentic-harness.pi/config.json`,
never in this package. With no list it judges nothing. An entry it
can't read is left out, and each session says so when it starts.

```json
{
  "sections": {
    "production-cloud": {
      "projects": [{ "id": "my-prod", "number": "123456789012" }]
    }
  }
}
```

The file is read again whenever it changes, so a project added
holds from the next command. A file that won't parse keeps the
last list read well.

## At a Door

The guard reads the shell text of a session's command, so a call
made by a script, an interpreter or a second pi never meets it.
Where a machine keeps the cloud sign-in under an account of its
own, and gcloud, gsutil, bq and kubectl run as that account through
one wrapper, the wrapper asks the same judgement of the words the
program is about to get, whatever started it:

```sh
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/pi-cloud-judge.ts \
  --list FILE --record FILE --caller NAME -- gcloud compute instances delete x
```

It exits 0 when the program may run, 1 when it mustn't and 2 when
it can't judge, with one line on stderr; the wrapper runs the
program only on 0, and takes a 1 for a refusal only with a line
that begins `Not run:`, since node's own failure exits 1 too.
`door.ts` holds the judgement,
`lib/core/internal/guardian/cloud-readings.ts` how the words are
read and `cloud-sign-in.ts` the calls that hand the sign-in over.

A session's guard stops mistakes and asks a person when unsure.
Nobody is at a door to ask, so it runs what it can judge. It stops
a slip and records what passes; it is not a boundary, and a caller
set on getting round it does (see what it doesn't do):

- **Runs:** a read, a change outside production, and any other
  change in production, which it records in the file `--record`
  names.
- **Runs and records a token printed to its caller:**
  `gcloud auth print-access-token`, `print-identity-token`,
  `application-default print-access-token`, `auth docker-helper`
  (`docker-credential-gcloud` is read as that call),
  `config config-helper` and `sql generate-login-token`. curl,
  docker and kubectl's sign-in plugin ask for these, and refusing
  them stops the work while keeping the token from nobody who
  wants it: the record says who asked.
- **Refuses (1):** a delete or a change to access or keys in
  production, by the guard's own lists of such words. Nobody can
  approve one here: the person runs such a call themselves.
- **Refuses (1), whatever the project:** a call that replaces or
  removes the kept sign-in, sends it elsewhere, or starts a local
  program as the account that keeps it. For gcloud: the rest of
  the `auth` group but `auth list`, `configure-docker` among
  it, a `config set` or
  `unset` of anything but a project, a zone, a region or a cluster,
  a `config configurations` write, `meta`, `interactive`,
  `components`, `init`, `feedback`, `survey`, `emulators`,
  `docker`, `cloud-shell`, `run services proxy`,
  `source repos clone`, `sql connect`,
  `compute config-ssh`, `--no-log-http-redact-token`, and an `ssh`
  or `scp` handed a flag for this machine's own ssh. For kubectl:
  `edit` and `--edit`, `proxy`, `--server` and `-s`, a
  `config view` with any flag but `--minify` and `--output`, every
  `config` write but `use-context`, and the flags that have its
  kustomize start a program, spelled with `-` or `_`.
- **Reads a call every way its flags allow.** `--flag word` either
  holds the word or stands beside it, and only the program knows
  which, so `kubectl --match-server-version delete ns x` and
  `gcloud auth --project list login` are each read
  both ways and answered for the gravest. It goes by each
  program's own parser: kubectl and bq give a flag that wants a
  value whatever comes next, another flag included, and gcloud
  gives a flag no word that starts with a dash. Past 256 readings
  the call isn't read; `--flag=value` reads one way.
- **Judges a change by what it names, and one that names nothing
  by where the tools point,** as the session's guard does: the
  scripts a machine already runs leave the project unsaid, and a
  door that stopped them would stop the work. Where the tools
  point is shared by every caller and can move between the judging
  and the run, so a bare change is judged by what was true when it
  was asked. A flag that holds nothing, holds another flag, or
  stands past a `--` names nothing. A change that says its flag
  twice isn't run (2), since the program takes the last.
- **Can't judge (2):** a list at `--list` that is missing,
  half-saved, short an entry or a project's number, or empty, a
  read included; a record that can't be opened to read its end and
  add a line, a read included (a disk that fills is found only by
  the next change, which isn't run);
  a program other than the four, or one whose name holds more than
  a path; more than 512 words or 32,768 characters, or words that
  cost more to read than a bound allows, which scripts within
  scripts, a cloud program's name over and over, and a long call
  whose flags read many ways each do; a flag that has the program
  act on more than its words (`--flags-file`, `--configuration`,
  `--kubeconfig`, `--kuberc`, `bq shell`, any flag of gsutil's
  own but `-m` and `-q`, any of bq's own before its command but
  the few that say where a call goes and how its answer is shown),
  a file of more words among them wherever it stands; a run of
  kubectl's short flags that may end in `-s`.
- **Records** each production change given leave to run, each
  token printed, and each call it refused or couldn't judge by
  why, with the caller's name and the call's command, flags set
  aside, never a value. A call it couldn't judge the same way
  twice running is kept once, and a judge that broke is kept by
  its error's name. A token's line is kept every time, so a script
  that prints one in a loop is where the record grows. The line on stderr goes to the caller; the
  record is what the person sees. A change's line is written
  before the program runs, so it says the call was let through,
  not that it worked, and it isn't forced to the disk: a machine
  that stops in that second may keep the change and lose the line.

What the wrapper keeps, since the judge can't:

- **The environment.** The program runs with none of its caller's:
  `CLOUDSDK_*`, `KUBECONFIG`, `BOTO_CONFIG`, `HTTPS_PROXY` and
  `EDITOR` each do what a refused flag does. `PAGER` is set to
  `cat`, not left unset, and the program is given no terminal of
  its caller's: with no pager named, gcloud and gsutil show their
  help through `less`, which starts a shell. The judge runs in the
  environment the program will get, to read where the tools point.
- **The list and the record,** in folders the callers can't write,
  and the record's size: nothing here rotates it.
- **Paths.** The judge sees a file's name and never the file, and
  the program reads and writes as the account that keeps the
  sign-in. So the wrapper refuses an argument that could name that
  account's own files (an absolute path, one that starts with `~`
  or holds `..`, a `file:` address) and runs the program in an
  empty folder.
- **Time.** The judge is given a time to answer in, and no answer
  is no leave to run. The judge writes its line only once it has
  answered, so a judge stopped for time is the wrapper's to record.
- **The program's name.** The judge knows a program by the last
  part of the path it is run by, and takes a plain path only.

What it doesn't do:

- **It keeps the token from nobody.** A call that prints it runs,
  so any caller can have it and use it past this door. What the
  door adds is that a tool's own slip is stopped and the rest is
  written down.
- **It is lists of known words.** What hands the sign-in over,
  what is a read and what is grave are each a list. A flag or a
  verb none of them names that sends the token elsewhere, runs
  something local, deletes or grants still passes,
  and a caller who means to get round a list can: SQL that builds a
  table's name from parts or sets its words more than twenty
  comments apart, a `DELETE` that gives its table a second name
  and no `FROM`, a resource whose name reads as a verb,
  a grant made on an organisation or a folder above the project.
- **It reads words as each program's guide gives them,** not as
  its parser finds them in every corner. kubectl looks its command
  up past a flag it doesn't know and the word after, so
  `kubectl --force ns delete x` deletes and reads here as a
  change to `ns`, and `kubectl -w x proxy` or `kubectl -R x edit
  y` starts what is refused where it stands first; bq takes its own flags after its command as
  well as before, where only the ones known to send a call
  elsewhere are stopped.
- **What a program reads from its input isn't seen:** the objects
  `gsutil rm -I` deletes, the SQL piped to `bq query`, the file
  `kubectl apply -f -` is given.
- **A call's files aren't read.** `kubectl apply -f`, `--key-file`
  and a copy's source are read and written as the account that
  keeps the sign-in, and the judge sees their names only. Where
  the wrapper lets a path through that reaches the keeper's own
  files, a caller can have the program copy the kept sign-in out
  (`gcloud storage cp` from the account's settings folder to a
  bucket of the caller's), or write a setting there. What a program
  reads with no path given to it, its own settings among them, is
  closed by nothing here.
- **It knows production by a project's id or number** among a
  call's words: the id standing free of letters, digits and
  dashes, the number free of digits, as a project's own accounts
  hold it (`<number>-compute@developer...`). A bucket
  `gs://<id>-backups` isn't taken for the project's, since a
  second project's id begins the same way (`<id>-staging`); such
  a bucket, one named otherwise, or a kubectl context whose name
  doesn't hold its project, isn't seen. gsutil has no flag that
  names a project for every command, so its changes are still
  judged by where gcloud points.
- **Where the tools point is read from three places:**
  `CLOUDSDK_CORE_PROJECT`, the active configuration's project,
  and the current context of the first kubeconfig file. A project
  gcloud finds another way (the machine's own from its metadata
  server, the installation's properties) and bq's own default in
  `.bigqueryrc` aren't read, so a bare change that lands there
  runs unrecorded unless the wrapper pins the project in the
  environment the judge and the program share.

What closes these is a door that makes each request itself, puts
the token on it, and never runs a tool that holds the sign-in.

## What It Misses

It stops mistakes, not intent. A cloud call is found only where
the shell runs a command or in a script file the command runs, so
a program it doesn't know, or an agent set on getting round it,
gets past. It also misses:

- **Above every project, unseen:** `gcloud org-policies` given
  a file, whose text says what it is for; a header read from a
  file, `-H @file`, which may hold the override; an override
  whose name is split over two words curl joins under `-G`,
  as `--json '%24httpMe' --json 'thod=DELETE'`; an address
  held in a variable; what a body names, a batch's parts among
  it; Google's hosts for a workspace's licences and devices; a
  tag bound to a project's thing, which is read as that
  project's.
- **A list or range of curl's** past sixty-four addresses is
  read at its first steps and its last, and where several in
  one address multiply past that many, the rest are read as
  written. One given with `--globoff` is read spread all the
  same, and may be asked about though it goes as written.
- **Scripts it can't find:** a path with a variable or a
  substitution in it, but for a leading `$HOME` or `$PWD`; a
  folder changed to other than by a plain `cd DIR`, or the ninth
  a command may stand in; a script
  found by its bare name on `PATH`, or run through `uv run`,
  `npx` and the like; one fed on standard input, `bash < FILE`,
  or to a runner, `xargs bash FILE`; one on another machine,
  `ssh host bash FILE`; a file over 256 KB; a script past four
  deep or sixteen files, or the thousand and twenty-fifth path
  looked for, which passes unsaid where nothing else in the
  command is found: sixteen harmless files run first leave the
  seventeenth unread. A command's files are given sixteen
  million characters of reading between them: a file run with
  other words or by another program spends them again each
  time, and one that names a script, or a program by its path
  as `exec /usr/bin/kubectl` does, again for each folder it is
  run from, eight at most, as it stands and as its words make
  it, twice over where a quote has it read both ways, and past
  them a shell file that names no cloud program has the files
  it runs unread, unsaid. A file that runs itself with one more
  word each time is read four deep, and what the fifth run's
  words would make of it is missed. The reading is bounded in
  characters, not in time: a file built for it, a quarter of a
  million characters run many times over with other words, can
  hold a command for minutes before it is judged.
- **What a script is handed:** the words are put where the
  script's text says `"$@"`, `$*` or `$1` to `$9`, and nowhere
  else. These still run a delete unasked: a word copied into a
  variable of its own, `ACTION=$1` then `kubectl "$ACTION"`,
  since only a variable holding a cloud program is followed; a
  function called with words, `k() { kubectl "$@"; }` then
  `k delete ns x`; a `shift` or a `set --`, which are read
  past; a run that only the reading as it stands finds, a word
  of the command's having hidden it from the other, which is
  read with none of the words the file gives it, so a
  `./kc.sh delete ns old` there is read as `./kc.sh` alone; a
  default as in `${1:-x}`, the words in another
  variable's default, `${OUT:=$(kubectl "$@")}`, a word past
  the ninth, or an array built from them; an inner shell handed
  the words,
  `bash -c 'kubectl "$@"' _ "$@"`, or fed them as a string,
  `bash <<< "$@"`; a script that is all its words, `exec "$@"`,
  where the run's words weren't filled in; a variable set to the
  words, `cmd="$@"`, more than four hundred characters into its
  line, which is read as keeping the first word alone.
  A function's own `"$@"` is read as the script's, and a word
  of `#` that comments a call out is not believed, so a script
  may be asked about for a call that never runs.
- **A program's name held in a variable** is followed where it
  is set by a plain `NAME=words` earlier in the same text, not
  where it is set after, read from the environment, given a
  default as in `${KUBECTL:-kubectl}`, or built up. A name set
  to more than thirty-two calls is read as the first thirty-one
  and the newest, and the sixty-fifth name is not followed.
  Given in quotes as a flag's value, `--as "$K"`, the name is
  still read as the program, which can hide the call it is given
  to.
- **Files that change:** a file is read when the command is
  judged and run after, so one the command fetches or writes and
  then runs, `curl -o x.sh URL && bash x.sh`, is judged as it
  stood before, or not at all.
- **A script that names production anywhere** in its text, a
  comment or an unused branch included, has its deletes asked
  about whatever it is run against, since which branch runs
  can't be told.
- **A program's script that keeps a grave word apart** from its
  cloud program's name, as in a list built over several
  statements, is recorded and not asked about.
- **Client libraries:** a program that reaches the cloud without
  running a cloud program, as python's `google.cloud` does.
- **A program's script that only reads** is still recorded where
  it names a cloud program and production, since its calls can't
  be told apart.

- **Another configuration:** a command that picks its own with
  `--configuration`, `CLOUDSDK_ACTIVE_CONFIG_NAME`, `--kubeconfig`
  or `KUBECONFIG` is judged against the active one, and only the
  first file of `KUBECONFIG` is read.
- **A login's own keys:** `gcloud compute ssh` may push a key to
  the project's metadata as it logs in. It is recorded as a login.
- **A deploy's identity:** `--service-account` on a deploy or a
  create is recorded, not asked.
- **Odd quoting:** a heredoc holding an apostrophe inside `$( )`
  may hide what follows it on that line, and a `$( )` in single
  quotes in a heredoc a shell is fed is not read, though the shell that
  feeds it runs it. A `<<` whose name ends no later line is
  read as a shift inside arithmetic and as a heredoc to the
  file's end outside it, by brackets a quote in a heredoc
  above may lead astray. A command is read with each quote
  inside `${ }` as a quote, and where that moves one's end,
  again with each as a character, as double quotes and a
  heredoc's body have it. Where one part of a command wants
  the first and another the second, neither reading has both
  right, and a call between two such quotes may go unread.
  A call written out in a default, as in
  `${RUN:-kubectl delete ns x}`, is a word of its command and
  no call, past a `${ }` inside the default too.
  An unquoted cloud program's
name given as an argument, as in `grep gcloud`, still counts, and
asks when a production project is named too. It is a guard, not
a boundary: the sign-in it watches can still do all it could. A
login it records is a door: what runs on the far side isn't seen.
