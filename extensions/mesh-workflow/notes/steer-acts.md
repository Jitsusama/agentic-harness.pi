# A Steer's Acts

In place of words ([Steer](steer.md)), a steer may carry an
`act`, with no text needed
([`pausing.ts`](../pausing.ts)):

- `stop` ends the run in progress at once; the session stays
  open and listening.
- `pause` lets the run finish the turn it is on, tools and
  all, then ends it. Until Resume, a talk or the person typing
  in the window, any other run that starts is ended as it
  starts, whatever started it, and mesh messages arrive
  without a turn. Presence says `paused`, and a reload or a
  park keeps it. One left for a session that isn't running
  waits in its inbox, which a session first takes three
  seconds after it starts; its start reads what waits there
  before it hands anything over, so a message that woke it
  starts no run either. One gone by that first look, taken back
  or taken by another session of the address, held nothing:
  the session is then asked one turn over what was handed
  over meanwhile, where any of it asked a turn. It is asked
  none where that look couldn't read an inbox, which may hold
  the Pause still, where a Resume or a talk taken at the look
  started a turn of its own, or once the session has ended.
- `resume` clears the pause and has the session carry on
  where it left off; with text, the text is the turn instead.
- `park` (`{"act": "park", "at": "<ISO time>"}`) ends the session's process now
  if it is idle, or else once the turn it is on ends, as
  `pause` waits, so it holds no memory; it stays held, and a
  message, a key or a window wakes it, as after an idle hour
  ([park-workflow](../../park-workflow/README.md)). Idle time
  counts for nothing, but whatever else holds a park still
  does, and a refusal says why in the window and in a host's
  journal: where parking is off, and where neither a holder nor
  a host that parks one conversation alone keeps it, since
  parking that one would only end it. Mid-run, it is asked as
  the Park arrives and again as the turn ends, so one that would
  be refused leaves the run going. A talk, `resume`, `stop`,
  `pause`, `close` or `carry` before it lands calls it off. A
  `park` doesn't wake a session already parked, so one written
  before the session last started, or before the person last
  talked to it, is dropped, and so is one with no `at` to say
  when it was written.
- `close` ends the session for good, as /exit does: any run in
  progress is ended, then pi shuts down, so its record reads
  closed rather than lost (in a host, the host closes it, and its
  journal names the steer's writer), and `restore.json` and Reopen Them
  All don't offer it back. Its quest, trees and Needs You
  items stay, and for 24 hours `quest reopen-sessions` can
  still reopen it by id.
- `carry`, with `to` naming a machine (`{"act": "carry", "to":
  "penelope"}`), takes the session's work to that machine, as
  `mycelium carry <quest> --to <machine>` asks of each of a
  quest's sessions: any run in progress is ended and waited
  out, every tree the work broker holds for it, its own file, the
  fence its commands run under and its quest's remembered facts
  go into its quest's handover with its done file written last
  ([`carrying.ts`](../carrying.ts)), and then it closes as `close`
  does. A run that starts from then on is ended. A carry with no
  machine, or one that isn't a hostname, is no act; one that
  fails, as with no quest loaded, leaves the session open and
  says why. A session still running a harness its install left
  over 15 minutes ago refuses at once, naming both versions, so
  it carries only once it has reloaded onto current code
  ([`current-code.ts`](../../../lib/internal/carry/current-code.ts)).
  A pi its mycelium holder runs itself keeps its window
  ([`carried-window.ts`](../carried-window.ts)): before it closes
  it names the carried join (`scripts/carried-join.ts`) as its
  holder's next command and goes quiet, and the join waits up
  to 20 minutes for the session to arrive on that machine, then
  runs the words the node gives to join it there, so the window
  shows the session where it runs now. One that doesn't arrive
  in time is said, and the window waits for a key. A close that
  fails takes the join back and the window draws again; a pi no
  holder runs itself closes as before. A host's conversation
  leaves a carried note naming the machine instead
  ([`carried-note.ts`](../../../lib/internal/session/carried-note.ts)),
  and each window viewing it, once its attach ends, reads the
  note and runs the same join. A note is read only for the five
  minutes a carry's close may still be landing in, so a session
  carried back and hosted here again closes its views as before.
  The work integration's README says what the handover holds.
- `fill`, with `text`, puts the text in the session's prompt
  without sending it, for the person to read and send: what a
  to-do's act fills as it brings the session forward, as Joel
  asked on 8 November. A prompt with words in it already is left
  alone, and the text is shown beside it instead. A fill with no
  text is no act.
- `move`, with `to` naming `attended`, `background` or `pi`,
  ends the session the first moment nothing holds it, for a host
  to take its file up, or, from a host, for plain pi to
  ([`moving.ts`](../moving.ts)). Nothing is lost: it waits out
  a run, messages queued for it, background jobs, an open prompt
  and text typed but unsent, which park weighs too
  ([`lib/internal/session/free.ts`](../../../lib/internal/session/free.ts)).
  Until then presence says `moving`, with what holds it, and
  runs go on as ever, so nothing is left unanswered in its log.
  A move back to plain pi waits out a run only 5 minutes
  (`RELEASE_WAIT_MS`): then it ends the run at its turn's end,
  its tools done, and records that the move stopped it, so
  plain pi tells the conversation to carry on from where its log
  stops ([`job-workflow/cut-off.ts`](../../job-workflow/cut-off.ts)).
  Any other hold, and a move into a host, waits up to 45
  minutes before the move is called off.
  Before it ends it writes a move note
  ([`lib/internal/session/move.ts`](../../../lib/internal/session/move.ts))
  naming its file, where it goes and its addresses, which
  `scripts/host-cutover.ts` reads to adopt it and the restore
  file reads to offer a released one back. Resume, a talk or
  the person typing cancels it. A pi its mycelium holder runs
  itself moves into a host in its own window instead
  ([`in-place.ts`](../in-place.ts)): it waits for 5 s with no key
  pressed, resting 5 minutes when a minute passes without one,
  and typing defers it rather than cancelling. Then it names the
  join (`scripts/host-join.ts`) as its holder's next command and
  exits drawing nothing, so the window keeps its place, size,
  focus and last frame until the host's viewer takes it over.
  A move with no valid `to` is no act. A pi in a terminal ends the moment it asks, as a host's
  conversation does; one over RPC ends when its client next
  sends it a command, as pi's RPC mode holds every shutdown for.
- `answer`, with `want` naming a want by its id and either
  `value`, one of its choices, or `other`, the person's own
  words, answers the open ask the want stands for, as if picked
  or typed in the window: the prompt comes down, its record says
  the answer came from outside the window, and the want ends. It
  is how Needs You answers a question where Joel is, as he
  asked on 11 November. Only a question asked through one prompt
  says its choices on its want (`ask`, with `choices`,
  `recommended` and `allowOther`); a tabbed one says only its
  words. An answer for a want that has ended, with a value it
  doesn't offer, or with words where it takes none answers
  nothing, and the window says so in a line. An answer with
  `look` naming a look by its id in place of `want`, and `value`
  one of its choices, answers that look instead: it resolves
  with what he picked, and the agent is told what he answered and
  to what. It goes to the look's session's inbox, or its quest's
  when that session has ended, and a session answers only a look
  of its own or of its quest's. A look no longer waiting answers
  nothing, and the window says so. An answer without a `want` or
  a `look`, with neither a `value` nor `other`, or with `other`
  for a look, is no act.

Only the person may act, but for a cell's hold: a steer from
anyone else that carries any other `act` is read for its text
alone. The person here is whom a steer's `from` names: Joel, the
person, or nobody. The inbox can't tell who wrote a file, and
[Steer](steer.md) says what keeps a sandboxed command from
writing one.

A cell may hold another or wake it: a `pause` or a `resume`
whose `from` is a cell's address, as `/cell` sends through the
node, which passes it as it was said. So the address is whom the
steer claims, and what it does is bounded where it lands
([`pausing.ts`](../pausing.ts)). A cell's pause holds the session
as the person's does, says who signed it in the window and in a
host's journal, and presence names the cell as `pausedBy`; it
adds nothing to a pause the person put. A cell's resume carries
none of its words, lifts a hold a cell put, and has the session
carry on under the harness's header, never as the person's words.
Where the person paused the session it is left, saying why: only
they lift that, from the launcher, by a talk or by typing in its
window. A cell's resume calls off no move the person asked. Anyone
else's words end a cell's hold, saying so, and leave the person's
pause standing: those words start no run and are handed over with
no turn, to read once the person resumes it, which the window and a
host's journal say, a talk they came as says `failed` with why, since
no reply is coming, and that the words are kept, and a Park the
person asked stays asked. Parked, such a session is not woken by
another's words or resume: they wait in its inbox, and their talk says
nothing until it next starts. The person's own steers wake it, as do
a carry an orchestrator ordered or this machine's node chose and the
machine's answer to a secret ask. What waits in the inbox counts in
the order written: behind the person's own Stop another's words wake
it, and behind a Pause of theirs left since it parked they don't. A run a steer ends leaves away mode on.
A steer naming nobody is read as the person's, and the node refuses
that from an agent's process as it does one naming them
(`claims_the_person` in mycelium's `src/steer.rs`).
