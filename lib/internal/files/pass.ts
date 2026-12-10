/**
 * How much one pass that takes old things off the disk may take, and
 * when the next may begin.
 *
 * A store that was never aged holds years of entries on the day its
 * pass first runs, and a pass with no bound takes them all at once:
 * on 10 December a quarter of a million files removed in one go held
 * a browser's drawing up to 694 ms on the machine a person was
 * working at. So a pass stops once it has taken a set number of
 * entries or bytes, says in its stamp that it stopped full, and the
 * next is taken up an hour on rather than at the store's own
 * interval. What that costs is time: a store far past its bound
 * drains over hours or days where it went in a minute.
 *
 * The bound is on what is taken, never on what is read, so a pass
 * still lists a folder whole. And it is met, not kept under: the
 * entry that reaches it is taken whole, so a pass may run past by
 * one entry's size.
 *
 * The stamp is what tells a later start that a pass began, across
 * processes, and the pass under way is what tells it inside one,
 * since a host starts every conversation it holds together, each
 * before any has stamped.
 */

import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { errnoOf } from "./errno.ts";

/** The most a pass takes before it stops. */
export interface PassBudget {
	readonly entries: number;
	readonly bytes: number;
}

/** The most one pass takes: small files reach the count first. */
export const PASS_MOST: PassBudget = {
	entries: 20_000,
	bytes: 256 * 1024 * 1024,
};

/** How long after a pass that stopped full, or never ended, the next waits. */
export const TAKEN_UP_AFTER_MS = 60 * 60 * 1000;

/** Whether what a pass took has reached the most it may. */
export function passFull(took: PassBudget, most: PassBudget): boolean {
	return took.entries >= most.entries || took.bytes >= most.bytes;
}

/** What a stamp says of the last pass. */
export interface PassStamp {
	readonly began: number;
	readonly ended?: number;
	readonly full?: boolean;
}

/** The longest stamp read: a pass's own is a few dozen bytes. */
const STAMP_MOST_BYTES = 4096;

/**
 * How a stamp is opened: following no link laid at its name, and
 * waiting on no pipe laid there for a writer that never comes.
 */
const STAMP_OPEN =
	constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

/**
 * What a read of a stamp found: what it holds, that none stands, or
 * that what stands there is no stamp a pass wrote.
 */
export type StampRead = { readonly held: unknown } | "none" | "unread";

/**
 * Read the stamp at `stamp`. A stamp is a file of the pass's own in a
 * folder any process of the account can write, so what stands at its
 * name is opened once and judged as opened: looked at by name and
 * then read by name, a link or a pipe laid between the two would be
 * followed or waited on, and a file of any length read whole. A link,
 * a pipe, a folder, a file longer than a pass writes or one that is
 * no JSON is unread. Never rejects.
 */
export async function readStamp(stamp: string): Promise<StampRead> {
	let handle: fs.FileHandle;
	try {
		handle = await fs.open(stamp, STAMP_OPEN);
	} catch (error) {
		return errnoOf(error) === "ENOENT" ? "none" : "unread";
	}
	try {
		if (!(await handle.stat()).isFile()) return "unread";
		// One byte past the most, so a longer file shows as longer.
		const buffer = Buffer.alloc(STAMP_MOST_BYTES + 1);
		let filled = 0;
		while (filled < buffer.length) {
			const { bytesRead } = await handle.read(
				buffer,
				filled,
				buffer.length - filled,
				filled,
			);
			if (bytesRead === 0) break;
			filled += bytesRead;
		}
		if (filled > STAMP_MOST_BYTES) return "unread";
		return { held: JSON.parse(buffer.toString("utf-8", 0, filled)) };
	} catch {
		return "unread";
	} finally {
		await handle.close().catch(() => undefined);
	}
}

/** When the last pass began and ended, as far as the stamp says. */
export async function lastPass(stamp: string): Promise<PassStamp | undefined> {
	// No stamp, or one that can't be read: no pass is known, so one
	// runs. A link laid at its name would otherwise hold passes off by
	// what it points at.
	const found = await readStamp(stamp);
	if (typeof found === "string") return undefined;
	const read = found.held;
	if (typeof read !== "object" || read === null || !("began" in read))
		return undefined;
	if (typeof read.began !== "number") return undefined;
	const ended = "ended" in read ? read.ended : undefined;
	const full = "full" in read ? read.full : undefined;
	return {
		began: read.began,
		...(typeof ended === "number" ? { ended } : {}),
		...(full === true ? { full } : {}),
	};
}

/**
 * Whether the last pass still holds the next one off at `now`.
 *
 * A pass that ended with nothing left holds for the store's own
 * interval. One that stopped full has more to take, and one that
 * never said it ended was cut short by its process ending: both hold
 * for {@link TAKEN_UP_AFTER_MS} at most. A stamp from the future is
 * a clock that was set back and holds nothing, since waiting for the
 * clock to pass it again could be waiting years.
 */
export function passHeldOff(
	last: PassStamp | undefined,
	now: number,
	everyMs: number,
): boolean {
	if (last === undefined || last.began > now) return false;
	const unfinished = last.ended === undefined || last.full === true;
	const holds = unfinished ? Math.min(everyMs, TAKEN_UP_AFTER_MS) : everyMs;
	return now - last.began < holds;
}

/**
 * Put the stamp in place of whatever stands at its name: written
 * under a name nothing else has and moved over, since a write at a
 * fixed name follows a link laid there.
 */
export async function stampPass(stamp: string, said: object): Promise<void> {
	const fresh = `${stamp}.${randomUUID()}.part`;
	try {
		await fs.writeFile(fresh, JSON.stringify(said), {
			mode: 0o600,
			flag: "wx",
		});
		await fs.rename(fresh, stamp);
	} catch (err) {
		await fs.rm(fresh, { force: true }).catch(() => undefined);
		throw err;
	}
}

/** The pass under way on each folder in this process. */
const underWay = new Map<string, Promise<unknown>>();

/**
 * Run `pass` over `folder`, unless one is under way there in this
 * process, whose answer this then gives. `pass` must never reject
 * with something its callers can't all take.
 */
export function onePass<T>(folder: string, pass: () => Promise<T>): Promise<T> {
	const running = underWay.get(folder);
	// One folder is always passed over by one function, so what is
	// under way there answers as this caller's would.
	if (running) return running as Promise<T>;
	const begun = pass().finally(() => underWay.delete(folder));
	underWay.set(folder, begun);
	return begun;
}

/**
 * The entries under `folder` and the bytes its files hold, itself
 * counted, read as each is and never through a link. What can't be
 * read counts as nothing: this prices a removal, and a low price
 * only lets a pass take one thing more.
 */
export async function treeWeight(folder: string): Promise<PassBudget> {
	const weight = { entries: 1, bytes: 0 };
	await weighIn(folder, weight);
	return weight;
}

async function weighIn(
	folder: string,
	weight: { entries: number; bytes: number },
): Promise<void> {
	try {
		for await (const entry of await fs.opendir(folder)) {
			const at = join(folder, entry.name);
			weight.entries += 1;
			if (entry.isDirectory()) await weighIn(at, weight);
			else weight.bytes += (await fs.lstat(at)).size;
		}
	} catch {
		// Gone or unreadable part-way: what was counted stands.
	}
}
