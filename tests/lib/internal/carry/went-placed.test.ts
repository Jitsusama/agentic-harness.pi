/**
 * Whether a session's log here was placed by an arrival since another
 * machine's done file for it, or only written to by a pi here: by when
 * the log was made, and by what it holds where that isn't said; and
 * when a machine's word of when a file was made is believed.
 */

import { appendFileSync, mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	bornAt,
	type MadeTimes,
} from "../../../../lib/internal/carry/made-at.ts";
import { carriedAway } from "../../../../lib/internal/carry/went.ts";
import {
	placeTakenOver,
	sessionFolderOf,
} from "../../../../lib/internal/quest/reopening/carried.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-placed";
const QUEST = "QEST-20261107-CARRY4";
const HERE = "desk";
const LEFT = Date.parse("2026-12-07T07:00:00.000Z");
/** When the other machine's done file landed here. */
const CAME = LEFT + 1000;
const NOW = LEFT + 10 * 60_000;

/** A file at `path` last written at `at`. */
function writtenAt(path: string, at: number, text: string): string {
	mkdirSync(join(path, ".."), { recursive: true });
	writeFileSync(path, text);
	utimesSync(path, at / 1000, at / 1000);
	return path;
}

/** The done file a carry of the session from `machine` wrote at `at`. */
function done(workspaces: string, machine: string, at: number): string {
	return writtenAt(
		join(workspaces, QUEST, "handover", machine, `${SESSION}.done.json`),
		at,
		JSON.stringify({ session: SESSION, quest: QUEST, cwd: "~", trees: [] }),
	);
}

/** A log entry of `type` stamped `at`, as pi stamps one, or as given. */
function entry(type: string, at: number | string): string {
	return JSON.stringify({
		type,
		timestamp: typeof at === "number" ? new Date(at).toISOString() : at,
	});
}

/** The session's log here, last written at `at`, holding `lines`. */
function log(at: number, ...lines: string[]): string {
	return writtenAt(
		join(folder(made, "logs"), `${SESSION}.jsonl`),
		at,
		lines.map((line) => `${line}\n`).join(""),
	);
}

/** A machine the session left at LEFT, its done file from another landing at CAME. */
function carriedAndBack(): string {
	const workspaces = folder(made, "workspaces");
	done(workspaces, HERE, LEFT);
	done(workspaces, "penelope", CAME);
	return workspaces;
}

describe("whether a log written since another machine's done file was placed by an arrival", () => {
	/** Asked with the log made at `born`, or with a filesystem that doesn't say. */
	const away = (workspaces: string, path: string, born: number | undefined) =>
		carriedAway({
			workspaces,
			session: SESSION,
			here: HERE,
			now: NOW,
			log: path,
			born: () => born,
		});

	// pi itself adds an entry as it starts, before anything can ask: a
	// thinking level that differs from the log's is one. That write is
	// the start's own, on the old log, and no arrival's.
	it("is still away where its log was made before that done file, though written since", () => {
		const workspaces = carriedAndBack();
		const old = entry("message", LEFT - 1000);
		const added = entry("thinking_level_change", CAME + 500);

		expect(
			away(workspaces, log(CAME + 1000, old, added), LEFT - 5000)?.at,
			"an entry added here since",
		).toBe(LEFT);
		expect(
			away(workspaces, log(CAME + 1000, old), LEFT - 5000)?.at,
			"nothing in it stamped since",
		).toBe(LEFT);
		expect(
			away(workspaces, log(CAME + 1000, old), CAME)?.at,
			"made in the done file's own tick",
		).toBe(LEFT);
	});

	// An arrival places the log as a new file. Once pi starts on it, it
	// adds entries of its own, and the session is no less back for them.
	it("says nothing where its log was made since that done file, whatever a pi here added since", () => {
		const workspaces = carriedAndBack();
		const carried = entry("message", LEFT - 1000);
		const added = entry("thinking_level_change", CAME + 900);

		expect(
			away(workspaces, log(CAME + 1000, carried), CAME + 1),
		).toBeUndefined();
		expect(
			away(workspaces, log(CAME + 1000, carried, added), CAME + 1),
			"with an entry a pi here added",
		).toBeUndefined();
	});

	describe("on a filesystem that doesn't say when a file was made", () => {
		it("is still away where the log's last entry is stamped since that done file", () => {
			const workspaces = carriedAndBack();
			const old = entry("message", LEFT - 1000);
			const added = entry("thinking_level_change", CAME + 1);

			expect(
				away(workspaces, log(CAME + 1000, old, added), undefined)?.at,
			).toBe(LEFT);
			expect(
				away(workspaces, log(CAME + 1000, old, added, "cut sho"), undefined)
					?.at,
				"with a line cut short after it",
			).toBe(LEFT);
			expect(
				away(
					workspaces,
					log(CAME + 1000, old, JSON.stringify({ timestamp: CAME + 1 })),
					undefined,
				)?.at,
				"stamped as a number",
			).toBe(LEFT);
		});

		it("says nothing where the last entry of the log that reads is stamped no later than that done file", () => {
			const workspaces = carriedAndBack();
			const old = entry("message", LEFT - 1000);

			expect(
				away(
					workspaces,
					log(CAME + 1000, old, entry("custom", CAME)),
					undefined,
				),
				"its last entry from the done file's own tick",
			).toBeUndefined();
			expect(
				away(
					workspaces,
					log(
						CAME + 1000,
						entry("custom", CAME + 1),
						entry("custom", CAME - 1),
					),
					undefined,
				),
				"an entry before its last stamped later",
			).toBeUndefined();
			expect(
				away(workspaces, log(CAME + 1000), undefined),
				"an empty log",
			).toBeUndefined();
			expect(
				away(
					workspaces,
					log(CAME + 1000, old, entry("custom", "soon")),
					undefined,
				),
				"a stamp that reads as no time",
			).toBeUndefined();
		});
	});
});

describe("when a file was made, as a machine says it", () => {
	const LOG = "/store/folder/log.jsonl";
	/** Times a machine says, in milliseconds: when made, and when last changed. */
	const times = (born: number, changed: number): MadeTimes => ({
		birthtimeNs: BigInt(born) * 1_000_000n,
		ctimeNs: BigInt(changed) * 1_000_000n,
	});
	/** A machine saying `log` of the log and `around` of its folder. */
	const saying =
		(log: MadeTimes | undefined, around?: MadeTimes) => (path: string) =>
			path === LOG ? log : around;

	it("is the time of making where the file changed since", () => {
		expect(bornAt(LOG, saying(times(5000, 9000)))).toBe(5000);
	});

	it("is the time of making of a file not changed since, where its folder shows the machine says both times", () => {
		expect(bornAt(LOG, saying(times(5000, 5000), times(1000, 5000)))).toBe(
			5000,
		);
	});

	// A machine given no time of making says the time of the last
	// change in its place (stands-as.ts), which every write moves: of
	// the log and of its folder alike.
	it("is not said where neither the file nor its folder shows a time of making apart from its last change", () => {
		expect(
			bornAt(LOG, saying(times(9000, 9000), times(9000, 9000))),
		).toBeUndefined();
		expect(
			bornAt(LOG, saying(times(9000, 9000))),
			"a folder that can't be read",
		).toBeUndefined();
		expect(
			bornAt(LOG, saying(times(9000, 9000), times(0, 9000))),
			"a folder whose disk keeps no such time",
		).toBeUndefined();
	});

	it("is not said where the filesystem keeps none, or nothing stands there", () => {
		expect(bornAt(LOG, saying(times(0, 9000)))).toBeUndefined();
		expect(
			bornAt(LOG, saying(times(0, 9000), times(1000, 5000))),
			"whatever its folder shows",
		).toBeUndefined();
		expect(bornAt(LOG, saying(undefined))).toBeUndefined();
	});
});

describe("a real log on this machine's disk", () => {
	const CWD = "/home/joel/src/app";
	const NAME = `2026-12-07T06-00-00-000Z_${SESSION}.jsonl`;

	// A disk stamps what it makes and changes from a clock that moves a
	// tick at a time, ten milliseconds at the coarsest: each step here
	// must fall in a later one than the step before it.
	const tick = () => new Promise((passed) => setTimeout(passed, 25));

	/** When the session left: a minute ago, in whole seconds, as a file's time reads back the same. */
	const leftAt = () => Math.floor(Date.now() / 1000) * 1000 - 60_000;

	/** A session's log as pi writes it, its last message from before it left at `left`. */
	const logText = (left: number) =>
		[
			JSON.stringify({
				type: "session",
				version: 3,
				id: SESSION,
				cwd: CWD,
				timestamp: new Date(left - 120_000).toISOString(),
			}),
			entry("message", left - 60_000),
			"",
		].join("\n");

	/** The log the session left in pi's store at `store`, made now. */
	function logLeft(store: string, left: number): string {
		const path = join(sessionFolderOf(store, CWD), NAME);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, logText(left));
		return path;
	}

	const away = (workspaces: string, path: string) =>
		carriedAway({
			workspaces,
			session: SESSION,
			here: HERE,
			now: Date.now(),
			log: path,
		});

	// What the check is for, on real files and by this machine's own
	// word of when each was made: the old log, another machine's done
	// file landing after it, and then a pi here adding its entry.
	it("is still away where a pi here added to the log it left, after another machine's done file landed", async () => {
		const workspaces = folder(made, "workspaces");
		const left = leftAt();
		done(workspaces, HERE, left);
		const path = logLeft(folder(made, "store"), left);
		await tick();
		done(workspaces, "penelope", Date.now());
		await tick();
		appendFileSync(path, `${entry("thinking_level_change", Date.now())}\n`);

		expect(away(workspaces, path)?.at).toBe(left);
	});

	// The check stands on an arrival placing the log as a new file: one
	// written over the old log in place would keep when that was made.
	it("says nothing once an arrival placed the log over the one it left", async () => {
		const workspaces = folder(made, "workspaces");
		const left = leftAt();
		done(workspaces, HERE, left);
		const store = folder(made, "store");
		const path = logLeft(store, left);
		await tick();
		done(workspaces, "penelope", Date.now());
		await tick();
		const carried = join(folder(made, "carried"), NAME);
		writeFileSync(carried, logText(left));

		expect(placeTakenOver(SESSION, carried, CWD, store)).toBe(path);

		expect(away(workspaces, path)).toBeUndefined();
	});
});
