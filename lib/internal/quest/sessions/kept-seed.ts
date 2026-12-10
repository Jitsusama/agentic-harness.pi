/**
 * The seed a sprouted session was started with, kept in its own log.
 *
 * A session a node sprouts is handed its seed in its environment at
 * its first start, and a start made again on the same conversation
 * was handed none: the seed is a word of the hold's first command
 * only, and a seat that names what it starts again with replaces that
 * command. A review seat takes its ask up from its seed at every
 * start (lib/internal/session/started-ask.ts), so on 9 December a
 * seat whose room laid a harness came back with no ask and could post
 * nothing.
 *
 * So a start handed a seed writes it to the session's log, under
 * {@link KEPT_SEED} with the session that wrote it, and a start handed
 * none reads the newest. A fork carries the entry and is another
 * session, so reads none. What is read is good for one thing: asking
 * the node whose ask it was. The node answers with the hash of the
 * seed the hold was first started with, so a seed anyone wrote into a
 * log in its place is nobody's ask; and no quest is made, joined or
 * named from a kept seed, nor are its words said.
 *
 * {@link begunIn} says whether a conversation has begun, which is how
 * a start tells a session made again from a fresh one: only a fresh
 * one does a sprout's quest work, whatever seed it is handed.
 */

import { isRecord } from "../../record.ts";
import { sproutSeedFrom } from "./sprout-seed.ts";

/** The log entry that keeps a sprouted session's seed. */
export const KEPT_SEED = "quest-sprout-seed";

/** The most characters of a seed that are kept, or read back. */
export const SEED_MOST = 64 * 1024;

/**
 * The seed the newest {@link KEPT_SEED} entry among `entries` keeps,
 * where `session` wrote it and it reads whole. Another session's, or
 * one out of shape or too long, is none: no older entry is read in
 * its place, since the newest is what stands.
 */
export function keptSeedIn(
	entries: readonly unknown[],
	session: string,
): string | undefined {
	let newest: unknown;
	for (const entry of entries) {
		if (
			isRecord(entry) &&
			entry.type === "custom" &&
			entry.customType === KEPT_SEED
		) {
			newest = entry.data;
		}
	}
	if (!isRecord(newest) || newest.session !== session) return undefined;
	const seed = newest.seed;
	return typeof seed === "string" && seed !== "" && seed.length <= SEED_MOST
		? seed
		: undefined;
}

/**
 * Whether `session` was sprouted: a start handed it a seed (`handed`),
 * or its log `entries` keep one as its own. Such a session's quest is
 * the one its sprout made, never the one that owns its folder.
 */
export function wasSprouted(
	handed: string | undefined,
	entries: readonly unknown[],
	session: string,
): boolean {
	return Boolean(
		sproutSeedFrom(handed) ?? sproutSeedFrom(keptSeedIn(entries, session)),
	);
}

/** Whether the conversation `entries` are of has begun: it holds a message. */
export function begunIn(entries: readonly unknown[]): boolean {
	return entries.some((entry) => isRecord(entry) && entry.type === "message");
}

/** What a session's log is read and written through, to keep its seed. */
export interface SeedLog {
	/** The session whose log it is. */
	readonly session: string;
	/** Every entry the log holds, oldest first. */
	readonly entries: readonly unknown[];
	/** Add an entry to the log. */
	readonly write: (customType: string, data: unknown) => void;
}

/**
 * Keep `seed` in `log` as the session's own, where its newest kept
 * one is another or none, and say whether it stands there. A seed
 * past {@link SEED_MOST} is not kept: it would not be read back. A log
 * that refuses the write costs the seed alone, never the start that
 * keeps it: a start handed the seed again keeps it then.
 */
export function keepSeed(log: SeedLog, seed: string): boolean {
	if (seed === "" || seed.length > SEED_MOST) return false;
	if (keptSeedIn(log.entries, log.session) === seed) return true;
	try {
		log.write(KEPT_SEED, { session: log.session, seed });
	} catch {
		// Unwritten: the seat asks its node only at a start handed the seed.
		return false;
	}
	return true;
}
