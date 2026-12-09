/**
 * The word a node leaves beside a session's done file where the carry
 * that pushed it failed before anything started on the other machine:
 * believed only where it names the session, a step no start follows,
 * and the very done file it answers, by the stamp that file holds.
 */

import { mkdirSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	carryFailedFileOf,
	carryFailedOf,
	carryFailedWordOf,
} from "../../../../lib/internal/carry/carry-failed.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-failed";
/** The stamp the done file holds, as its carry wrote it. */
const DONE = "2026-12-08T18:00:00.000Z";

/** The word in `dir` saying `said`. */
function word(dir: string, said: unknown): string {
	const path = join(dir, `${SESSION}.carry-failed.json`);
	writeFileSync(path, typeof said === "string" ? said : JSON.stringify(said));
	return path;
}

/** What a node writes for a carry of the session that failed at `step`. */
const failedAt = (
	step: unknown,
	session: unknown = SESSION,
	done: unknown = DONE,
) => ({
	session,
	carry: `${SESSION}:2026-12-08T18:00:00Z`,
	to: "kestrel",
	step,
	done,
	at: "2026-12-08T18:00:05Z",
});

describe("the word that a session's carry from here failed", () => {
	it("lies beside its done file, named for the session", () => {
		expect(carryFailedFileOf("/scratch/handover/desk", SESSION)).toBe(
			`/scratch/handover/desk/${SESSION}.carry-failed.json`,
		);
	});

	// A window that finds the word long after it was left promises
	// nothing its node no longer does.
	it("says when its node said so, where the word holds a time that reads as one", () => {
		const dir = folder(made, "handover");
		word(dir, failedAt("push"));
		const timed = carryFailedWordOf(dir, SESSION, DONE);
		word(dir, { ...failedAt("share"), at: "lately" });
		const untimed = carryFailedWordOf(dir, SESSION, DONE);
		word(dir, { ...failedAt("share"), at: 1_796_000_000_000 });

		expect(timed).toEqual({
			step: "push",
			said: Date.parse("2026-12-08T18:00:05Z"),
		});
		expect(untimed, "a time that reads as none").toEqual({ step: "share" });
		expect(carryFailedWordOf(dir, SESSION, DONE), "a number").toEqual({
			step: "share",
		});
		expect(
			carryFailedWordOf(dir, SESSION, "2026-12-08T18:20:00.000Z"),
			"of another done file",
		).toBeUndefined();
	});

	it.each(["push", "share"] as const)(
		"says the step where it names the session and its done file and failed at its %s",
		(step) => {
			const dir = folder(made, "handover");
			word(dir, failedAt(step));

			expect(carryFailedOf(dir, SESSION, DONE)).toBe(step);
		},
	);

	// A word written late for an earlier carry lies beside the done file
	// of the carry after it, which went: only the stamp tells them apart.
	it("says nothing where it names another done file than the one beside it", () => {
		const dir = folder(made, "handover");
		word(dir, failedAt("push"));

		expect(
			carryFailedOf(dir, SESSION, "2026-12-08T18:20:00.000Z"),
		).toBeUndefined();
	});

	// The node copies the stamp as it read it. One that wrote the same
	// instant another way has read a time, and may have read another
	// done file's: the stamp is compared as written, never as a time.
	it("says nothing where it names the same instant spelled another way", () => {
		const dir = folder(made, "handover");
		word(dir, failedAt("push", SESSION, "2026-12-08T18:00:00Z"));

		expect(carryFailedOf(dir, SESSION, DONE)).toBeUndefined();
	});

	// File times say nothing of which carry a word answers: a clock set
	// back, or a done file put back by copy, turns them round.
	it("goes by the stamp alone, whatever the file's own time", () => {
		const dir = folder(made, "handover");
		const path = word(dir, failedAt("push"));
		const long = Date.parse(DONE) / 1000 - 3600;
		utimesSync(path, long, long);
		const ahead = folder(made, "ahead");
		const far = Date.now() / 1000 + 3600;
		utimesSync(word(ahead, failedAt("push")), far, far);

		expect(carryFailedOf(dir, SESSION, DONE), "written long before").toBe(
			"push",
		);
		expect(carryFailedOf(ahead, SESSION, DONE), "stamped far ahead").toBe(
			"push",
		);
	});

	// An older harness's done file holds no stamp, so no word can name it.
	it.each([
		["no stamp", undefined],
		["an empty stamp", ""],
		["a stamp that is no word", 1_796_000_000_000],
	])("says nothing where the done file holds %s", (_, stamp) => {
		const dir = folder(made, "handover");
		word(dir, { ...failedAt("push"), done: stamp });

		expect(carryFailedOf(dir, SESSION, stamp)).toBeUndefined();
	});

	it("says nothing where none lies there", () => {
		const dir = folder(made, "handover");

		expect(carryFailedOf(dir, SESSION, DONE)).toBeUndefined();
		expect(
			carryFailedOf(join(dir, "none"), SESSION, DONE),
			"no such folder",
		).toBeUndefined();
	});

	// After any other step something may have started there, and a log
	// opened here would run beside it.
	it.each([
		["another session", failedAt("push", "01a19111-other")],
		["no session", { step: "push", done: DONE }],
		["a step a start may follow", failedAt("arrive")],
		["no step", failedAt(undefined)],
		["a step that is no word", failedAt(["push"])],
		["no done file's stamp", { ...failedAt("push"), done: undefined }],
		["a stamp that is no word", { ...failedAt("push"), done: [DONE] }],
		["a list", [failedAt("push")]],
		["nothing", null],
		["no JSON", "push"],
		["an empty file", ""],
	])("says nothing where it holds %s", (_, said) => {
		const dir = folder(made, "handover");
		word(dir, said);

		expect(carryFailedOf(dir, SESSION, DONE)).toBeUndefined();
	});

	// The folder takes files from commands run under a fence, so only a
	// plain file is read, never what a link there leads to.
	it("says nothing of a link to a word, or of a folder in its place", () => {
		const dir = folder(made, "handover");
		const elsewhere = folder(made, "elsewhere");
		const real = word(elsewhere, failedAt("push"));
		symlinkSync(real, join(dir, `${SESSION}.carry-failed.json`));
		const other = folder(made, "other");
		mkdirSync(join(other, `${SESSION}.carry-failed.json`));

		expect(carryFailedOf(dir, SESSION, DONE), "a link").toBeUndefined();
		expect(carryFailedOf(other, SESSION, DONE), "a folder").toBeUndefined();
	});
});
