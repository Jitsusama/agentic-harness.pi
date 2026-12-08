/**
 * The word a node leaves beside a session's done file where the carry
 * that wrote it failed before anything started on the other machine:
 * believed only where it names the session and a step no start follows,
 * and was written no earlier than the done file it answers.
 */

import { mkdirSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	carryFailedFileOf,
	carryFailedSince,
} from "../../../../lib/internal/carry/carry-failed.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-failed";
const LEFT = Date.parse("2026-12-08T18:00:00.000Z");
const NOW = LEFT + 5 * 60_000;

/** The word in `dir` saying `said`, last written at `at`. */
function word(dir: string, at: number, said: unknown): string {
	const path = join(dir, `${SESSION}.carry-failed.json`);
	writeFileSync(path, typeof said === "string" ? said : JSON.stringify(said));
	utimesSync(path, at / 1000, at / 1000);
	return path;
}

/** What a node writes for a carry of the session that failed at `step`. */
const failedAt = (step: unknown, session: unknown = SESSION) => ({
	session,
	carry: `${SESSION}:2026-12-08T18:00:00Z`,
	to: "kestrel",
	step,
	at: "2026-12-08T18:00:05Z",
});

describe("the word that a session's carry from here failed", () => {
	it("lies beside its done file, named for the session", () => {
		expect(carryFailedFileOf("/scratch/handover/desk", SESSION)).toBe(
			`/scratch/handover/desk/${SESSION}.carry-failed.json`,
		);
	});

	it.each(["push", "share"] as const)(
		"says the step where it names the session and failed at its %s",
		(step) => {
			const dir = folder(made, "handover");
			word(dir, LEFT + 5_000, failedAt(step));

			expect(carryFailedSince(dir, SESSION, LEFT, NOW)).toBe(step);
		},
	);

	it("counts written in the very tick the done file was", () => {
		const dir = folder(made, "handover");
		word(dir, LEFT, failedAt("push"));

		expect(carryFailedSince(dir, SESSION, LEFT, NOW)).toBe("push");
	});

	// A later carry writes a newer done file, so the word of the one
	// before it opens nothing.
	it("says nothing where it was written before the done file", () => {
		const dir = folder(made, "handover");
		word(dir, LEFT - 1, failedAt("push"));

		expect(carryFailedSince(dir, SESSION, LEFT, NOW)).toBeUndefined();
	});

	it("says nothing where none lies there", () => {
		const dir = folder(made, "handover");

		expect(carryFailedSince(dir, SESSION, LEFT, NOW)).toBeUndefined();
		expect(
			carryFailedSince(join(dir, "none"), SESSION, LEFT, NOW),
			"no such folder",
		).toBeUndefined();
	});

	// After any other step something may have started there, and a log
	// opened here would run beside it.
	it.each([
		["another session", failedAt("push", "01a19111-other")],
		["no session", { step: "push" }],
		["a step a start may follow", failedAt("arrive")],
		["no step", failedAt(undefined)],
		["a step that is no word", failedAt(["push"])],
		["a list", [failedAt("push")]],
		["nothing", null],
		["no JSON", "push"],
		["an empty file", ""],
	])("says nothing where it holds %s", (_, said) => {
		const dir = folder(made, "handover");
		word(dir, LEFT + 5_000, said);

		expect(carryFailedSince(dir, SESSION, LEFT, NOW)).toBeUndefined();
	});

	// The folder takes files from commands run under a fence, so only a
	// plain file is read, never what a link there leads to.
	it("says nothing of a link to a word, or of a folder in its place", () => {
		const dir = folder(made, "handover");
		const elsewhere = folder(made, "elsewhere");
		const real = word(elsewhere, LEFT + 5_000, failedAt("push"));
		symlinkSync(real, join(dir, `${SESSION}.carry-failed.json`));
		const other = folder(made, "other");
		mkdirSync(join(other, `${SESSION}.carry-failed.json`));

		expect(carryFailedSince(dir, SESSION, LEFT, NOW), "a link").toBeUndefined();
		expect(
			carryFailedSince(other, SESSION, LEFT, NOW),
			"a folder",
		).toBeUndefined();
	});

	// One stamped far ahead would outlast the done file of every carry
	// after it, and no node writes one.
	it("says nothing where it is stamped ahead of this clock by more than clocks differ", () => {
		const dir = folder(made, "handover");
		word(dir, NOW + 60_001, failedAt("push"));
		const near = folder(made, "near");
		word(near, NOW + 60_000, failedAt("push"));

		expect(carryFailedSince(dir, SESSION, LEFT, NOW)).toBeUndefined();
		expect(carryFailedSince(near, SESSION, LEFT, NOW), "within it").toBe(
			"push",
		);
	});
});
