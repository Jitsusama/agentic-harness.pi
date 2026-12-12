/**
 * A database turned to a write-ahead log, so its readers never wait on
 * its writer. Several may open one file at once, so the turning waits
 * where another opener holds the file.
 */

import type { Db } from "./db.ts";

/** How long a statement waits on another connection's lock. */
const WAITS_MS = 5000;

/** How a database is turned. */
export interface TurnOptions {
	/** How long the turning is asked again while the file is locked. */
	readonly waitsMs?: number;
}

/**
 * Have `db` wait on another connection's lock rather than fail at
 * once, and turn it to a write-ahead log.
 */
export async function turnedToWal(
	db: Db,
	_options: TurnOptions = {},
): Promise<void> {
	await db.exec(`PRAGMA busy_timeout = ${WAITS_MS}`);
	await db.exec("PRAGMA journal_mode = WAL");
}
