/**
 * An act the person typed for is done on the line they typed.
 *
 * On 7 December Joel typed, in a session's own window, that it make
 * the edits on a change one of his agents' accounts wrote. The edit
 * was refused as "the person's to do by hand", and the session spent
 * four turns weighing whether his instruction was enough: "you are NOT
 * allowed to block me from valid work." So his line is the grant. One
 * that says the act lets it go, on whichever change the session is
 * at; one that names the change lets go what posts nothing and lands
 * nothing; one that says not to is heard over an older one that said
 * to; and what no line of his asks for is still refused.
 */

import { describe, expect, it } from "vitest";
import {
	actAskedFor,
	speaksOfOne,
} from "../../../../lib/core/review/posting/asked-acts.ts";

const CHANGE = {
	label: "shop/world#31",
	url: "https://github.com/shop/world/pull/31",
};

describe("a line that says the act", () => {
	it.each([
		["edit", "make the edits yourself"],
		["edit", "fix the description, it still says the old name"],
		["ready", "take it out of draft"],
		["unready", "put it back to draft for now"],
		["reviewers", "ask Sam to review it"],
		["rerun", "CI flaked, kick it again"],
		["close", "close it, we went another way"],
		["reopen", "reopen it"],
		["merge", "land it once it's green"],
		["merge", "get it in tonight"],
		["retarget", "restack it onto main"],
		["say", "reply to Sam's thread and say we'll split it"],
	] as const)("asks for the %s: %s", (act, line) => {
		expect(actAskedFor([line], act, CHANGE)).toEqual({ line });
	});

	it("asks for it of the change it names, and of no other", () => {
		const line = "merge shop/world#31 when the queue is quiet";

		expect(actAskedFor([line], "merge", CHANGE)).toEqual({ line });
		expect(
			actAskedFor([line], "merge", { label: "shop/world#32" }),
			"another change",
		).toBeUndefined();
	});

	it("is said back whole, less the space around it, however many lines it has", () => {
		const typed = "  For the widget change:\nmerge it once it is green.\n";

		expect(actAskedFor([typed], "merge", CHANGE)).toEqual({
			line: "For the widget change:\nmerge it once it is green.",
		});
	});
});

describe("a line that names the change and says no act", () => {
	const line = "get https://github.com/shop/world/pull/31 into shape";

	it.each([
		"edit",
		"ready",
		"unready",
		"reviewers",
		"rerun",
		"reopen",
		"retarget",
	] as const)("asks for a %s, which posts nothing and lands nothing", (act) => {
		expect(actAskedFor([line], act, CHANGE)).toEqual({ line });
	});

	it.each(["merge", "close", "say"] as const)(
		"asks for no %s, which takes its own word",
		(act) => {
			expect(actAskedFor([line], act, CHANGE)).toBeUndefined();
		},
	);
});

describe("a line that says not to", () => {
	it.each([
		["merge", "don't merge it yet"],
		["merge", "hold off on merging"],
		["close", "do not close it"],
		["say", "never reply to that thread"],
		["edit", "don't touch the description"],
		["ready", "it's not ready"],
		["merge", "let's not merge it"],
		["merge", "wait before merging"],
		["merge", "no merging until Sam approves"],
		["close", "I don't think we should close it"],
	] as const)("is no ask for the %s: %s", (act, line) => {
		expect(actAskedFor([line], act, CHANGE)).toEqual({ not: line });
	});

	it("is heard over an older line that said to", () => {
		expect(
			actAskedFor(["merge it", "actually don't merge it"], "merge", CHANGE),
		).toEqual({ not: "actually don't merge it" });
	});

	it("is passed by a newer line that says to", () => {
		expect(
			actAskedFor(["don't merge it yet", "ok, merge it"], "merge", CHANGE),
		).toEqual({ line: "ok, merge it" });
	});

	it("takes nothing back where it names another change", () => {
		expect(
			actAskedFor(["merge it", "don't merge shop/world#32"], "merge", CHANGE),
		).toEqual({ line: "merge it" });
	});

	it("takes nothing back from another act", () => {
		expect(
			actAskedFor(["fix the title", "don't merge it yet"], "edit", CHANGE),
		).toEqual({ line: "fix the title" });
	});

	it.each([
		["merge", "don't forget to merge it"],
		["merge", "why don't you just merge it"],
		["rerun", "not sure why CI fails; rerun it"],
		["edit", "this is not the description I wanted, rewrite it"],
	] as const)("is not heard in words that ask for the %s: %s", (act, line) => {
		expect(actAskedFor([line], act, CHANGE)).toEqual({ line });
	});
});

describe("a line that says a merge or a close and names no change", () => {
	it.each([
		["merge", "merge it"],
		["merge", "land it once it's green"],
		["close", "close it, we went another way"],
	] as const)("speaks of one change, as a %s: %s", (act, line) => {
		expect(speaksOfOne(line, act), "held to the first it goes on").toBe(true);
	});

	it.each([
		["merge", "merge them"],
		["merge", "land the stack"],
		["merge", "merge all three"],
		["close", "close both"],
		["close", "close these"],
	] as const)("speaks of several, as a %s: %s", (act, line) => {
		expect(speaksOfOne(line, act), "held to no one change").toBe(false);
	});

	it("is held to nothing where it names its change, or the act is another", () => {
		expect(speaksOfOne("merge shop/world#31", "merge"), "named").toBe(false);
		expect(speaksOfOne("fix the title", "edit"), "an edit").toBe(false);
	});
});

describe("what the person never typed for", () => {
	it("is asked by no line where there are none", () => {
		expect(actAskedFor([], "edit", CHANGE)).toBeUndefined();
	});

	it("is not asked by a line they quoted", () => {
		expect(actAskedFor(["> merge it"], "merge", CHANGE)).toBeUndefined();
	});

	it.each(["merge", "close", "say", "edit"] as const)(
		"is not asked, as a %s, by a line about something else",
		(act) => {
			expect(
				actAskedFor(["what time is the standup?"], act, CHANGE),
			).toBeUndefined();
		},
	);

	it.each([
		"did you merge it?",
		"should we merge it?",
		"is it ready to merge?",
	])("is not asked by a question that asks nothing done: %s", (line) => {
		expect(actAskedFor([line], "merge", CHANGE)).toBeUndefined();
	});

	it.each(["can you merge it?", "why don't you just merge it?"])(
		"is asked by a question that asks for it: %s",
		(line) => {
			expect(actAskedFor([line], "merge", CHANGE)).toEqual({ line });
		},
	);

	it("is not asked by what they pasted in a fenced block", () => {
		const typed = "from the thread:\n```\nplease merge this\n```";

		expect(actAskedFor([typed], "merge", CHANGE)).toBeUndefined();
	});

	it("is asked by a line under a fenced block that closed", () => {
		const typed = "the log:\n```\nall green\n```\nmerge it";

		expect(actAskedFor([typed], "merge", CHANGE)).toEqual({ line: typed });
	});

	it("is asked by a line that names it, whatever a line beside it says of another", () => {
		const typed = "merge shop/world#31\ndon't merge shop/world#32";

		expect(actAskedFor([typed], "merge", CHANGE)).toEqual({ line: typed });
	});

	it("is not asked by a line beside one that names another change", () => {
		const typed = "For shop/world#32:\nmerge it";

		expect(actAskedFor([typed], "merge", CHANGE)).toBeUndefined();
		expect(
			actAskedFor([typed], "merge", { label: "shop/world#32" }),
			"the change it names",
		).toEqual({ line: typed });
	});

	it("is not asked by a line that names another change alone", () => {
		expect(
			actAskedFor(["get shop/world#32 into shape"], "edit", CHANGE),
		).toBeUndefined();
	});
});
