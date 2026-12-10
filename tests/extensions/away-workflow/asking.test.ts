/**
 * Whether a reply asks its person for something, and the line that
 * says what.
 */

import { describe, expect, it } from "vitest";
import {
	askIn,
	needsNothing,
	needsYouLine,
} from "../../../extensions/away-workflow/asking.ts";

describe("a reply whose last line says nothing is needed", () => {
	for (const last of [
		"Needs you: nothing",
		"Needs you: nothing.",
		"**Needs you:** nothing",
		"- Needs you: none",
		"needs you: nothing at all",
		"Needs you: nothing right now.",
		"Needs you: nothing needed from you",
		"Needs you: nothing, a peer answered it.",
		"Needs you: nothing. The other seat merged it.",
		"Needs you: nothing - answered through a peer",
		"Needs you: nothing \u2014 answered through a peer",
		"Needs you: nothing (a peer answered it)",
		"Needs you: none; it was overtaken",
	]) {
		it(`reads "${last}" as its word that nothing waits on them`, () => {
			const reply = `It was answered elsewhere.\n\n${last}`;

			expect(needsNothing(reply), "said nothing is needed").toBe(true);
		});
	}

	// Each says this reply adds no ask, or holds one back: an ask an
	// earlier reply made still stands under it.
	for (const last of [
		"Needs you: nothing else",
		"Needs you: nothing more",
		"Needs you: nothing further.",
		"Needs you: nothing yet",
		"Needs you: none for now",
		"Needs you: no",
		"Needs you: n/a",
		"Needs you: nothing, but say if the first is wrong",
		"Needs you: nothing, unless you want the second",
		"Needs you: nothing. Or shall I take the first?",
		"Needs you: nothing-like",
	]) {
		it(`reads "${last}" as no word that an earlier ask is over`, () => {
			const reply = `Read the peer's line.\n\n${last}`;

			expect(needsNothing(reply), "said nothing is needed").toBe(false);
		});
	}

	// A peer's reply, quoted as a run's last line, is the peer's word.
	it("reads none where its last line quotes the mark", () => {
		const reply = "The peer wrote:\n\n> Needs you: nothing";

		expect(needsNothing(reply), "said nothing is needed").toBe(false);
	});

	// A closing remark under an asking mark hides nothing; one under
	// this mark leaves what stands as it is.
	it("reads none where a closing remark stands under the mark", () => {
		const reply = "Needs you: nothing\nI'll keep watching the build.";

		expect(needsNothing(reply), "said nothing is needed").toBe(false);
	});

	it("reads none where the mark asks for something", () => {
		const reply = "Read it.\n\nNeeds you: your yes to merge";

		expect(needsNothing(reply), "said nothing is needed").toBe(false);
	});

	it("reads none where the reply bears no mark", () => {
		const reply = "Nothing is needed of you.";

		expect(needsNothing(reply), "said nothing is needed").toBe(false);
	});

	// A mark said higher up is no ending.
	it("reads none where the mark is not its last line", () => {
		const reply = "Needs you: nothing\n\nA peer's line was read.";

		expect(needsNothing(reply), "said nothing is needed").toBe(false);
	});

	it("reads none of a reply with no words", () => {
		expect(needsNothing(""), "said nothing is needed").toBe(false);
	});
});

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
		expect(needsYouLine("### Needs you: say go"), "a heading").toBe("say go");
		expect(needsYouLine("*Needs you:* say go"), "italics").toBe("say go");
		expect(needsYouLine("1. **Needs you: say go**"), "a numbered item").toBe(
			"say go",
		);
	});

	it("is read under a closing remark, and from the lines under a mark that stands alone", () => {
		expect(
			needsYouLine(
				"Needs you: say go to deploy.\n\nI'll keep watching the build meanwhile.",
			),
			"the paragraph before the last",
		).toBe("say go to deploy.");
		expect(
			needsYouLine("Needs you:\n- pick A or B\n- say when the window opens"),
			"two asks under one mark",
		).toBe("pick A or B; say when the window opens");
		expect(
			needsYouLine("Looked.\n\nNeeds you:\n\n- pick the window\n- say go"),
			"its list a blank line under it",
		).toBe("pick the window; say go");
		expect(
			needsYouLine("Needs you: no rush, but pick A or B"),
			"a line that only opens like nothing",
		).toBe("no rush, but pick A or B");
		expect(
			needsYouLine("Needs you: the first.\n\nNeeds you: the second."),
			"the last of two",
		).toBe("the second.");
		expect(
			needsYouLine("Needs you: the first.\nNeeds you: the second."),
			"and of two in one paragraph",
		).toBe("the second.");
	});

	// The reason a seat gives for its ask being over is no new ask.
	it("is none where the mark says nothing and then why", () => {
		for (const nothing of [
			"nothing, a peer answered it.",
			"nothing - answered through a peer",
			"nothing (a peer answered it)",
			"none needed. The other seat merged it.",
		]) {
			expect(
				needsYouLine(`All green.\n\nNeeds you: ${nothing}`),
				`a mark that says ${nothing}`,
			).toBeUndefined();
		}
	});

	// 10 December: a reply ending "Needs you: nothing yet. Your go
	// comes once the gate ends." rang for its person as a question.
	for (const nothing of [
		"nothing yet. Your go comes once the gate ends.",
		"nothing for now, the gate is still running",
		"none yet (the council is out)",
		"Nothing more; it merged.",
		"nothing else - the rest is mine",
	]) {
		it(`is none where its mark says "${nothing}"`, () => {
			const reply = `The gate runs.\n\nNeeds you: ${nothing}`;

			expect(needsYouLine(reply), "what it needs").toBeUndefined();
			expect(askIn(reply), "what it asks").toBeUndefined();
		});
	}

	it("still takes no earlier ask back where its nothing is only for now", () => {
		const reply = "Needs you: nothing yet. Your go comes once the gate ends.";

		expect(needsNothing(reply), "said nothing is needed").toBe(false);
	});

	for (const asks of [
		"nothing yet, but say go when you want it started",
		"nothing yet unless the gate fails",
		"nothing more. Or shall I take the first?",
		"no decision can be made until you log in",
	]) {
		it(`is the line where its mark says "${asks}"`, () => {
			expect(needsYouLine(`Needs you: ${asks}`)).toBe(asks);
		});
	}

	it("is the line where its nothing holds an ask back", () => {
		expect(
			needsYouLine("Needs you: nothing, but say if the first is wrong"),
		).toBe("nothing, but say if the first is wrong");
		expect(needsYouLine("Needs you: nothing. Or shall I take the first?")).toBe(
			"nothing. Or shall I take the first?",
		);
	});

	it("is none where the mark is further up, mid-line, or says nothing", () => {
		expect(
			needsYouLine(
				"Needs you: a yes.\n\nI asked.\n\nYou said yes, so I went on.",
			),
			"three paragraphs up",
		).toBeUndefined();
		expect(needsYouLine("Needs you:"), "nothing after it").toBeUndefined();
		expect(needsYouLine("This needs you: a yes."), "mid-line").toBeUndefined();
		for (const nothing of ["nothing.", "None", "nothing yet", "n/a", "No."]) {
			expect(
				needsYouLine(`All green.\n\nNeeds you: ${nothing}`),
				`a mark that says ${nothing}`,
			).toBeUndefined();
		}
		expect(
			needsYouLine("You wrote:\n\n> Needs you: say go"),
			"a mark quoted from elsewhere",
		).toBeUndefined();
		expect(
			needsYouLine("It reads:\n\n```\nNeeds you: a yes\n```"),
			"in a fenced block",
		).toBeUndefined();
		expect(needsYouLine(""), "an empty reply").toBeUndefined();
	});
});

describe("the line of a reply that asks", () => {
	it("is what its mark says, though no question mark is in it", () => {
		const reply =
			"**My recommendation:** don't deploy tonight.\n\nNeeds you: say go, and I'll start it through Infra Central and watch it.";

		expect(askIn(reply)).toBe(
			"say go, and I'll start it through Infra Central and watch it.",
		);
		expect(
			askIn("Shall I?\n\nNeeds you: a yes on the merge."),
			"over a question beside it",
		).toBe("a yes on the merge.");
	});

	it("is the question it ends on", () => {
		expect(askIn("Built it.\n\nShall I merge it?\n")).toBe("Shall I merge it?");
		expect(
			askIn("Ready.\n\nOr should I save each as a draft (for you to send)?"),
			"a bracket inside it",
		).toBe("Or should I save each as a draft (for you to send)?");
		expect(askIn("Built it.\n\n**Deploy tonight?**"), "in bold").toBe(
			"**Deploy tonight?**",
		);
	});

	it("is the question its closing list of choices stands under", () => {
		expect(
			askIn("Which do you want?\n\n1. Deploy tonight\n2. Wait for the window"),
			"a blank line between",
		).toBe("Which do you want?");
		expect(
			askIn("Two ways on:\n1. Deploy tonight?\n2. Or wait for the window."),
			"an item that asks, over one that doesn't",
		).toBe("1. Deploy tonight?");
		expect(
			askIn("1. Deploy tonight?\n\n2. Or wait for the window."),
			"a loose list",
		).toBe("1. Deploy tonight?");
	});

	// 4 December, as they were sent: what a deploy's go was put to Joel in.
	// None is marked and none ends on a question, so none is read as asking
	// here; what lists them is that they answered his line (answered.ts).
	it("is none for an ask made in plain statements", () => {
		for (const reply of [
			"Everything is staged.\n\nIf you'd rather go now anyway, say so, and I'll start it through Infra Central and watch it.",
			"Ready when you are.\n\nSay go and I'll start.",
			"Both build.\n\nDo you want A or B? I'd pick A.",
		]) {
			expect(askIn(reply), reply).toBeUndefined();
		}
	});

	it("is none for a question with its answer after it, a quoted one, or a heading over a list", () => {
		for (const [reply, why] of [
			["Is it? Yes.\nMerged.", "answered on its own line"],
			["Is it?\nYes.\nMerged.", "answered on the next"],
			[
				"Merged.\nIs it live? Yes, I checked the health page.",
				"and on the last",
			],
			[
				"Fixed.\n\n**Why did it fail?**\nThe token had expired, so I renewed it.",
				"a bold lead-in",
			],
			["Fixed.\n\n**What changed?**\n- the token\n- the guard", "a heading"],
			["Fixed.\n\n## What changed?\n\n- the token\n- the guard", "a heading"],
			[
				"> where are we at?\nStep 3 of 5, tests green.",
				"quoted, then answered",
			],
			["Step 3 of 5.\n\n> where are we at?", "a quote it ends on"],
			["It returns a ? b : c when unset.", "a ternary in prose"],
			['Renamed the entry to "How do I reset it?"', "a question it quotes"],
			["It passes now (was it ever green?)", "a question in brackets"],
			[
				"1. **Why did it fail?**\n   - the token expired",
				"a numbered heading over its answer",
			],
			[
				"Which do you want?\n\n1. **Deploy tonight**\n   Risk: the window is short.\n2. **Wait**\n   Safer.",
				"choices that each run past a line, which the mark is for",
			],
			[
				"Shall I merge it?\n\nI merged it, since you said so earlier.",
				"an earlier paragraph",
			],
		]) {
			expect(askIn(reply ?? ""), why).toBeUndefined();
		}
	});

	it("is none for a question mark that asks nothing", () => {
		expect(
			askIn("See https://example.test/find?q=1 for the run."),
			"in a URL",
		).toBeUndefined();
		expect(
			askIn("The guard reads `a ? b : c` and `ok?`"),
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
			expect(
				askIn(`Needs you: a yes.\n\nWhich one?\n${ending}: is that right?`),
				ending,
			).toBe(undefined);
		}
	});
});
