/**
 * An answer that names its question by short id instead of replying
 * to it: which questions a message answers that way.
 */

import { describe, expect, it } from "vitest";
import { ENVELOPE, type Message } from "../../../lib/mesh/message.ts";
import { answeredByName } from "../../../lib/mesh/named-answer.ts";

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
	return {
		looked,
		for: (one: Message) => ({
			ids: () => {
				looked.times += 1;
				return held.map((each) => each.id);
			},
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

	it("answers each question it names, once however often it names it", () => {
		const second = message("cccc3333", { intent: "question" });

		expect(
			answered(line("aaaa1111: yes. cccc3333: no. Again, aaaa1111 lands."), [
				question,
				second,
			]),
		).toEqual([question.id, second.id]);
	});

	it("answers one asked of a group alone, which asks anyone in it", () => {
		const open = message("aaaa1111", { intent: "question", to: ["#harness"] });

		expect(answered(line("aaaa1111 is yours"), [open])).toEqual([open.id]);
	});

	it("answers one whose asker it reaches among a few addresses", () => {
		expect(
			answered(
				line("aaaa1111: yes", { to: ["@ASKER1", "@OTHER1", "#harness"] }),
			),
		).toEqual([question.id]);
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
		["names it in capitals, as no id is written", "yes to AAAA1111"],
	])("answers none when it %s", (_what, text) => {
		expect(answered(line(text))).toEqual([]);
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

	it("leaves the question it replies to for the reply to answer", () => {
		expect(answered(line("aaaa1111: yes", { re: question.id }))).toEqual([]);
	});

	it("never answers itself, named in its own text", () => {
		const asks = line("bbbb2222 is this line, asked of you", {
			intent: "question",
			to: ["@ASKED1"],
			from: "ASKED1",
		});

		expect(answered(asks, [asks])).toEqual([]);
	});
});
