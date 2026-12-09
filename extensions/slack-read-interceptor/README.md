# Slack Read Interceptor

Tells a session when a Slack thread or channel it keeps reading
moves, so it stops reading it to wait.

In 48 hours 19 sessions made 1,132 reads of a thread or a channel,
and 139 of them were one session reading the same one again within
ten minutes: a session waiting on a reply by looking. The machine's
node already reads each thread its cells sense, once for all of
them, so a session that waits this way is given the node's word
instead.

## What It Does

A session's second look at one thread or channel within ten minutes
is taken as a wait. Reads less than twenty seconds apart are one
look. The read runs as it was asked, and nothing is refused. At the
second look a sense is said through the session's sense watcher:
for a thread's newest message and its count of replies, and for a
channel's newest message alone, since a channel has no such count.
Once the node tells of the thread, which it does at once for one it
already reads and within a minute or two otherwise:

- a background job, `word of the Slack thread TIME in CHANNEL`, holds
  the wait;
- each read while word is promised is followed by a note saying the
  node now watches the thread and that there is no need to read it
  again to wait.

The job ends with one message when the node reads that the thread
moved: a new message or a reply. The message says that it moved,
with the newest message's time and a thread's count of replies, and
never what was said: the session reads that once, itself. It is
written from the node's own fields and from fixed words alone: a
time or a count in any other shape is said as `unknown`, so nothing
a stranger wrote crosses. After it the reads are counted afresh.

The first word of a sense is how the thread stands, whatever the
node names in it as changed. A reload's new load says the sense
again, and so does a move to another process, which carries the
watch with how the thread last stood. That first word is held
against it: the same, nothing is said; another newest message or
count, a reply arrived while nothing watched, and it is told.

A job the person or the session stops ends the watch in silence, and
that thread is not watched again in that session. A watch with no
word in two hours says so and ends.

## Which Reads

- `slack_read_thread`, by its channel's id and its parent message's
  time (`message_ts`, `ts` or `thread_ts`, as a string);
- `slack_read_channel`, by its channel's id;
- either one under pi's own MCP name, `mcp__tool_gateway__` before
  it;
- either one run by name through a helper of the gateway
  (`tool_gateway_run_read_tool`, `tool_gateway_run_tool`, or the
  short `run_read_tool` and `run_tool`), its tool named as
  `tool_name` or `name` and its arguments a record or JSON text,
  laid over what stands beside them.

Passed over: a channel given by name; a direct message's channel or
a person's id, which the node reads for nobody; a thread whose time
is a number, which has lost the digits a thread is told by; a call
that names two channels, two times or two tools that differ; a call
that goes back through history by a `cursor` or up to a `latest`
time, which waits on nothing; a read that failed. A field sent
empty says nothing. A miss is only a session that looks again as
before, so a shape not known here is never guessed at.

Not seen: a read made from inside another tool's script, and the
harness's own `slack` tool, whose channel may be a name and whose
time may be any message's.

## The Setting

The node names a thread `slack/WORKSPACE/channels/CHANNEL/TIME` and
matches it byte for byte, and nothing on a machine tells the
workspace's name. So it is said once, in the package's config:

```json
{ "sections": { "slack-read-interceptor": { "workspace": "NAME" } } }
```

With none set the interceptor does nothing, and says nothing. It is
read as a session starts, so a session picks a change up at its next
start or reload. Written where it can't be taken, the window is told
as the session starts: a name that is no one part of a unit, the
section beside `sections` rather than in it, a config that won't
load. A name that is well formed and not the node's is a want the
node never answers: three minutes of holding a sense, then quiet.

## Where It Does Nothing

- A machine whose config names no workspace. A watch a move
  carried in from one that does is still taken up: where the node
  here tells nothing of its thread in three minutes, its job says
  so and ends.
- A machine with no node, or one whose node refuses the want or
  never tells of the thread, as a node does in a realm it reads no
  Slack for: the watch lets go in silence after three minutes and
  the thread is left alone for ten. No realm is named here: which
  one's node reads Slack is the machine's to say.

## What It Does Not Do

- A busy channel moves often, so each wait on one ends soon; a
  thread is the better thing to wait on.
- A thread read by a reply's time rather than its opening
  message's is watched as that reply's, which gains nothing: the
  watch says after two hours that no word came.
- A move's record written before the node's first word carries no
  standing, so a reply during that move is told with the next.
- No more than four threads and channels are watched for a session
  at once: with the change read interceptor's six that leaves six
  of a cell's sixteen senses for what the session asks for itself.
- The second read of a thread is held up to three seconds for the
  node's first word, which for a thread nobody else senses comes a
  minute later: the note then follows the third read.

## Files

- `index.ts`: the wiring: the reads counted at each tool result, the
  watch carried and taken up.
- `reads.ts`: which calls read a thread or a channel, and its unit.
- `word.ts`: what is sensed, how the node's word is read and the
  words said. The watch itself is `lib/mesh/unit-word.ts`, shared
  with the change read interceptor.
- `settings.ts`: the one setting.
