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
  apply, which may do either. A cloud call is found inside another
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
program only on 0. `door.ts` holds the judgement,
`lib/core/internal/guardian/cloud-readings.ts` how the words are
read and `cloud-sign-in.ts` the calls that hand the sign-in over.

A session's guard stops mistakes and asks a person when unsure. A
door's caller chooses its words and nobody is there to ask, so it
runs only what it can judge:

- **Runs:** a read, a change that names a project or context
  outside production, and any other change in production, which it
  records in the file `--record` names.
- **Refuses (1):** a delete or a change to access or keys in
  production, by the guard's own lists of such words. Nobody can
  approve one here: the person runs such a call themselves.
- **Refuses (1), whatever the project:** a call that hands the kept
  sign-in back to its caller, sends it elsewhere, or starts a local
  program as the account that keeps it. For gcloud: the `auth`
  group but `auth list`, `config config-helper`, a `config set` or
  `unset` of anything but a project, a zone, a region or a cluster,
  a `config configurations` write, `meta`, `interactive`,
  `components`, `init`, `feedback`, `survey`, `emulators`,
  `docker`, `cloud-shell`, `run services proxy`,
  `source repos clone`, `sql connect`, `sql generate-login-token`,
  `compute config-ssh`, `--no-log-http-redact-token`, and an `ssh`
  or `scp` handed a flag for this machine's own ssh. For kubectl:
  `edit` and `--edit`, `proxy`, `--server` and `-s`, a
  `config view` with any flag but `--minify` and `--output`, every
  `config` write but `use-context`, and the flags that have its
  kustomize start a program.
- **Reads a call every way its flags allow.** `--flag word` either
  holds the word or stands beside it, and only the program knows
  which, so `kubectl --match-server-version delete ns x` and
  `gcloud auth --project list print-access-token` are each read
  both ways and answered for the gravest. It goes by each
  program's own parser: kubectl and bq give a flag that wants a
  value whatever comes next, another flag included, and gcloud
  gives a flag no word that starts with a dash. Past 256 readings
  the call isn't read; `--flag=value` reads one way.
- **Judges a change by what it names.** Where the tools point is
  shared by every caller and can move between the judging and the
  run, so a gcloud, bq or kubectl change with no `--project`,
  `--project_id` or `--context` of its own isn't run (2). A flag
  that holds nothing, holds another flag, or stands past a `--`
  names nothing, and a change that says its flag twice isn't run
  either, since the program takes the last.
- **Can't judge (2):** a list at `--list` that is missing,
  half-saved, short an entry or a project's number, or empty, a
  read included; a record that can't be written, a read included;
  a program other than the four, or one whose name holds more than
  a path; more than 512 words or 32,768 characters, or more scripts
  within scripts than a bound allows; a flag that has the program
  act on more than its words (`--flags-file`, `--configuration`,
  `--kubeconfig`, `--kuberc`, any flag of gsutil's own but `-m`
  and `-q`, any of bq's own but the few that say where a call goes
  and how its answer is shown); a run of kubectl's short flags that
  may end in `-s`.
- **Records** each production change given leave to run, and each
  call it refused or couldn't judge by why, with the caller's name
  and the call's command, flags set aside, never a value. A call
  it couldn't judge the same way twice running is kept once. The
  line on stderr goes to the caller; the record is what the person
  sees. A change's line is written before the program runs, so it
  says the call was let through, not that it worked.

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
- **Time.** The judge is given a time to answer in, and no answer
  is no leave to run.
- **The program's name.** The judge knows a program by the last
  part of the path it is run by, and takes a plain path only.

What it doesn't do:

- **It is lists of known words.** What hands the sign-in over,
  what is a read and what is grave are each a list. A flag or a
  verb none of them names that prints the token, sends it
  elsewhere, runs something local, deletes or grants still passes,
  and a caller who means to get round a list can: SQL that builds a
  table's name from parts, a resource whose name reads as a verb,
  a grant made on an organisation or a folder above the project.
- **A call's files aren't read.** `kubectl apply -f`, `--key-file`
  and a copy's source are read and written as the account that
  keeps the sign-in, and the judge sees their names only. So a
  caller can have the program copy the kept sign-in's own files
  out (`gcloud storage cp` from the account's settings folder to a
  bucket of the caller's), or write a setting there. No wrapper
  closes this either: the program has to read those files itself.
- **It knows production by a project's id or number** among a
  call's words, standing free of letters, digits and dashes, or
  leading a bucket's name (`gs://<id>-backups`). A bucket named
  otherwise, or a kubectl context whose name doesn't hold its
  project, isn't seen. gsutil has no flag that names a project for
  every command, so its changes are still judged by where gcloud
  points.

What closes these is a door that makes each request itself, puts
the token on it, and never runs a tool that holds the sign-in.

## What It Misses

It stops mistakes, not intent. A cloud call is found only where
the shell runs a command, so a script that names the project
inside a file it reads, a program it doesn't know, or an agent
set on getting round it gets past. It also misses:

- **Another configuration:** a command that picks its own with
  `--configuration`, `CLOUDSDK_ACTIVE_CONFIG_NAME`, `--kubeconfig`
  or `KUBECONFIG` is judged against the active one, and only the
  first file of `KUBECONFIG` is read.
- **A login's own keys:** `gcloud compute ssh` may push a key to
  the project's metadata as it logs in. It is recorded as a login.
- **A deploy's identity:** `--service-account` on a deploy or a
  create is recorded, not asked.
- **Odd quoting:** a heredoc holding an apostrophe inside `$( )`
  may hide what follows it on that line. An unquoted cloud program's
name given as an argument, as in `grep gcloud`, still counts, and
asks when a production project is named too. It is a guard, not
a boundary: the sign-in it watches can still do all it could. A
login it records is a door: what runs on the far side isn't seen.
