/**
 * What a conversation's store still holds for its engine.
 *
 * A host engine keeps each conversation's work in `durable.sqlite`
 * in the conversation's folder: its tasks, and the inputs handed in
 * for it. A folder nothing held or wrote in for a week may still
 * hold a task that never ended or an input never taken up, and once
 * the folder goes that work is gone with no word. So before a folder
 * is taken its store is read, and it is left where the store holds
 * either, or where that can't be told.
 *
 * The read must change nothing, since a folder's dates are what say
 * it is quiet. A store standing alone is opened as a file nothing
 * changes, which takes no lock and makes no file beside it; opened
 * merely to read, a logged store has its log and its shared-memory
 * file made, and the folder's date moved. A store whose log and
 * shared-memory file both stand was left so by a host that never
 * closed it, and what it wrote last is in the log alone: that one is
 * opened to read, which reads through the log, makes nothing and
 * leaves both as they were. Any other shape is one no read here is
 * sure of, and is not opened.
 */

import * as fs from "node:fs/promises";
import { join } from "node:path";
import { type Db, openDb } from "../internal/sqlite/db.ts";

/** The store's name in a conversation's folder. */
const STORE = "durable.sqlite";

/** Its log and its shared-memory file, where a host left them. */
const LOG = `${STORE}-wal`;
const SHARED = `${STORE}-shm`;

/** How long a store is given to answer. */
const READ_MOST_MS = 5_000;

/** The most of a fault's words that is said. */
const WHY_MOST = 160;

/** What a store holds: nothing, work, or what can't be told. */
export type StoreHolds =
	| {
			readonly kind: "nothing";
			/** No store stands in the folder, or one never written. */
			readonly storeless?: true;
	  }
	| {
			readonly kind: "holding";
			/** Tasks that have not ended. */
			readonly tasks: number;
			/** Inputs handed in and not yet taken up. */
			readonly queued: number;
	  }
	| { readonly kind: "untold"; readonly why: string };

/** The tasks not ended and the inputs not taken up, in one read. */
const HELD =
	"SELECT" +
	" (SELECT count(*) FROM tasks WHERE status <> 'terminal') AS tasks," +
	" (SELECT count(*) FROM submissions" +
	" WHERE status IN ('queued', 'placed')) AS queued";

function untold(why: unknown): StoreHolds {
	const words = why instanceof Error ? why.message : String(why);
	const line = words.replace(/\s+/g, " ").trim();
	return { kind: "untold", why: line.slice(0, WHY_MOST) || "unknown" };
}

/**
 * How the store among `beside` is to be opened: as a file nothing
 * changes where it stands alone, to read where its log and its
 * shared-memory file both stand, and not at all in any other shape.
 */
function opening(
	beside: readonly string[],
): { immutable: true } | { readOnly: true } | undefined {
	if (!beside.includes(STORE)) return undefined;
	if (beside.length === 1) return { immutable: true };
	const logged =
		beside.length === 3 && beside.includes(LOG) && beside.includes(SHARED);
	return logged ? { readOnly: true } : undefined;
}

/**
 * What the store in `folder` holds for its engine: nothing where no
 * store stands there or it holds no task that has not ended and no
 * input queued or placed; what it holds where it holds either; and
 * untold, with why, where the folder or the store can't be read or
 * what stands beside the store is no shape read here. Never rejects,
 * makes no file and moves no date, and closes what it opened through
 * `open`, the package's own opener unless a case hands in another.
 */
export async function storeHolds(
	folder: string,
	open: typeof openDb = openDb,
	_mostMs: number = READ_MOST_MS,
): Promise<StoreHolds> {
	let beside: string[];
	try {
		const names = await fs.readdir(folder);
		beside = names.filter((name) => name.startsWith(STORE));
	} catch (error) {
		return untold(error);
	}
	if (beside.length === 0) return { kind: "nothing" };
	const how = opening(beside);
	if (how === undefined)
		return untold(`beside its store stand ${beside.sort().join(", ")}`);
	let db: Db;
	try {
		db = await open(join(folder, STORE), how);
	} catch (error) {
		return untold(error);
	}
	try {
		const rows = await db.all<{ tasks: unknown; queued: unknown }>(HELD);
		const { tasks, queued } = rows[0] ?? {};
		if (typeof tasks !== "number" || typeof queued !== "number")
			return untold("its store answered no count");
		return tasks > 0 || queued > 0
			? { kind: "holding", tasks, queued }
			: { kind: "nothing" };
	} catch (error) {
		return untold(error);
	} finally {
		await db.close().catch(() => undefined);
	}
}
