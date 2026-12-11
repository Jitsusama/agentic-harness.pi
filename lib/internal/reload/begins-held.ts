/**
 * Whether anything says a start made again on a room would begin in
 * the folder the seat's conversation was made in.
 *
 * A room's start made again begins where its cut names, else where
 * its hold was started when that is a tree's folder, else in the
 * worker's home. pi keeps a conversation under the folder it was
 * made in, so one started again elsewhere is found among another
 * folder's and pi asks, before any extension loads, whether to fork
 * it: at a terminal nobody is at. On 11 December a seat started
 * again so sat at that question, deaf, and nothing said so.
 *
 * A seat sits inside its fence and can't see its hold, so it goes by
 * what it can tell. A room whose start made again begins where the
 * conversation was made, or ends without starting pi, says so
 * ({@link BEGINS_WHERE_HELD_ENV}). A seat a carry brought is begun
 * where it arrived by its launcher's own asking, which is put here
 * as laid.ts puts it and counts only where it is answered the folder
 * the record lies for. And a seat in the tree its room cut under its
 * sprout's name is begun there by that cut (sprout-tree.ts). Any
 * other seat stays on the code it runs: a hold begun in the folder
 * all trees lie in, a sprout begun under the worker's home, and a
 * cut that made no tree all come back in the worker's home, and none
 * can be told from inside.
 *
 * The room's word is read from what the seat was started with, so a
 * seat that stays is not freed by a word its room says later: it
 * follows once it is started again under that word. So a harness
 * holding this is laid on a room only once its launcher says the
 * word, or the sound seats there (a hold begun in a tree's folder,
 * which comes back where it was) stay too, on this code for good.
 *
 * Not held: a seat that parks, whose wake begins the same way. Not
 * seen: a tree's folder and its name are the session's own to make,
 * so a seat can make itself look vouched for; it then follows as
 * every seat did before this, and harms no seat but itself.
 */

import { type BeginsCarried, START_MISSES, startMisses } from "./laid.ts";
import { inSproutsTree } from "./sprout-tree.ts";

/**
 * Set to `1` by a room whose start made again begins in the folder
 * its conversation was made in, or ends without starting pi.
 */
export const BEGINS_WHERE_HELD_ENV = "PI_ROOM_BEGINS_WHERE_HELD";

/** Why a seat nothing vouches for asks for no start made again. */
export const BEGINS_UNTOLD =
	"nothing says a start made again would begin in the folder its conversation was made in, and one begun elsewhere stops at a question nobody answers";

/**
 * How that stay ends: by another's hand, since the word is read as
 * the seat starts and nothing the session does says it.
 */
export const BEGINS_ROADS =
	"Nothing this session does ends that: its room's word is read as a seat starts. It follows once whoever keeps its room starts it again under a launcher that says a start made again begins where the conversation was made, or moves its work to a room that says so; ending a run changes nothing";

/** What a seat's start made again is judged by. */
interface Begun {
	/** The folder the seat runs in. */
	readonly folder: string | undefined;
	/** Its conversation's record. */
	readonly record: string | undefined;
	/** The folder a room's start made again reads records from. */
	readonly reads: string;
	/** The launcher's own asking of where a carried session begins. */
	readonly begins?: BeginsCarried;
}

/**
 * Why a start made again may begin elsewhere than `seat`'s
 * conversation was made, or nothing where something says it would
 * begin there.
 */
export function beginsElsewhere(
	seat: Begun,
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	if (env[BEGINS_WHERE_HELD_ENV] === "1") return undefined;
	if (carriedWhere(seat)) return undefined;
	return inSproutsTree(seat.folder) ? undefined : BEGINS_UNTOLD;
}

/**
 * Whether a carry brought `seat`'s record and its launcher begins a
 * start made again where it lies: a start that reads no further than
 * its own folder misses the record, and the launcher's asking finds
 * it. Read as the seat's own check of its record reads it, so the two
 * never differ on what a folder is.
 */
function carriedWhere({ record, reads, begins }: Begun): boolean {
	return (
		begins !== undefined &&
		startMisses(record, reads) === START_MISSES &&
		startMisses(record, reads, begins) === undefined
	);
}
