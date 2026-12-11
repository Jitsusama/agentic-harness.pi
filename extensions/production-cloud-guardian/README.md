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
  or `$httpMethod` in its address; a call sent as a change
  stays one whatever it is overridden to. An address of curl's
  is read as curl makes it, beside the word as written:
  `acme-{prod}`, `{a,b}` and `[1-3]` stand for each address
  they are spread into, and an item of a list is an address,
  never an option. A
  form or a file to send stays a POST or a PUT under curl's
  `-G`, which moves only `-d` data into the address. A cloud call is found inside another
  program's words, as `kubectl exec ... -- gcloud`, in `$( )`,
  `<( )`, `>( )` and zsh's `=( )`, subshells and loops, in a
  script handed to a shell, in what a `<( )` hands a shell,
  `source` or `.` for its script, in what is written into a
  `>( )` that runs a shell, and in
  `gcloud compute ssh --command`; and a command goes on past a
  `<( )`, a `>( )`, an `=( )` or a pattern's list (`@(a|b)`)
  in its words.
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
  firewall-policies` and `org-security-policies`; its `scc`
  unless `--project` or a `--parent` names the project that
  keeps the thing, and its `resource-manager tags` unless a
  `--parent` does (`--project` there says only whose quota is
  counted); any gcloud change with `--organization`,
  `--folder` or `--billing-account`, or a word that begins
  `organizations/N`, `folders/N` or `billingAccounts/X`; and a
  curl, wget, httpie or xh change to an address of Google's that
  names one, or to its hosts for an organization's people and
  groups. An address is read at its own host and at each one a
  `Host` header says, a word of its own or held by its option
  (`-HHost:…`, `--header=Host: …`, `--expand-header=Host: …`,
  or any long option that opens `--h`, as a curl before 8.23
  took a name cut short), a host's `%XX` read as
  curl reads it, and its path as a server walks it, as curl
  does before it is sent, and as a server walks what curl
  sends, `..` taking back a project's name. A project made in a folder, a
  project's bill linked and an organization's role granted on a
  project are that project's own. Reads there whose words the
  guard takes for no read elsewhere ask nothing: `scc findings
  group`, `scc assets group`, `identity groups search` and
  `preview`, `identity groups memberships
  check-transitive-membership`, `iam workforce-pools providers
  keys operations describe`, `policy-intelligence
  query-activity`, `policy-troubleshoot iam`, `asset query`,
  `essential-contacts compute`, `pam entitlements search` and
  `grants search`, a custom module's `simulate`, `validate`
  and `describe-effective` under `scc`, and a POST that ends
  `:getEffectiveOrgPolicy`, `:getOrgPolicy`,
  `:listOrgPolicies`, `:listAvailableOrgPolicyConstraints`,
  `findings:group` or `assets:group`. An `asset query` told to
  write its answer to a table (`--bigquery-table`,
  `--write-disposition`) is no read, nor is `asset
  analyze-iam-policy-longrunning`, which writes its answer
  wherever it is told. A gcloud call there that
  starts its command and asks for its own help, `--help` or
  `-h` before any `--`, asks nothing; one found among another
  program's words (`sudo`, `find -exec`, `ssh`) is asked about
  whatever `-h` stands near it.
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
  by its path, for each folder it is run from, 1,024 readings
  at most and 4,096 more past the fourth file. A program's file
  is read once. Past the fourth file from the command no file is fetched: one read above and run
  again there, a helper used at both ends of a chain or a file
  that runs itself or runs a file that runs it, is read once
  more with the words it is run with there, and what that
  reading runs is not followed. Every file is read as it stands
  first, each once, found as it was before words were read, and
  judged so, a program's file too, before any is read with its
  words, so the words' readings take no file's place among the
  sixteen and none of its reading; and again from each of those
  folders. Each file is judged by the gate's first readings
  besides, no variable followed, from a sum of its own, as it
  was before words were read: what that finds stands whatever
  the sum those readings spend finds. A file only that first
  reading made once more as bash has a `$'...'` runs takes no
  place from those: all is judged once more with such files,
  followed after the files the first reading runs and before
  any other's, and read and judged from the sum such readings
  have, and what that finds is added. One sum is reckoned too, spent by
  reading the files and judging each so, and one by doing both
  as bash has a `$'...'`: a file either runs out on is named
  unread and asked about by its words too, whatever was found
  in it, and a program's file is counted grave where the first
  leaves nothing to look at one with. What a file does as it
  stands is kept whatever its words make of it (see what a script is handed, below), so a
  plain `./kc.sh get pods` is recorded as the change the file
  makes with none of its words; and where a run's words weren't
  filled in, past a limit, a million characters or the reading the
  command is given, every change the file and the files it
  names make is asked about. A
  variable set to a cloud program's call stands for each call it
  was set to, and what a `trap` runs is read, where `trap` is
  its command's first word or only `then`, `else`, `do` or
  `{` stand before it there, so not in a
  `function arm { trap … EXIT; }` on one line. A project named in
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
  Where files went unread and nothing read reaches production, the
  command runs and the guard's report names those files, saying
  that a change they make runs unjudged and unrecorded: it holds
  nothing, since reading files is for a slip and a run of many
  files is ordinary work. No more than eight unread files are
  named, and a list that long says more may have gone unread. A
  report of files unread that can't be written fails nothing:
  the command runs all the same. The report goes to the person's
  transcript alone, so a run with nobody reading it is told
  nothing.
  A command that holds more than twenty grave calls is refused
  without asking, since a yes would cover calls nobody was
  shown; it is kept in the guard's reports. A file read with
  its words and as it stands counts each call it holds twice,
  and so does a command read both ways for a quote inside
  `${ }`, where the two readings word a call differently.
  A `${` ends at the `}` that closes it, past the ones inside,
  where the guard once ended it at the first `}` and read what
  stood past that as commands. Where the two part, or a heredoc
  is named another way than it was then, or a line of its body
  ends in a lone backslash, which was once joined to nothing, the
  command is read that way as well, so a call asked about before
  is asked about still; it too may count a call again.
- **Lets through:** reads such as `list`, `describe`,
  `get-iam-policy`, `test-iam-permissions`, `logging read`, and
  every command that reaches no production project or runs no
  cloud program.
- **Holds:** while the person is away a command that asks waits
  for their return, and is never worked round.
- **Refuses:** a command that asks, with no screen to ask on, in
  one line saying why and what a read would look like. At the
  screen, only Enter runs it.
- **Runs unasked:** one plain delete the person typed for in this
  session. Work they asked for isn't held for a second word, so
  where the command is a single `gcloud`, `kubectl`, `helm` or
  `gsutil` delete and nothing else, and the last lines they typed
  are an order for it and nothing more, the command runs and the
  person is told the command and the sentences it ran on. The
  reading is narrow, since a delete can't be taken back and a
  miss costs only the panel. It is read by what a message may
  hold, never by a list of words to fear: every sentence of it is
  an order for this command, or a courtesy ("please", "thanks"),
  and a message holding anything else orders nothing, whatever
  the rest of it says. An order is a word to delete, the things
  by name with their kind ("delete the cp-1 instance", "can you
  remove instances cp-1 and cp-2?"), then at most where they are,
  which must be the command's own places, each with its kind
  where the kind isn't plain from the option ("in zone
  us-east1-b", "in the staging context"). So "delete the old
  logs and restart cp-1", "delete cp-1 if it is idle", "would
  you delete cp-1?", "the ticket says delete cp-1" and a pasted
  block are no order. The last word typed is what stands: the
  messages are read newest first, and the first one that isn't
  wholly an order for this command ends the reading, so "no",
  "not that one" or a line about something else, typed after an
  order, takes it back. A kind several products have is its
  usual product's unless the product is typed: "instance db-1"
  is no Cloud SQL instance, "the sql instance db-1" is, and a
  Kubernetes secret, service or job is typed as one. An order
  runs one command: once a line has run a delete it runs that
  same command again, as after a failure, for twelve hours, and
  no other, so the same name in another zone or project asks. A
  command that reaches production only by where this machine
  points now, naming no project or context of its own, takes no
  line: what was typed can't say which place was meant. An
  option this guard doesn't know, a recursive delete, a second
  command or a name the line didn't hold falls back to the
  panel, the hold or the refusal above, which then says what the
  last lines didn't. Only what the person typed at this
  session's prompt counts: a message from another session is no
  such line.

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
  --list FILE --record FILE --granted FILE --caller NAME \
  -- gcloud compute instances delete x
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
  approve one here: the person runs such a call themselves, or
  says yes to it ahead.
- **Runs a grave call the person said yes to ahead,** where
  `--granted FILE` names a list of them:

  ```json
  {"granted": [{"program": "gcloud",
    "words": ["compute", "instances", "delete", "x",
              "--zone=us-east1-b", "--project=ID"],
    "project": "ID", "said": "2026-01-30T17:00:00Z",
    "until": "2026-01-31T17:00:00Z",
    "why": "retiring x, said on 30 January"}]}
  ```

  A call whose program and words are a grant's, word for word and
  in order, runs from when its yes was `said` `until` it ends,
  seven days on at most, and is recorded with its `why`; of the
  grants laid for those words, the one whose yes was said last
  by then answers, wherever it stands in the file, so one laid
  ahead to follow another waits its turn; of two said at one
  moment the one that ends first answers, so a yes is shortened
  by saying it again with a sooner end. A yes is taken back by
  taking every grant for its words out of the list: with only
  the last one gone, the one said before it answers again, and
  that holds for a grant that has ended too, which is what
  keeps an earlier one for its words set aside. A grant is
  taken only where its words read one way, say
  `project` once in the program's own flag, hold no other call
  that is a change (one a `--command` or the words past a `--`
  would run), and reach that project and no other production
  project. A bare word that is a cloud program's name reads as a
  call of that program, so a thing so named is written with its
  kind before it, as `deployment/terraform` or
  `projects/ID/secrets/helm`; a plain path ending in
  `/bin/NAME` reads as a call of NAME whatever comes before it,
  and takes no grant where that call is a change. The flag is
  gcloud's `--project=ID`, bq's `--project_id=ID` and kubectl's
  `--context=gke_ID_PLACE_CLUSTER`, the name gcloud gives a
  cluster's context; gsutil has none, so no call of its is
  granted, and `gcloud storage` does the same, where the
  bucket's name in the words, not the flag, says whose data it
  is. A project named
  only in a label, a path or the name of what is deleted leaves
  the run to where the tools point, and isn't taken. A grant lets
  by nothing else stopped here: a call that touches the sign-in or
  prints its token, has a flag that makes it act on more than its
  words (those listed under **Can't judge**) or says its flag twice
  stays stopped, a grave one as grave, and no yes is taken for it.
  One that says `--flags-file`, `--kuberc`, or bq's `--flagfile`
  or `--bigqueryrc` as a flag of its own before any `--` is
  stopped as words, with a yes or none: what it does was never
  read. A
  granted list that is missing, isn't JSON,
  holds more than its `granted` list, holds one yes twice (the
  same words, said and ending at the same moments), or holds one
  grant short of a field, with a field more, on a day the
  calendar lacks, longer than seven days or said more than seven
  days ahead grants nothing; the last of those mends itself as
  the day nears. The refusal of a grave call says why a yes
  laid for its words wasn't taken, and the record keeps that as
  `ungranted`. Words the door judged grave and then can't pay
  to read again, to count the changes in them, are refused so
  too, as grave (1) and never as words it can't judge. Past a
  yes taken the words aren't read once more. With no yes laid
  nothing is read again, and the refusal is grave as it was.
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
  `config` write but `use-context`, `kuberc` with anything after
  it but `view` alone (its preferences are read by every later
  call and can name a server for the token), an output whose
  template is a file (`go-template-file`, `templatefile`,
  `jsonpath-file`, `custom-columns-file`: kubectl reads the file
  as the keeper and prints one that is no template as it stands),
  and the flags that have its kustomize start a program, spelled
  with `-` or `_`. An output whose template is in the call's own
  words passes, and so does one of those four names where it is no
  output: a thing's name, a selector's value, a word past a `--`.
  A preferences file laid before that refusal, or written some
  other way, stays in force: nothing here reads it.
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
  whose flags read many ways each do, a reading beside the
  text's own that was left out for its cost among them, since
  it may hold the very call a yes would be asked for, which the
  refusal says in a sentence of its own, as no way of writing a
  flag mends a script; a flag
  that has the program act on more than its words
  (`--flags-file`, `--configuration`,
  `--kubeconfig`, `--kuberc`, `bq shell`, any flag of gsutil's
  own but `-m` and `-q`, any of bq's own before its command but
  the few that say where a call goes and how its answer is shown),
  a file of more words among them wherever it stands (for
  kubectl, any word before the `--` holding `--kuberc=`, which
  its builds through 1.35 took), and gcloud's `--flags-file`
  and `--configuration` wherever either stands as a whole
  word, past a `--` and as another flag's value too, where
  gcloud still finds them: a remote command that says one is
  written as one quoted word; a run of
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
  `EDITOR` each do what a refused flag does. A wrapper that sets
  `KUBECTL_KUBERC` to `false` has kubectl read no preferences
  file at all, which closes what the list can't. `PAGER` is set to
  `cat`, not left unset, and the program is given no terminal of
  its caller's: with no pager named, gcloud and gsutil show their
  help through `less`, which starts a shell. The judge runs in the
  environment the program will get, to read where the tools point.
- **The list, the granted list and the record,** in folders the
  callers can't write, and the record's size: nothing here rotates
  it. A granted list is a yes in the person's name, so whoever can
  write it can have any grave call run.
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
- **It names no other file kubectl reads as the keeper.** The
  same reason as the four outputs holds for `--from-file` and
  `--from-env-file` with a client's dry run, for `-f`, `-k`,
  `--patch-file`, `--cert` and `--key`, for `kubectl cp`, and for
  others: each reads a file its caller may not and prints or
  sends it. This list refuses none of them, and is not the whole
  of them. They are the wrapper's to close, by its rule for
  paths above, and a wrapper that reads only an argument's start
  misses a path behind a `=`, as `--from-file=key=/a/file`.
- **It counts no uses of a grant.** A granted call runs as often
  as it is asked until its time, each run recorded, and what the
  program reads from its input or its files under those words is
  no more seen than any call's.
- **A grant's one change is counted among the cloud calls it
  finds.** What else the granted words run rides on the one yes:
  another program in a script it opens (`psql`, `rm`), a cloud
  program run there by a path outside a `bin` folder, and a
  script handed over in a flag it doesn't open, an instance's
  `--metadata=startup-script=` or a service's `--args`, which
  changes what it changes later as the machine's or the
  service's own account. The person reads the words they grant.
- **Past eight scripts deep it reads flat.** A script within a
  script is opened eight deep. The ninth is read there and no
  deeper, in a few wordings: each bracket, backtick, pipe,
  redirection and quote may end a command or stand inside one, a
  redirection is read with the word it names left, with it gone
  to its first blank or mark, a quote being a letter of it, and
  with it gone whole, quoted parts and all, a name bash fills
  may hold nothing, a backslash's form is read as written and as
  the letter it makes, an `eval` is no word, and once more the
  script is read with one level of its quotes paired. That
  pairing is simpler than bash's: a double quote ends at its
  next one, a `#` is a comment only at the start or after a
  blank, and a heredoc's body is paired like any line. So a
  program written in codes is not found there behind a `;#`, a
  quote inside a quoted `$(...)`, a `$$'`, a heredoc that holds
  a quote, or a second level of quotes, and a script that hides
  one so nine deep runs unasked. A redirection whose word holds
  a `${NAME:-default}` or a `$'...'` is not taken whole either,
  and a word that is `eval` or an empty quote and no command, a
  flag's value among them, is lost to the words after it: each
  of `kubectl >$'a\'s log' delete` and
  `helm --kubeconfig eval uninstall` is found there as a change
  and not as a delete. It finds more there than bash runs, a
  call that is only said among them, and a grant counts each as
  a change: a delete a mark stands inside may count four times,
  and reaches the count at which a script is refused that much
  sooner. A command whose verb stands behind a
  substitution, a quoted end or a program named by a path is
  found there as a change and not as a delete: where a change is
  let by and written down, so is that one, with no word of what
  it would destroy.
- **It doesn't know when a grant was laid, and bounds no line's
  stay in the file.** A yes said more than seven days ahead
  stops the whole list, but only until its day is seven days
  off: then the list is judged again and that yes answers in its
  turn. A line nobody takes out stands for as long as it is
  left there.
- **A grant pins the project and nothing under it.** A zone, a
  region, a cluster or kubectl's namespace the words leave out is
  filled in by the tools' settings at the run, which a caller can
  change through this door with a call that is recorded as a
  change of settings and not as the grant's, so a grant's words
  say each place themselves, as the example's `--zone` does. A
  kubectl context is taken for the cluster gcloud named it after:
  this door refuses every `kubectl config` write that could point
  the name elsewhere, and a caller who can write kubectl's
  settings some other way can.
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
  as `--json '%24httpMe' --json 'thod=DELETE'`; a line's
  end a variable or a `$(…)` of the shell's puts in a word
  of curl's request head, which is seen only as written; a
  file's text `-G` moves to the address (`-G -d @file`,
  `--url-query @file`); an address whose scheme sends its
  path as written (`gophers://`, which curl 8.23 refuses
  with a line's end, one written `%0D%0A` too); a header a
  variable holds whole, or whose name one opens, which may
  say a body's length; the `Host` of a second request in a
  body curl reads from a file (`-d @file`) behind such a
  length, at an address by its numbers; an
  address
  held in a variable; what a body names, a batch's parts among
  it; Google's hosts for a workspace's licences and devices; a
  tag bound to a project's thing, which is read as that
  project's; a deny policy named by `--attachment-point`, whose
  value is an address with no `//` before it. A change above every
  project is asked about as a change to each production project,
  and isn't counted apart from one.
- **A list or range of curl's** is read whole to sixty-four
  items or steps, a range as curl 8.23 takes it (a step after
  `:`, a letter range by its codes, one that runs down
  refused, a number or a step counted by its value whatever
  noughts open it), and a step with a blank or a `+` before
  it as well, which an older curl took; one of more is read at
  its first sixty-three and its last. Where several in one
  address multiply past sixty-four addresses, the first
  sixty-four are read in curl's order, then each list's items
  beside the others' first, and the last address of all, while
  a million characters last, an address counted with the parts
  it is made of. A call with addresses left unread
  that may be Google's (the word's host is one of Google's,
  `googleapis.com` or a registry at `gcr.io` or `pkg.dev`, or
  a list or range stands before the host's end, or a `Host`
  header names one) is held to be a grave change to every
  production project, a plain GET too: what it names or
  overrides there can't be said. The same fetch asked for in
  ranges of sixty-four steps or fewer is read whole. At any
  other host the reading is best effort:
  a project's name made across two lists past what is read is
  unseen, and a change there is held to be grave where a
  production project is named. A backslash leaves a brace or a
  bracket as itself; a word curl refuses (a list left open, a
  list in a list) is read as written. `--globoff` or `-g`
  isn't looked for, since what may take it back (`--next`, a
  file of options, a word the shell makes) isn't read: a call
  that says it is read spread all the same, so one with more
  brackets at a Google host than are read is asked about as a
  grave change, and a change may be asked about for a name it
  only spells with brackets. A bracket or a brace written by
  its number (`%5B`, `%7B`) is sent as itself and read as
  itself, with `-g` or without; a backslash does that only
  without `-g`, which sends the backslash too.
- **A curl call read past what curl sends:** each transfer
  is read by itself, parted at `--next` or `-:`, and a call
  is a read where every one of them is. Of several methods
  said in a transfer the one that may change most is that
  transfer's (any other over a POST, a POST over a GET or a
  HEAD), whichever curl sends,
  and an option curl is told to expand (`--expand-request`)
  is read as the option itself. Its value is read as written,
  and where that holds a `{{`, which curl fills in from a
  variable or leaves empty, the call is no read. A body so
  filled is a grave change where the call's addresses say,
  and to every production project where a word of the call
  ends its host as Google's do, an address or not, since the
  body may name any. Any other option so
  filled may name a host, a header or a method among them
  (curl 8.23 sent the header a variable's line break added),
  so the call is held to reach every production project
  wherever it is sent, as is an address filled in at a host
  of Google's, or before its path, or one whose host opens
  a list or a range, which curl spreads once it is filled
  and which what fills it may shut. Options are read by curl
  8.23's own list, each name asked of curl in turn: which
  hold the word after them and which stand alone. One the
  list doesn't have makes the call no read, whatever else
  it says, since another curl may take the name for an
  option cut short or for one that holds the next word; so
  does a file of options (`-K`) or of headers (`-H @file`),
  which curl alone reads:
  what the file names is unseen, so the call is asked about
  only where the command names production. So does
  `--next` or `-:` with no address before it, which curl
  8.23 refuses and a curl before it read on from; a `no-`
  before an option curl never turns (`--no-next`) or before
  another `no-`; and a call behind one of whose requests
  a second may ride. That is a line's end in a word curl
  8.23 was measured to put in a request's head as written:
  an address, a header (a proxy's too), an agent, a
  referrer, a cookie, a range, a method, a path said for
  the address, a bearer token, and what `--aws-sigv4` and
  `--haproxy-clientip` hold; one in a body `-G` moves to
  the address, of `--data-urlencode`'s only in the name
  before its first `=` or `@`, which curl leaves as
  written, and of `--url-query`'s only there or past a
  `+`; one past the `=` of an option the list doesn't
  have; a blank in a method, written, inside what the shell
  fills in (`${x:-DELETE /other?}`) or one it may fill in
  beside its letters (`DELETE${IFS:0:1}/other?`),
  since curl 8.23 sent what follows it as the path
  (`-X 'GET /other?'` asked for `/other?`); and a body's
  length said in a header:
  beside a body, a form or an upload, since curl 8.23
  sent the whole body behind `Content-Length: 0`, and
  with none of them where it is no plain
  `Content-Length: 0`, since curl 8.23 sent the next
  request on the same connection, whose head a server may
  count as that body; or its coding, but for a plain
  `Transfer-Encoding: chunked` said by `-H` with nothing
  before its name, which curl chunks the body for (with
  no body it sent an empty chunked one, which ends where
  the request does): with a blank before the name, or
  said to a proxy, curl 8.23 sent it beside its own
  count. What the shell fills in or spreads in such a
  header stands for any letters or none, and for what
  ends the name too (`Content-${e}Length`,
  `$(:)Content-Length`, `C{o..o}ntent-Length`,
  `Content-$rest`, `Transfer-Encoding${c:-:} gzip`, a
  `$e` that quotes part from the name), so it is held
  wherever the letters written, in the name or inside
  what fills it (`${x:-Content-Length: 0}`), may lie in
  one of the two names, and says so apart from a length
  written. What fills is read as far as it may reach:
  a `}` may close any `{` before it, since a quote may
  have kept one as written, and a `${` nothing closes
  is held whatever is written, since bash reads on past
  the word's end for its `}`
  (`"${x:+"a b"}Content-Length: 0"`); so a header beside
  one (`Content-${KIND}Type`) is held too, and a `[` or
  a `{` nothing closes is a letter as written. A header
  that may open with an `@` the shell leaves first
  (`"$e@headers"`, `${x:-@headers}`) is held as a file
  of headers. A header whose name plain variables fill
  in whole (`-H "$AUTH"`, `-H "$a$b"`) is read as it
  stands, and so is a method filled in whole
  (`-X "$METHOD"`, `-X "${METHOD:-PATCH}"`). A
  `$'…'` header is read as bash has it and, as other
  shells make of it, as a written `$` before a quoted
  word, which fills nothing in, so
  `-H $'Accept-Encoding: gzip'` reads as the plain
  quotes do. A list or a default the shell makes words
  of, one of which may open with a `-` (`{-X,DELETE}`,
  which bash hands curl as `-X DELETE`;
  `${x:--XDELETE}`; `-H {a,-XDELETE}`), is asked about
  as a word that is no option of curl's is, since the
  words curl gets aren't the ones written: so is a `-`
  past a default that ends in a blank
  (`a${x:-b }-XDELETE`, which bash parts there), and one
  a `$` stands before inside a `${`, where a `$"..."`
  is read with its quotes gone; a `-` past a
  plain variable (`"$HOST-internal"`) is read as it
  stands. Such a call is
  held to reach every production project wherever a word of
  it may name a host of Google's, a piece of a word past a
  blank or a line's end among them, since the second request
  may say its own `Host`. A line's end in any other word,
  a body's, a written format's (`-w`), a file's name or a
  name to sign in by (`-u`, which curl 8.23 wrote
  `%0D%0A` beside `--aws-sigv4` and `--digest` too), is
  that word's own and changes no reading. Each call so
  unread is a grave change to the production projects the
  command names, a plain GET too, and what is said of it
  to a session ends with the option
  it stopped at and why: of an option the list doesn't
  have, only as much as opens a name of curl's where a
  word may be run on to it, past a `no-` or an `expand-`
  too, and of a word that makes more
  addresses than are read, the cause alone. That is said
  of a call in the command's own words; one in a script
  file the command runs is told by the file's name. A body
  beside `-I` is a change,
  though curl 8.23 refuses the two together.
  Each word past a `--` is an address, whatever it
  opens with, and an option curl is told to expand takes the
  next word where the option itself does, so `-- -X POST`
  and `--expand-output -d` name no method and no body, as
  curl 8.23 sent them. The path `--request-target` sends
  is read with the address it stands in for, so a POST
  reads only where both are a read RPC's, but it is unseen
  above every project. A host curl maps to Google's
  before it looks it up, `googleapis。com` or one in
  full-width letters, is nobody's of Google's here.
- **A wget call read as wget 1.25 takes it:** options are
  read by wget 1.25's own list, each name asked of wget in
  turn: which hold the word after them, which stand alone,
  and which take `no-`. A name cut short is read as the one
  name it opens, as wget takes it, so `--meth=DELETE` is a
  DELETE and `--post-d=x` a POST; one that opens several
  names or none makes the call no read. `-e` and
  `--execute` are read by the setting they run, whose name
  wget reads in any case with each `-` and `_` dropped, so
  `-e method=DELETE` is a DELETE, `-e postdata=x` a POST,
  and a header set so names its host; a line that is no
  setting of wget 1.25's makes the call no read, as does a
  file wget reads options or addresses from (`--config`,
  `--input-file`, `-i`, and the settings of both), whose
  text is unseen. Of several methods said the one that may
  change most is held, a DELETE over any other, whichever
  wget sends. A call behind
  whose request a second may ride is no read either: a
  line's end in a method, a header, a referrer or an agent,
  which wget 1.25 was measured to send as written (a
  header's or an agent's line feed it refuses, and the call
  is held all the same); a blank in a method, or one the
  shell may fill in beside its letters, since
  `--method 'GET /other?'` was sent as `GET /OTHER? /p`;
  and a body's length or coding said in a header: beside a
  body, since wget 1.25 sent the whole body behind
  `Content-Length: 0` and a `Transfer-Encoding` beside
  its own count; and with no body where it is no plain
  `Content-Length: 0`, since wget 1.25 sent each as
  written, and a server may count the next request's head
  as that body. What the shell fills in or spreads in such
  a header's name stands for any letters, as in a curl
  call's, and a list or a default the shell makes words
  of, one of which may open with a `-`
  (`{--method=DELETE,x}`), is asked about as in a curl
  call's. Such a
  call is held to reach every
  production project where a word of it, or a piece of one
  past a blank or a line's end, names a host of Google's.
  An address's line's end is sent as `%0A` and changes no
  reading. Each call so unread is a grave change to the
  production projects the command names, a plain GET too,
  and what is said of it to a session ends with the option
  it stopped at and why. Unseen:
  what a settings file wget finds by itself says
  (`.wgetrc`, `WGETRC`), and a proxy a setting or the
  environment names. `--spider` isn't looked for, under
  which wget sends a HEAD whatever method is said, so a
  change said beside it is asked about for no cause.
- **Asked about for no cause:** a curl read with an option
  curl 8.23 doesn't have, as a name cut short that an older
  curl takes, which is written in full, or with `-K`, whose
  options are written out, each where the command names a
  production project; a header or another word of the
  request's head that holds a line's end at a host of
  Google's, which is written on one line, or a body's
  length or coding said in a header, which is left out,
  since curl says it itself (an upload in parts needs its
  `Content-Range` alone), or a method with a blank in it;
  a
  curl read with
  `-g` and
  brackets in its address that make more than sixty-four
  addresses as ranges (`[a-z][0-9]`), which is written with
  `%5B` and `%5D`; a curl call that fills in any option but
  a body or an address, a token in a header
  (`--expand-header 'Authorization: Bearer {{T}}'`) or a
  file's name (`--expand-output`), wherever it is sent, and
  one that fills in a body or an address at a host of
  Google's, whichever project it is for: each is written
  with the value in full, or, where the value is a secret
  that so written would show in the command, said yes to at
  a panel by a person who knows where the value comes from
  and that it is one line; with no panel it is refused and
  the person runs it. A curl address
  filled in, or spread past what is read, is asked about too
  where its text before its path holds a brace behind a
  backslash (`\{`) or brackets round a `-` that open no
  range, the zone of a host by its numbers
  (`[fe80::1%25br-lan]`), since that text is looked at as
  written; `gcloud apigee` with
  `--organization`, which names Apigee's own organization and
  a project's; `gcloud storage` or `builds submit` given a
  folder of the machine's own called `folders/5`, which is
  written `./folders/5`.
- **Scripts it can't find:** a path with a variable or a
  substitution in it, but for a leading `$HOME` or `$PWD`; a
  folder changed to other than by a plain `cd DIR`, or the ninth
  a command may stand in; a script
  found by its bare name on `PATH`, or run through `uv run`,
  `npx` and the like; one fed on standard input, `bash < FILE`,
  or to a runner, `xargs bash FILE`; one on another machine,
  `ssh host bash FILE`; a file over 256 KB; a script first met
  past four deep or sixteen files, or the thousand and
  twenty-fifth path
  looked for, which goes unread and is named so in the report
  where nothing else in the command is found, the command
  running all the same: sixteen harmless files run first leave the
  seventeenth unread, as do sixteen named in text no shell
  runs that the first reading took for commands, a
  here-document's lines under a name quoted in part; a file
  that only another's words name
  takes a place those leave. A command's files are given
  sixteen million characters of reading between them. Each
  file spends twice its length to be read and judged as it
  stands, which comes first; each filling of a file with words
  not put in it before spends three times its length, to fill
  the words in, to read what it runs and to judge it, each
  word again by its length at each place it is put, and each
  line again as far as a `$` that follows a name's `=`, or a
  `<<`, read back to tell whether a variable is set or a sum
  made there; all of it twice over where a quote has it read
  both ways. The same words again, from another folder, spend
  none of it. What a file runs is placed in each folder it is
  run from, eight at most, from a like sum kept apart: each
  run and each `cd` by its length and the folder's, and each
  file sourced by the words handed on to it. As a file
  stands, what it runs is first placed for nothing, so that no
  reading with words takes its place: under the folder its
  `cd`s have led to and where it started, each path once as
  it is written there, in 2,048 places a reading at most, a
  run after a `cd` taking two; any `cd` but a plain one leaves
  the text where it started from then on. A path is looked for
  once as it is so written. A file come to again under a
  folder a `cd` led to, by a path written otherwise there,
  through another folder, a `..`, a `.` or a slash twice, is
  fetched once and what it runs is followed from that folder
  too, sixteen times a command at most; a path from the root,
  or one where the command starts in no folder, is the file
  it is written as, and two ways of writing it are two of the
  sixteen files. What a text runs as the gate first read it is
  followed through first: no `trap`'s words read, a `${`
  ended at the first `}` with nothing in it run, a
  here-document named by one pair of quotes at most. What only
  the readings since run, a quote read both ways among them,
  is followed after it, among the paths and followings left.
  Each time a text is followed, the first too, spends what it
  cost to read, the first reading's from a sum as large as the
  reading's and the others' from another; past that one, what
  only they run is found by the placing that is paid for. No
  folder longer than 4,096 characters is followed then, until
  a `cd` from the root or the home folder: a file run after
  climbing back out of one is found only by the placing that
  is paid for. Past
  either sum on a run's words the file
  is asked about as it stands and named unread, as each file
  is where the command's own runs are past the placing sum: a
  script that
  runs four of its own verbs with its words makes 341
  readings, so one longer than about fifteen thousand
  characters is asked about for a plain apply, as is one of
  five verbs longer than about six thousand, and one of nine
  whatever its length, by the 4,096. One whose lines are read
  back is asked about sooner by what that spends: of four
  verbs, made of `--set image.tag="$V"` lines a backslash
  joins, past about twelve thousand, and of `--set tag="$V"`
  lines, where a name stands at the `=`, past about two and a
  half thousand. A command that first
  moves to a folder makes each reading from there and from
  where it started, which fills nothing again and counts
  twice: one of seven verbs is then asked about whatever its
  length. Past them while the files
  are first read as they stand, which takes files built for
  it, a shell file is judged as a program's is: one that names
  none of gcloud, gsutil, bq, kubectl, helm, terraform, tofu or
  pulumi passes unsaid, its own calls and the files it runs.
  A file read above and run again past
  the fourth file from the command is read there once more
  with its words, and what that reading runs is not read with
  them: the next run of a file that runs itself, or of two
  that run each other, with one more word each time, which is
  the sixth from the command, and a helper one file further
  on. A delete only the words of such a run make of the file
  is recorded as the change the file makes as it stands, and
  not asked about. A file
  first met past the fourth, one that runs itself there by
  another path among them, is left unread and named so. The
  reading is bounded in characters, not in time: of the files
  built for it that were measured, each run with other words
  as often as the reading pays for, the slowest held a command
  four to eight seconds before it was judged, on a machine
  busy with other work, and one not measured may hold it
  longer.
- **What a script is handed:** the words are put where the
  script's text says `"$@"`, `$*` or `$1` to `$9`, and nowhere
  else, and what that reading finds is asked about: the delete
  a wrapper's words make. It only adds. Every file is found as
  it stands as well, as it was before any word was read, so
  nothing recorded without the words is left out: a plain
  `./kc.sh get pods` is recorded as a change, the wrapper's
  call with `$@` in it, and a delete the words are part of is
  shown twice, as they make it and as the file holds it. No
  reading knows the words a file is handed surely enough to
  leave that out, since a word a shell reads again, a `shift`,
  a `set --`, a function, a `cd` to a folder that isn't read
  or a pipe into `xargs` each hand it others. These still run a
  delete unasked: a word copied
  into a variable of its own, `ACTION=$1` then
  `kubectl "$ACTION"`, since only a variable holding a cloud
  program is followed; a variable beside the words that holds
  more than one word, `kubectl -n $NS "$@"` run with
  `NS='x delete ns y'`, which a call typed at the prompt hides
  as well; a text that changes its words in a way not seen, by
  a command a variable names or a file it sources through one;
  a function called with words, `k() { kubectl "$@"; }` then
  `k delete ns x`, a `shift` or a `set --`, where the file is
  recorded as it stands, a change and not the delete; a run
  that only the reading as it stands finds, which is read with
  none of the words the file gives it, so a
  `./kc.sh delete ns old` there is read as `./kc.sh` alone; a
  run the readings with words lose, its folder past the seven
  they keep or its file read past the fourth, which is found
  as it stands, its change recorded with none of those words;
  a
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
  may hide what follows it on that line. What the shell that
  writes a heredoc runs itself is read whatever the heredoc is
  fed to: each `$( )`, backtick pair and default in a body
  whose name is unquoted, in the body's quotes and after a `#`
  in it too, put before the command the heredoc feeds. A body
  under a quoted or backslashed name, and a `\$( )`, are not,
  since the shell runs neither. The body ends where bash ends
  it, a line a lone backslash ends joined to the next first.
  What a substitution prints into a body a shell is fed is not
  read, though that shell runs it. What the writing shell runs
  is left out where the fed shell's reading says each call of
  it in the same order, and else stands whole. An opener
  nothing closes, a lone backtick or a `$(`, has the rest of
  the body read as commands, though bash runs none of it. A
  backtick pair is read as it stands, and beside that as bash
  hands its inside on, outside double quotes and inside them,
  so one pair holds another. Three more readings stand beside
  the rest, since where each ends is a guess: in double quotes,
  a default or a body, what a `$( )` holds past a bracket that
  closes nothing to bash, in a comment or after a `case`
  pattern, inside a `${ command; }` there as well; the
  commands of bash 5.3's `${ command; }`; and
  what a `$` runs that a backslash joins to the bracket or
  brace a line below. The text is read on from where it always
  was and its own reading stands whole, so a wrong guess
  reads a call no shell runs or counts one twice, and hides
  nothing the text's own reading finds. A reading beside
  is left out only where the first says each of its commands
  in the same order. Where one was found, the text's own
  reading is judged alone as well, so a variable, a folder or
  a file a guess made up takes the place of none the text
  set, and the scripts its own reading runs are followed
  before any a guess runs. What is read beside is paid for
  from a sum of its own, as large as what was left to read
  with, and is left out where that runs out, so the text's
  own reading costs what it did. In one reading of a text a stretch
  is read beside once from each depth, so a guess that ran on
  over a later one's place leaves the later one unread beside.
  A body, a pair's inside or a script a command hands on,
  worded as one read before from the same depth for the same
  reader, is said again as that one was read: met from
  another depth, or by a body's writer where a fed shell read
  it, it is read anew. A script a command hands on is read
  with its readings beside by the first reader of the
  command's script alone, which each command a reader finds
  in it comes to; one that a handed script hands on in turn,
  as the inner of `bash -c 'bash -c "..."'`, is first read
  one deeper, and so on to the depth scripts are read to.
  In a `${ command; }` no brace inside a
  `case` is taken for a group's, since one may be a pattern
  there: a `case` is one wherever a command could start, as
  after `then`, `do` or `!`, and its `in` may stand past
  empty lines. A bracket's inside there is read as far as
  bash may hold it past a pattern of a `case`.
  A `$( )`, a `<( )`, a `>( )` or an `=( )` among a command's
  words ends where the guard always ended a `$( )`, at the
  bracket that closes it outside quotes. Bash may end it
  sooner or later than that, for a bracket or a quote in a
  comment or in a heredoc's body, or a bracket after a pattern
  of a `case`: the command is then read again with each ended
  where bash may end it, and as it was read before, so a call
  either reading finds is asked about and may count twice. A
  `>|` writes a file and pipes nothing, though what stands
  past it is read as piped into as well, as it was. Still as
  they were: a `( )` subshell ends at the first bracket
  outside quotes, a comment's too; a `<( )` in a default or in
  a pattern's list is read for what it runs and feeds no
  shell; and after an apostrophe in `$'\''` a bracket ends
  where it did. A heredoc
  named inside brackets that close on its own line, as
  `(cat <<EOF)`, has the lines below read as commands and not
  as its body, as it was. A name a backslash at a line's end
  breaks over two lines, or puts on the line below, is read
  as bash joins it, and a backtick pair in one is taken whole.
  Where a name holds a `$(`, `${` or `$[`, a backtick, or a
  dollar before a quote, bash reads more into it than is read
  here and ends the body at a line not known here. So what
  stands below, to the name as read here or the file's end, is
  read for what its writer runs and as commands too, from each
  line on that no reading of it came to between two commands:
  an apostrophe in a line above hides none below. Past a
  quarter of a million characters read so, only from the first.
  A `<<` whose name ends no later line is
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
  A `{name}` or `{name[element]}` hard before a redirection or
  a here-document is the descriptor it opens in bash and a word
  in another shell, and a number of two digits or more there is
  a word in dash and zsh, or in bash where it is too wide: bash
  hands kubectl `delete` for `kubectl {fd}>log delete` where
  another hands it `{fd}` first, and one shell takes the number
  and hands the braces on. So every reading holds such a command
  once for each choice of those words kept and gone, and one
  digit is dropped in all. Past four such words in one command
  they are chosen by kind alone, every number one way and every
  name in braces one way, so a command that only a mix within
  one kind makes grave may go unread. Before `&>` bash keeps
  each as a word, ash takes a number there and zsh one digit or
  braces, so each is read both ways there, one digit too. A
  script read flat is read with each kind gone and with it
  left.
  A `$'...'` and a `$"..."` are read as a `$` before a quote,
  and a command holding one is read once more as bash has it:
  a `$'...'` ended past an apostrophe a backslash stands before
  and taken for its text, every backslash's form read as bash
  reads it; a `$"..."` without its `$`; a `$$` whole; and a
  backslash inside double quotes kept where bash keeps it. That
  reading only adds to the others. Where a stranger's words
  make it cost more than may be read, a door stops the call and
  a script file is judged by its words too and listed as unread.
  A script file only that reading runs is found by judging the
  command and its files a second time, apart, so it takes no
  place among the files read from one the first judging finds.
  A production project written through a backslash's form, or
  right after one, is not seen as named, and a cloud call that
  holds a `$'...'` among its own words is listed both ways.
  In double quotes, a default or a body, a `$( )` that a `(`
  or a quote in a comment, or a `(` a `${...}` holds, kept
  open past where bash ends it has the whole read once more
  as bash has it, with each such bracket ended where bash may
  end it; so has a `{` right after a `$$`, which bash takes
  whole. That reading only adds as well: it is paid for from
  a sum of its own, which takes nothing from the others, and
  is left out where that runs out.
  An unquoted cloud program's
name given as an argument, as in `grep gcloud`, still counts, and
asks when a production project is named too. It is a guard, not
a boundary: the sign-in it watches can still do all it could. A
login it records is a door: what runs on the far side isn't seen.
