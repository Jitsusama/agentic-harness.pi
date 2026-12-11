/**
 * What a guard refused for want of the person's word, and their yes
 * to it: held until their next line, theirs for each act held where
 * that line is a yes, and told to them; ended by any other line.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { beforeEach, describe, expect, it } from "vitest";
import {
	answerWanted,
	forgetWanted,
	noteWanted,
	yesTo,
} from "../../../lib/guardian/wanted.ts";

const told: string[] = [];
const SESSION = {
	ui: { notify: (text: string) => told.push(text) },
} as unknown as ExtensionContext;
const NOON = 1_800_000_000_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** The person types `text` at `at`: a yes or not, ending older yeses or not. */
const types = (text: string, at: number, yes: boolean, ends = true) =>
	answerWanted(SESSION, yes, { text, at }, ends);

beforeEach(() => {
	forgetWanted(SESSION);
	told.length = 0;
});

describe("an act held for the person's word", () => {
	it("is theirs to do once they say yes, on the line that said it", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		types("do it", NOON + MINUTE, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + MINUTE)).toBe("do it");
	});

	it("is told to them once, however often it is asked while it waits", () => {
		expect(
			noteWanted(SESSION, "merge:a#1", "merging a#1", NOON),
			"the first refusal",
		).toBe(true);
		expect(
			noteWanted(SESSION, "merge:a#1", "merging a#1", NOON + MINUTE),
			"the second",
		).toBe(false);
	});

	it("is asked anew once it has waited half a day", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);

		expect(
			noteWanted(SESSION, "merge:a#1", "merging a#1", NOON + 12 * HOUR),
			"half a day on",
		).toBe(true);
		types("yes", NOON + 12 * HOUR + MINUTE, true);
		expect(yesTo(SESSION, "merge:a#1", NOON + 12 * HOUR + MINUTE)).toBe("yes");
	});

	it("is answered with each other act held beside it, and they are told which", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		noteWanted(SESSION, "tend:a#1", "an edit of a#1", NOON);
		types("yes", NOON + MINUTE, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + MINUTE)).toBe("yes");
		expect(yesTo(SESSION, "tend:a#1", NOON + MINUTE)).toBe("yes");
		expect(told).toEqual(["Your yes takes: merging a#1; an edit of a#1."]);
	});

	it("stands through a line of theirs that ends no yes", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		types("yes", NOON + MINUTE, true);
		types("and say what the checks showed", NOON + 2 * MINUTE, false, false);

		expect(yesTo(SESSION, "merge:a#1", NOON + 2 * MINUTE)).toBe("yes");
	});
});

describe("a yes that reaches nothing", () => {
	it("is one typed with nothing held, of which nothing is told", () => {
		types("yes", NOON, true);

		expect(yesTo(SESSION, "merge:a#1", NOON)).toBeUndefined();
		expect(told).toEqual([]);
	});

	it("is one for another act than the one asked of", () => {
		noteWanted(SESSION, "tend:a#1", "an edit of a#1", NOON);
		types("yes", NOON + MINUTE, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + MINUTE)).toBeUndefined();
	});

	it("is one to an act held after it was typed", () => {
		noteWanted(SESSION, "tend:a#1", "an edit of a#1", NOON);
		types("yes", NOON + MINUTE, true);
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON + 2 * MINUTE);

		expect(yesTo(SESSION, "merge:a#1", NOON + 2 * MINUTE)).toBeUndefined();
	});

	it("is one typed after another line, which ended the wait", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		types("what does it change?", NOON + MINUTE, false);
		types("ok", NOON + 2 * MINUTE, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + 2 * MINUTE)).toBeUndefined();
		expect(
			noteWanted(SESSION, "merge:a#1", "merging a#1", NOON + 3 * MINUTE),
			"tried again, it is held and told anew",
		).toBe(true);
	});

	it("is one to an act that waited half a day unasked again", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		types("yes", NOON + 12 * HOUR, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + 12 * HOUR)).toBeUndefined();
		expect(told).toEqual([]);
	});

	it("is one typed more than half an hour ago", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		types("yes", NOON + MINUTE, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + 31 * MINUTE)).toBe("yes");
		expect(yesTo(SESSION, "merge:a#1", NOON + 31 * MINUTE + 1)).toBeUndefined();
	});

	it("is one a line of theirs ended, with what was held beside it", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		types("yes", NOON + MINUTE, true);
		noteWanted(SESSION, "close:a#1", "closing a#1", NOON + MINUTE);
		types("no, wait", NOON + 2 * MINUTE, false);
		types("yes", NOON + 3 * MINUTE, true);

		expect(yesTo(SESSION, "merge:a#1", NOON + 3 * MINUTE)).toBeUndefined();
		expect(yesTo(SESSION, "close:a#1", NOON + 3 * MINUTE)).toBeUndefined();
	});

	it("is one of a session that became another", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		types("yes", NOON + MINUTE, true);
		forgetWanted(SESSION);

		expect(yesTo(SESSION, "merge:a#1", NOON + MINUTE)).toBeUndefined();
	});
});
