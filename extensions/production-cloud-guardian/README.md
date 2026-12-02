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
