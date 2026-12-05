/**
 * The join a window's pi hands its window to once it carried the
 * session to another machine (extensions/mesh-workflow/carried-window.ts).
 * Its holder starts it on the window's terminal:
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/carried-join.ts \
 *     --session ID --to MACHINE
 *
 * It looks in this machine's node for the session arrived on MACHINE
 * with the words that join it from here (lib/internal/carry/carried-join.ts),
 * then names those words as what its holder starts next and exits as a
 * park does, so the window shows the session where it runs now, as a
 * room's lane is shown over its provider's ssh. Should the session not
 * arrive in time it says why and waits for a key, so the window isn't
 * gone before the person reads it. It never starts plain pi: the log
 * here is of a session that runs elsewhere now.
 *
 * Only under its own holder, one whose record names this process, may it
 * hand the window on; under none it refuses, as host-join.ts does, since
 * a window opened from a shell under some pi's holder inherits its
 * variables. Its words are read by later versions than the one that
 * wrote them, as host-join's are: keep every flag above accepted.
 */

import { writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { arrivalOf } from "../lib/internal/carry/carried-join.ts";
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
const to = after("--to");
if (session === "" || to === "") {
	throw new Error("Usage: carried-join.ts --session ID --to MACHINE");
}
const wake = process.env[WAKE_ENV] ?? "";
const again = process.env[AGAIN_ENV] ?? "";
if (!(wake !== "" && again !== "" && heldDirectly(wake, process.pid))) {
	throw new Error(
		"carried-join.ts runs under a mycelium holder, which names its wake",
	);
}

const say = (line: string) => process.stdout.write(`\r\n${line}\r\n`);
const socket = nodeSocket();
const arrival = await arrivalOf(
	{
		sessions: () => nodeSessionsAt(socket),
		say,
		now: Date.now,
		pause: (ms) => delay(ms),
	},
	session,
	to,
);
if ("gaveUp" in arrival) {
	say(`${arrival.gaveUp} Press any key to close this window.`);
	process.stdin.setRawMode?.(true);
	process.stdin.resume();
	await new Promise((pressed) => process.stdin.once("data", pressed));
	process.exit(0);
}
writeFileSync(again, JSON.stringify(arrival.attach));
writeFileSync(
	wake,
	JSON.stringify({ session, carriedTo: to, at: new Date().toISOString() }),
);
sayParked(process.env, process.pid);
process.exitCode = PARKED_EXIT;
