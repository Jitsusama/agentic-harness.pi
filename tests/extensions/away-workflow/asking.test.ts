/**
 * Whether a reply asks its person for something, and the line that
 * says what.
 */

import { describe, expect, it } from "vitest";
import {
	askIn,
	needsYouLine,
} from "../../../extensions/away-workflow/asking.ts";

describe("a reply marked as needing its person", () => {
	it("is read from its last line, whatever dresses it", () => {
		expect(needsYouLine("Plan ready.\n\nNeeds you: say go to deploy.")).toBe(
			"say go to deploy.",
		);
		expect(
			needsYouLine("Plan ready.\n\n**Needs you:** a yes on the deploy\n"),
			"bold",
		).toBe("a yes on the deploy");
		expect(needsYouLine("- needs you: pick A or B"), "a bullet").toBe(
			"pick A or B",
		);
	});

	it("is none where the mark isn't its last line, or says nothing", () => {
		expect(
			needsYouLine("Needs you: a yes.\n\nMeanwhile I carry on."),
			"an earlier line",
		).toBeUndefined();
		expect(needsYouLine("Needs you:"), "nothing after it").toBeUndefined();
		expect(needsYouLine("This needs you: a yes."), "mid-line").toBeUndefined();
		expect(needsYouLine(""), "an empty reply").toBeUndefined();
	});
});

describe("the line of a reply that asks", () => {
	it("is what its mark says, though no question mark is in it", () => {
		// 4 December: the replies that put a deploy's go to Joel.
		const reply =
			"**My recommendation:** don't deploy tonight.\n\nNeeds you: say go, and I'll start it through Infra Central and watch it.";

		expect(askIn(reply)).toBe(
			"say go, and I'll start it through Infra Central and watch it.",
		);
	});

	it("is the last line of its last paragraph that ends in a question mark", () => {
		expect(askIn("Built it.\n\nShall I merge it?\n")).toBe("Shall I merge it?");
		expect(
			askIn("Two ways on:\n1. Deploy tonight?\n2. Or wait for the window."),
			"a line above the last",
		).toBe("1. Deploy tonight?");
		expect(
			askIn('Ready.\n\nOr should I save each as a draft (for you to send)?"'),
			"closing marks after it",
		).toBe('Or should I save each as a draft (for you to send)?"');
	});

	it("is its last line where a sentence in it asks", () => {
		expect(askIn("Both build.\n\nDo you want A or B? I'd pick A.")).toBe(
			"Do you want A or B? I'd pick A.",
		);
	});

	it("is none for a question further up, answered or in an earlier paragraph", () => {
		expect(
			askIn("Is it? Yes.\nMerged."),
			"answered on its own line",
		).toBeUndefined();
		expect(
			askIn("Shall I merge it?\n\nI merged it, since you said so earlier."),
			"an earlier paragraph",
		).toBeUndefined();
	});

	it("is none for a question mark that asks nothing", () => {
		expect(
			askIn("See https://example.test/find?q=1 for the run."),
			"in a URL",
		).toBeUndefined();
		expect(
			askIn("The guard reads `a ? b : c` and `ok?` as one."),
			"in code spans",
		).toBeUndefined();
		expect(
			askIn("It reads:\n\n```ts\nconst x = a ? b : c;\nwhy?\n```"),
			"in a fenced block, which is set aside",
		).toBeUndefined();
		expect(askIn(""), "an empty reply").toBeUndefined();
	});

	it("is none where the reply says how it ended", () => {
		for (const ending of ["Done", "Waiting", "Blocked"]) {
			expect(askIn(`Which one?\n${ending}: is that right?`), ending).toBe(
				undefined,
			);
		}
	});
});
