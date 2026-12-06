/**
 * The omni.ask/1 record: what an ask opens as, and what is refused
 * before it is sent.
 */
import { describe, expect, it } from "vitest";
import {
	type AskRecord,
	askOpened,
	askRefusal,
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

		expect(askOpened(said, OPENED).id).not.toBe(askOpened(said, OPENED).id);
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
		expect(Buffer.byteLength(question({}).words ?? "", "utf8")).toBe(23);
	});

	it("fits a node's bound whatever its words weigh", () => {
		const record = askOpened(
			{ kind: "answer", from: FROM, words: "😀".repeat(9000) },
			OPENED,
		);

		expect(askRefusal(record)).toBeUndefined();
		expect(
			Buffer.byteLength(JSON.stringify(asOmni(record)), "utf8"),
		).toBeLessThanOrEqual(OMNI_MOST_BYTES);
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

	it("rides as the omni's ask", () => {
		const record = question();

		expect(asOmni(record)).toEqual({ ask: record });
	});
});
