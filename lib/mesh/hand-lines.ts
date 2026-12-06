/**
 * What a room's hand would say on the mesh, kept for the session it
 * works for to say.
 *
 * A hand, a subagent working for a session, has no connection to the
 * node, and the one thing it says is a line to a peer whose work its
 * own overlaps (extensions/mesh-workflow/leases.ts). It wrote that as
 * a message file of its own, signed with its session's address. On a
 * cloud room the messages folder is the node's own store, where a
 * message is the node's write of what a session said on its socket, so
 * a file a hand laid there was one the node had to take from another
 * account on its word for who sent it (EBA482F1, b990b903, 5
 * December).
 *
 * So where another account keeps the messages folder, a hand lays its
 * line in a folder beside it (`hand-lines`), which the node never
 * reads, and the session it works for says the line on its own
 * connection, as it says its hands' leases (worker-held-leases.ts).
 * The session says only what a hand's line may be: news to one peer,
 * within the hour it was laid, in the session's own name whatever the
 * file says. Anything laid there naming a session's hand is said by
 * that session: the folder is the room's lanes' own, as the hands'
 * lease folder is.
 */

import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { isRecord } from "../internal/record.ts";
import { writeWhole } from "../internal/write-whole.ts";
import { isAddress } from "./address.ts";
import { holdingFileStem } from "./lease.ts";
import { isHandFileOf } from "./worker-held-leases.ts";

/** The folder beside the node's messages where a room's hands lay their lines. */
export const HAND_LINES = "hand-lines";

/** The most bytes of a line's text a session says for a hand. */
export const HAND_LINE_MOST_BYTES = 4096;

/** How long a line is worth saying: as long as its telling is remembered (told.ts). */
export const HAND_LINE_LASTS_MS = 60 * 60 * 1000;

/** A line a hand would say: news for one peer. */
export interface HandLine {
	/** The home group of the peer it is for. */
	readonly to: string;
	readonly text: string;
}

/**
 * Lay `line` in `dir` for the session `hand` works for to say. A line
 * for more than one place, or none, is no hand's to say and is left
 * unlaid.
 */
export function layLine(
	dir: string,
	hand: string,
	line: { readonly to: readonly string[]; readonly text: string },
	now: number = Date.now(),
): void {
	const [to, ...more] = line.to;
	if (to === undefined || more.length > 0) return;
	const name = `${holdingFileStem(hand)}.${now}-${randomBytes(4).toString("hex")}.json`;
	writeWhole(
		join(dir, name),
		`${JSON.stringify({ hand, to, text: line.text, at: new Date(now).toISOString() })}\n`,
	);
}

/**
 * Take the lines `session`'s hands laid in `dir`, oldest first, each
 * removed as it is read so it is said once. One that is no line a hand
 * may say is removed unsaid: not for one peer by its address, saying
 * nothing or too much, of no hand of the session, or past its hour.
 * Another session's line left past its hour is removed too.
 */
export function takeLines(
	dir: string,
	session: string,
	now: number = Date.now(),
): HandLine[] {
	let names: string[];
	try {
		names = readdirSync(dir);
	} catch {
		// No folder yet: no hand has laid a line.
		return [];
	}
	sweep(dir, names, session, now);
	const lines: HandLine[] = [];
	for (const name of names.filter((one) => isHandFileOf(one, session)).sort()) {
		const file = join(dir, name);
		let laid: unknown;
		try {
			laid = JSON.parse(readFileSync(file, "utf8"));
		} catch {
			// Gone to another reader, or torn: nothing of it is said.
			laid = undefined;
		}
		rmSync(file, { force: true });
		const line = lineIn(laid, session, now);
		if (line) lines.push(line);
	}
	return lines;
}

/**
 * Remove what other sessions' hands laid in `dir` and nobody took
 * within its hour, as a session that ended leaves: by then it is
 * worth saying to nobody.
 */
function sweep(
	dir: string,
	names: readonly string[],
	session: string,
	now: number,
): void {
	for (const name of names) {
		if (!name.endsWith(".json") || isHandFileOf(name, session)) continue;
		const file = join(dir, name);
		try {
			if (now - statSync(file).mtimeMs >= HAND_LINE_LASTS_MS) rmSync(file);
		} catch {
			// Gone already: taken by its session, or swept by another.
		}
	}
}

/** The line `laid` holds, where it is one a hand of `session` may have said. */
function lineIn(
	laid: unknown,
	session: string,
	now: number,
): HandLine | undefined {
	if (!isRecord(laid)) return undefined;
	const { hand, to, text, at } = laid;
	if (typeof hand !== "string" || !hand.startsWith(`${session}.hand.`)) {
		return undefined;
	}
	if (typeof to !== "string" || typeof text !== "string") return undefined;
	if (!to.startsWith("@") || !isAddress(to.slice(1))) return undefined;
	if (text.trim() === "") return undefined;
	if (Buffer.byteLength(text, "utf8") > HAND_LINE_MOST_BYTES) return undefined;
	const age = typeof at === "string" ? now - Date.parse(at) : Number.NaN;
	if (!(age < HAND_LINE_LASTS_MS)) return undefined;
	return { to, text };
}
