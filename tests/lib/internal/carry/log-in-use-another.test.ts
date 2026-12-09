/**
 * Whether a copy of an arrived session here may be on another log
 * than the one that came (lib/internal/carry/log-in-use.ts), so that
 * a steer for the session would be taken there in its place and is
 * withheld. A steer is given only where the arrival knows no older
 * log is left: it came whole, asked what holds the logs, left none
 * and found no place it couldn't look at.
 */

import { describe, expect, it } from "vitest";
import {
	type CopyHere,
	onAnotherLog,
} from "../../../../lib/internal/carry/log-in-use.ts";

/** A copy that answers, of an arrival that came whole and left no older log. */
const ON_THE_ONE_THAT_CAME: CopyHere = {
	answered: true,
	runs: false,
	looked: true,
	whole: true,
	left: 0,
	unseen: 0,
};

describe("whether a copy of an arrived session here may be on another log", () => {
	it("is not so of one only woken, where the arrival came whole and left no older log", () => {
		expect(onAnotherLog(ON_THE_ONE_THAT_CAME), "on another log").toBe(false);
	});

	it.each<[string, Partial<CopyHere>]>([
		["a pi here runs the session", { runs: true }],
		["the arrival asked nothing of what holds its logs", { looked: false }],
		["an older log was left where it was", { left: 1 }],
		["a place in the store couldn't be looked at", { unseen: 1 }],
	])("is so where %s", (_, over) => {
		expect(
			onAnotherLog({ ...ON_THE_ONE_THAT_CAME, ...over }),
			"on another log",
		).toBe(true);
	});

	// A stop heard once the arrival asked what holds the logs, and
	// before it listed one, leaves none known as left: it looked for
	// none. The word of a log kept first would go to a copy woken on
	// an older log, and be written down as told.
	it("is so where the arrival didn't come whole, though it asked and knows of no log left", () => {
		expect(
			onAnotherLog({ ...ON_THE_ONE_THAT_CAME, whole: false }),
			"on another log",
		).toBe(true);
	});

	it.each<[string, Partial<CopyHere>]>([
		["a pi may run it", { runs: true }],
		["the arrival didn't come whole", { whole: false }],
		["older logs were left", { looked: false, left: 2, unseen: 1 }],
	])("is never so where no copy here answers, though %s", (_, over) => {
		expect(
			onAnotherLog({ ...ON_THE_ONE_THAT_CAME, ...over, answered: false }),
			"on another log",
		).toBe(false);
	});
});
