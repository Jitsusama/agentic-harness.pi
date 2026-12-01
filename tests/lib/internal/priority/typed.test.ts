/**
 * The file that says a pi is running a turn a person typed, which the
 * traffic shaper reads to send that turn's request first.
 */

import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	talkedAt,
	typedDir,
	typedTurns,
} from "../../../../lib/internal/priority/typed.ts";

describe("a turn a person typed", () => {
	let runtime: string;
	let dir: string;
	const file = () => join(dir, "4242");

	beforeEach(() => {
		runtime = mkdtempSync(join(tmpdir(), "typed-"));
		dir = typedDir({ XDG_RUNTIME_DIR: runtime }) ?? "";
	});
	afterEach(() => rmSync(runtime, { recursive: true, force: true }));

	it("is said from the input until the turn it started ends", () => {
		expect(dir).toBe(join(runtime, "pi", "typed"));
		const turns = typedTurns(dir, 4242);
		turns.typed();
		expect(existsSync(file()), `${file()} is written at the input`).toBe(true);
		turns.began();
		turns.ended();
		expect(existsSync(file()), `${file()} goes when the typed turn ends`).toBe(
			false,
		);
	});

	it("is never said for a turn nobody typed", () => {
		const turns = typedTurns(dir, 4242);
		turns.began();
		turns.ended();
		expect(
			existsSync(file()),
			`${file()} is never written for a turn nobody typed`,
		).toBe(false);
	});

	it("goes with the run a person typed into, which read their words", () => {
		const turns = typedTurns(dir, 4242);
		turns.began();
		turns.typed();
		turns.ended(false);
		expect(
			existsSync(file()),
			`${file()} goes: nothing waits for a run of its own`,
		).toBe(false);
	});

	it("stays for the next turn when a person typed during this one, still waiting as it ended", () => {
		const turns = typedTurns(dir, 4242);
		turns.typed();
		turns.began();
		turns.typed();
		turns.ended(true);
		expect(
			existsSync(file()),
			`${file()} stays for the turn typed during this one`,
		).toBe(true);
		turns.began();
		turns.ended();
		expect(existsSync(file()), `${file()} goes when that next turn ends`).toBe(
			false,
		);
	});

	it("goes with a run whose waiting messages the person didn't type during it", () => {
		const turns = typedTurns(dir, 4242);
		turns.typed();
		turns.began();
		turns.ended(true);
		expect(
			existsSync(file()),
			`${file()} goes: the words typed before the run went into it`,
		).toBe(false);
	});

	it("goes, for an idle prompt that started no run, once another starts or arrives", () => {
		const turns = typedTurns(dir, 4242);
		turns.promptTyped(true);
		expect(turns.held(), "at the prompt").toBe(true);
		turns.starting(false);
		expect(turns.held(), "a run an extension's message starts").toBe(false);
		expect(existsSync(file()), `${file()} goes with it`).toBe(false);

		turns.promptTyped(true);
		turns.promptUntyped(true);
		expect(turns.held(), "a prompt nobody typed").toBe(false);
	});

	it("stays with the run an idle prompt started, and with a mark said since", () => {
		const turns = typedTurns(dir, 4242);
		turns.promptTyped(true);
		turns.starting(true);
		turns.began();
		turns.starting(false);
		expect(turns.held(), "its own run, whatever starts after").toBe(true);
		turns.ended();

		turns.promptTyped(true);
		turns.typed();
		turns.starting(false);
		expect(turns.held(), "a job's result the person waits on").toBe(true);
		turns.ended();

		turns.began();
		turns.promptTyped(false);
		turns.promptUntyped(false);
		turns.starting(false);
		expect(turns.held(), "words typed into a run under way").toBe(true);
		turns.stop();
	});

	it("goes with the run when the person's words were read into it", () => {
		const turns = typedTurns(dir, 4242);
		turns.began();
		turns.steeredIn();
		expect(existsSync(file()), `${file()} is written as the words go in`).toBe(
			true,
		);
		turns.ended();
		expect(
			existsSync(file()),
			`${file()} goes with the run they were read into, not the next`,
		).toBe(false);
	});

	it("says whether it holds, even where it can't write the file", () => {
		const turns = typedTurns(undefined, 4242);
		expect(turns.held(), "nothing is held before any input").toBe(false);
		turns.typed();
		expect(turns.held(), "a typed turn is held with no folder").toBe(true);
		turns.began();
		turns.ended();
		expect(turns.held(), "nothing is held once the typed turn ends").toBe(
			false,
		);
	});

	it("goes with the session, and says nothing with no runtime folder", () => {
		const turns = typedTurns(dir, 4242);
		turns.typed();
		turns.stop();
		expect(existsSync(file()), `${file()} goes with the session`).toBe(false);
		expect(typedDir({})).toBeUndefined();
		expect(() => typedTurns(undefined).typed()).not.toThrow();
	});
});

describe("when the person's words were written", () => {
	const now = Date.parse("2026-12-01T22:00:00Z");

	it("reads the time the words say", () => {
		const at = "2026-12-01T21:59:00.000Z";

		expect(talkedAt({ at }, now)?.toISOString()).toBe(at);
	});

	// A clock a few seconds ahead of this one, on the machine that wrote
	// them, would otherwise open the return for an absence begun after.
	it("takes a time ahead of the clock as now", () => {
		const at = new Date(now + 5000).toISOString();

		expect(talkedAt({ at }, now)?.getTime(), "never after now").toBe(now);
	});

	it("says no time for one that doesn't read as a date", () => {
		expect(talkedAt({ at: "soon" }, now)).toBeUndefined();
		expect(
			talkedAt({ at: now }, now),
			"a number is no ISO time",
		).toBeUndefined();
		expect(talkedAt({}, now)).toBeUndefined();
		expect(talkedAt(undefined, now)).toBeUndefined();
	});
});
