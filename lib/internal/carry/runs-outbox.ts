/**
 * A worker's run table on its way home, by its node's outbox.
 *
 * A machine keeps its runs for a quest beside the quest's record
 * (`shared-runs.ts`), and the record rides to the quest's other
 * machines. It rides one way: home gives a worker, a cloud room, the
 * record to read, and takes nothing the worker writes into it. So a
 * room's table never reached home, and a round run on a room was seen
 * nowhere but there (plan item 19, shown on 4 December: a room wrote
 * its table and home's record never held it).
 *
 * The one road home is the node's outbox: a file a worker puts in a
 * quest's scratch, `handover/outbox/<name>`, is taken by home's node
 * into its own scratch for that quest, `outbox.from-<worker>/<name>`,
 * for a worker home's config lists. A worker writes its table there
 * too, and home reads it from there as it reads a table beside the
 * record: as data, whole or not at all, a claim of the machine that
 * wrote it.
 *
 * A file there is read only as the table of the worker its folder
 * names, which the node chose from the worker's connection. The
 * folder itself is believed by its name, though: more than the node
 * writes a quest's scratch (any session on the quest), so a table
 * read from one is a claim beside the others, marked as sent home,
 * and never stands in place of a table beside the record.
 */

import { lstat, mkdir, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { writeWhole } from "../write-whole.ts";
import {
	codeOf,
	isMissing,
	namesAFile,
	regularFileText,
	whyUnopened,
} from "./beside-record.ts";
import { HANDOVER } from "./handover.ts";

/** The folder of a quest's handover a worker's node takes files home from. */
const OUTBOX = "outbox";

/** What home's node names the folder it takes a worker's files into. */
const TAKEN_FROM = "outbox.from-";

/** The file a machine's run table goes home in. */
function tableName(machine: string): string {
	return `runs-from-${machine}.json`;
}

/** Where `machine`, a worker, puts its table for `quest` to go home. */
export function runsOutboxPath(
	workspaces: string,
	quest: string,
	machine: string,
): string {
	return join(workspaces, quest, HANDOVER, OUTBOX, tableName(machine));
}

/**
 * Puts the table `machine` keeps for `quest` at `table`, beside the
 * quest's record, where its node takes it home from, whole, as it
 * reads now. Answers why it couldn't, or nothing where it did.
 */
export async function sendRunsHome(opts: {
	readonly workspaces: string;
	readonly quest: string;
	readonly machine: string;
	readonly table: string;
}): Promise<string | undefined> {
	const path = runsOutboxPath(opts.workspaces, opts.quest, opts.machine);
	let text: string;
	try {
		const file = await regularFileText(opts.table);
		if ("why" in file) return `its table beside the record: ${file.why}`;
		text = file.text;
	} catch (error) {
		return `its table beside the record: ${whyUnopened(error)}`;
	}
	try {
		await mkdir(dirname(path), { recursive: true });
		writeWhole(path, text);
		return undefined;
	} catch (error) {
		return `the outbox can't be written (${codeOf(error)})`;
	}
}

/** A table home's node took from a worker, where it lies. */
export interface TakenTable {
	/** The worker, as the folder the node made names it. */
	readonly machine: string;
	readonly path: string;
	/** The file as a reader names it. */
	readonly name: string;
}

/**
 * The tables home's node took from workers for `quest`, each where it
 * lies, by worker; none from `machine` itself. A folder that is a link
 * or no folder holds none, and what couldn't be listed is said.
 */
export async function takenTables(opts: {
	readonly workspaces: string;
	readonly quest: string;
	readonly machine: string;
}): Promise<{
	readonly tables: readonly TakenTable[];
	readonly unread: readonly { readonly name: string; readonly why: string }[];
}> {
	const scratch = join(opts.workspaces, opts.quest);
	let names: string[];
	try {
		names = await readdir(scratch);
	} catch (error) {
		return isMissing(error)
			? { tables: [], unread: [] }
			: {
					tables: [],
					unread: [{ name: TAKEN_FROM.slice(0, -1), why: whyUnopened(error) }],
				};
	}
	const tables: TakenTable[] = [];
	for (const folder of names.sort()) {
		if (!folder.startsWith(TAKEN_FROM)) continue;
		const worker = folder.slice(TAKEN_FROM.length);
		if (!namesAFile(worker) || worker === opts.machine) continue;
		try {
			// A link planted for a reader to follow holds nothing of a worker's.
			if (!(await lstat(join(scratch, folder))).isDirectory()) continue;
		} catch {
			// Gone since it was listed: nothing to read.
			continue;
		}
		tables.push({
			machine: worker,
			path: join(scratch, folder, tableName(worker)),
			name: `${folder}/${tableName(worker)}`,
		});
	}
	return { tables, unread: [] };
}
