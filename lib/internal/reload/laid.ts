/**
 * A room's seat and the harness its node lays.
 *
 * On a room, a worker machine of the mycelium, pi's settings name no
 * package: the launcher resolves the node's harness link once, as a
 * session starts, and hands pi that store folder. So the install the
 * follower watches (follow.ts) never moves there, and a reload would
 * read the same folder again. On 5 December, by the delivery loop's
 * count, one seat of 94 ran the harness its node had laid (00DF4U
 * [84540fe6]): the rest ran the one they had started on, and only a
 * start made again by hand moved one.
 *
 * Only a new process takes a laid harness, and only the node may start
 * one in the seat's place: a worker's session can't write the file its
 * hold reads its next command from. So the seat asks its node on the
 * worker socket (`AgainOwn`, mycelium's PROTOCOL.md) to start its hold
 * again on the command that resumes its conversation, and then quits
 * as parked. This file holds the two halves that touch the machine:
 * where the link leads, and the ask.
 */

import { existsSync, realpathSync } from "node:fs";
import { createConnection } from "node:net";
import { basename, dirname, join } from "node:path";

/** The link a room's node lays its harness under, read as a session starts. */
export const LAID_HARNESS = "/nix/var/nix/profiles/node-harness";

/**
 * The variable a room's launcher sets to `1` where it keeps a seat's
 * conversation across a start (its sessions folder on the room's disk,
 * under its hold's id). Without it a start made again opens an empty
 * conversation, so a seat that doesn't read it never asks.
 */
export const KEEPS_SESSIONS_ENV = "PI_ROOM_KEEPS_SESSIONS";

/**
 * What the launcher needs of a laid harness before it starts a session
 * on it: the fence's own extensions. One without them is passed over
 * for the image's, so starting again for it would start nothing new.
 */
const NEEDED = [
	"extensions/sandbox-file-interceptor/index.ts",
	"extensions/shell-workflow/index.ts",
	"extensions/secret-scrub-interceptor/index.ts",
];

/**
 * The harness `link` leads to, when it is another than the one
 * `running` and one the launcher would start a session on; nothing
 * where there is no link, it leads here, or it leads to less. Nothing
 * either where this pi runs no harness laid as that one is, beside it
 * in the same store: one run from a tree on purpose is not the
 * launcher's to move, as the install's follower leaves a tree alone.
 */
export function laidElsewhere(
	running: string,
	link: string = LAID_HARNESS,
): string | undefined {
	let laid: string;
	try {
		laid = realpathSync(link);
	} catch {
		// No link, or one that leads nowhere: nothing is laid.
		return undefined;
	}
	const runs = real(running);
	if (laid === runs || dirname(laid) !== dirname(runs)) return undefined;
	return NEEDED.every((file) => existsSync(join(laid, file)))
		? laid
		: undefined;
}

function real(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		// A folder that has gone is still the one this process runs, in
		// the store it was laid in.
		try {
			return join(realpathSync(dirname(path)), basename(path));
		} catch {
			// Its store has gone too.
			return path;
		}
	}
}

/** What the node answered an ask to start a hold again. */
export type AgainAnswer =
	| { readonly ok: true; readonly held: string }
	| { readonly ok: false; readonly why: string };

/** How long the node gets to answer before the ask is given up. */
const ANSWERS_WITHIN_MS = 10_000;

/** The most of an answer read: a line longer than this is no answer. */
const MOST_ANSWER = 16 * 1024;

/** The most of a node's refusal kept, as one line. */
const MOST_WHY = 300;

/**
 * Ask the node at `socket` to start the hold this process runs in again
 * on `command`, at once as that hold's program next exits as parked.
 * The ask opens a connection of its own and is its only line, as the
 * node takes it. Answers the hold's id, or why not: the node's own
 * words where it refused, and what failed where it never answered.
 */
export function askAgain(
	socket: string,
	command: readonly string[],
	withinMs: number = ANSWERS_WITHIN_MS,
): Promise<AgainAnswer> {
	return new Promise((resolve) => {
		const connection = createConnection(socket);
		let heard = "";
		const settle = (answer: AgainAnswer) => {
			clearTimeout(late);
			connection.destroy();
			resolve(answer);
		};
		const late = setTimeout(
			() =>
				settle({
					ok: false,
					why: `its node didn't answer in ${Math.round(withinMs / 1000)} s`,
				}),
			withinMs,
		);
		connection.setEncoding("utf8");
		connection.on("connect", () => {
			connection.write(
				`${JSON.stringify({ AgainOwn: { command, at_once: true } })}\n`,
			);
		});
		connection.on("data", (chunk: string) => {
			heard += chunk;
			const end = heard.indexOf("\n");
			if (end >= 0) settle(answered(heard.slice(0, end)));
			else if (heard.length > MOST_ANSWER) {
				settle({ ok: false, why: "its node answered what doesn't read" });
			}
		});
		connection.on("error", (error) =>
			settle({
				ok: false,
				why: `its node's worker socket couldn't be asked: ${error.message}`,
			}),
		);
		connection.on("close", () =>
			settle({ ok: false, why: "its node hung up without an answer" }),
		);
	});
}

/** One line of the node's, read as an answer to the ask. */
function answered(line: string): AgainAnswer {
	let said: unknown;
	try {
		said = JSON.parse(line);
	} catch {
		return { ok: false, why: "its node answered what doesn't read" };
	}
	const held = field(field(field(said, "Ok"), "Named"), "held");
	if (typeof held === "string") return { ok: true, held };
	const why = field(said, "Err");
	return {
		ok: false,
		why:
			typeof why === "string"
				? why.replace(/\s+/g, " ").trim().slice(0, MOST_WHY)
				: "its node answered what doesn't read",
	};
}

function field(value: unknown, name: string): unknown {
	return typeof value === "object" && value !== null
		? Reflect.get(value, name)
		: undefined;
}

/** Whether a refusal is a node's from before it took the ask. */
export function fromBeforeAgain(why: string): boolean {
	return why.startsWith("not an ask of the worker socket");
}
