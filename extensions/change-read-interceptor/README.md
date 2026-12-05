# Change Read Interceptor

Tells a session when a change it keeps reading comes to rest, so it
stops reading it to wait.

On 4 December optimus made 3,038 reads of a change's state from 73
sessions. Of the 2,096 that named their change, 806 were one session
reading the same change again within ten minutes: a session waiting
on CI or a merge by looking (K205V7's count). The machine's node
already reads each change its cells sense, once for all of them, so
a session that waits this way is given the node's word instead.

## What It Does

A session's second read of one change within ten minutes is taken as
a wait. The read runs as it was asked, and nothing is refused. Where
word can be promised:

- a sense for the change's checks, state and place in a merge queue
  is said through the session's sense watcher, marked as a watch's;
- a background job, `word of shop/world#12`, holds the wait;
- the read's result is followed by a note saying the node now watches
  the change, how it last stood, and that there is no need to read it
  again to wait. Each later read while the watch stands says the same.

The job ends with one message when the change comes to rest: its
checks settled, or the change merged, closed or out of the merge
queue. A change that moves without resting, a queued one that starts
running, says nothing. The message is written from the node's own
fields with no read of the forge, and from fixed words alone: a
field holding anything else is said as `unknown`, so nothing a
stranger wrote crosses. After it the reads are counted afresh.

## Which Reads

A read is told by its own words, without running anything:

- `devx ci status --pr N` and `devx ci drill why N`;
- `dt pr view N` and `dt pr checks N`, of World;
- `gh pr view N` and `gh pr checks N` where the command names the
  repository with `-R` or `--repo`, or the pull request by its
  address;
- `devx binks review status N`, `check view shop/world#N` and
  `review list --pr shop/world#N`;
- Merge Garden's `merge_garden_get_pull_request` for Shopify's
  world, called directly or run by name through the tool gateway.

A command that starts something, such as `devx ci run`, is no read.
A read whose change its words don't name is passed over: a number
xargs fills in, or `gh pr view` taking its repository from the
folder. So is a call that reads more than three changes, a sweep
rather than a wait. A read made inside a codemode script is not
seen, and neither is the review tool's own, whose `watch` already
waits this way.

## Where Nothing Tells

Nothing is said unless the node took the want. A machine with no
node, a node from before the tray, or one that refuses the sense is
found out by one try in silence, and no change is tried again for
ten minutes.

Nor is word promised of a change the node has at rest, which a
session reads for something else. What a node keeps of a change
nobody sensed for a while may be old, though: a session that pushed
and reads its checks again finds the node still holding the last
run's end. So such a watch waits three minutes in silence. If the
node reads the change running in that time, word is promised from
then and the next read says so; if not, the watch lets go and the
change is left alone for ten minutes. A change the node never kept
is promised at once, and told as soon as the node reads it at rest.

A watch whose watcher goes, as at a reload, is taken up by the new
load's watcher. One that finds none within a minute says that
nothing tells of the change any more. After two hours with the
change never at rest, the job says so and ends. A move to another
process carries the watch, and it is watched on there under the
same job and to the same two hours.

## Cost

One read of the tray's record beside the second read, which holds
that read's result for at most three seconds. The sense is one of
the sixteen a cell may say, and it is lowered when the watch ends;
a session is watched for six changes at most at once, so the rest
stay free for what it asks for itself. The telling starts a turn in
an idle session, as any background job's result does: a session
that read a change twice for another reason pays one turn for it,
or stops the job the note names.
