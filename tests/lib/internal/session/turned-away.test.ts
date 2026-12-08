/** The sessions this process turned away at their start, and what each was told. */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	letIn,
	turnAway,
	turnedAway,
} from "../../../../lib/internal/session/turned-away.ts";

const SESSION = "01a19111-turned";

afterEach(() => {
	letIn(SESSION);
	letIn("another");
});

describe("a session turned away at its start", () => {
	it("answers nothing of a session nothing turned away", () => {
		expect(turnedAway(SESSION)).toBeUndefined();
	});

	it("answers what the session was told, and of no other session", () => {
		turnAway(SESSION, "It runs on penelope.");

		expect(turnedAway(SESSION)).toBe("It runs on penelope.");
		expect(turnedAway("another")).toBeUndefined();
	});

	it("answers the latest word where it was turned away again", () => {
		turnAway(SESSION, "It runs on penelope.");
		turnAway(SESSION, "It runs on laptop.");

		expect(turnedAway(SESSION)).toBe("It runs on laptop.");
	});

	it("answers nothing once a later start of it was let in, leaving any other turned away", () => {
		turnAway(SESSION, "It runs on penelope.");
		turnAway("another", "It runs on laptop.");

		letIn(SESSION);

		expect(turnedAway(SESSION)).toBeUndefined();
		expect(turnedAway("another")).toBe("It runs on laptop.");
	});

	// A reload loads every module afresh, and the session it reloads is
	// still the one that was turned away.
	it("still answers to a module loaded afresh, as a reload loads it", async () => {
		turnAway(SESSION, "It runs on penelope.");
		vi.resetModules();

		const afresh = await import(
			"../../../../lib/internal/session/turned-away.ts"
		);

		expect(afresh.turnedAway(SESSION)).toBe("It runs on penelope.");
		afresh.letIn(SESSION);
		expect(turnedAway(SESSION)).toBeUndefined();
	});
});
