/**
 * A session's log on this machine, found for one that isn't the
 * asker's own (lib/internal/carry/log-here.ts): by the folder its
 * record here names, in the folder pi keeps logs in.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { logHere } from "../../../../lib/internal/carry/log-here.ts";
import { sessionFolderOf } from "../../../../lib/internal/quest/reopening/carried.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "s-1";
const CWD = "/work/ran";

/** A machine's two stores, each in a folder of its own. */
function stores(): { registry: string; sessions: string } {
	const registry = join(folder(made, "registry"), "sessions");
	mkdirSync(registry);
	return { registry, sessions: folder(made, "logs") };
}

/** Writes the record of `id` at `name` in `registry`, kept for `cwd`. */
function recorded(
	registry: string,
	id: string,
	cwd: string,
	name = `${id}.json`,
): void {
	writeFileSync(
		join(registry, name),
		JSON.stringify({
			sessionId: id,
			instanceId: "i-1",
			cwd,
			openedAt: "2026-12-11T10:00:00.000Z",
		}),
	);
}

/** Writes an empty log of `id` in the folder pi keeps for `cwd`. */
function logged(sessions: string, id: string, cwd: string): string {
	const log = join(
		sessionFolderOf(sessions, cwd),
		`2026-12-11T10-00-00-000Z_${id}.jsonl`,
	);
	mkdirSync(dirname(log), { recursive: true });
	writeFileSync(log, "");
	return log;
}

/** The environment of a pi that keeps its logs in `sessions`. */
function keptIn(sessions: string): Record<string, string | undefined> {
	return { PI_CODING_AGENT_SESSION_DIR: sessions };
}

describe("a session's log here", () => {
	it("is the one in the folder pi keeps for the folder its record names", () => {
		const { registry, sessions } = stores();
		recorded(registry, SESSION, CWD);
		const log = logged(sessions, SESSION, CWD);

		expect(logHere(SESSION, keptIn(sessions), registry)).toBe(log);
	});

	it("is found under the agent folder where no sessions folder is named", () => {
		const { registry, sessions } = stores();
		recorded(registry, SESSION, CWD);
		const log = logged(join(sessions, "sessions"), SESSION, CWD);

		expect(logHere(SESSION, { PI_CODING_AGENT_DIR: sessions }, registry)).toBe(
			log,
		);
	});

	it("is nothing where no record of the session is kept", () => {
		const { registry, sessions } = stores();
		logged(sessions, SESSION, CWD);

		expect(logHere(SESSION, keptIn(sessions), registry)).toBeUndefined();
	});

	it("is nothing where the record at its name is of another session", () => {
		const { registry, sessions } = stores();
		recorded(registry, "s-2", CWD, `${SESSION}.json`);
		logged(sessions, SESSION, CWD);

		expect(logHere(SESSION, keptIn(sessions), registry)).toBeUndefined();
	});

	it("is nothing where its record won't read", () => {
		const { registry, sessions } = stores();
		writeFileSync(join(registry, `${SESSION}.json`), "{");
		logged(sessions, SESSION, CWD);

		expect(logHere(SESSION, keptIn(sessions), registry)).toBeUndefined();
	});

	// The record names where the session was opened; a log placed for
	// another folder is not looked for.
	it("is nothing where its log lies in another folder's", () => {
		const { registry, sessions } = stores();
		recorded(registry, SESSION, CWD);
		logged(sessions, SESSION, "/work/elsewhere");

		expect(logHere(SESSION, keptIn(sessions), registry)).toBeUndefined();
	});

	it("is nothing where the folder holds only another session's log", () => {
		const { registry, sessions } = stores();
		recorded(registry, SESSION, CWD);
		logged(sessions, "s-2", CWD);

		expect(logHere(SESSION, keptIn(sessions), registry)).toBeUndefined();
	});

	it("is nothing where nothing says where pi keeps its logs", () => {
		const { registry, sessions } = stores();
		recorded(registry, SESSION, CWD);
		logged(sessions, SESSION, CWD);

		expect(logHere(SESSION, {}, registry)).toBeUndefined();
	});
});
