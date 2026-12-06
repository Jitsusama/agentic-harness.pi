/**
 * A machine's own file beside a quest's record, and how one is read
 * and written there: what a quest keeps for its other machines rides
 * the record as an attachment a machine, each writing its own and
 * reading the others' (shared-notes.ts, shared-runs.ts).
 *
 * A file is read as data its name's machine wrote, by whoever could
 * write there: only a regular file, never a link or a pipe, never past
 * what an attachment may be. One is written under the quest's lock,
 * into a folder that is the record's own, and only while what lies
 * there is still what the writer last read.
 */

import {
	closeSync,
	constants,
	fstatSync,
	lstatSync,
	mkdirSync,
	openSync,
	readFileSync,
} from "node:fs";
import { open } from "node:fs/promises";
import { dirname } from "node:path";
import {
	ATTACHMENT_LIMITS,
	ATTACHMENTS_FOLDER,
} from "../../core/internal/quest/record.ts";
import { isMachineName } from "../machine/machine.ts";
import { atomicWriteFile, withQuestLock } from "../quest/io.ts";

/**
 * The longest a machine's name may be, a host's label: a file's name is
 * its writer's to choose, and it is said in a recall and the quest's
 * log.
 */
export const MACHINE_NAME_MOST = 63;

/**
 * How far ahead of this machine's clock a file's time may be before it
 * is no time: the newest files are the ones read, so a file may not
 * claim to be written tomorrow.
 */
export const AHEAD_MOST_MS = 5 * 60_000;

/**
 * The one shape a file's time may have, as `toISOString` writes it. The
 * time is said in a recall and the quest's log, so a file may put
 * nothing there but a time.
 */
export const WRITTEN_AT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,3})?Z$/;

/** How a file is opened to be read: no link followed, no pipe waited on. */
const READ_AS_FILE =
	constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

/** Whether `name` can name a machine's file: a host's label or labels. */
export function namesAFile(name: string): boolean {
	return isMachineName(name) && name.length <= MACHINE_NAME_MOST;
}

/**
 * The text of the regular file at `path`, or why what is there isn't
 * read: opened without following a link and without waiting on a pipe,
 * and judged by what was opened rather than by its name.
 */
export async function regularFileText(
	path: string,
): Promise<{ text: string } | { why: string }> {
	const file = await open(path, READ_AS_FILE);
	try {
		const stats = await file.stat();
		if (!stats.isFile()) return { why: "it isn't a regular file" };
		if (stats.size > ATTACHMENT_LIMITS.textBytes) {
			return {
				why: `it is ${stats.size} bytes, past the ${ATTACHMENT_LIMITS.textBytes} an attachment may be`,
			};
		}
		return { text: await file.readFile("utf8") };
	} finally {
		await file.close();
	}
}

/** Why a file wasn't opened, in words. */
export function whyUnopened(error: unknown): string {
	// What opening a link without following it answers.
	if (codeOf(error) === "ELOOP") return "it is a link, not a file";
	return `it can't be read (${codeOf(error)})`;
}

/** The error codes a record that may only be read answers a write with. */
export const READ_ONLY = new Set(["EACCES", "EPERM", "EROFS"]);

/** The longest a failure's own words are said at. */
const WHY_MOST = 300;

/**
 * Why a write failed, in words: its error code where it has one, else
 * what the failure itself said, since the quest's lock and the staging
 * folder refuse in sentences that say what to do.
 */
export function whyUnwritten(error: unknown): string {
	const code = codeOf(error);
	if (code !== "unknown") return `the record can't be written (${code})`;
	const said = error instanceof Error ? error.message : String(error);
	const line = said.trim().replace(/\s+/g, " ").replace(/\.$/, "");
	return line === ""
		? "the record can't be written"
		: `the record can't be written: ${line.slice(0, WHY_MOST)}`;
}

/**
 * Writes `text` to `path` under the quest's lock, unless what is there
 * is no longer what the look `seen` read, answering whether it wrote.
 * The folder it writes in must be a folder of the record's own, never a
 * link to one elsewhere.
 */
export function writeUnlessChanged(
	questDir: string,
	path: string,
	seen: string | undefined,
	text: string,
): boolean {
	return withQuestLock(questDir, () => writeIfUnchanged(path, seen, text));
}

/**
 * The same write for a caller that holds a lock of its own on `path`:
 * nothing is written where what is there is no longer what `seen`
 * read, or through a folder that is a link. A writer whose file holds
 * what no later write makes again says `left`: a file there that
 * can't be opened is then left as it lies and the write fails, where
 * otherwise it reads as nothing there and is written over.
 */
export function writeIfUnchanged(
	path: string,
	seen: string | undefined,
	text: string,
	unopened: "over" | "left" = "over",
): boolean {
	const folder = dirname(path);
	try {
		// Made, never looked for first: another writer of the record may
		// make it between a look and the making (the round on #2739, C).
		mkdirSync(folder);
	} catch (error) {
		if (codeOf(error) !== "EEXIST") throw error;
		if (!lstatSync(folder).isDirectory()) {
			throw new Error(
				`${ATTACHMENTS_FOLDER} beside the record is a link or no folder, so nothing is written through it`,
			);
		}
	}
	if (textNow(path, unopened) !== seen) return false;
	atomicWriteFile(path, text);
	return true;
}

/**
 * A file left as it lies because it couldn't be opened or read at the
 * write: not the record's refusal of a write, which a caller may read
 * as a record that takes none.
 */
export class LeftUnread extends Error {
	constructor(cause: unknown) {
		super(whyUnopened(cause), { cause });
	}
}

/**
 * What the regular file at `path` holds now, or undefined where there is
 * none to read: gone, a link, a pipe or anything else, which is opened
 * as `regularFileText` opens it, so a pipe planted there can't hold the
 * quest's lock waiting for a writer. Where a file that can't be opened
 * or read is `left`, that is thrown as `LeftUnread`: it may hold rows,
 * and read as nothing there it was written over between a look that
 * found none and the write (the round on #2755).
 */
export function textNow(
	path: string,
	unopened: "over" | "left",
): string | undefined {
	let file: number;
	try {
		file = openSync(path, READ_AS_FILE);
	} catch (error) {
		// Gone, or a link: there is no text to compare.
		if (unopened === "over" || isMissing(error) || codeOf(error) === "ELOOP") {
			return undefined;
		}
		throw new LeftUnread(error);
	}
	try {
		const stats = fstatSync(file);
		if (!stats.isFile() || stats.size > ATTACHMENT_LIMITS.textBytes) {
			return undefined;
		}
		return readFileSync(file, "utf8");
	} catch (error) {
		// Unreadable: there is no text to compare.
		if (unopened === "over") return undefined;
		throw new LeftUnread(error);
	} finally {
		closeSync(file);
	}
}

/** Whether a failure says nothing is there. */
export function isMissing(error: unknown): boolean {
	return codeOf(error) === "ENOENT" || codeOf(error) === "ENOTDIR";
}

/** A failure's error code, or `unknown` where it has none. */
export function codeOf(error: unknown): string {
	if (!(error instanceof Error) || !("code" in error)) return "unknown";
	return typeof error.code === "string" ? error.code : "unknown";
}
