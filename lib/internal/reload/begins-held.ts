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
 * where it arrived by its launcher's own asking (laid.ts). And a seat
 * in the tree its room cut under its sprout's name is begun there by
 * that cut (sprout-tree.ts). Any other seat stays on the code it
 * runs: a hold begun in the folder all trees lie in, a sprout begun
 * under the worker's home, and a cut that made no tree all come back
 * in the worker's home, and none can be told from inside.
 *
 * Not held: a seat that parks, whose wake begins the same way.
 */

import { realpathSync } from "node:fs";
import { dirname } from "node:path";
import type { BeginsCarried } from "./laid.ts";
import { inSproutsTree } from "./sprout-tree.ts";

/**
 * Set to `1` by a room whose start made again begins in the folder
 * its conversation was made in, or ends without starting pi.
 */
export const BEGINS_WHERE_HELD_ENV = "PI_ROOM_BEGINS_WHERE_HELD";

/** Why a seat nothing vouches for asks for no start made again. */
export const BEGINS_UNTOLD =
	"nothing says a start made again would begin in the folder its conversation was made in, and one begun elsewhere stops at a question nobody answers";

/** How that stay ends. */
export const BEGINS_ROADS =
	"It follows once its room says a start made again begins where the conversation was made, as a newer room does, or once its work is moved to such a room; ending a run changes nothing";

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
	if (liesBeneath(seat.record, seat.reads)) return undefined;
	return inSproutsTree(seat.folder) ? undefined : BEGINS_UNTOLD;
}

/** Whether `record` lies in a folder of its own, as a carry lays one. */
function liesBeneath(record: string | undefined, reads: string): boolean {
	if (record === undefined) return false;
	try {
		return realpathSync(dirname(record)) !== realpathSync(reads);
	} catch {
		// A folder that isn't there says nothing of how it arrived.
		return false;
	}
}
