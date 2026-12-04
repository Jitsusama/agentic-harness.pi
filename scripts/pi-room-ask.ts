/**
 * pi-room-ask: files a secret ask that a session on another machine
 * sent, on this one, for a caller outside pi: the mycelium node, which
 * hands it the want it carried home and carries its answer back
 * (lib/internal/secrets/room-ask.ts says the whole of it):
 *
 *   node scripts/pi-room-ask.ts file --from MACHINE [--session ADDRESS]
 *     [--quest ID --quest-title TITLE] [--told PROGRAM] < ask.json
 *
 * The ask is read from stdin, at most 64 KiB of it. One line of JSON on
 * stdout says how it ended (state, exit, output with the value masked
 * where it shows as it is, cut, why), whatever went wrong on the way.
 * It exits 0 when the command ran, 1 when it didn't (refused here or by
 * Joel, expired, failed, unanswered, stopped) and 2 when it was asked
 * wrongly, saying why on stderr. `--help` says how to ask it, on stdout.
 *
 * A signal takes the ask back, and so does the caller's end: nothing
 * tells a program its parent died, so it looks every two seconds
 * whether its parent is still the one that started it. So no line waits
 * on Joel for a caller that has gone. Once the item was released (the
 * command ran, or the wait was stopped with it running),
 * `--told PROGRAM` is run as `PROGRAM released --room MACHINE --name
 * ITEM`, so the day's card counts the release by its item's name; a
 * program that fails to say so is said on stderr and changes nothing of
 * the answer.
 *
 * An ask refused for running a program on no list of those a room may
 * ask for is counted by that program's name in this machine's state
 * (lib/internal/secrets/room-ask-unlisted.ts) and said on stderr, so
 * the list grows from what rooms asked.
 */

import { spawnSync } from "node:child_process";
import { readCloudAmbient } from "../lib/core/internal/guardian/cloud-ambient.ts";
import { packageConfigPath } from "../lib/internal/paths.ts";
import {
	fileRoomAsk,
	itemAsked,
	ROOM_ASK_HELP,
	type RoomAnswer,
	roomAskAsked,
} from "../lib/internal/secrets/room-ask.ts";
import { productionProjects } from "../lib/internal/secrets/room-ask-production.ts";
import {
	countUnlisted,
	unlistedPath,
} from "../lib/internal/secrets/room-ask-unlisted.ts";

/** The status a wrong asking exits with. */
const ASKED_WRONGLY = 2;

/** The most of stdin read as an ask. */
const LONGEST_BODY_BYTES = 64 * 1024;

/** How often it looks whether the caller that started it is still its parent. */
const CALLER_LOOKED_EVERY_MS = 2_000;

/** How long the program told of a release may take to say so. */
const TOLD_WITHIN_MS = 10_000;

/** Stdin's text, or nothing where it runs past what an ask may be. */
async function bodySaid(): Promise<string | undefined> {
	const parts: Buffer[] = [];
	let size = 0;
	for await (const part of process.stdin) {
		const bytes = typeof part === "string" ? Buffer.from(part) : part;
		size += bytes.length;
		if (size > LONGEST_BODY_BYTES) return undefined;
		parts.push(bytes);
	}
	return Buffer.concat(parts).toString("utf8");
}

const asked = roomAskAsked(process.argv.slice(2));
if ("help" in asked) {
	process.stdout.write(ROOM_ASK_HELP);
	process.exit(0);
}
if ("wrong" in asked) {
	process.stderr.write(`pi-room-ask: ${asked.wrong}\n`);
	process.exit(ASKED_WRONGLY);
}
const body = await bodySaid();
if (body === undefined) {
	process.stderr.write(
		`pi-room-ask: the ask on stdin runs past ${LONGEST_BODY_BYTES} bytes\n`,
	);
	process.exit(ASKED_WRONGLY);
}
const stop = new AbortController();
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
	process.once(signal, () => stop.abort());
}
// A caller that dies is told to nobody: this process is handed to another
// parent and goes on waiting, and Joel's yes would then run for no one.
const caller = process.ppid;
const looking = setInterval(() => {
	if (process.ppid !== caller) stop.abort();
}, CALLER_LOOKED_EVERY_MS);
const release = { made: false };
let answer: RoomAnswer;
try {
	answer = await fileRoomAsk(body, {
		machine: asked.machine,
		...(asked.session === undefined ? {} : { session: asked.session }),
		...(asked.quest === undefined ? {} : { quest: asked.quest }),
		runtimeDir: process.env.XDG_RUNTIME_DIR,
		projects: productionProjects(packageConfigPath()),
		ambient: readCloudAmbient(),
		signal: stop.signal,
		released: () => {
			release.made = true;
		},
		says: (line) => process.stderr.write(`pi-room-ask: ${line}\n`),
		unlisted: async (program) => {
			const counted = await countUnlisted({
				path: unlistedPath(),
				program,
				machine: asked.machine,
			});
			process.stderr.write(
				`pi-room-ask: ${asked.machine} asked for ${program}, which is on no list of programs a room may ask for${counted ? "" : "; that couldn't be counted at home"}\n`,
			);
		},
	});
} catch (error) {
	// Whatever went wrong, the caller still reads one line saying so.
	answer = {
		state: "failed",
		why: `the ask couldn't be filed: ${error instanceof Error ? error.message : String(error)}`,
	};
}
clearInterval(looking);
process.stdout.write(`${JSON.stringify(answer)}\n`);
const item = itemAsked(body);
if (release.made && asked.told !== undefined && item !== undefined) {
	const told = spawnSync(
		asked.told,
		["released", "--room", asked.machine, "--name", item],
		{ stdio: ["ignore", "ignore", "inherit"], timeout: TOLD_WITHIN_MS },
	);
	if (told.status !== 0) {
		process.stderr.write(
			`pi-room-ask: ${asked.told} didn't take the release of ${item} for ${asked.machine}\n`,
		);
	}
}
process.exit(answer.state === "ran" ? 0 : 1);
