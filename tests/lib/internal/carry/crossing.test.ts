/**
 * How long a carry's files are given to cross, as both ends count it
 * (lib/internal/carry/crossing.ts): the arrival that waits for them by
 * the bytes still to come, and the machine they left, which follows
 * the arrival for as long as what it sent may take. Each once counted
 * by a clock sized for the 64 MiB a carry's file was held to.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	followedFor,
	sentFrom,
	waitsUntil,
} from "../../../../lib/internal/carry/crossing.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const MIB = 1024 * 1024;
const MINUTE = 60_000;
const SESSION = "01a19111-crossing";
const QUEST = "QEST-20261107-CROSS1";
const HERE = "desk";
const LOG = `${SESSION}.jsonl.gz`;
const BUNDLE = "app.bundle";

/** An arrival's wait that began at 0, a done file's ten minutes its least. */
const waited = (owed: number, came = 0, most = owed) =>
	waitsUntil({ start: 0, came, least: 10 * MINUTE, owed, most });

/**
 * The done file a carry of the session from this machine left in
 * `quest`'s handover, naming a log and a bundle, with the `sizes` given
 * and none where none is, as an older harness's.
 */
function done(
	workspaces: string,
	quest: string,
	sizes?: Record<string, unknown>,
): void {
	const handover = join(workspaces, quest, "handover", HERE);
	mkdirSync(handover, { recursive: true });
	writeFileSync(
		join(handover, `${SESSION}.done.json`),
		JSON.stringify({
			session: SESSION,
			quest,
			cwd: "~",
			sessionFile: LOG,
			trees: [
				{
					path: "~/src/app",
					origin: "https://example.com/app.git",
					branch: "topic",
					head: "a".repeat(40),
					bundle: BUNDLE,
					needs: [],
				},
			],
			...(sizes === undefined ? {} : { sizes }),
		}),
	);
}

describe("when an arrival gives up on the files its done file names", () => {
	it("gives what it lacks a minute a MiB and five more, from the last file that came", () => {
		expect(waited(20 * MIB)).toEqual({ until: 25 * MINUTE, longest: false });
		expect(waited(20 * MIB, 28 * MINUTE, 25 * MIB)).toEqual({
			until: 53 * MINUTE,
			longest: false,
		});
	});

	it("waits no less than the least for a small file", () => {
		expect(waited(MIB)).toEqual({ until: 10 * MINUTE, longest: false });
	});

	// At a MiB a minute a file the share takes whole needs eight and a
	// half hours, and four were all an arrival gave it.
	it("gives a file as large as the share takes its minute a MiB, past four hours", () => {
		expect(waited(512 * MIB)).toEqual({
			until: 517 * MINUTE,
			longest: false,
		});
	});

	it("waits four hours at the most for files that could all have crossed in less, each coming just inside its time", () => {
		expect(waited(MIB, 236 * MINUTE, 60 * MIB)).toEqual({
			until: 240 * MINUTE,
			longest: true,
		});
	});

	it("waits for files that keep coming no longer than all it lacked at first was given", () => {
		expect(waited(300 * MIB, 304 * MINUTE, 600 * MIB)).toEqual({
			until: 605 * MINUTE,
			longest: true,
		});
	});

	// A done file lies where a fenced command writes, and its sizes are
	// its own word: more than a shared folder holds can't be on its way.
	it("gives a size no share could hold no longer than the most one holds", () => {
		expect(waited(2 ** 50)).toEqual({
			until: (5 + 4096) * MINUTE,
			longest: false,
		});
	});
});

describe("the bytes a carry sent, by the done file it left", () => {
	it("is what its done file sizes of the files it names", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, QUEST, { [LOG]: 150 * MIB, [BUNDLE]: 2 * MIB });

		expect(sentFrom(workspaces, HERE, SESSION, [QUEST])).toBe(152 * MIB);
	});

	it("counts no size of a file the done file doesn't name, nor one that is no count of bytes", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, QUEST, {
			[LOG]: 3 * MIB,
			[BUNDLE]: "large",
			"another.bundle": 900 * MIB,
		});

		expect(sentFrom(workspaces, HERE, SESSION, [QUEST])).toBe(3 * MIB);
	});

	it("is the most of its carries under each quest", () => {
		const workspaces = folder(made, "workspaces");
		const other = "QEST-20261107-CROSS2";
		done(workspaces, QUEST, { [LOG]: 3 * MIB });
		done(workspaces, other, { [LOG]: 70 * MIB });

		expect(sentFrom(workspaces, HERE, SESSION, [QUEST, other])).toBe(70 * MIB);
	});

	it("is nothing where no done file sizes a file, as an older harness's, or none stands", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, QUEST);

		expect(sentFrom(workspaces, HERE, SESSION, [QUEST])).toBeUndefined();
		expect(sentFrom(workspaces, "elsewhere", SESSION, [QUEST])).toBeUndefined();
		expect(sentFrom(workspaces, HERE, SESSION, [])).toBeUndefined();
	});
});

describe("how long the machine a session left follows its arrival", () => {
	it("is twenty minutes where nothing says what its carry sent", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, QUEST);

		expect(followedFor(workspaces, HERE, SESSION, [QUEST])).toBe(20 * MINUTE);
	});

	// By the one rate on record, under 5 MB a minute, 150 MiB crosses in
	// half an hour: past the twenty minutes, with its copy still coming.
	it("is longer by a minute for each MiB its carry sent", () => {
		const workspaces = folder(made, "workspaces");
		done(workspaces, QUEST, { [LOG]: 150 * MIB });

		expect(followedFor(workspaces, HERE, SESSION, [QUEST])).toBe(170 * MINUTE);
	});
});
