/**
 * A folder of session logs written as pi writes its own, for the tests
 * of what is read back of them: a header line, then one entry a line.
 */

import { appendFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

/** Something typed to a session, as its log keeps it. */
export function typed(id: string, text: string): unknown {
	return { type: "message", id, message: { role: "user", content: text } };
}

/** Something a session's model wrote, as its log keeps it. */
export function replied(id: string, text: string): unknown {
	return {
		type: "message",
		id,
		message: { role: "assistant", content: [{ type: "text", text }] },
	};
}

/** An empty folder for logs, named for `test`. */
export function logsFolder(test: string): string {
	return mkdtempSync(join(tmpdir(), `written-logs-${test}-`));
}

/** The record a log that rolled over from `parent` holds, as rollover.ts writes one. */
export function rolledRecord(parent: string): unknown {
	return {
		type: "custom",
		id: "rolled",
		customType: "session-rollover",
		data: {
			parentSession: parent,
			parentLeaf: "leaf",
			dropped: 0,
			carried: {},
		},
	};
}

/** Writes the log `named` under `folder`: a first line naming `parent`, then `entries`. */
function written(
	folder: string,
	named: string,
	entries: readonly unknown[],
	parent: string | undefined,
): string {
	const path = join(folder, named);
	mkdirSync(dirname(path), { recursive: true });
	const header = {
		type: "session",
		version: 3,
		cwd: "/src",
		...(parent === undefined ? {} : { parentSession: parent }),
	};
	writeFileSync(path, `${JSON.stringify(header)}\n`);
	addToLog(path, entries);
	return path;
}

/**
 * Writes the log `named`, a path under `folder`, as `entries`, and
 * gives where it is. With a `parent` it is a log that rolled over from
 * that one: its first line names it, and it holds a rollover's record
 * of it before its entries.
 */
export function writeLog(
	folder: string,
	named: string,
	entries: readonly unknown[],
	parent?: string,
): string {
	return written(
		folder,
		named,
		parent === undefined ? entries : [rolledRecord(parent), ...entries],
		parent,
	);
}

/**
 * Writes the log `named` as a fork of the session whose log is
 * `parent`: its first line names it, as pi writes a fork's, and it
 * holds no record of a rollover.
 */
export function writeFork(
	folder: string,
	named: string,
	entries: readonly unknown[],
	parent: string,
): string {
	return written(folder, named, entries, parent);
}

/** Adds `entries` to a log, each a line. */
export function addToLog(path: string, entries: readonly unknown[]): void {
	for (const entry of entries)
		appendFileSync(path, `${JSON.stringify(entry)}\n`);
}
