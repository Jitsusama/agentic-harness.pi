/**
 * What a guard refused for want of the person's word, and their yes
 * to it: held until they answer, theirs for each act held when they
 * say yes, and ended by a no.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { beforeEach, describe, expect, it } from "vitest";
import {
	answerWanted,
	forgetWanted,
	noteWanted,
	yesTo,
} from "../../../lib/guardian/wanted.ts";

const SESSION = {} as ExtensionContext;
const NOON = 1_800_000_000_000;
const MINUTE = 60_000;

beforeEach(() => {
	forgetWanted(SESSION);
});

describe("an act held for the person's word", () => {
	it("is theirs to do once they say yes, on the line that said it", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		answerWanted(SESSION, "yes", { text: "do it", at: NOON + MINUTE }, 0);

		expect(yesTo(SESSION, "merge:a#1", 0)).toBe("do it");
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

	it("is answered with each other act held beside it", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		noteWanted(SESSION, "tend:a#1", "an edit of a#1", NOON);
		answerWanted(SESSION, "yes", { text: "yes", at: NOON + MINUTE }, 0);

		expect(yesTo(SESSION, "merge:a#1", 0)).toBe("yes");
		expect(yesTo(SESSION, "tend:a#1", 0)).toBe("yes");
	});

	it("waits through a line that says neither yes nor no", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		answerWanted(
			SESSION,
			"other",
			{ text: "what does it change?", at: NOON + MINUTE },
			0,
		);
		answerWanted(SESSION, "yes", { text: "ok", at: NOON + 2 * MINUTE }, 0);

		expect(yesTo(SESSION, "merge:a#1", 0)).toBe("ok");
	});
});

describe("a yes that reaches nothing", () => {
	it("is one typed with nothing held", () => {
		answerWanted(SESSION, "yes", { text: "yes", at: NOON }, 0);

		expect(yesTo(SESSION, "merge:a#1", 0)).toBeUndefined();
	});

	it("is one for another act than the one asked of", () => {
		noteWanted(SESSION, "tend:a#1", "an edit of a#1", NOON);
		answerWanted(SESSION, "yes", { text: "yes", at: NOON + MINUTE }, 0);

		expect(yesTo(SESSION, "merge:a#1", 0)).toBeUndefined();
	});

	it("is one to an act held after it was typed", () => {
		noteWanted(SESSION, "tend:a#1", "an edit of a#1", NOON);
		answerWanted(SESSION, "yes", { text: "yes", at: NOON + MINUTE }, 0);
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON + 2 * MINUTE);

		expect(yesTo(SESSION, "merge:a#1", 0)).toBeUndefined();
	});

	it("is one to an act held longer than a word stands", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		answerWanted(
			SESSION,
			"yes",
			{ text: "yes", at: NOON + 13 * 60 * MINUTE },
			NOON + MINUTE,
		);

		expect(yesTo(SESSION, "merge:a#1", 0)).toBeUndefined();
	});

	it("is one typed before the time asked of", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		answerWanted(SESSION, "yes", { text: "yes", at: NOON + MINUTE }, 0);

		expect(yesTo(SESSION, "merge:a#1", NOON + 2 * MINUTE)).toBeUndefined();
	});

	it("is one a no came after, which ends what was held too", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		answerWanted(SESSION, "yes", { text: "yes", at: NOON + MINUTE }, 0);
		noteWanted(SESSION, "close:a#1", "closing a#1", NOON + MINUTE);
		answerWanted(SESSION, "no", { text: "no, wait", at: NOON + 2 * MINUTE }, 0);
		answerWanted(SESSION, "yes", { text: "yes", at: NOON + 3 * MINUTE }, 0);

		expect(yesTo(SESSION, "merge:a#1", 0)).toBeUndefined();
		expect(yesTo(SESSION, "close:a#1", 0)).toBeUndefined();
	});

	it("is one of a session that became another", () => {
		noteWanted(SESSION, "merge:a#1", "merging a#1", NOON);
		answerWanted(SESSION, "yes", { text: "yes", at: NOON + MINUTE }, 0);
		forgetWanted(SESSION);

		expect(yesTo(SESSION, "merge:a#1", 0)).toBeUndefined();
	});
});
