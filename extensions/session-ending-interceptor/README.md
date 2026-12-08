# Session Ending Interceptor

Refuses to ask the person to log out, reboot, restart, shut down or
switch users on a machine while other pi sessions are live there.

## What It Does

Each of those ends every pi session on the machine, busy or idle. On
18 November a session asked for a log-out on equilibrius, and five
sessions ended mid-run. So, under the `no-session-ending-ask-while-live`
guard, which blocks by default:

- **An `ask`, `show_person` or `mesh_wait` call** is refused before it
  runs when its prose asks for one (a prompt, a look's why or ask, a
  wait's why or when), when a question's tab label, an option, a
  choice, a look's title or a wait's title or step names one, when a
  wait's check is a session-ending command, or when a wait is done at
  the next boot. An ask in a wait's title or steps that names no
  machine is read as on the wait's machine, in any case, when the
  node knows it; one it doesn't know names none, so every machine is
  checked. Settling a wait (`done`)
  or taking a look back (`withdraw`) asks nothing.
- **A reply** is never withheld. Until 6 December one that read as an
  ask had its text replaced once finished; in the week before, all 39
  replies withheld were false alarms, facts of the work such as a step
  noting that production restarts then, and each cost the reply and a
  turn. So the rule is said up front instead, in the resident prompt
  where a realm is named: never ask the person to end a machine's
  sessions while others are live there, and tell the orchestrator.
  A reply's text and calls are still read, for what the person reads
  beside a later call.

Asked again unchanged, a refused call goes through as a recorded
override. It is known again by every act and machine it asks for, not
by the refusal's wording, since sessions move between busy and idle in
seconds; an ask added beside a refused one is refused afresh.

It is refused while any of the machine's mycelium nodes, one a realm
(work and personal here), says a session other than the asker's is on
that machine in any state but ended, idle, unreachable and states it
doesn't know included. A
reboot ends every realm's sessions, so each node is asked. The
session's own realm's node must answer; another realm's socket that
refuses a connection, as one a node that ended leaves behind, holds
no sessions, while one that connects and says nothing is a node that
can't be read. The
addresses, states and machine names a node gives are said in a refusal
only when they keep to their shapes. A session the node names no machine for counts as on
every machine. An ask that names no machine is checked against every
machine the node knows (the sessions' machines and the node's
`Machines` list, with this machine standing in for the sessions'
when they can't be read), and the refusal asks for the name. Every
machine a node has named is kept, in
`~/.local/state/pi/agentic-harness.pi/session-ending/machines.json`,
and still counts when that node, or every node, can't be read, even
in a session started since. So "restart equilibrius" is still read as
an ask. Every session on the machine adds to that one
file, so each addition reads and writes it under a lock, and two
adding at once lose none of each other's. This is the
rule of EWUL44's `se7_guard_no_live_sessions`, which guards its
pairing script's log-out the same way.

Where no mycelium realm is named, as for a consumer without mycelium,
there is no node to ask and nothing is refused. A realm named with no
node to answer, its runtime folder missing included, counts as a node
that can't be read.

A node is read a second time before it counts as one that can't be
read. When one still can't, what the other nodes named is counted
as ever, so an ask is refused for a session any of them says is
live. An ask that nothing read refuses goes as written: a reboot is
often wanted for exactly that. A report to the person, and a line
under the call's result, say which act on which machine went
uncounted, or may not all have been counted, so the session says so
before the act is done; with the guard off the person alone is told.
A check a wait runs that would end sessions stays refused then: it
runs with nobody asked, so nothing said beside it reaches anyone
first. Until 8 December every such ask was refused, and the refusal
told the person to turn the guard off.

## What Spares a Session

Two things on this machine let an ask through that would otherwise be
refused. Both are read only for an ask that would be refused, so an
ordinary reply pays nothing, and anything that can't be read spares
nothing, as on a Mac, with no logind. logind is given about two
seconds to answer, and so is the read of the presences, markers and
host lists, files on this machine; a read that answers later spares
nothing. The two are read apart, so a parked read that fails leaves
none parked while a log-out with linger is still spared.

A spare stands only beside plain commands. Once a look, ask or wait
asks for an act, every command it shows the person must be a
plain reboot, shut-down or log-out, read whole after a prompt and a
`sudo`: `systemctl reboot`, `systemctl poweroff`, `reboot`,
`poweroff`, `shutdown now` with `-r`, `-h` or `-P`, `loginctl
terminate-session` with or without a session, or `niri msg action
quit`, a session given by its id and never by an option such as
`-H`. Any other command, in inline code, a quote it asks to run, an
indented or prompted line, in a blockquote or not, or any fence (a
`#` line in a fence that may be a terminal's session is root's
prompt, not a comment, and a shell fence's comment is held to the
prose check below), or a backtick left unpaired, spares nothing,
and every session counts as without a spare. So does any line
holding three backticks or tildes that isn't a fence line indented
three spaces at most, with no backtick after a backtick fence's
opening: a fence on one line, in a blockquote, on a list's marker or
indented further is drawn as code by some renderers and not others.
Every fence is read line by line, a `md` or `markdown` one too, since
it is drawn as code. What the run's replies said, their text and
every ask, look or wait they made, counts beside each later call
until the person next speaks, typed or through a host, or
the run ends, since they read it all together. A job's result or a
peer's nudge comes as a message too, but isn't theirs, so it forgets
nothing. Reading each spelling of each act widened what the guard
let through one spelling at a time, so code that isn't on that
short list isn't read. Prose can't be held to a list, so it is held
only to a list of words: one naming a command (`sudo`, `systemctl`,
`kexec`, `init 1`, `ssh`, any kill), or a soft or user space reboot,
a next root, linger or `KillUserProcesses`, spares nothing. So "run
sudo reboot" written without code spares nothing either. A plain
command shown as code, indented, prompted or in a quote it asks to
run is taken out of the prose first, where it sits, so its own
`sudo` doesn't count, while the same words written bare still do. A wait's
checks, run by the machine rather than typed, are read as commands
as before, and since they run unread as the person, one spares
nothing when it names a command word, read as code, or hides what it
runs behind the shell: double quotes, a variable or substitution, an
escape, a glob or braces in a word, or quotes splitting one. A word in
single quotes standing alone, as `grep -q '1.13.0'`, hides nothing
and is read like the rest. A check that only reads the system
(`systemctl is-system-running`, `is-active`, `status` and the like,
with nothing but names after it on its one line) always passes. A
check naming no listed word, as `fuser -k`, passes too: checks are
held to the word list prose is. Such a check in a reply's calls is
read beside every later call in the run, whatever order the calls
come in.

Where a full read might have spared those left, the refusal ends
"None here was spared:" and says what couldn't be read, such as a
host list or a next root holding a tree. Where a spare would have
stood, or a full read might have let one, but what the reply shows
isn't plain, it says so instead and quotes the command, fence line or
word that tripped it. A logind that can't be asked reads as one that
doesn't linger. Each of those, and each ask a
spare let past, leaves a `session-ending-spare` entry in the
session's log, not sent to the model, naming the asks and the
sessions spared and why.

What follows a spare is read beside it. Once a spare let an ask
through, a later look, ask or wait in the same run whose words
name a command spares nothing either: a command shown that isn't a
plain one and holds a command word, such as `sudo systemctl isolate
rescue.target`, or a command word in prose, such as "copy the tree
into /run/nextroot". A later wait's check counts as it does beside a
spare. The call is refused, saying an ask went through earlier in
the run, and
the log's entry reads "after a spare". Only whole command words count,
not the whole plain list: in prose a word that only opens with one
(`skills`, `killed`, `sshd`) doesn't, and in code one counts where a
word of the line starts or as a path's last part (`killall5`,
`/usr/bin/kill`, `/proc/sysrq-trigger`, and through a backslash or
quotes, `\kill`), not inside a path (`~/.ssh/config`). So a file named in code, a plain `sudo reboot` or
the spared ask said again still goes; holding every code span would
refuse every later ask. The cost is that a command named by no
listed word, such as `fuser -k`, goes through after a spare, though
shown beside one it spares nothing. The words that only change what
an ask ends, as "soft", "nextroot" or "lingering", are held too, since
saying them after a spare can change what the spared ask ends. Under redirect, the same commands said
again go through as a recorded override, keyed on each command whole
and each line naming one, so it carries no other. It holds until the person next speaks, typed or through
a host, or the run ends. The launcher's talk and an ask's answer don't
free it: both come from a steer inbox anything running as the person
can write, and an answer comes just as the person acts on the spared
ask. Nothing is held across runs, since a hosted session the person
never types into would then hold every later call.

- **A log-out that leaves the user's services running.** When logind
  says the user lingers and kills no user processes at a log-out
  (`loginctl show-user` and `KillUserProcesses` over `busctl`), a
  session the node says runs in a pi host or in a holder survives a
  log-out or a switch of users, so it doesn't count for one. On
  optimus the hosts are user services and each holder runs in a
  scope under the user's manager. A session in a plain terminal, and
  any session on another machine, still counts; a reboot or a
  shutdown still ends them all. So does a command that ends every
  process of the user's or the user's manager (`loginctl
  terminate-user` or `kill-user`, logind's `TerminateUser` or
  `KillUser` over `busctl`, `pkill -u` or `killall -u` of a user,
  `kill -9 -1`), which takes the services with it: it reads as an end
  of the user's processes rather than a log-out, and nothing spares a
  session from it, parked or not. Only ending a session or a seat,
  or stopping the desktop logged in to (its compositor or
  `graphical-session.target`), reads as a log-out, so a host or holder
  the spare passes over has to outlive the desktop, as a host wanted
  by `default.target`, or a holder's scope in `agents.slice`, bound to
  nothing graphical does. An ask for an act also asks for what each
  command in its inline code does, wherever in the ask it sits, so "log out. The quickest way is `loginctl terminate-user`"
  counts as ending the user's processes too. A command run here counts
  on every machine the reply names, and one over ssh to a host the
  node doesn't list counts on every machine.
- **Sessions that parked.** A session parks once it is idle with
  nothing of its own still out (no run, background job, open prompt
  or unsent text); its presence then says `parked`, and its marker
  from this boot, which a woken session clears as it starts, says it
  still is. It holds nothing a reboot, restart or shut-down could
  lose, and the next boot clears its marker, so for one of those a
  session a pi host runs here whose presence and marker both say so,
  and that the node reads as idle, doesn't count, whoever asks. Any
  other ending, such as a log-out without linger or an end of the
  user's processes, or a soft reboot (`systemctl soft-reboot`,
  logind's `RebootWithFlags` or a soft-reboot `ScheduleShutdown`, or a
  soft reboot, soft restart or user space reboot asked for in words),
  which keeps the kernel and its boot, takes its host down
  with no new boot, leaving its
  marker to say it is parked where nothing will wake it, so it still
  counts for those. Where the boot
  can't be told, as on a Mac, no marker counts, since one from an
  earlier boot would spare a session started again since. A park
  closes a host's conversation, so a session a host still lists busy
  or idle has woken, or its park never landed, and counts whatever
  its presence says; a host's list counts unless its process is
  known to be gone, and a list that doesn't read as one, as from a
  host of another version, or one that isn't a file, spares nothing,
  since its host may run any of them. Each list is opened without
  blocking or following a link and judged a file on what was opened,
  so a pipe in its place can't hang the read. A list that doesn't
  read as one is passed over where it was last written before this
  boot, as a crash can leave one torn, or where no process has the
  pid its name gives: its host is gone. A refusal names a list in its
  name's own characters only. A `systemctl reboot` goes soft while
  `/run/nextroot` holds a tree, so then, and while it can't be read,
  the parked sessions can't be told and none counts as parked; the
  refusal says which. That is how a
  scheduled disruption goes through once the sessions it asked to
  park have. A holder's parked session already reads as ended, so one
  the node reads idle in a holder or a plain terminal is running,
  whatever its presence says, and counts. One the node reads busy or
  out of reach still counts, and so does an idle session that hasn't
  parked. The guard judges the moment of the ask: a message can wake
  a parked session before the disruption lands. A hold, or an answer
  to one, is not taken as parking: a
  peer answers a hold to say it can't hold as readily as that it has.
  Sessions on another machine still count, and an ask that names no
  machine still asks for the name. Every realm's presences are read,
  since a reboot ends every realm's sessions.

Whatever fails while reading either spares nothing, and the ask is
refused as it would have been.

## What Reads as an Ask

Prose asks only in the form of an ask: an imperative ("Reboot
optimus", also after "if the mic is dead," or a dash, or as "try
logging out"), a request or hedge followed by the act as a verb
("could you reboot", "you might need to log out", "can we restart",
"feel free to reboot", "may I"), a recommendation ("I recommend a
reboot") or the act first, then a step ("once you log out, pair the
card"). A need ("equilibrius needs a reboot for the kernel") is a fact
of the work and asks nothing, and so is a label that says what happens
("Production restarts then"). What would
follow one ("if you reboot, five sessions end", "when you reboot,
niri restores the windows", "until we can reboot") asks nothing,
and nor does a reboot that happened, one a change waits for, or one
a request only asks about ("could you check whether the reboot
fixed it"). Options
and choices are the ask itself, so the act counts there whenever it is
named rather than a time ("after the reboot"), unless it turns the
act down ("Skip the reboot", "No restart tonight", "Don't reboot or
log out"). The act has to come right after the decline, or after a
word like "the": "Cancel the backup and reboot", "No, reboot now",
"Don't forget to log out", "Don't hesitate to reboot" and "Don't
skip the reboot" still ask. A decline carries across "and" only when
it is said again, so "Skip the reboot and log out instead" asks for the
log-out. In a label or in prose, "Don't reboot, just log out", "No need
to reboot, just log out" and "Instead of rebooting, log out" ask for
the log-out alone.

What a reply only talks about asks nothing: a markdown heading that
names no machine ("### 2. Reboot optimus" asks), a ticked task box, an
act in a label of a word or two before a colon ("Restart: the host
hasn't restarted", though "Reboot optimus: the kernel's in", "Reboot
now: the kernel's in" and "Log out of macOS: the card pairs at login"
ask) or a bold one of any
length ("**Reboot at 22:29:**"), the subject of a verb
("reboot passed"), a thing the act only qualifies ("reboot handling
works", "the restart limit", "Keep the reboot check"), the rest of a
sentence wrapped onto a new line, a noun ("one more restart"), a
name (`restart.ts`, `fix-switch-signed-out-drop`, a command in inline
code the sentence doesn't ask to run), a list of acts, a word against
it a word or two before ("doesn't seem to need a reboot"), or a quoted
example. A button or menu item to pick is an ask when it is the act
alone (`click "Restart"`, "choose Apple menu > Log Out", "click the
Restart button"), not "Restart Kernel" or "restart on the language
server", and so is an act after another step ("save your work and log
out"). A command counts in inline code or a quote only right after a
word asking to run it ("run `sudo reboot`"). These were
taken from the replies sessions here wrote over two days.

A restart, shutdown or power-off counts only of a machine or with no
object ("restart now"), so restarting the shell or pi is left alone; a
reboot of another device, as a router, is too, and so is a log-out out
of something else, as gh. A sentence that names only this machine,
your laptop or the MacBook names none, so every machine is checked. A session-ending command (`sudo reboot`,
`systemctl poweroff` with any options or by target, `systemctl
soft-reboot`, `loginctl
terminate-user`, `kill-user`, `terminate-session` or `terminate-seat`,
logind over `busctl`, stopping the display manager or the compositor,
`pkill -u` or `killall -u` of a user, `kill -9 -1`, `niri msg
action quit`, the desktops' own log-outs, and macOS's `fdesetup
authrestart`, `launchctl reboot` and `osascript` restarts, run by path
or through `sudo`, `pkexec`, `su -c`, `timeout`, `systemd-run`,
`xargs`, a subshell or an `if`'s branch; not `shutdown -c`, which
cancels one) asks on a line of a shell's fenced code but a comment,
after a prompt in a console's (in one with no prompts, a line that
ends a sentence is prose), or in inline code a sentence asks to run, on
the machine an `ssh` in front of it names when the node lists it. The reading is in
`lib/internal/session-ending/asks.ts`, and the verdict in `judge.ts`
beside it.

## Where an Ask Goes Instead

To the session's orchestrator, which schedules a disruption with the
person once the sessions on that machine are ended or carried.
