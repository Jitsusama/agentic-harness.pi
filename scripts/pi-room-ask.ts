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
 * stdout says how it ended (state, exit, masked output, cut, why), never
 * a value. It exits 0 when the command ran, 1 when it didn't (refused
 * here or by Joel, expired, failed, unanswered, stopped) and 2 when it
 * was asked wrongly, saying why on stderr. `--help` says how to ask it,
 * on stdout.
 *
 * A signal takes the ask back, so no line waits on Joel for a caller
 * that has gone. Once the command ran, `--told PROGRAM` is run as
 * `PROGRAM released --room MACHINE --name ITEM`, so the day's card
 * counts the release by its item's name; a program that fails to say so
 * is said on stderr and changes nothing of the answer.
 */

import { spawnSync } from "node:child_process";
import { packageConfigPath } from "../lib/internal/paths.ts";
import {
	fileRoomAsk,
	itemAsked,
	productionNames,
	ROOM_ASK_HELP,
	roomAskAsked,
} from "../lib/internal/secrets/room-ask.ts";

/** The status a wrong asking exits with. */
const ASKED_WRONGLY = 2;

/** The most of stdin read as an ask. */
const LONGEST_BODY_BYTES = 64 * 1024;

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
const answer = await fileRoomAsk(body, {
	machine: asked.machine,
	...(asked.session === undefined ? {} : { session: asked.session }),
	...(asked.quest === undefined ? {} : { quest: asked.quest }),
	runtimeDir: process.env.XDG_RUNTIME_DIR,
	projects: productionNames(packageConfigPath()),
	signal: stop.signal,
});
process.stdout.write(`${JSON.stringify(answer)}\n`);
const item = itemAsked(body);
if (answer.state === "ran" && asked.told !== undefined && item !== undefined) {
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
