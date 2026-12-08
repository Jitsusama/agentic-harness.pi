/**
 * Whether a session's log here was placed by an arrival since another
 * machine's done file for it, or only written to by a pi here: by when
 * the log was made, and by what it holds where that isn't said.
 */

import {
	appendFileSync,
	lstatSync,
	mkdirSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { carriedAway } from "../../../../lib/internal/carry/went.ts";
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

		it("says nothing where no entry in the log is stamped since that done file", () => {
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
				"only an earlier entry stamped later",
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

describe("when a log was made, as this machine's filesystem says", () => {
	// In whole seconds, as a file's time is set and read back the same.
	const real = Math.floor(Date.now() / 1000) * 1000;
	const away = (workspaces: string, path: string) =>
		carriedAway({
			workspaces,
			session: SESSION,
			here: HERE,
			now: real,
			log: path,
		});

	/** A real log, made now and added to, its last write stamped at `at`. */
	function realLog(at: number): string {
		const path = join(folder(made, "logs"), `${SESSION}.jsonl`);
		writeFileSync(path, "");
		appendFileSync(path, `${entry("message", real - 120_000)}\n`);
		utimesSync(path, at / 1000, at / 1000);
		return path;
	}

	/** Whether the filesystem tests run on says when a file was made. */
	function saysWhenMade(): boolean {
		return lstatSync(realLog(real)).birthtimeMs > 0;
	}

	it.skipIf(!saysWhenMade())(
		"is still away where the log was made before the other machine's done file landed",
		() => {
			const workspaces = folder(made, "workspaces");
			done(workspaces, HERE, real - 60_000);
			done(workspaces, "penelope", real + 30_000);

			expect(away(workspaces, realLog(real + 40_000))?.at).toBe(real - 60_000);
		},
	);

	it.skipIf(!saysWhenMade())(
		"says nothing where the log was made since the other machine's done file landed",
		() => {
			const workspaces = folder(made, "workspaces");
			done(workspaces, HERE, real - 60_000);
			done(workspaces, "penelope", real - 30_000);

			expect(away(workspaces, realLog(real + 40_000))).toBeUndefined();
		},
	);
});
