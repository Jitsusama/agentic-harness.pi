# Attention, Never None

Most of what went to `#all` was one peer's progress on its own
work, and carried in full in every other peer's context it is
spent on what they will never act on. So each message to a
group is judged against what the receiving peer works on: its
quest's title and summary, the repositories its trees are in,
and its groups.

- **Note:** in full to the model, with what its intent asks.
  For what is sent to this peer, a hold, and what is about
  this peer's work or the whole machine. On screen it is one
  line a message, `※ mesh: WCJQSG · finding · <how it opens>`,
  naming the group only when it went to one, and in full once
  expanded, so a session waiting its turn keeps its own work
  in sight.
- **Glance:** another peer's own business. Nothing on screen;
  handed to the model as one line with its next turn: at the
  end of the current step while it runs, or at the start of
  its next run while it is idle, or carried along with the
  next message noted in full. A digest spells
  out six and counts the rest, each cut to 160 characters.
  Glances survive a reload: each delivery records which it
  carried.
- **Act:** a note that starts a turn once the mesh settles,
  for an idle peer: a question put to it, or to a group it
  is in under a hold that went there, and
  for an orchestrator a finding or fyi sent to it by a session
  it leads, since passing those on to the person is its work
  (on 2026-11-07 three orchestrators sat on theirs until they
  parked). Any other fyi that only answers what the
  orchestrator sent is a note for its next turn, unless it
  names a landing or the orchestrator is parked: on
  2026-11-17, 532 of 1,097 such fyis to four orchestrators were
  answers, 322 of them a pivot taken up. Sessions now take a
  pivot up unanswered, since `mesh_read` shows who has it, and
  one that can't asks its orchestrator a question re the pivot,
  which takes a turn as any question answering it does. It
  waits 30 seconds and up to 30 more, the extra different for
  each session so peers hearing one message do not start at
  once, and what arrives meanwhile goes in the same turn. A
  question to the machine that another peer has answered by
  then is noted instead, and so is one another peer is
  answering, until that peer lets it go. When its run ends, or
  it does, with no answer sent, the question waits to act here
  after all, up to an hour after it was asked. A run that
  starts first, from the person or a turn, takes it along.
- **Turn:** a note that starts a turn at once (called a wake
  until 2026-10-25, when wake read as resuming from sleep).
  That covers a question or hold put to this peer, by its
  address or as one of each a question went to, and any answer
  to a question it asked, whether the peer is idle or busy. It
  also covers a question answering one it sent, while idle, and
  fresh news sent to an idle peer, by its address
  or in answer to it, by a present peer of this realm its last
  run's `Blocked:` or `Waiting:` line names: on 2026-11-23 a
  session blocked on another's promised sha sat idle for hours,
  since the sha
  came as an fyi with no thread. Each run that ends blocked is
  woken so once, under the hourly cap on one sender's news, which
  slows two cells blocked on each other to ten wakes an hour each
  way without ending their exchange, and an orchestrator's pivot
  acks stay notes. A
  busy peer has it steered into the run under way, read after the
  current tool, since a note waits for the model's current call
  to end, and when that call was the run's last, it waited for
  the person to speak. A question sent to several peers, or to
  a named group, asks each of them, and another's answer is
  never this peer's, since on 2026-10-25 a group question that
  gave each member its own part was silenced by the first
  reply. Since 2026-12-11 a send refuses a question with a
  named group in where it goes: one put to a group of seven
  woke each to say it was not theirs. Only a question under a
  hold still reaches a group, where the hold went, and each
  peer it parked answers.

Short of an orchestrator's own sessions, an fyi or a finding
never starts a turn, nor does a hold that
wasn't put to this peer; none asks an idle peer to do anything
now, so each waits in the session and is read with whatever
turn comes next, the person's or another message's. A finding
started one until 2026-11-03, when 764 of 1,518 messages
reaching a peer started a turn and 287 of those turns did
nothing but acknowledge. The one exception is an answer to a
question this peer asked, which it is waiting on however the
answer was sent. What a peer catches up on as it starts is
noted, since it rides the first prompt.

A quest marked `hears: addressed` (set with the quest tool's
`config`, `ref` `hears=addressed`, and cleared with `hears=all`)
hears in full only what is put to its sessions: what is sent to
their address, answers them, names them, holds, or is their own
orchestrator's pivot. Everything else, group fyis, findings and
questions included, is a glance, and the classifier isn't asked.
So a finding about its own work reaches it in full only when it
is sent to it or names its address; one sent to a group about
what it owns, without naming it, is a glance. `config` with only
the quest's `id` says how it hears, naming a value written by hand
that it can't read. It is for Joel's router (QEST-20261112-8GYNJ6), which is in an
orchestration by lineage: in the six hours to 02:45 on 12 November,
93 messages and 65k characters went to that orchestration's group,
and each would sit in its context to be read again with every line
he says. It is set on the quest rather than by environment, so it
holds through restarts and respawns.

An fyi other than an awaited answer, more than an hour old when it
reaches a peer, as after a reload, is a glance wherever it
went, since what it told has moved on (Skynet's register gives
an fyi an hour). So is a hold more than two hours old, the
longest a hold stands, since it no longer holds anything.

An fyi a peer put to this one is never cut to a glance for
being news. It is put to a peer when its `to` names that
peer's address, alone or among at most five addresses,
whatever groups it went to as well. Past its hour, or past its
sender's ten in the hour, it is still handed over in full and
starts no turn. Thirty of one sender's in the hour are the
most handed over so; the next is a glance. On 5 December lists two
hubs sent to a seat by address reached it as a line each under
"other peers' own work", and sat unread until they were sent
again as questions. Words the peer was handed already, a sender
it stopped, a receptor's signal, one of a longer list of
addresses and status an orchestrator reads in its sender's
presence are still a glance, and the digest sets those apart
under "sent to you by address". A
message from before today says the date it was sent beside
the time. A withdrawal is noted by every peer that
heard what it withdraws, and a glance of that not yet handed
over is taken back.

A glance waits for the next delivery, and a start finds the ones
still waiting in the session's own entries: each is recorded as
it arrives, and each delivery records the glances it carried.
The arrival's entry is a record a rollover leaves in the parent
log, as a host's kept view of a log does, so one still waiting
as a compaction lands is recorded again after it. Until
6 December what was kept of a log held every arrival from before
its last compaction and no delivery, so each start handed those
over again. A start whose read marker was held behind a message
handed over before the last compaction still hands that one over
again, glance or in full, while it sits at the top of the folder.

The judging is done by a classifier model when one is to hand:
the first of TypeSafe's Jev models with credentials, or the one
`PI_MESH_CLASSIFIER` names as `provider/model`. It takes well
under a second, and only a judgement of "another peer's" at 0.6
or more makes a glance. With no classifier,
`PI_MESH_CLASSIFIER=off`, a failed call or one slower than
2.5 s, a message is noted. A message that names this peer,
something it owns or the path of a file it is changing is about
its work without asking the classifier at all.

While a peer is changing files, the classifier is shown them,
latest first and at most twelve, and asked about what the peer
changes now as well as what it works on. That is what tells one
peer's merge on a shared group from another's: shown the files,
Jev put four unrelated "merging core" fyis at 0.73 to 0.81
"another peer's", where without them it stayed under 0.6 and
noted each in full.
