/**
 * The join a window's pi hands its window to as it moves into a pi host
 * in place (host/service/join.ts). Its holder starts it on the window's
 * terminal with the session's id after `--session`, which is how
 * mycelium's node knows the window is the hosted session's, and plain
 * pi's words after `--`:
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/host-join.ts \
 *     [--released [--failures N]|--view] --session ID -- pi --session LOG [FLAGS]
 *
 * It draws nothing, unless a host holding the conversation is slow to
 * come back, when it says so in one line. Once the host has the
 * conversation open it names `mycelium attach --host` as what its holder
 * starts next, carrying on as this join with `--released` should the
 * host let the conversation go; should the move be taken back, plain
 * pi's words. With `--released`, it names plain pi's words once no host
 * holds the conversation. With `--view`, as a window the launcher opens
 * on a hosted conversation runs it, it looks once: the host's attach
 * while any host holds it, else plain pi. Under its own holder, one whose
 * record names this process, it writes its wake and exits as a park
 * does, so its holder starts that at once on the same terminal, where
 * the keys typed meanwhile still wait. Should the attach fail rather
 * than be released, the window carries on as this join all the same,
 * which says so and looks again, waiting longer the more `--failures`
 * its words count. Under none, a view or a release runs it itself,
 * ending as it ends. Should the window's folder have been removed and
 * made again under it, what comes next starts in the folder at that
 * path, since pi exits at once in a folder that is gone, wherever the
 * kernel confirms that path (on Linux, not on a Mac).
 *
 * The words a window keeps name this script through the install's
 * `current` link, so they still run once the version that wrote them is
 * removed, which closed three windows as a host died on 19 November. So
 * these words are read by later versions than the one that wrote them:
 * keep every flag above accepted, and add new ones as optional.
 */

import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
	joinAfterFailedAttach,
	joinMove,
	joinRelease,
	joinView,
} from "../host/service/join.ts";
import { lastingPath } from "../lib/internal/reload/loaded.ts";
import {
	ATTACH_FAILED_ENV,
	hostHold,
	JOIN_QUIET,
	viewingWords,
} from "../lib/internal/session/host-holds.ts";
import {
	noteState,
	restoreStrandedClaims,
	takeBackMove,
} from "../lib/internal/session/move.ts";
import {
	AGAIN_ENV,
	heldDirectly,
	PARKED_EXIT,
	sayParked,
	WAKE_ENV,
} from "../lib/internal/session/park.ts";
import {
	remadeFolder,
	startingIn,
} from "../lib/internal/session/remade-folder.ts";

const args = process.argv.slice(2);
const split = args.indexOf("--");
const own = split === -1 ? args : args.slice(0, split);
const plainPi = split === -1 ? [] : args.slice(split + 1);
const session = own[own.indexOf("--session") + 1] ?? "";
// How many attaches failed before the one that brought this join here,
// since the window last came to its host afresh, as the words it carries
// on as after a failure count them.
const failures = own.includes("--failures")
	? Number(own[own.indexOf("--failures") + 1] ?? "0") || 0
	: 0;
const wake = process.env[WAKE_ENV] ?? "";
const again = process.env[AGAIN_ENV] ?? "";
// Set by the viewing words when the attach before this join failed, not
// released; gone from here on, so what this join runs next starts clean.
const failed = process.env[ATTACH_FAILED_ENV] ?? "";
Reflect.deleteProperty(process.env, ATTACH_FAILED_ENV);
if (!own.includes("--session") || session === "" || plainPi.length === 0) {
	throw new Error("Usage: host-join.ts --session ID -- PLAIN PI WORDS");
}
// Under no holder, as a window opened by a caller that can't hold one
// runs a view's words, it runs what comes next itself and ends as that
// does; only a holder lets the window go on past it. The variables alone
// don't say this join is held: a window opened from a shell under some
// pi's holder inherits them, and on 11 November one wrote that pi's
// holder a wake and exited, closing the window, so the holder's record
// must name this process.
const held = wake !== "" && again !== "" && heldDirectly(wake, process.pid);
if (!held && !own.includes("--view") && !own.includes("--released")) {
	throw new Error(
		"host-join.ts runs under a mycelium holder, which names its wake",
	);
}

/** Whether a pid still runs, as signal 0 says. */
function alive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		// EPERM: it runs, as another user's.
		return error instanceof Error && "code" in error && error.code === "EPERM";
	}
}

const looking = {
	hold: () => hostHold(session),
	say: (line: string) => process.stdout.write(`\r\n${line}\r\n`),
	now: Date.now,
	pause: (ms: number) => delay(ms),
};
/** Where the window goes next, as its words ask. */
function joining() {
	if (own.includes("--released") && failed !== "")
		return joinAfterFailedAttach(looking, failed, failures);
	if (own.includes("--released")) return joinRelease(looking);
	if (own.includes("--view")) return joinView(looking);
	return joinMove({
		...looking,
		noted: () => noteState(session),
		restoreStranded: () => restoreStrandedClaims(alive),
		takeBack: () => takeBackMove(session, process.pid),
	});
}
const joined = await joining();
// Released, the window carries on as this join again, which waits for the
// host to let the log go before plain pi takes it up; after a failed
// attach, it carries on as this join too, which looks again, counting
// this failure with those before it, so the next waits longer. It names
// this script through the install's link, since the version node resolved
// it to may be gone by the time a host dies under the window.
const released = [
	process.execPath,
	JOIN_QUIET,
	lastingPath(fileURLToPath(import.meta.url)),
	"--released",
	...(failed === "" ? [] : ["--failures", String(failures + 1)]),
	"--session",
	session,
	"--",
	...plainPi,
];
const after =
	joined.to === "host" ? viewingWords(joined.hold, session, released) : plainPi;
// A holder hours old may sit in a folder a checkout has since removed
// and made again; started there, pi would end at once, closing the
// window. So what comes next enters the folder at that path afresh.
const folder = remadeFolder();
if (folder !== undefined)
	looking.say(
		`This window's folder was made again, so it carries on in ${folder}.`,
	);
const next = held && folder !== undefined ? startingIn(folder, after) : after;
if (held) {
	writeFileSync(again, JSON.stringify(next));
	writeFileSync(
		wake,
		JSON.stringify({
			session,
			joined: joined.to,
			at: new Date().toISOString(),
		}),
	);
	sayParked(process.env, process.pid);
	process.exitCode = PARKED_EXIT;
} else {
	const [program = "", ...words] = next;
	const ran = spawnSync(program, words, {
		stdio: "inherit",
		...(folder === undefined ? {} : { cwd: folder }),
	});
	process.exitCode = ran.status ?? 1;
}
