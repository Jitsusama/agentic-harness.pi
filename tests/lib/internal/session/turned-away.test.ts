/** The session a pi turned away at its start, and what it was told. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { type Host, installHost } from "../../../../lib/core/session/host.ts";
import {
	letIn,
	staysOpen,
	turnAway,
	turnedAway,
} from "../../../../lib/internal/session/turned-away.ts";

const SESSION = "01a19111-turned";

afterEach(() => {
	letIn(SESSION);
	letIn("another");
});

describe("a session turned away while it stays open here", () => {
	it("is said to stay open, as one turned away at its start isn't", () => {
		turnAway(SESSION, "It is being carried to penelope.", "open");

		expect(turnedAway(SESSION)).toBe("It is being carried to penelope.");
		expect(staysOpen(SESSION), "the one being carried").toBe(true);
		expect(staysOpen("another"), "a session nothing turned away").toBe(false);

		// A plain pi holds one mark, so this takes the first one's place.
		turnAway("another", "It runs on laptop.");

		expect(staysOpen("another"), "the one turned away at its start").toBe(
			false,
		);
	});

	it("is no longer said to once it is let in, or turned away at a start", () => {
		turnAway(SESSION, "It is being carried to penelope.", "open");
		letIn(SESSION);

		expect(staysOpen(SESSION), "once let in").toBe(false);

		turnAway(SESSION, "It is being carried to penelope.", "open");
		turnAway(SESSION, "It runs on penelope.");

		expect(staysOpen(SESSION), "once a start turned it away").toBe(false);
	});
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

	it("answers nothing once a later start of it was let in", () => {
		turnAway(SESSION, "It runs on penelope.");

		letIn(SESSION);

		expect(turnedAway(SESSION)).toBeUndefined();
	});

	// A plain pi holds one mark, and goes from session to session.
	it("keeps a mark through the letting in of another session", () => {
		turnAway(SESSION, "It runs on penelope.");

		letIn("another");

		expect(turnedAway(SESSION)).toBe("It runs on penelope.");
	});

	// A host runs many conversations in one process, each its own.
	it("holds each conversation's own mark in a host, and lets each in alone", () => {
		const uninstall = installHost({
			kind: "pi-durable",
			key: "work-background",
			owner: { pid: process.pid, startedAt: 1 },
		} as unknown as Host);
		try {
			turnAway(SESSION, "It runs on penelope.");
			turnAway("another", "It runs on laptop.");

			expect(turnedAway(SESSION)).toBe("It runs on penelope.");
			expect(turnedAway("another")).toBe("It runs on laptop.");

			letIn(SESSION);

			expect(turnedAway(SESSION)).toBeUndefined();
			expect(turnedAway("another")).toBe("It runs on laptop.");
			letIn("another");
		} finally {
			uninstall();
		}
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
