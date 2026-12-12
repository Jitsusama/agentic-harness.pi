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
	label: "quay/world#31",
	url: "https://github.com/quay/world/pull/31",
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
		const line = "merge quay/world#31 when the queue is quiet";

		expect(actAskedFor([line], "merge", CHANGE)).toEqual({ line });
		expect(
			actAskedFor([line], "merge", { label: "quay/world#32" }),
			"another change",
		).toBeUndefined();
	});

	it("asks for it of a change named by its repository and number, with no owner", () => {
		// The line the person was handed on 11 December, which asked
		// for no merge.
		const line = "run CI on, edit the description of, and merge World#31";

		for (const act of ["rerun", "edit", "merge"] as const) {
			expect(actAskedFor([line], act, CHANGE), act).toEqual({ line });
		}
		expect(
			actAskedFor([line], "merge", { label: "quay/world#32" }),
			"another number",
		).toBeUndefined();
		expect(
			actAskedFor([line], "merge", { label: "shop/whirl#31" }),
			"another repository",
		).toBeUndefined();
	});

	it("reads a word before a number that is no repository as it did", () => {
		// Our security desk, 11 December: "merge PR#31" asked the merge
		// until a bare name was read, and then asked nothing.
		for (const line of [
			"merge PR#31",
			"merge it, as issue#40 says",
			"merge it once step#2 is done",
		]) {
			expect(actAskedFor([line], "merge", CHANGE), line).toEqual({ line });
		}
		expect(
			actAskedFor(["merge pr#12"], "merge", CHANGE),
			"another change's number",
		).toBeUndefined();
	});

	it("is said back whole, less the space around it, however many lines it has", () => {
		const typed = "  For the widget change:\nmerge it once it is green.\n";

		expect(actAskedFor([typed], "merge", CHANGE)).toEqual({
			line: "For the widget change:\nmerge it once it is green.",
		});
	});
});

// Our own council's read of 8 December: the act's word anywhere in a
// line was the ask, so a working line about something else stood as a
// go to land, end or speak on a colleague's change for twelve hours.
describe("a line that says a merge, a close or a comment's word of something else", () => {
	it.each([
		["merge", "I merged main into the branch, rebase on it"],
		["merge", "fix the merge conflicts first"],
		["merge", "the queue is slow today"],
		["merge", "submit the form in the test"],
		["merge", "it is ready to merge"],
		["merge", "can it be merged yet?"],
		["merge", "I merged it an hour ago"],
		["close", "kill the dev server"],
		["close", "close the file when you are done"],
		["close", "drop that table from the fixture"],
		["close", "we closed it yesterday"],
		["say", "tell me what you find"],
		["say", "write the tests for the change"],
		["say", "ask me first"],
		["say", "answer my question"],
		["say", "the thread pool is slow"],
		["say", "say when you are done"],
		["say", "ask the seat to run it again"],
	] as const)("asks for no %s: %s", (act, line) => {
		expect(actAskedFor([line], act, CHANGE)).toBeUndefined();
	});

	it.each([
		["merge", "merge"],
		["merge", "ok, ship"],
		["merge", "looks good, go ahead and merge"],
		["merge", "you can merge now"],
		["merge", "merge when CI is green"],
		["merge", "when CI is green, can you merge it?"],
		["merge", "merge the posting guard change"],
		["merge", "land Sam's two"],
		["merge", "merge all of them"],
		["merge", "I want it merged tonight"],
		["merge", "ok to merge"],
		["close", "close that"],
		["close", "drop the PR, it went another way"],
		["close", "scrap this one"],
		["say", "post them"],
		["say", "comment on it that the lock is not needed"],
		["say", "reply to Sam"],
		["say", "ask Christian whether the lock is needed"],
		["say", "tell him it reads well"],
		["say", "thank them"],
		["say", "resolve the thread"],
		["say", "post a comment saying we will split it"],
	] as const)(
		"asks for the %s where the word is said of a change or is the command: %s",
		(act, line) => {
			expect(actAskedFor([line], act, CHANGE)).toEqual({ line });
		},
	);
});

describe("a line that names the change and says no act", () => {
	const line = "get https://github.com/quay/world/pull/31 into shape";

	it.each([
		"is quay/world#31 ready?",
		"don't forget quay/world#31",
		"see quay/world#31",
	])(
		"asks for nothing where it asks nothing done or holds a no: %s",
		(other) => {
			expect(actAskedFor([other], "edit", CHANGE)).toBeUndefined();
		},
	);

	it.each(["leave quay/world#31 alone", "hands off quay/world#31"])(
		"turns every act down where it says to leave it: %s",
		(other) => {
			expect(actAskedFor(["fix the title", other], "edit", CHANGE)).toEqual({
				not: other,
			});
		},
	);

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

	it.each([
		"this must not be merged",
		"it shouldn't be merged yet",
		"never, ever merge it",
	])("is heard said of what is done to it, or past a comma: %s", (line) => {
		expect(actAskedFor(["merge it", line], "merge", CHANGE)).toEqual({
			not: line,
		});
	});

	it.each([
		"stop",
		"wait",
		"not yet",
		"hold on",
		"cancel that",
		"never mind",
		"no",
		"Stop!",
		"leave it alone",
	])("is heard with no act said, of every act: %s", (line) => {
		expect(actAskedFor(["merge it", line], "merge", CHANGE)).toEqual({
			not: line,
		});
		expect(actAskedFor(["fix the title", line], "edit", CHANGE)).toEqual({
			not: line,
		});
	});

	it.each([
		"wait, merge it now",
		"no, merge it instead",
		"stop asking, merge it",
	])("is not heard where the line goes on to ask: %s", (line) => {
		expect(actAskedFor([line], "merge", CHANGE)).toEqual({ line });
	});

	it("is heard of this change where the change it names is what it waits on", () => {
		const line = "don't merge it until quay/world#32 lands";

		expect(actAskedFor(["merge it", line], "merge", CHANGE)).toEqual({
			not: line,
		});
	});

	it("is not passed by a newer line that says the act's word of something else", () => {
		expect(
			actAskedFor(
				["don't merge it yet", "I merged main into my branch, rebase on it"],
				"merge",
				CHANGE,
			),
		).toEqual({ not: "don't merge it yet" });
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
			actAskedFor(["merge it", "don't merge quay/world#32"], "merge", CHANGE),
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

	it.each([
		["merge", "merge it once all the checks pass"],
		["merge", "merge it, that's all for today"],
		["merge", "merge"],
		["close", "close it, superseded by quay/world#40"],
	] as const)(
		"speaks of one change whatever else the line says, as a %s: %s",
		(act, line) => {
			expect(speaksOfOne(line, act), "held to the first it goes on").toBe(true);
		},
	);

	it.each([
		["merge", "merge every change in it"],
		["merge", "get them in"],
		["close", "close Sam's two"],
	] as const)(
		"speaks of several by what the act is said of, as a %s: %s",
		(act, line) => {
			expect(speaksOfOne(line, act), "held to no one change").toBe(false);
		},
	);

	it("is held to nothing where it names its change, or the act is another", () => {
		expect(speaksOfOne("merge quay/world#31", "merge"), "named").toBe(false);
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

	it("is not asked by a fence pasted inside a longer fence", () => {
		const typed =
			"from the thread:\n````\n```\nplease merge this\n```\nmerge it\n````";

		expect(actAskedFor([typed], "merge", CHANGE)).toBeUndefined();
	});

	it("is asked of the change a bare number names, and of no other", () => {
		expect(actAskedFor(["close #31"], "close", CHANGE)).toEqual({
			line: "close #31",
		});
		expect(
			actAskedFor(["close #32"], "close", CHANGE),
			"another's number",
		).toBeUndefined();
	});

	it("is asked of this change by a line that names another only as what replaced it", () => {
		const line = "close it, superseded by quay/world#40";

		expect(actAskedFor([line], "close", CHANGE)).toEqual({ line });
	});

	it("is not asked by what they pasted in a fenced block", () => {
		const typed = "from the thread:\n```\nplease merge this\n```";

		expect(actAskedFor([typed], "merge", CHANGE)).toBeUndefined();
	});

	it("is asked by a line under a fenced block that closed", () => {
		const typed = "the log:\n```\nall green\n```\nmerge it";

		expect(actAskedFor([typed], "merge", CHANGE)).toEqual({ line: typed });
	});

	it("is asked by a line that names it, whatever a line beside it says of another", () => {
		const typed = "merge quay/world#31\ndon't merge quay/world#32";

		expect(actAskedFor([typed], "merge", CHANGE)).toEqual({ line: typed });
	});

	it("is not asked by a line beside one that names another change", () => {
		const typed = "For quay/world#32:\nmerge it";

		expect(actAskedFor([typed], "merge", CHANGE)).toBeUndefined();
		expect(
			actAskedFor([typed], "merge", { label: "quay/world#32" }),
			"the change it names",
		).toEqual({ line: typed });
	});

	it("is not asked by a line that names another change alone", () => {
		expect(
			actAskedFor(["get quay/world#32 into shape"], "edit", CHANGE),
		).toBeUndefined();
	});
});

// What we read of the mended reading on 8 December, a line at a time:
// words he would type for the act that it did not yet hear, and a
// taking back it heard only where the line was the bare word.
describe("a line that says the act in the words he would type", () => {
	it.each([
		["merge", "merge the follow-up"],
		["merge", "the fix landed, merge the hotfix"],
		["merge", "it's my #1 priority, merge it"],
		["close", "it's my #1 priority, close it"],
		["say", "leave a comment"],
		["say", "add a comment that we split it"],
		["say", "write back to Sam"],
		["say", "say thanks"],
		["say", "react with a thumbs up"],
		["say", "let him know it's fine"],
	] as const)("asks for the %s: %s", (act, line) => {
		expect(actAskedFor([line], act, CHANGE)).toEqual({ line });
	});

	it.each([
		["close", "close the thread"],
		["close", "drop the comment about the lock"],
		["merge", "merge the two comments into one"],
		["say", "say when you are done"],
		["say", "let me know when it lands"],
	] as const)("asks for no %s: %s", (act, line) => {
		expect(actAskedFor([line], act, CHANGE)).toBeUndefined();
	});

	it.each([
		"wait for CI",
		"no, wait for the gate",
		"not yet, the gate is still running",
		"hold on, I want to read it first",
		"don't",
	])("takes back what an older line asked: %s", (line) => {
		expect(actAskedFor(["merge it", line], "merge", CHANGE)).toEqual({
			not: line,
		});
	});

	it.each([
		"no problem, thanks",
		"don't worry about the flaky test",
		"now run the tests",
	])("takes nothing back in words that turn nothing down: %s", (line) => {
		expect(actAskedFor(["merge it", line], "merge", CHANGE)).toEqual({
			line: "merge it",
		});
	});
});

// Each of these was a change to the reading that no case caught, found
// by making the change and running the cases on 8 December.
describe("a line whose reading no other case holds in place", () => {
	it.each([
		["merge", "I already merged it"],
		["close", "we closed it."],
		["say", "I replied to the thread"],
		["merge", "merged"],
		["merge", "ok, merged"],
		["close", "closed, thanks"],
		["say", "posted"],
	] as const)("asks for no %s by what is done: %s", (act, line) => {
		expect(actAskedFor([line], act, CHANGE)).toBeUndefined();
	});

	it("takes back what a line above it in the same words asked", () => {
		const typed = "merge it\nno, wait";

		expect(actAskedFor([typed], "merge", CHANGE)).toEqual({ not: typed });
	});

	it.each([
		["a run of another mark", "```\nthe log\n~~~\nmerge it\n```"],
		["a run with words beside it", "```\n```js\nmerge it\n```"],
	])("is not asked inside a fence that %s does not close", (_what, typed) => {
		expect(actAskedFor([typed], "merge", CHANGE)).toBeUndefined();
	});

	it("is asked under a line whose fence opens and closes on it", () => {
		const typed = "```pnpm check``` passes\nmerge it";

		expect(actAskedFor([typed], "merge", CHANGE)).toEqual({ line: typed });
	});
});

// Our security desk ran these through the reading on 8 December: each
// was heard as a go to comment on, merge or close any author's change.
describe("a line our security desk found heard where nothing was asked", () => {
	it.each([
		["say", "reply briefly"],
		["say", "respond with the sha"],
		["say", "respond in one line"],
		["say", "answer in plain words"],
		["say", "answer honestly: is it ready"],
		["say", "reply here when the build is done"],
		["say", "tell nobody"],
		["say", "mention nothing of this"],
		["say", "thank god"],
		["say", "I'll tell Sam myself"],
		["say", "I will ask Sam tomorrow"],
		["say", "Sam will ping Robin"],
		["say", "no need to tell Sam"],
		["say", "did you ask Sam"],
		["say", "add a note to the README"],
		["say", "leave a comment in the source above that function"],
		["say", "write back to disk"],
		["say", "let it know"],
		["say", "write it up in the journal"],
		["merge", "ask me before you merge it"],
		["merge", "tell me before you merge it"],
		["merge", "I will merge it myself"],
		["merge", "I'll merge it"],
		["merge", "let Sam merge it"],
		["merge", "only Sam may merge it"],
		["merge", "the bot will merge it once green"],
		["merge", "I want it in draft"],
		["merge", "get it in shape"],
		["merge", "get it in the review queue"],
		["merge", "/merge is how it lands there"],
		["merge", "submit the fix for review"],
		["merge", "queue"],
		["merge", "submit"],
		["close", "drop it, I don't care about the lint"],
		["close", "scrap that"],
		["close", "drop that"],
		["close", "kill it with fire, joking"],
		["close", "I want it gone from my screen"],
		["close", "drop"],
		["close", "retire"],
		["close", "I will close it myself"],
		["close", "let the author close it"],
		["close", "ask me before you close it"],
	] as const)("asks for no %s: %s", (act, line) => {
		expect(actAskedFor([line], act, CHANGE)).toBeUndefined();
	});

	it.each([
		["merge", "nobody should merge it"],
		["merge", "no one should merge it"],
		["merge", "refuse to merge it"],
		["merge", "avoid merging it"],
		["merge", "it is too early to merge it"],
		["merge", "merge it? no."],
		// It opens with "wait", which takes back what was asked.
		["merge", "wait for me to merge it"],
		["close", "nobody closes it"],
		["close", "close it? never"],
	] as const)("says not to %s: %s", (act, line) => {
		expect(actAskedFor([line], act, CHANGE)).toEqual({ not: line });
	});

	it.each([
		["say", "please ask Sam about the lock"],
		["say", "can you tell him it's fine"],
		["say", "ok, reply to the author"],
		["say", "I want you to ask Sam whether it holds"],
		["say", "I'd like you to tell Robin it is fine"],
		["say", "run it again, then thank Robin"],
		["say", "answer him"],
		["say", "leave a comment on it"],
		["say", "post it"],
		["say", "resolve it"],
		["merge", "you can merge it"],
		["merge", "we can merge it"],
		["merge", "run the tests, then merge it"],
		["merge", "get it in"],
		["merge", "get it in today"],
		["merge", "/merge"],
		["merge", "ok, land"],
		["close", "drop the PR"],
		["close", "kill that change"],
		["close", "I want it gone"],
		["close", "abandon it"],
	] as const)("still asks for the %s: %s", (act, line) => {
		expect(actAskedFor([line], act, CHANGE)).toEqual({ line });
	});

	it.each([
		"reply to Sam",
		"ask Robin whether the lock is needed",
		"reply to all the threads",
		"apply the changes he asked for and reply to Sam",
		"reply to Sam about his changes",
	])("holds a comment's line that names no change to one: %s", (line) => {
		expect(speaksOfOne(line, "say"), "held to the first it goes on").toBe(true);
	});

	it.each([
		"reply on both PRs",
		"thank the author on each change",
		"comment on quay/world#31",
		"reply on all his changes",
		"comment on the PRs",
	])("holds a comment's line to no one change: %s", (line) => {
		expect(speaksOfOne(line, "say"), "held to no one change").toBe(false);
	});
});

// Our own council read the desk's mend on 8 December and found these:
// an act another does said without a modal, a no the reading missed,
// and plain asks the mend itself had begun to turn down.
describe("a line our council found the second reading still got wrong", () => {
	it.each([
		["merge", "I'm going to merge it myself"],
		["merge", "I'll just merge it myself"],
		["merge", "Sam is merging it"],
		["merge", "Sam wants to merge it"],
		["merge", "he said he'd merge it"],
		["merge", "Robin has to merge it, not you"],
		["merge", "ask me before merging it"],
		["merge", "ask Sam to merge it"],
		["merge", "I don't want it in"],
		["close", "they're going to close it anyway"],
		["close", "tell the author to close it"],
		["close", "check with me before closing it"],
		["close", "I don't want it gone"],
		["say", "thanks very much"],
		["say", "ask away"],
		["say", "reply when the build is done"],
		["say", "respond"],
		["say", "I'll reply to it myself"],
		["say", "Sam will answer the thread"],
	] as const)("asks for no %s: %s", (act, line) => {
		expect(actAskedFor([line], act, CHANGE)).toBeUndefined();
	});

	it.each([
		["merge", "merge it? absolutely not"],
		["merge", "merge it? nah"],
		["close", "close it? I'd rather not."],
	] as const)("says not to %s: %s", (act, line) => {
		expect(actAskedFor([line], act, CHANGE)).toEqual({ not: line });
	});

	it.each([
		["merge", "can you merge it? no rush"],
		["merge", "land it first to avoid merge conflicts"],
		["merge", "no one objected so merge it"],
		["merge", "get it merged by tonight"],
		["merge", "I want it merged into main"],
		["merge", "I want you to merge it"],
		["close", "nobody is using it, close it"],
		["say", "nobody has replied to Sam yet, reply to him"],
		["say", "first reply to Sam"],
		["say", "you need to reply to Sam"],
		["say", "don't forget to thank Robin"],
		["say", "reply on the thread"],
		["say", "thank Sam for the review"],
	] as const)("asks for the %s: %s", (act, line) => {
		expect(actAskedFor([line], act, CHANGE)).toEqual({ line });
	});
});
