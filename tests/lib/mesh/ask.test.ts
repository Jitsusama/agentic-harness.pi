/**
 * The omni.ask/1 record: what an ask opens as, and what is refused
 * before it is sent.
 */
import { describe, expect, it } from "vitest";
import {
	type AskRecord,
	askOf,
	askOpened,
	askRefusal,
	askSettled,
	askWithdrawn,
	asOmni,
	wordsWithin,
} from "../../../lib/mesh/ask.ts";
import { OMNI_MOST_BYTES } from "../../../lib/mesh/omni.ts";

const OPENED = new Date("2026-11-28T19:59:31.000Z");
const FROM = {
	cell: "IKQ63G",
	name: "Aquifer v2",
	hypha: "QEST-20261119-IKQ63G",
	machine: "optimus",
};

/** A question's record, as a question to the person opens one. */
const question = (over: Partial<AskRecord> = {}): AskRecord => ({
	...askOpened(
		{ kind: "answer", from: FROM, words: "May the floor rise now?" },
		OPENED,
		"3f2a",
	),
	...over,
});

describe("an ask as it opens", () => {
	it("is stamped with its schema, an id from its minute, its state and when it opened", () => {
		expect(question()).toEqual({
			schema: "omni.ask/1",
			id: "ask-20261128T1959-3f2a",
			kind: "answer",
			from: FROM,
			words: "May the floor rise now?",
			thread: "thread-ask-20261128T1959-3f2a",
			state: "open",
			at: { opened: "2026-11-28T19:59:31.000Z" },
		});
	});

	it("names its thread by the asker's own label under its address, where it gives one", () => {
		const record = askOpened(
			{ kind: "look", from: FROM, title: "The TLS Floor", thread: " tls " },
			OPENED,
			"3f2a",
		);

		expect(record.thread).toBe("thread-IKQ63G-tls");
	});

	it("names its thread by its own id where the asker's label says nothing", () => {
		const record = askOpened(
			{ kind: "look", from: FROM, title: "The TLS Floor", thread: " " },
			OPENED,
			"3f2a",
		);

		expect(record.thread).toBe("thread-ask-20261128T1959-3f2a");
	});

	it("gives two asks of one minute ids apart", () => {
		const said = { kind: "answer", from: FROM, words: "May I?" } as const;

		expect(askOpened(said, OPENED).id).toMatch(
			/^ask-20261128T1959-[0-9a-f]{4}$/,
		);
		expect(askOpened(said, OPENED, "0001").id).not.toBe(
			askOpened(said, OPENED, "0002").id,
		);
	});

	it("carries a title and choices as given, and no words where none were", () => {
		const record = askOpened(
			{
				kind: "answer",
				from: FROM,
				title: "Keep the TLS 1.2 Floor",
				act: "Choose When",
				choices: ["Raise It Now", "After the Demo"],
				follows: ["It merges tonight.", "It waits until Wednesday."],
			},
			OPENED,
			"3f2a",
		);

		expect(record).toMatchObject({
			title: "Keep the TLS 1.2 Floor",
			choices: ["Raise It Now", "After the Demo"],
		});
		expect(record).not.toHaveProperty("words");
	});

	it("cuts long words to 4,096 bytes, never inside a character", () => {
		expect(wordsWithin("short")).toBe("short");
		expect(wordsWithin("a".repeat(5000))).toHaveLength(4096);
		// é is two bytes, so an odd bound stops a character short of it.
		expect(wordsWithin("é".repeat(10), 7)).toBe("ééé");
		expect(wordsWithin("a😀", 4)).toBe("a");
		expect(
			askOpened({ kind: "answer", from: FROM, words: "a".repeat(5000) }).words,
		).toHaveLength(4096);
	});

	// #2891's round, F3: a quote is two bytes as written and a control
	// character six, so words cut by their own bytes overflowed the omni.
	it("counts its words as JSON writes them", () => {
		expect(wordsWithin('"'.repeat(10), 7)).toBe('"""');
		expect(wordsWithin("\n".repeat(10), 7)).toBe("\n\n\n");
		expect(wordsWithin("\u001b".repeat(10), 13)).toBe("\u001b\u001b");
	});

	it.each([
		["emoji", "😀"],
		["quotes", '"'],
		["line ends", "a\n"],
		["escapes", "\u001b"],
	])("fits a node's bound whatever its words weigh: %s", (_, one) => {
		const record = askOpened(
			{ kind: "answer", from: FROM, words: one.repeat(9000) },
			OPENED,
		);

		expect(askRefusal(record)).toBeUndefined();
		expect(
			Buffer.byteLength(JSON.stringify(asOmni(record)), "utf8"),
		).toBeLessThanOrEqual(OMNI_MOST_BYTES);
	});

	it("names its asker by at most 256 bytes of its quest's title", () => {
		const record = askOpened(
			{
				kind: "answer",
				from: { ...FROM, name: "n".repeat(5000) },
				words: "w".repeat(5000),
			},
			OPENED,
		);

		expect(record.from.name).toHaveLength(256);
		expect(record.from.cell).toBe("IKQ63G");
		expect(askRefusal(record)).toBeUndefined();
	});
});

describe("an ask that isn't sent", () => {
	it("is one a face couldn't draw: no id, no asker's address, no time, or neither title nor words", () => {
		expect(askRefusal(question())).toBeUndefined();
		expect(askRefusal(question({ id: " " }))).toBe("the ask has no id");
		expect(askRefusal(question({ from: { ...FROM, cell: "a cell" } }))).toBe(
			"the ask doesn't say which cell asks, by its address",
		);
		expect(askRefusal(question({ from: { ...FROM, cell: "person" } }))).toBe(
			"the ask doesn't say which cell asks, by its address",
		);
		expect(askRefusal(question({ at: { opened: "lately" } }))).toBe(
			"the ask doesn't say when it opened",
		);
		expect(askRefusal(question({ words: " " }))).toBe(
			"the ask has neither a title nor the asker's words",
		);
	});

	it("takes a title in place of words", () => {
		const { words: _words, ...titled } = question({ title: "The TLS Floor" });

		expect(askRefusal(titled)).toBeUndefined();
	});

	it("is one offering more than four choices, or a choice that says nothing", () => {
		const four = ["One", "Two", "Three", "Four"];

		expect(askRefusal(question({ choices: four }))).toBeUndefined();
		expect(askRefusal(question({ choices: [...four, "Five"] }))).toBe(
			"the ask offers 5 choices, and a face offers at most 4",
		);
		expect(askRefusal(question({ choices: ["One", " "] }))).toBe(
			"one of the ask's choices says nothing",
		);
	});

	it("is one past what a node carries", () => {
		expect(askRefusal(question({ happened: "a".repeat(9000) }))).toMatch(
			/a node carries at most 8192/,
		);
	});

	// FZ9MFJ 135c5d5a: a to-do says what he does, and nothing is made
	// up for what it wasn't given.
	it("is a to-do with no title, no word on why it is his, or no steps", () => {
		const toDo = question({
			kind: "unblock",
			title: "Log in to eero",
			matters: "Only Joel has the account",
			steps: ["Open the app", "Sign in"],
		});
		const unfit =
			"the ask is a to-do with no title, no word on why it is his, or no steps";

		expect(askRefusal(toDo)).toBeUndefined();
		expect(askRefusal({ ...toDo, title: " " })).toBe(unfit);
		expect(askRefusal({ ...toDo, matters: " " })).toBe(unfit);
		expect(askRefusal({ ...toDo, steps: [] })).toBe(unfit);
		expect(askRefusal({ ...toDo, steps: ["Open the app", " "] })).toBe(
			"one of the ask's steps says nothing",
		);
		expect(askRefusal(question({ kind: "look" }))).toBeUndefined();
	});

	it("is one whose minutes aren't a whole number, or whose due isn't a time", () => {
		expect(askRefusal(question({ minutes: 0 }))).toBeUndefined();
		expect(askRefusal(question({ minutes: 1.5 }))).toBe(
			"the ask's minutes aren't a whole number of minutes",
		);
		expect(askRefusal(question({ minutes: -1 }))).toBe(
			"the ask's minutes aren't a whole number of minutes",
		);
		expect(
			askRefusal(question({ due: "2026-12-07T09:00:00-05:00" })),
		).toBeUndefined();
		expect(askRefusal(question({ due: "tonight" }))).toBe(
			"the ask's due isn't a time",
		);
	});

	it("rides as the omni's ask", () => {
		const record = question();

		expect(asOmni(record)).toEqual({ ask: record });
	});
});

describe("what becomes of an ask, said against the message that opened it", () => {
	it("is withdrawn with why, naming the ask said in its place where there is one", () => {
		expect(askWithdrawn("taken back")).toEqual({
			withdraws: { why: "taken back" },
		});
		expect(askWithdrawn("said again", "ask-20261128T1959-9c1d")).toEqual({
			withdraws: { why: "said again", by: "ask-20261128T1959-9c1d" },
		});
	});

	it("is settled in one word, with his own words where he answered in them", () => {
		expect(askSettled()).toEqual({ settles: true });
		expect(askSettled("Keep it, but narrower.")).toEqual({
			settles: true,
			words: "Keep it, but narrower.",
		});
		expect(
			Buffer.byteLength(String(askSettled("é".repeat(4_096)).words), "utf8"),
		).toBe(4_096);
	});
});

describe("an ask as a reader takes it off a message", () => {
	/** A message from IKQ63G carrying `ask`, as a file or a node says it. */
	const carrying = (ask: unknown, from = "IKQ63G") => ({
		from,
		omni: JSON.parse(JSON.stringify({ ask })),
	});

	it("is the record its sender wrote, whole", () => {
		const looked = askOpened(
			{
				kind: "look",
				from: FROM,
				title: "The TLS Floor",
				happened: "The floor rose.",
				matters: "Old clients drop.",
				act: "Review It",
				choices: ["Keep It", "Roll It Back"],
				follows: ["It stays.", "It goes back tonight."],
				target: { kind: "pr", url: "https://git.example/jsama/tern/pull/12" },
				thread: "tls",
			},
			OPENED,
			"3f2a",
		);

		expect(askOf(carrying(question()))).toEqual(question());
		expect(askOf(carrying(looked))).toEqual(looked);
	});

	// FZ9MFJ bfa87cf8: an ask of what already stood says so, so no door
	// puts it to him as new.
	it("says it restates what already stood, where its sender said so", () => {
		const restated = { ...question(), restates: true };

		expect(askOf(carrying(restated))).toEqual(restated);
		expect(askOf(carrying(question()))).not.toHaveProperty("restates");
		expect(askOf(carrying({ ...question(), restates: "yes" }))).toBeUndefined();
		expect(askOf(carrying({ ...question(), restates: false }))).toBeUndefined();
	});

	// #2891's round, F20: a node vouches for a message's sender and reads
	// nothing in its omni, so a record's own asker is nobody's word.
	it("is none where the record's asker isn't the message's sender", () => {
		expect(askOf(carrying(question(), "P9R1KI"))).toBeUndefined();
		expect(
			askOf(carrying(question({ from: { ...FROM, cell: "P9R1KI" } }))),
		).toBeUndefined();
	});

	it("is none where the message carries no ask, or one of another schema, kind or state", () => {
		expect(askOf({ from: "IKQ63G" })).toBeUndefined();
		expect(askOf({ from: "IKQ63G", omni: { heard: true } })).toBeUndefined();
		expect(askOf(carrying("an ask"))).toBeUndefined();
		expect(
			askOf(carrying({ ...question(), schema: "omni.ask/2" })),
		).toBeUndefined();
		expect(askOf(carrying({ ...question(), kind: "order" }))).toBeUndefined();
		expect(
			askOf(carrying({ ...question(), state: "settled" })),
		).toBeUndefined();
	});

	it("is none where a field isn't the shape the record says", () => {
		const whole = question();

		for (const wrong of [
			{ id: 7 },
			{ thread: 7 },
			{ at: "lately" },
			{ at: { opened: 7 } },
			{ from: "IKQ63G" },
			{ from: { ...FROM, name: 7 } },
			{ title: 7 },
			{ choices: "Keep It" },
			{ choices: ["Keep It", 7] },
			{ follows: [7] },
			{ target: "a page" },
			{ target: { kind: "page" } },
		]) {
			expect(
				askOf(carrying({ ...whole, ...wrong })),
				JSON.stringify(wrong),
			).toBeUndefined();
		}
	});

	it("is a to-do's record whole, with what the person does and when", () => {
		const toDo = askOpened(
			{
				kind: "unblock",
				from: FROM,
				title: "Log in to eero",
				matters: "Only Joel has the account",
				steps: ["Open the app", "Sign in"],
				minutes: 2,
				when: "before the next switch",
				where: "the Mac",
				due: "2026-12-07T09:00:00-05:00",
				thread: "eero-login",
			},
			OPENED,
			"3f2a",
		);

		expect(askOf(carrying(toDo))).toEqual(toDo);
		for (const wrong of [
			{ steps: "Open the app" },
			{ steps: [7] },
			{ minutes: "2" },
			{ when: 7 },
			{ where: 7 },
			{ due: 7 },
			{ due: "tonight" },
			{ steps: [] },
		]) {
			expect(
				askOf(carrying({ ...toDo, ...wrong })),
				JSON.stringify(wrong),
			).toBeUndefined();
		}
	});

	it("holds a record to what its writer is held to, and leaves out names it doesn't know", () => {
		const five = ["One", "Two", "Three", "Four", "Five"];

		expect(askOf(carrying({ ...question(), choices: five }))).toBeUndefined();
		expect(askOf(carrying({ ...question(), words: " " }))).toBeUndefined();
		expect(askOf(carrying({ ...question(), rank: 1 }))).toEqual(question());
	});
});
