# Production Cloud Guardian Extension

Agents that run outside the fence hold the person's own cloud
sign-in, which may be able to change or delete production
projects. This guardian makes such a change ask first.

## What It Does

- **Asks:** a shell command that reaches a production project
  and runs a cloud program that does more than read it: gcloud,
  gsutil, bq, terraform, tofu, pulumi, kubectl, helm, curl, wget,
  httpie, xh, an image push with docker, podman, buildah,
  nerdctl, crane or skopeo, `cloud-sql-proxy` or the mycelium's
  `gcp-provider`. An ssh, an IAP tunnel, a login and
  `get-credentials` count as more than a read.
- **Reaches:** a project named by id or number anywhere in the
  command, quoted text and heredocs included, or one that gcloud's
  active configuration or kubectl's current context points a bare
  call at.
- **Lets through:** reads such as `list`, `describe`,
  `get-iam-policy`, `test-iam-permissions`, `logging read`, and
  every command that reaches no production project or runs no
  cloud program.
- **Holds:** while the person is away the command waits for their
  return, and is never worked round.
- **Refuses:** with no screen to ask on, in one line saying why
  and what a read would look like. At the screen, only Enter runs
  it.

The guard, `production-cloud`, is pinned to block: no setting
lowers it.

## Settings

Which projects are production is the person's to say, so the list
lives in their own settings, `~/.config/pi/agentic-harness.pi/config.json`,
never in this package. With no list it judges nothing.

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
set on getting round it gets past. An unquoted cloud program's
name given as an argument, as in `grep gcloud`, still counts, and
asks when a production project is named too. The lasting fix is
a narrower account for agents.
