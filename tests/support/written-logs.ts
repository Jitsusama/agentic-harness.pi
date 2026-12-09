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

/**
 * Writes the log `named`, a path under `folder`, as `entries` after a
 * first line that says `parent` is what it rolled over from, and gives
 * where it is.
 */
export function writeLog(
	folder: string,
	named: string,
	entries: readonly unknown[],
	parent?: string,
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

/** Adds `entries` to a log, each a line. */
export function addToLog(path: string, entries: readonly unknown[]): void {
	for (const entry of entries)
		appendFileSync(path, `${JSON.stringify(entry)}\n`);
}
