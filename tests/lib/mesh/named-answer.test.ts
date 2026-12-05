/**
 * An answer that names its question by short id instead of replying
 * to it: which questions a message answers that way.
 */

import { describe, expect, it } from "vitest";
import { ENVELOPE, type Message } from "../../../lib/mesh/message.ts";
import {
	answeredByName,
	LISTED_FOR_MS,
	MOST_NAMED,
	namedAmong,
} from "../../../lib/mesh/named-answer.ts";
import { SAID_BY_THE_MESH } from "../../../lib/mesh/unanswered.ts";

/** A message as the mesh stamps it, its short id the id's last part. */
function message(short: string, fields: Partial<Message> = {}): Message {
	return {
		v: ENVELOPE,
		id: `1796400000000-ASKER1-7-${short}`,
		at: "2026-12-05T12:00:00.000Z",
		from: "ASKER1",
		to: ["@ASKED1"],
		intent: "fyi",
		text: "a line",
		pid: 42,
		...fields,
	};
}

const question = message("aaaa1111", {
	intent: "question",
	text: "may the change land?",
});

/** A line from the asked peer, put to the asker, saying `text`. */
function line(text: string, fields: Partial<Message> = {}): Message {
	return message("bbbb2222", {
		id: "1796400100000-ASKED1-7-bbbb2222",
		from: "ASKED1",
		to: ["@ASKER1"],
		text,
		...fields,
	});
}

/** The mesh as it holds `held`, each peer going by its one address. */
function naming(held: readonly Message[] = [question]) {
	const looked = { times: 0 };
	const find = namedAmong(() => {
		looked.times += 1;
		return held.map((each) => each.id);
	});
	return {
		looked,
		for: (one: Message) => ({
			find,
			read: (id: string) => held.find((each) => each.id === id),
			asker: (asked: Message) => [asked.from],
			sender: () => [one.from],
		}),
	};
}

function answered(one: Message, held?: readonly Message[]): string[] {
	return answeredByName(one, naming(held).for(one)).map((each) => each.id);
}

describe("a line that names the question it answers", () => {
	it("answers a question its text names by short id, put to the asker by the peer asked", () => {
		expect(answered(line("yes to aaaa1111: land it"))).toEqual([question.id]);
	});

	it.each([
		["in brackets", "[aaaa1111] yes"],
		["before a colon", "aaaa1111: yes"],
		["in parentheses, ending a sentence", "Yes (aaaa1111)."],
		["of digits alone", "yes to 20261205", "20261205"],
	])("answers one named %s", (_how, text, short = "aaaa1111") => {
		const open = message(short, { intent: "question" });

		expect(answered(line(text), [open])).toEqual([open.id]);
	});

	it("answers each question it names, once however often it names it", () => {
		const second = message("cccc3333", { intent: "question" });

		expect(
			answered(line("aaaa1111: yes. cccc3333: no. Again, aaaa1111 lands."), [
				question,
				second,
			]),
		).toEqual([question.id, second.id]);
	});

	it("answers one whose asker it reaches among a few addresses", () => {
		expect(
			answered(
				line("aaaa1111: yes", { to: ["@ASKER1", "@OTHER1", "#harness"] }),
			),
		).toEqual([question.id]);
	});

	it("answers one put to its sender among others and a group", () => {
		const open = message("aaaa1111", {
			intent: "question",
			to: ["#harness", "@OTHER1", "@ASKED1"],
		});

		expect(answered(line("aaaa1111: yes"), [open])).toEqual([open.id]);
	});

	it("answers the question it names beside the one it replies to", () => {
		const second = message("cccc3333", { intent: "question" });

		expect(
			answered(line("yes, and yes to cccc3333 too", { re: question.id }), [
				question,
				second,
			]),
		).toEqual([second.id]);
	});
});

describe("a line that answers nothing by naming", () => {
	it.each([
		["names no id", "yes, land it"],
		["names an id no message has", "yes to dddd4444"],
		[
			"names an id inside a longer word",
			"see commit aaaa11112222 and xaaaa1111",
		],
		["names it inside a longer id", "for QEST-aaaa1111-XL4N3E, and 7-aaaa1111"],
		["names it in capitals, as no id is written", "yes to AAAA1111"],
	])("answers none when it %s", (_what, text) => {
		expect(answered(line(text))).toEqual([]);
	});

	it("answers none for a quest's date, though a question's id ends so", () => {
		const dated = message("20261205", { intent: "question" });

		expect(answered(line("QEST-20261205-XL4N3E is put down"), [dated])).toEqual(
			[],
		);
	});

	it("looks at no ids for a text that names none", () => {
		const mesh = naming();
		const one = line("yes, land it");

		answeredByName(one, mesh.for(one));

		expect(mesh.looked.times).toBe(0);
	});

	it("answers no message that isn't a question", () => {
		const told = message("aaaa1111", { intent: "fyi" });

		expect(answered(line("on aaaa1111: noted"), [told])).toEqual([]);
	});

	it("answers none for a short id two messages share", () => {
		const twin = message("aaaa1111", {
			id: "1796400000001-OTHER1-7-aaaa1111",
			intent: "question",
		});

		expect(answered(line("yes to aaaa1111"), [question, twin])).toEqual([]);
	});

	it("answers none when it isn't put to the asker", () => {
		// A peer telling its own orchestrator the question must wait.
		expect(
			answered(line("aaaa1111 will have to wait", { to: ["@ORCH01"] })),
		).toEqual([]);
	});

	it("answers none when it reaches the asker only through a group", () => {
		expect(
			answered(line("aaaa1111 will have to wait", { to: ["#harness"] })),
		).toEqual([]);
	});

	it("answers none from a peer the question wasn't asked of", () => {
		// A relay carrying it on, or a list of what is open, names it too.
		expect(answered(line("open still: aaaa1111", { from: "RELAY1" }))).toEqual(
			[],
		);
	});

	it("answers none asked of a group alone, which names nobody", () => {
		const open = message("aaaa1111", { intent: "question", to: ["#harness"] });

		expect(answered(line("aaaa1111 is yours"), [open])).toEqual([]);
	});

	it("answers none asked of a group that goes by its sender's name", () => {
		const open = message("aaaa1111", { intent: "question", to: ["#ASKED1"] });

		expect(answered(line("aaaa1111 is yours"), [open])).toEqual([]);
	});

	it("leaves the question it replies to for the reply to answer", () => {
		expect(answered(line("aaaa1111: yes", { re: question.id }))).toEqual([]);
	});

	it.each([
		["a question of its own", { intent: "question" }],
		["a hold", { intent: "hold" }],
	] as const)(
		"answers none as %s, which leaves the first open",
		(_as, over) => {
			expect(answered(line("on aaaa1111: which change?", over))).toEqual([]);
		},
	);

	it("answers none as a proposal, which answers nothing anywhere", () => {
		const other = message("cccc3333");

		expect(
			answered(line("aaaa1111: it could", { re: other.id, proposes: true }), [
				question,
				other,
			]),
		).toEqual([]);
	});

	it("answers none as a line the mesh sent in the peer's name", () => {
		expect(
			answered(line(`ASKED1${SAID_BY_THE_MESH}aaaa1111 has waited an hour`)),
		).toEqual([]);
	});

	it("answers none for a list of more ids than an answer names", () => {
		const open = Array.from({ length: MOST_NAMED + 1 }, (_, n) =>
			message(`aaaa${String(1000 + n)}`, { intent: "question" }),
		);
		const all = open.map((each) => each.id.slice(-8)).join(", ");

		expect(answered(line(`open: ${all}`), open)).toEqual([]);
		expect(
			answered(line(`open: ${all.slice(10)}`), open),
			"one fewer is an answer to each",
		).toHaveLength(MOST_NAMED);
	});
});

describe("finding the one recent message a short id names", () => {
	const ids = [question.id, "1796400000002-OTHER1-7-cccc3333"];

	it("lists once for every id asked within the second", () => {
		let now = 5000;
		let listed = 0;
		const find = namedAmong(
			() => {
				listed += 1;
				return ids;
			},
			() => now,
		);

		expect(find("aaaa1111")).toBe(question.id);
		now += LISTED_FOR_MS - 1;
		expect(find("cccc3333")).toBe(ids[1]);
		expect(find("dddd4444")).toBeUndefined();

		expect(listed).toBe(1);
	});

	it("lists again once the second is over, finding what came since", () => {
		let now = 5000;
		const held = [question.id];
		const find = namedAmong(
			() => held,
			() => now,
		);
		expect(find("cccc3333")).toBeUndefined();

		held.push("1796400000002-OTHER1-7-cccc3333");
		expect(find("cccc3333"), "not yet").toBeUndefined();
		now += LISTED_FOR_MS;

		expect(find("cccc3333")).toBe(held[1]);
	});

	it("lists again when the clock has gone back", () => {
		let now = 5000;
		const held = [question.id];
		const find = namedAmong(
			() => held,
			() => now,
		);
		find("aaaa1111");

		held.push("1796400000002-OTHER1-7-cccc3333");
		now = 1000;

		expect(find("cccc3333")).toBe(held[1]);
	});

	it("finds none for a short id two messages share, whichever came first", () => {
		const find = namedAmong(() => [
			question.id,
			"1796400000001-OTHER1-7-aaaa1111",
			"1796400000003-OTHER1-7-aaaa1111",
		]);

		expect(find("aaaa1111")).toBeUndefined();
	});

	it("lists nothing until an id is asked for", () => {
		let listed = 0;
		namedAmong(() => {
			listed += 1;
			return ids;
		});

		expect(listed).toBe(0);
	});
});
