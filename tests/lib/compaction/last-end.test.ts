/**
 * A cache marker kept where the request before ended: where it goes,
 * what it copies, and every request it leaves as it is.
 */

import { describe, expect, it } from "vitest";
import {
	endOf,
	holdsEnd,
	type RequestEnd,
	withLastEnd,
} from "../../../lib/compaction/last-end.ts";

const MARK = { type: "ephemeral", ttl: "1h" };
const text = (words: string) => ({ type: "text", text: words });
const toolUse = (id: string) => ({
	type: "tool_use",
	id,
	name: "bash",
	input: {},
});
const result = (id: string) => ({
	type: "tool_result",
	tool_use_id: id,
	content: "ok",
});
const user = (...content: unknown[]) => ({ role: "user", content });
const answered = (...content: unknown[]) => ({ role: "assistant", content });

type Message = { role: string; content: unknown };

/** A request as it is sent: the prompt, the tools and its last block marked. */
function request(...messages: Message[]) {
	const last = messages.at(-1);
	if (!last || !Array.isArray(last.content)) throw new Error("no last block");
	const content = [
		...last.content.slice(0, -1),
		{ ...last.content.at(-1), cache_control: MARK },
	];
	return {
		model: "m",
		system: [{ ...text("the prompt"), cache_control: MARK }],
		tools: [{ name: "bash", cache_control: MARK }],
		messages: [...messages.slice(0, -1), { ...last, content }],
	};
}

/** A burst of `count` messages, as peers' words arrive between two calls. */
const burst = (count: number) =>
	Array.from({ length: count }, (_, at) => user(text(`word ${at}`)));

/** The messages of a request a marker was added to, failing the case otherwise. */
function messagesOf(marked: unknown): Message[] {
	const messages = (marked as { messages?: Message[] } | undefined)?.messages;
	if (!Array.isArray(messages)) throw new Error("the request was left alone");
	return messages;
}

const first = request(
	user(text("go")),
	answered(toolUse("a")),
	user(result("a")),
);
const grown = (...more: Message[]) =>
	request(
		user(text("go")),
		answered(toolUse("a")),
		user(result("a")),
		answered(text("done"), toolUse("b")),
		user(result("b")),
		...more,
	);

describe("endOf", () => {
	it("is the last marked block of a request's messages", () => {
		expect(endOf(first)).toMatchObject({ message: 2, block: 0 });
		expect(endOf(grown(...burst(3)))).toMatchObject({ message: 7, block: 0 });
	});

	it("is nothing for a request that marks no message", () => {
		expect(endOf({ messages: [user(text("go"))] })).toBeUndefined();
		expect(endOf({ prompt: "go" })).toBeUndefined();
		expect(endOf(undefined)).toBeUndefined();
	});
});

describe("holdsEnd", () => {
	it("is so of a request that grew past the end, marked there or not", () => {
		expect(holdsEnd(first, endOf(first) as RequestEnd), "itself").toBe(true);
		expect(
			holdsEnd(grown(...burst(3)), endOf(first) as RequestEnd),
			"grown by a burst",
		).toBe(true);
	});

	it.each([
		[
			"whose messages a compaction replaced",
			request(user(text("a summary")), answered(text("so")), user(text("on"))),
		],
		["shorter than the one before", request(user(text("go")))],
		["in another shape", { prompt: "go" }],
	])("is not so of a request %s", (_what, next) => {
		expect(
			holdsEnd(next, endOf(first) as RequestEnd),
			"whether it holds the first one's end",
		).toBe(false);
	});
});

describe("withLastEnd", () => {
	it("marks where the request before ended, however much came since", () => {
		const next = grown(...burst(30));

		const messages = messagesOf(withLastEnd(next, endOf(first)));

		expect(messages[2], "the last request's end").toEqual(
			user({ ...result("a"), cache_control: MARK }),
		);
		expect(messages.at(-1), "this request's own end").toEqual(
			next.messages.at(-1),
		);
		expect(messages.slice(0, 2)).toEqual(next.messages.slice(0, 2));
		expect(messages.slice(3)).toEqual(next.messages.slice(3));
	});

	it("keeps the rest of the request as it was", () => {
		const next = grown();

		const marked = withLastEnd(next, endOf(first)) as Record<string, unknown>;

		expect(marked.model).toBe("m");
		expect(marked.system).toEqual(next.system);
		expect(marked.tools).toEqual(next.tools);
		expect(next.messages[2], "the request handed in").toEqual(
			user(result("a")),
		);
	});

	it("reads a message sent as words alone as its one block", () => {
		const asked = request(user(text("go")));
		const next = request(
			{ role: "user", content: "go" },
			answered(text("gone")),
			user(text("and now")),
		);

		const messages = messagesOf(withLastEnd(next, endOf(asked)));

		expect(messages[0]).toEqual(user({ ...text("go"), cache_control: MARK }));
	});

	it("marks an end inside a message more was joined to", () => {
		const asked = request(user(text("go")));
		const next = request(user(text("go"), text("and more")));

		const messages = messagesOf(withLastEnd(next, endOf(asked)));

		expect(messages[0]).toEqual(
			user(
				{ ...text("go"), cache_control: MARK },
				{ ...text("and more"), cache_control: MARK },
			),
		);
	});

	it.each([
		["with no request before it", grown(), undefined],
		["sent again as it was", first, endOf(first)],
		[
			"whose messages a compaction replaced",
			request(user(text("a summary")), answered(text("so")), user(text("on"))),
			endOf(first),
		],
		[
			"that holds another block there now",
			request(
				user(text("go")),
				answered(toolUse("a")),
				user(result("z")),
				answered(text("so")),
				user(text("on")),
			),
			endOf(first),
		],
		["shorter than the one before", request(user(text("go"))), endOf(first)],
		[
			"with no room for another marker",
			{
				...grown(),
				system: [
					{ ...text("who"), cache_control: MARK },
					{ ...text("the prompt"), cache_control: MARK },
				],
			},
			endOf(first),
		],
		[
			"that marks nothing, where caching is off",
			{ model: "m", messages: grown().messages.map(unmarked) },
			endOf(first),
		],
		[
			"already marked there",
			{
				...grown(),
				messages: grown().messages.map((message, at) =>
					at === 2 ? user({ ...result("a"), cache_control: MARK }) : message,
				),
			},
			endOf(first),
		],
		["in another shape", { prompt: "go" }, endOf(first)],
	])("leaves alone a request %s", (_what, next, end) => {
		expect(withLastEnd(next, end)).toBeUndefined();
	});
});

/** A message with no marker on any block. */
function unmarked(message: Message): Message {
	if (!Array.isArray(message.content)) return message;
	return {
		...message,
		content: message.content.map((block) => {
			const { cache_control: _dropped, ...rest } = block as Record<
				string,
				unknown
			>;
			return rest;
		}),
	};
}
