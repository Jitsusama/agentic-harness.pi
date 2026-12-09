/**
 * The folder a session's record names once the session is resumed.
 *
 * A session that left for another machine and came back has its log
 * placed in the folder its tree arrived in, and pi opens an id's log
 * only where it is started in the folder that log names. Restore
 * starts a session in the folder its record names, so a record still
 * naming the folder the session left has Restore start it where pi
 * finds no log of it.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { recordSession } from "../../../../extensions/quest-workflow/session-registry.ts";
import {
	readRecord,
	saveRecord,
} from "../../../../extensions/quest-workflow/sessions/records.ts";
import { currentProcessIdentity } from "../../../../lib/internal/quest/sessions/process-liveness.ts";
import {
	closeRecord,
	openRecord,
} from "../../../../lib/internal/quest/sessions/session-registry.ts";

const NOW = new Date("2026-07-28T18:00:00.000Z");
const SESSION = "sess-1";

// A record takes a folder from a log only where it is one on this
// machine, so the folders a log names here are real.
const FOLDERS = mkdtempSync(join(tmpdir(), "session-registry-folders-"));
const ARRIVED = join(FOLDERS, "arrived");
const PLACED_FOR = join(FOLDERS, "placed-for");
mkdirSync(ARRIVED);
mkdirSync(PLACED_FOR);
afterAll(() => rmSync(FOLDERS, { recursive: true, force: true }));

let stateHome: string;
let savedStateHome: string | undefined;

beforeEach(() => {
	savedStateHome = process.env.XDG_STATE_HOME;
	stateHome = mkdtempSync(join(tmpdir(), "session-registry-folder-"));
	process.env.XDG_STATE_HOME = stateHome;
});

afterEach(() => {
	if (savedStateHome !== undefined) process.env.XDG_STATE_HOME = savedStateHome;
	else delete process.env.XDG_STATE_HOME;
	rmSync(stateHome, { recursive: true, force: true });
});

/** The log of `session`, whose header names the folder `cwd`, or none. */
function logNaming(cwd?: string, session = SESSION): string {
	const path = join(stateHome, `${SESSION}.jsonl`);
	writeFileSync(
		path,
		`${JSON.stringify({ type: "session", id: session, ...(cwd ? { cwd } : {}) })}\n`,
	);
	return path;
}

/** The session's record as it ran in `/before`, naming `process` if any. */
function ranBefore(process?: ReturnType<typeof currentProcessIdentity>) {
	return openRecord({
		sessionId: SESSION,
		instanceId: "inst-1",
		cwd: "/before",
		...(process ? { process } : {}),
		now: NOW,
	});
}

/** The folder the session's record names now. */
function folderRecorded(): string | undefined {
	return readRecord(SESSION)?.cwd;
}

describe("the folder a resumed session's record names", () => {
	it("is the one its log names now, in place of the one it ended in", () => {
		saveRecord(closeRecord(ranBefore(), "quit", NOW));

		recordSession({
			sessionId: SESSION,
			cwd: ARRIVED,
			instanceId: "inst-2",
			sessionFile: logNaming(ARRIVED),
		});

		expect(readRecord(SESSION)).toMatchObject({
			cwd: ARRIVED,
			instanceId: "inst-2",
			openedAt: NOW.toISOString(),
		});
	});

	// As one whose folder is gone, opened by its file and gone on with
	// in another: its log stays where it was, and pi asked by id in the
	// new folder finds none there and offers a fork.
	it("is the one its log names, where its pi runs in another", () => {
		saveRecord(closeRecord(ranBefore(), "quit", NOW));

		recordSession({
			sessionId: SESSION,
			cwd: PLACED_FOR,
			instanceId: "inst-2",
			sessionFile: logNaming(ARRIVED),
		});

		expect(folderRecorded()).toBe(ARRIVED);
	});

	// The sweep holds the folders sessions work in by their records, and
	// one gone on with elsewhere works in a folder its log doesn't name.
	it("is kept beside the one its pi runs in, where that is another", () => {
		saveRecord(closeRecord(ranBefore(), "quit", NOW));

		recordSession({
			sessionId: SESSION,
			cwd: PLACED_FOR,
			instanceId: "inst-2",
			sessionFile: logNaming(ARRIVED),
		});

		expect(readRecord(SESSION)).toMatchObject({
			cwd: ARRIVED,
			ranIn: PLACED_FOR,
		});
	});

	it("is kept alone once its pi is resumed in the folder its log names", () => {
		saveRecord(
			closeRecord({ ...ranBefore(), ranIn: "/gone-on-in" }, "quit", NOW),
		);

		recordSession({
			sessionId: SESSION,
			cwd: ARRIVED,
			instanceId: "inst-2",
			sessionFile: logNaming(ARRIVED),
		});

		expect(readRecord(SESSION)).toMatchObject({ cwd: ARRIVED });
		expect(readRecord(SESSION)).not.toHaveProperty("ranIn");
	});

	it.each([
		["its log isn't named", () => undefined],
		["its log can't be read", () => join(stateHome, "no-such.jsonl")],
		["its log names no folder", () => logNaming()],
		// Restore starts a session in the folder its record names. Named
		// as one that is a folder wherever this runs, so only its being
		// no whole path keeps it out.
		["its log names a folder by no whole path", () => logNaming(".")],
		["the log is another session's", () => logNaming(ARRIVED, "sess-2")],
		// Restore couldn't start it there: a folder removed since, or one
		// of another machine's.
		[
			"its log names a folder that isn't on this machine",
			() => logNaming(join(FOLDERS, "removed")),
		],
		[
			"its log names a file",
			() => {
				writeFileSync(join(FOLDERS, "a-file"), "");
				return logNaming(join(FOLDERS, "a-file"));
			},
		],
	])(
		"stays the one it named, with the folder its pi runs in beside it, where %s",
		(_, file) => {
			saveRecord(closeRecord(ranBefore(), "quit", NOW));
			const sessionFile = file();

			recordSession({
				sessionId: SESSION,
				cwd: "/arrived",
				instanceId: "inst-2",
				...(sessionFile ? { sessionFile } : {}),
			});

			expect(readRecord(SESSION)).toMatchObject({
				cwd: "/before",
				ranIn: "/arrived",
				instanceId: "inst-2",
			});
		},
	);

	// One that arrived on a machine that never ran it, opened by its
	// log's file from another folder than that log was placed for.
	it("is the one its log names where no record of it was here, with the folder its pi runs in beside it", () => {
		recordSession({
			sessionId: SESSION,
			cwd: "/opened-from",
			instanceId: "inst-1",
			sessionFile: logNaming(PLACED_FOR),
		});

		expect(readRecord(SESSION)).toMatchObject({
			cwd: PLACED_FOR,
			ranIn: "/opened-from",
		});
	});

	it.each([
		["its log isn't written yet", () => join(stateHome, "no-such.jsonl")],
		["its log names a folder by no whole path", () => logNaming(".")],
		["the log is another session's", () => logNaming(PLACED_FOR, "sess-2")],
		[
			"its log names a folder that isn't on this machine",
			() => logNaming(join(FOLDERS, "removed")),
		],
	])(
		"is the one its pi runs in where no record of it was here and %s",
		(_, file) => {
			recordSession({
				sessionId: SESSION,
				cwd: "/opened-from",
				instanceId: "inst-1",
				sessionFile: file(),
			});

			expect(folderRecorded()).toBe("/opened-from");
			expect(readRecord(SESSION)).not.toHaveProperty("ranIn");
		},
	);

	// A power-off leaves the record open under the process it took away.
	it("is the one its log names where the record was left open under another process", () => {
		const running = currentProcessIdentity();
		if (running === undefined) throw new Error("this process can't be named");
		saveRecord(
			ranBefore({
				hostId: hostname(),
				pid: process.pid,
				startToken: "Tue Jul 28 10:00:00 2026",
				bootToken: "a-boot-that-has-since-ended",
			}),
		);

		recordSession({
			sessionId: SESSION,
			cwd: ARRIVED,
			instanceId: "inst-2",
			process: running,
			sessionFile: logNaming(ARRIVED),
		});

		expect(folderRecorded()).toBe(ARRIVED);
	});

	// Recorded again by the process that runs it, as when its quest is
	// loaded: it was not resumed, and nothing moved its log.
	it("stays as it was for a session recorded again by the process that runs it", () => {
		const running = currentProcessIdentity();
		if (running === undefined) throw new Error("this process can't be named");
		saveRecord(ranBefore(running));

		recordSession({
			sessionId: SESSION,
			cwd: ARRIVED,
			instanceId: "inst-1",
			process: running,
			sessionFile: logNaming(ARRIVED),
		});

		expect(folderRecorded()).toBe("/before");
	});

	// A pi that reloads onto a harness that reads more of its process
	// than the one that opened its record: a record that never says the
	// namespace its pid was counted in keeps its older logs where they are.
	it("takes what the process that runs it says of itself now, where its record said less", () => {
		const running = currentProcessIdentity();
		if (running === undefined) throw new Error("this process can't be named");
		const { pidSpace: _unsaid, ...before } = running;
		saveRecord(ranBefore(before));

		recordSession({
			sessionId: SESSION,
			cwd: "/arrived",
			instanceId: "inst-1",
			process: { ...before, pidSpace: "pid:[4026532901]" },
		});

		expect(readRecord(SESSION)).toMatchObject({
			cwd: "/before",
			openedAt: NOW.toISOString(),
			process: { ...before, pidSpace: "pid:[4026532901]" },
		});
	});

	// A reading under load can miss the boot or the ticks, and the boot
	// is what Restore finds a lost session by.
	it("keeps what its record said of the process where the reading now says less", () => {
		const running = currentProcessIdentity();
		if (running === undefined) throw new Error("this process can't be named");
		const { bootToken: _missed, startTicks: _unread, ...now } = running;
		const before = { ...now, bootToken: "the-boot-it-started-in" };
		saveRecord(ranBefore(before));

		recordSession({
			sessionId: SESSION,
			cwd: "/arrived",
			instanceId: "inst-1",
			process: { ...now, pidSpace: "pid:[4026532901]" },
		});

		expect(readRecord(SESSION)?.process).toEqual({
			...before,
			pidSpace: "pid:[4026532901]",
		});
	});
});
