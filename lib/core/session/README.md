# Session Seam

One place to ask which conversation owns state, environment and work.
On plain pi, no host is installed: slots keep their existing global
symbols, environment calls read and write process.env, and owners name
the process as before. No extension is migrated by adding this module.

A host and a downstream package import the public barrel at
agentic-harness.pi/core/session. The contract has no dependency on
pi-durable or on pi's concrete context types.

## Identity and State

- sessionKeyOf(ctx) returns ctx.sessionManager.getSessionId(). Keep this
  id for life, reopening the same pi mirror file on host restart.
- sessionCwd(ctx) returns ctx.cwd, never the host's process.cwd().
- withSession(id, fn) runs a hook, tool or callback within the shared
  AsyncLocalStorage. ambientSession() reads that id, or undefined
  outside a wrapped call. The store is shared across separately loaded
  extension and package copies.
- sessionSlot(name, ctxOrIdOrUndefined, create) returns the old
  Symbol.for(name) value on pi. In a host it keys by session and name.
  Explicit ctx or id outranks ambient context. A hosted call without
  either throws NoSessionInHost.
- sessionCell(name, ctxOrIdOrUndefined) is a slot that can be empty,
  with get(), set(value) and clear(). On pi the value itself sits under
  Symbol.for(name), and clear() deletes it, exactly as code that
  predates the cell keeps it, so a reload between versions still finds
  what the last one left. In a host it keys by session and name, like
  sessionSlot, and is resolved once, when the cell is made.
- releaseSession(id) frees that hosted session's slots and cells on close.
  Never call it on reload. It does nothing on plain pi. The host owns
  disposal of timers, listeners, env and hints; deleting a slot does not
  dispose resources stored in it.

Prefer explicit ctx whenever available. Timers and promises created in
a wrapped call inherit its context. A shared watcher created for A does
not magically become B's watcher: bind each dispatch with withSession
for its target. Shared process infrastructure must not read ambient
session state.

## Environment and Startup

sessionEnv(ctxOrId?) returns an object with get(name), set(name, value),
delete(name) and snapshot(). On pi these act on process.env; snapshots
are independent copies. In a host, Host.env supplies the conversation's
mutable environment and copy semantics. These are not a temporary
process.env overlay.

The host merges the snapshot into command execution and child process
environments, setting PI_SESSION_ID to the stable pi session id. This
module does not change pi-ai's environment-key authentication. Different
model-provider keys still require the separate host/provider solution.

launchHints(ctxOrId?) consumes Host.hints in a host. Plain pi consumes
QUEST_WORKFLOW_AUTOLOAD_ID, QUEST_WORKFLOW_ORCHESTRATE (true only at 1)
QUEST_WORKFLOW_FIRST_WORDS, QUEST_WORKFLOW_FIRST_TEXT and
QUEST_WORKFLOW_SPROUT. FIRST_WORDS is a file token, returned as
firstWordsToken, not prompt text. The existing quest first-words reader
must resolve that token. Hosted firstWords are literal text. SPROUT is
a sprouted session's seed, returned as sprout and read as data by
quest-workflow (sprout-seed.ts), never as words to say. Each is deleted
once read, so an in-process restart can't replay it.

## Host Contract

Call installHost(host) before loading any extensions. A second install
throws. It returns cleanup that removes only that host; use cleanup
only once its conversations have stopped. hosted() reads the same
agentic-harness.host.v1 symbol in every library copy.

Host supplies:

- kind: pi-durable, key: a stable host identifier, and owner: the host's
  pid, startedAt, optional bootId and optional startTicks.
- holds(id): busy, idle, parked or undefined when closed.
- env(id): that conversation's SessionEnvironment.
- hints(id): LaunchHints, consumed once, not again on reload.
- close(id, why): stop accepting input and emit session_shutdown for
  just that conversation.
- stamp(id, how): emit SESSION_STAMP_EVENT on that conversation\'s
  pi.events bus inside withSession. The payload is SessionStamp:
  session (the pi id) and how (signalled or closed). The quest workflow
  records the ending and releases its lease. Emit before runner shutdown;
  reload and viewer detach emit neither ending. Remove subscriptions on
  runner shutdown so reload does not keep an old quest state.
- park(id), optionally: park one idle conversation, as park-workflow
  asks once its rule holds. The host stops it as at a host stop,
  keeping it held, and wakes it in place when the file its
  MYCELIUM_WAKE names is written, a viewer types or one attaches. The
  park happens after the asking call returns.

Wrap every runner entry, tool execution, provider hook, input handler
and host callback with withSession(id, fn). A missing wrap is visible
as NoSessionInHost when session state is requested. Do not use
enterWith: sibling dispatches must restore the caller's context.

## Ownership and Other Processes

sessionOwner(ctxOrId?) returns the current ticked pi owner, or the
host owner plus session and host fields. SessionOwner is exported
for host authors. Core ownerStanding and tickedStanding first check
the process identity, then check whether that host still holds the
session. Legacy owners have no extra check. processKey distinguishes
co-hosted session owners while preserving its legacy process key.

Other processes read HostRegistry: key, owner and sessions, each with
id, state and since (an ISO timestamp), and fence once the session's
tools have told one (Host.fenced). A missing fence means the node must
refuse, never that the session runs unfenced: its runner's shell or file
guard hasn't told one, either guard said it left (Host.left), the
record came from another harness, or its folder lies past a link,
outside what the fence keeps read-only, or under a folder another
account may write, from pi's state folder down, now or as the host
started. That covers what this host writes; the node, reading, also
refuses a records folder or record that isn't its own account's
alone, so one put there by another account names nothing. A fence
speaks for what pi's shell and file guards hold: a runner where
neither loaded tells nothing, so what it started isn't counted, and
the language servers the lsp tool starts, a project's own among
them, run outside any fence. The code pi compiled and runs
unfenced later is closed to a fenced command too: the host's and
node's compile caches lie in pi's state, and node's and jiti's in the
temporary folder are the fence's own. hostRegistryPath(owner) names
the list under the existing package state folder:

~~~text
$XDG_STATE_HOME/pi/agentic-harness.pi/hosts/<pid>-<startTicks>.json
~~~

Without startTicks the filename uses startedAt instead, supporting
macOS. XDG_STATE_HOME falls back to ~/.local/state. Rewrite the whole
list atomically on every open, close and state change. Serialize publication
in state-change order so an older snapshot cannot overwrite a newer open.
Publish it
before a session publishes any lease or presence. An absent session
in a valid list is gone; missing, malformed or mismatched lists are
unknown, never proof that reclaiming work is safe. askedOnce and
askedOnceWithTicks share each host list snapshot within that census or sweep;
start a fresh fact operation for the next sweep rather than caching verdicts.

endSession(owner, why?) invokes Host.close only for an owner matching
the installed host's full process identity. Plain owners get today's
SIGTERM only after its recorded process identity is confirmed running;
gone, unknown or malformed owners are refused. Closing a hosted owner in another process refuses and names
the host control socket: the transport belongs to the host/mesh piece,
not this module. It never sends SIGTERM to a shared host.

## Held for Resume

roster.ts is imported directly, not through the barrel. HostRegistry
files name a host process and vanish with it; each realm-kind host also
keeps a roster under the package state folder that outlives restarts:

~~~text
$XDG_STATE_HOME/pi/agentic-harness.pi/host-rosters/<realm>-<kind>.json
~~~

The host writes a hold before the engine registers a conversation and
removes it only after a deliberate close or release commits. A host
stopping, crashing or being killed leaves its holds in place.

heldSessionStatus(id, {dir?, hostKey?}) answers held, unheld or
unknown. Held wins over everything. Unheld needs every roster read
whole and none holding the id. No folder, no rosters, a named hostKey
with no roster, or any unreadable or malformed roster answer unknown.
A reaper deletes only on unheld.

engine-folders.ts counts what the host engine keeps for each
conversation, `host-engine/<key>/<id>` in the package state folder,
and removes none of it; one holds its conversation's durable store.
engine-pass.ts is what removes them: sightEngineFolders() marks a
folder the first time no roster holds it, takeEngineFolders()
removes, up to two gibibytes a pass, those seen unheld and unwritten
for seven days, and engine-pass-when.ts says at which moments a
pass may ride. A file named `engine-pass-held` beside `host-engine`
holds every pass while it stands (enginePassHold(),
enginePassHeldBy()): a run reads it once, as it sights, a pass it
is laid under stops and says so, and a key never sighted is left
unsighted under it where no pass has stamped, its first sighting
whole for the run after the hold. A folder's last write is its own
date or a file's, but for a shared-memory file and an empty log,
which a read of the store dates anew (madeByRead()).
engine-holding.ts reads what a folder's store still holds:
storeHolds() answers nothing, the tasks not ended and the inputs
not settled, or that it can't be told, with why, and makes no file
and moves no date a pass goes by doing it. It names the states
that are over and counts the rest, so one it has never heard of
holds the folder, and it gives a store five seconds to answer. A
pass asks it of each folder that may go by its age, before the
folder is moved aside, and leaves one that holds work or can't be
told of, at any age, counted with its bytes, named where an input
is queued, the first twelve, and where it is the first that can't
be told of. One with no store goes by its age and is counted.
countEngineFolders() tallies folders
and the bytes of their files under the one thing the disk says of
each: held by a roster; rosters unread; unheld and written within a
day; unheld, a day quiet, its session log gone; the same with its log
standing. The unheld and a day quiet are counted again where they
have been quiet past seven days, and of those past thirty, so a rule
that keeps what was written lately can be chosen by what lies beyond
its line. Quiet is the time since a folder was last written in, not
since a host let its conversation go, so a rule that removes by these
ages must also keep what was let go lately. A folder is asked of its
own key's roster, in whatever case either spells the id: a key with none
reads rosters unread, whatever another key's says. A folder that
won't list is counted unread, under no tally, and so is the engine's
or a key's own, and each one not reached by the moment a caller
gives, so the tallies of a count cut short are floors. A log is
looked for in the folder pi is told to keep them in
and in the account's own, each read itself and two folders down.
Where neither stands, one won't list, or one holds a link not named
as a log (which is never followed), none is called gone. The hourly
sweeper says the line in its journal, within half a minute, at every
run but one that stood down for a quiet disk, so a rule for removing
them can be chosen from numbers.

## Migration Gate

`tests/package/runtime/session-state-is-keyed.test.ts` detects direct
process.pid, process.cwd(), processGlobal(), Symbol.for(), globalThis
member access and process.env writes in extensions. It parses syntax,
ignoring comments and strings; it is not alias/data-flow analysis.

Today's sites wait in `tests/package/runtime/session-state-waiting.txt`,
by extension file and kind. Lower the count in the same change that
migrates a site, removing zero entries. New shortcuts fail. A genuine
process-wide service needs a reviewed exemption rather than a session
slot: its owner moves it to
`tests/package/runtime/session-state-exempt.txt` as
`path:kind count reason`, and a line without a reason, or a count the
file outgrows, fails.

The waiting list is empty, so package.json declares
`pi.sessionStateKeyed: true`. A host that honours it loads one copy of
each of the package's modules for every folder its conversations run
in, rather than a copy per folder, so module state is shared by all of
them. The gate fails while the declaration stands and any site waits,
so a new site is keyed or exempted before it lands.
The gate does not scan library code: wave 2 owns its library migrations.
