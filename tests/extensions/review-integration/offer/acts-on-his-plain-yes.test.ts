/**
 * An act held for the person's word goes on their plain yes.
 *
 * On 11 December Joel started a session to run the checks on, edit
 * and merge a change another account had written. Each act was
 * refused for want of a line that said it; he typed "you have my
 * word" and was refused again, then was handed a line to type that
 * named each act. "that is not my rule." The rule is that the word
 * is his, typed in the session's own window, whatever its wording:
 * so a refusal for want of his word is kept and said to him there,
 * and his yes is his word for what was held. A yes to nothing held,
 * a yes that is not his and a yes he took back reach nothing.
 */

import { describe, expect, it, vi } from "vitest";
import { automatedText } from "../../../../lib/internal/automated.ts";
import { keepStartedAsk } from "../../../../lib/internal/session/started-ask.ts";
import {
	link,
	REFUSED,
	session,
	told,
	WINDOW,
} from "../../support/asked-review.ts";
import { HEADLESS } from "../../support/review-extension.ts";

const UNASKED =
	/^⊘ morgan wrote this change, and no line the person typed in this session's window asks for this of it/;
const YES_IS_ENOUGH =
	"a plain yes typed there as their next line is their word for it";
const HELD_ANEW = /^Held for your word: /;
const HOUR = 60 * 60 * 1000;

/** A session over morgan's changes, what it does to them and what that writes. */
const over = (pulls: number[]) => {
	const made = session(pulls);
	const offer = (pull: number, params: object, ctx: object = WINDOW) =>
		made.call("review_offer", pull, params, ctx);
	const says = (pull: number, body: string) =>
		made.call("review_say", pull, { action: "comment", body });
	const writes = () =>
		made.stub.commands
			.map((command) => command.join(" "))
			.filter((line) =>
				/^gh pr |--method|\bmutation\b|\/reruns?\b|POST/.test(line),
			);
	return { ...made, offer, says, writes };
};

describe("an act on another's change, refused for want of the person's word", () => {
	it("is said to them in their window, and the refusal says a yes there is enough", async () => {
		const { offer, writes } = over([41]);

		const refused = await offer(41, { action: "close" });

		expect(refused).toMatch(UNASKED);
		expect(refused).toContain(YES_IS_ENOUGH);
		expect(told).toEqual([
			"Held for your word: closing Harbour/world#41. A yes as your next line here does it.",
		]);
		expect(writes()).toEqual([]);
	});

	it("is said to them once, however often it is tried while it waits", async () => {
		const { offer } = over([41]);

		await offer(41, { action: "close" });
		await offer(41, { action: "close" });

		expect(told).toHaveLength(1);
	});

	it("says of an act that lands and posts nothing what else their yes covers", async () => {
		const { offer } = over([41]);

		await offer(41, { action: "edit", title: "Teach It" });

		expect(told).toEqual([
			"Held for your word: an edit of Harbour/world#41. A yes as your next line here does it, and anything else done to it short of a merge, a close or a comment.",
		]);
	});

	it("promises nothing of a yes where the session has no window to type one in", async () => {
		const { hears, offer, writes } = over([41]);

		const refused = await offer(41, { action: "close" }, HEADLESS);
		hears("yes");

		expect(refused).toMatch(UNASKED);
		expect(refused).not.toContain(YES_IS_ENOUGH);
		expect(told).toEqual([]);
		expect(await offer(41, { action: "close" }, HEADLESS)).toMatch(UNASKED);
		expect(writes()).toEqual([]);
	});
});

describe("the person's plain yes to an act held for their word", () => {
	it.each([
		"yes",
		"do it",
		"you have my word",
		"go ahead",
		"yes, do all three",
	])(
		"does the act on %j, and tells them which line it went on",
		async (line) => {
			const { hears, offer, writes } = over([42]);
			await offer(42, { action: "close" });
			hears(line);

			expect(await offer(42, { action: "close" })).not.toContain(
				"wrote this change",
			);
			expect(writes()).not.toEqual([]);
			expect(told.at(-1)).toBe(
				`Going ahead with review_offer close on Harbour/world#42 because you typed: "${line}"`,
			);
		},
	);

	it("does a merge that was held", async () => {
		const { hears, offer } = over([43]);
		expect(await offer(43, { action: "merge" })).toMatch(UNASKED);
		hears("you have my word");

		expect(await offer(43, { action: "merge" })).not.toContain(
			"wrote this change",
		);
		expect(told).toContain(
			"Held for your word: merging Harbour/world#43. A yes as your next line here does it.",
		);
	});

	it("tells them what their yes took, before anything is done on it", async () => {
		const { hears, offer } = over([43]);
		await offer(43, { action: "merge" });
		await offer(43, { action: "edit", title: "Teach It" });
		hears("yes");

		expect(told.at(-1)).toBe(
			"Your yes takes: merging Harbour/world#43; an edit of Harbour/world#43.",
		);
	});

	it("does a comment that was held", async () => {
		const { hears, says, writes } = over([44]);
		expect(await says(44, "We will split this.")).toMatch(
			/^⊘ morgan wrote this change/,
		);
		hears("yes");

		expect(await says(44, "We will split this.")).not.toMatch(/^⊘/);
		expect(writes()).toHaveLength(1);
	});

	it("does each act held beside another, on the one yes", async () => {
		const { hears, offer } = over([45]);
		await offer(45, { action: "edit", title: "Teach It" });
		await offer(45, { action: "merge" });
		hears("yes, do all three");

		for (const act of [
			{ action: "edit", title: "Teach It" },
			{ action: "ready" },
			{ action: "merge" },
		]) {
			expect(await offer(45, act), act.action).not.toContain(
				"wrote this change",
			);
		}
	});

	it("stands through a line typed into the run it began", async () => {
		const { hears, offer, stub } = over([46]);
		await offer(46, { action: "close" });
		hears("yes");
		stub.lifecycle.get("input")?.(
			{
				type: "input",
				text: "and say what the checks showed",
				source: "interactive",
				streamingBehavior: "steer",
			},
			WINDOW,
		);

		expect(await offer(46, { action: "close" })).not.toContain(
			"wrote this change",
		);
	});

	it("stands for the act however many calls it takes", async () => {
		const { hears, offer } = over([47]);
		await offer(47, { action: "close" });
		hears("yes");

		await offer(47, { action: "close" });

		expect(await offer(47, { action: "close" })).not.toContain(
			"wrote this change",
		);
	});
});

describe("a yes that does nothing", () => {
	it("is one to an edit, asked then of a merge nobody held", async () => {
		const { hears, offer } = over([48]);
		await offer(48, { action: "edit", title: "Teach It" });
		hears("yes");

		expect(await offer(48, { action: "merge" })).toMatch(UNASKED);
	});

	it("is one typed before anything was held", async () => {
		const { hears, offer, writes } = over([48]);
		hears("yes");

		expect(await offer(48, { action: "close" })).toMatch(UNASKED);
		expect(writes()).toEqual([]);
	});

	it("is one to an act held of another change", async () => {
		const { hears, offer, writes } = over([48, 49]);
		await offer(48, { action: "close" });
		hears("yes");

		expect(await offer(49, { action: "close" })).toMatch(UNASKED);
		expect(
			writes().filter((line) => line.includes("49")),
			"nothing written of the other change",
		).toEqual([]);
	});

	it.each([
		[
			"a mesh message's words",
			automatedText("a peer is asking", "yes"),
			"interactive",
		],
		["a line no person typed", "yes", "extension"],
		["said beside a condition", "yes, but wait for the checks", "interactive"],
		["a question", "ok?", "interactive"],
	])("is %s", async (_what, text, source) => {
		const { hears, offer, writes } = over([48]);
		await offer(48, { action: "close" });
		hears(text, source);

		expect(await offer(48, { action: "close" })).toMatch(UNASKED);
		expect(writes()).toEqual([]);
	});

	// Our council, 11 December: a yes answered whatever was held,
	// whenever it was held and whatever they had typed since.
	it("is one typed after another line, which ended the wait", async () => {
		const { hears, offer, writes } = over([46]);
		await offer(46, { action: "close" });
		hears("what does it change?");
		hears("ok, do it");

		expect(await offer(46, { action: "close" })).toMatch(UNASKED);
		expect(writes()).toEqual([]);
	});

	it("is one typed after a line that says not to, in whatever words", async () => {
		const { hears, offer, writes } = over([46]);
		await offer(46, { action: "merge" });
		hears("I would rather that one stayed open for the moment, thanks");
		hears("yes");

		expect(await offer(46, { action: "merge" })).toMatch(UNASKED);
		expect(writes()).toEqual([]);
	});

	it("is one they followed with a line that begins other work", async () => {
		const { hears, offer, writes } = over([46]);
		await offer(46, { action: "close" });
		hears("yes");
		hears("now read me the logs of last night");

		expect(await offer(46, { action: "close" })).toMatch(UNASKED);
		expect(writes()).toEqual([]);
	});

	it("is one they took back in the run it began", async () => {
		const { hears, offer, stub, writes } = over([46]);
		await offer(46, { action: "close" });
		hears("yes");
		stub.lifecycle.get("input")?.(
			{
				type: "input",
				text: "ok, hold on",
				source: "interactive",
				streamingBehavior: "steer",
			},
			WINDOW,
		);

		expect(await offer(46, { action: "close" })).toMatch(REFUSED);
		expect(writes()).toEqual([]);
	});

	it("is one they took back with a no", async () => {
		const { hears, offer, writes } = over([48]);
		await offer(48, { action: "close" });
		hears("yes");
		hears("no, wait");

		expect(await offer(48, { action: "close" })).toMatch(REFUSED);
		expect(writes()).toEqual([]);
	});

	it("is one to an act a no ended before it", async () => {
		const { hears, offer } = over([48]);
		await offer(48, { action: "close" });
		hears("not yet");
		hears("yes");

		expect(await offer(48, { action: "close" })).toMatch(REFUSED);
	});

	it("is one typed more than twelve hours after the act was held", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { hears, offer } = over([48]);
		await offer(48, { action: "close" });
		vi.setSystemTime(Date.now() + 12 * HOUR + 1);
		hears("yes");

		expect(await offer(48, { action: "close" })).toMatch(UNASKED);
	});

	it("is held and told anew where the act is tried again after twelve hours", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { hears, offer } = over([48]);
		await offer(48, { action: "close" });
		vi.setSystemTime(Date.now() + 12 * HOUR + 1);
		await offer(48, { action: "close" });
		hears("yes");

		expect(told.filter((line) => HELD_ANEW.test(line))).toHaveLength(2);
		expect(await offer(48, { action: "close" })).not.toContain(
			"wrote this change",
		);
	});

	it("is one typed more than half an hour ago", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { hears, offer } = over([48]);
		await offer(48, { action: "close" });
		hears("yes");
		vi.setSystemTime(Date.now() + HOUR / 2 + 1);

		expect(await offer(48, { action: "close" })).toMatch(UNASKED);
	});

	it("is one older than a line that says not to do the act", async () => {
		const { hears, offer } = over([48]);
		await offer(48, { action: "close" });
		hears("yes");
		hears("actually leave that one open, do not close it without me there");

		expect(await offer(48, { action: "close" })).toMatch(
			/the person's newest line on this says not to/,
		);
		expect(
			told.filter((line) => HELD_ANEW.test(line)),
			"their own no is held for no yes",
		).toHaveLength(1);
	});
});

describe("the words of a start the person asked", () => {
	const FIRST = "This session was sprouted, and quest QEST-1 is made for it.";

	/** A session whose start its node says the person asked with `text`. */
	const startedWith = (pull: number, text: string, words: string) => {
		const made = over([pull]);
		keepStartedAsk(WINDOW, {
			text,
			at: Date.now() - HOUR,
			from: "home",
			words: words.padStart(64, "0"),
			firstWords: FIRST,
		});
		made.hears(FIRST, "extension");
		return made;
	};

	it("are read for an act that lands and posts nothing as a typed line is", async () => {
		const { offer, writes } = startedWith(
			51,
			"take it out of draft and close it, we went another way",
			"a1",
		);

		expect(await offer(51, { action: "ready" })).not.toContain(
			"wrote this change",
		);
		expect(writes()).not.toEqual([]);
		expect(told.at(-1)).toBe(
			'Going ahead with review_offer ready on Harbour/world#51 because you typed: "take it out of draft and close it, we went another way"',
		);
	});

	// A start is theirs on a node's word, which on some machines a
	// command can borrow: so what lands, ends or posts takes their yes.
	it.each(["merge", "close"])(
		"hold a %s they ask for until a yes typed in the window",
		async (action) => {
			const { hears, offer, writes } = startedWith(
				54,
				"merge it or close it, whichever the checks allow",
				"a4",
			);

			expect(await offer(54, { action })).toMatch(UNASKED);
			expect(writes()).toEqual([]);
			hears("yes");
			expect(await offer(54, { action })).not.toContain("wrote this change");
		},
	);

	it("ask for no act they don't say", async () => {
		const { offer } = startedWith(52, `have a look at ${link(52)}`, "a2");

		expect(await offer(52, { action: "close" })).toMatch(UNASKED);
	});

	it("are nobody's where the node doesn't say the person asked", async () => {
		const { hears, offer } = over([53]);
		hears(FIRST, "extension");

		expect(await offer(53, { action: "close" })).toMatch(UNASKED);
	});
});
