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
second look a sense for the thread's newest message and its count of
replies is said through the session's sense watcher. Once the node
tells of the thread, which it does at once for one it already reads
and within a minute or two otherwise:

- a background job, `word of the Slack thread TIME in CHANNEL`, holds
  the wait;
- each read while word is promised is followed by a note saying the
  node now watches the thread and that there is no need to read it
  again to wait.

The job ends with one message when the node reads that the thread
moved: a new message or a reply. The message says that it moved,
with the newest message's time and the count of replies, and never
what was said: the session reads that once, itself. It is written
from the node's own fields and from fixed words alone: a time or a
count in any other shape is said as `unknown`, so nothing a stranger
wrote crosses. After it the reads are counted afresh.

A job the person or the session stops ends the watch in silence, and
that thread is not watched again in that session. A watch with no
word in two hours says so and ends.

## Which Reads

- `slack_read_thread`, by its channel's id and its parent message's
  time (`message_ts`, `ts` or `thread_ts`, as a string);
- `slack_read_channel`, by its channel's id;
- either one run by name through `tool_gateway_run_read_tool` or
  `tool_gateway_run_tool`.

Passed over: a channel given by name; a direct message's channel or
a person's id, which the node reads for nobody; a thread whose time
is a number, which has lost the digits a thread is told by; a call
that goes back through history by a `cursor` or up to a `latest`
time, which waits on nothing; a read that failed. A read made from
inside another tool's script is not seen.

## The Setting

The node names a thread `slack/WORKSPACE/channels/CHANNEL/TIME` and
matches it byte for byte, and nothing on a machine tells the
workspace's name. So it is said once, in the package's config:

```json
{ "sections": { "slack-read-interceptor": { "workspace": "NAME" } } }
```

With none set the interceptor does nothing. It is read as a session
starts, so a session picks a change up at its next start or reload.

## Where It Does Nothing

- A machine whose config names no workspace.
- A realm that is not the machine's home: another realm's node takes
  a want for Slack and never reads it.
- A machine with no node, or one whose node refuses the want or
  never tells of the thread: the watch lets go in silence after
  three minutes and the thread is left alone for ten.

## What It Does Not Do

- A busy channel moves often, so each wait on one ends soon; a
  thread is the better thing to wait on.
- A reply that arrives while a reload's new load takes the watch up
  is told with the next one, not by itself.
- No more than six threads are watched for a session at once.

## Files

- `index.ts`: the wiring: the reads counted at each tool result, the
  watch carried and taken up.
- `reads.ts`: which calls read a thread or a channel, and its unit.
- `word.ts`: what is sensed, how the node's word is read and the
  words said. The watch itself is `lib/mesh/unit-word.ts`, shared
  with the change read interceptor.
- `settings.ts`: the one setting.
