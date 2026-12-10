/**
 * The join a window runs once the session it showed was carried to
 * another machine, so the window shows it where it runs now, as a room's
 * lane is shown over its provider's ssh. Two windows run it:
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/carried-join.ts \
 *     --session ID --to MACHINE
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/carried-join.ts \
 *     --session ID --noted NOTE
 *
 * The first is plain pi's window, whose pi named it as its holder's next
 * command before its carry closed it (extensions/mesh-workflow/carried-window.ts).
 * The second is a window viewing a hosted conversation, whose attach
 * ended as its host closed the conversation for a carry, and which finds
 * the machine it went to in the note the conversation left
 * (lib/internal/session/carried-note.ts), as every other window viewing
 * it does; with no fresh note, nothing was carried, and the window ends
 * as it would have.
 *
 * It looks in this machine's node for the session arrived on that
 * machine with the words that join it from here
 * (lib/internal/carry/carried-join.ts), and gives up at once where that
 * machine said home, by its node's outbox, that the arrival didn't come
 * whole (lib/internal/carry/arrival-home.ts). Under its own holder, one whose
 * record names this process, it names those words as what the holder
 * starts next and exits as a park does; under none it runs them itself.
 * A window opened from a shell under some pi's holder inherits its
 * variables, so only the holder's record naming this process lets it
 * write that holder a wake. Should the session not arrive in time it says
 * why. Under its own holder it then names the join for that machine
 * as what the holder starts next (never by a note, which is stale by
 * then) and exits as a park with no wake, so the window stays and a
 * wake looks again: on 7 December a hub's arrival
 * took longer than this look, in a hold nobody watched, where no key
 * comes. Under none it waits for a key typed after that, so the window
 * isn't gone before the person reads it: keys typed while it waited
 * answer nothing.
 * It never starts plain pi on a session: the log here is of one that
 * runs elsewhere now, or of one its node starts. Where this machine's
 * node said the carry failed before anything started there
 * (lib/internal/carry/carry-failed.ts), no arrival ever comes of it and
 * the session is still this machine's: while its node's start is
 * coming, either window says so and ends at once, with no key, naming
 * its holder no next start. Its node starts the session here once no
 * hold names it, under the fence it kept for it, and waits only so
 * long for that (`NODE_STARTS_WITHIN_MS`); a pi this window started,
 * or named to its holder, would run in an environment that isn't the
 * session's, with none of the fence it was started under. A window
 * that finds the word once that wait is over promises no start, and
 * says what opens the session here: under its own holder it ends at
 * once all the same, and under none it waits for a key, so the one
 * line that says how to open the session is read.
 * Its words are read by later versions than the one
 * that wrote them, as host-join's are: keep every flag above accepted.
 */

import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { arrivalSaidHome } from "../lib/internal/carry/arrival-home.ts";
import {
	arrivalOf,
	failedSays,
	gaveUpSays,
	keysWhileWaiting,
	nodeStartsStill,
} from "../lib/internal/carry/carried-join.ts";
import { doubtSaid } from "../lib/internal/carry/carry-failed.ts";
import { followedFor } from "../lib/internal/carry/crossing.ts";
import { carriedAway, failedCarryHere } from "../lib/internal/carry/went.ts";
import { thisMachine } from "../lib/internal/machine/machine.ts";
import { questWorkspacesRoot } from "../lib/internal/quest/workspace/workspace-root.ts";
import {
	carriedNoteTo,
	joinableMachine,
} from "../lib/internal/session/carried-note.ts";
import { nameRestart } from "../lib/internal/session/hand-over.ts";
import { carriedJoinWords } from "../lib/internal/session/host-holds.ts";
import {
	AGAIN_ENV,
	heldDirectly,
	PARKED_EXIT,
	sayParked,
	WAKE_ENV,
} from "../lib/internal/session/park.ts";
import { nodeSessionsAt, nodeSocket } from "../lib/mesh/node.ts";

const args = process.argv.slice(2);
/** The word after `flag`, or nothing. */
const after = (flag: string) =>
	args.includes(flag) ? (args[args.indexOf(flag) + 1] ?? "") : "";
const session = after("--session");
const noted = after("--noted");
if (session === "" || (after("--to") === "" && noted === "")) {
	throw new Error(
		"Usage: carried-join.ts --session ID (--to MACHINE | --noted NOTE)",
	);
}
if (noted === "" && !joinableMachine(after("--to"))) {
	throw new Error(
		`carried-join.ts: ${JSON.stringify(after("--to"))} can't name a machine to join`,
	);
}
const to = noted === "" ? after("--to") : carriedNoteTo(noted);
// No note, one naming no machine or one older than a carry's close: its
// host closed it for something other than a carry, so the window ends as
// its attach did.
if (to === undefined) process.exit(0);

const wake = process.env[WAKE_ENV] ?? "";
const again = process.env[AGAIN_ENV] ?? "";
const held = wake !== "" && again !== "" && heldDirectly(wake, process.pid);
const say = (line: string) => process.stdout.write(`\r\n${line}\r\n`);
const socket = nodeSocket();
// Where a worker's node brings home how an arrival there ended.
const workspaces = questWorkspacesRoot();
const here = thisMachine();
// A Ctrl-C ends the wait with the code a shell gives one.
const SIGINT_EXIT = 130;
const keys = keysWhileWaiting(process.stdin, () => process.exit(SIGINT_EXIT));
// The carry it follows, for how long what that sent may take to cross.
const carried = carriedAway({ workspaces, session, here, now: Date.now() });
const arrival = await arrivalOf(
	{
		sessions: () => nodeSessionsAt(socket),
		say,
		now: Date.now,
		pause: (ms) => delay(ms),
		ended: () =>
			arrivalSaidHome({
				workspaces,
				session,
				to,
				here,
				now: Date.now(),
			}),
		failed: () =>
			failedCarryHere({ workspaces, session, here, now: Date.now() }),
	},
	session,
	to,
	followedFor(workspaces, here, session, carried?.quests ?? []),
);
if ("failed" in arrival) {
	const now = Date.now();
	// While its node may still start the session, this window's hold on
	// it keeps that start back, so it ends at once. Once none is coming,
	// the line is all that says what opens it: under no holder the
	// window stays until a key, so it is read.
	const stays = !held && !nodeStartsStill(arrival.failed, now);
	say(failedSays(to, arrival.failed, session, now, stays));
	if (stays) await keys.next();
	keys.release();
	process.exit(0);
}
if ("gaveUp" in arrival) {
	const parks =
		held && nameRestart({ wake, again }, carriedJoinWords(session, to)).told;
	// A word that the carry failed, which wasn't believed, lies where
	// whoever looks will find it: the line says why it didn't count.
	const doubted = carriedAway({
		workspaces,
		session,
		here,
		now: Date.now(),
	})?.doubted;
	say(gaveUpSays(`${arrival.gaveUp}${doubtSaid(doubted)}`, parks));
	if (parks) {
		keys.release();
		sayParked(process.env, process.pid);
		process.exit(PARKED_EXIT);
	}
	await keys.next();
	keys.release();
	process.exit(0);
}
keys.release();
if (held) {
	writeFileSync(again, JSON.stringify(arrival.attach));
	writeFileSync(
		wake,
		JSON.stringify({ session, carriedTo: to, at: new Date().toISOString() }),
	);
	sayParked(process.env, process.pid);
	process.exitCode = PARKED_EXIT;
} else {
	const [program = "", ...words] = arrival.attach;
	const ran = spawnSync(program, words, { stdio: "inherit" });
	process.exitCode = ran.status ?? 1;
}
