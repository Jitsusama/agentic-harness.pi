/**
 * Leaving ended turns' thinking out of a messages request: which blocks
 * go, which stay, and that the cut falls at the same place on every
 * request of a turn, so the cached prefix is rewritten only once a turn.
 */

import { describe, expect, it } from "vitest";
import { trimEndedThinking } from "../../../lib/compaction/trim-thinking.ts";

const thinking = (n: number) => ({
	type: "thinking",
	thinking: "",
	signature: `sig-${n}`,
});
const text = (words: string) => ({ type: "text", text: words });
const toolUse = (id: string) => ({
	type: "tool_use",
	id,
	name: "bash",
	input: {},
});
const toolResult = (id: string) => ({
	role: "user",
	content: [{ type: "tool_result", tool_use_id: id, content: "ok" }],
});
const said = (words: string) => ({ role: "user", content: [text(words)] });
const answered = (...content: unknown[]) => ({ role: "assistant", content });

/** The messages a trim sends, failing the case when it trimmed nothing. */
function sent(trimmed: ReturnType<typeof trimEndedThinking>): unknown[] {
	const messages = trimmed?.payload.messages;
	if (!Array.isArray(messages)) throw new Error("nothing was trimmed");
	return messages;
}

/** Two ended turns, the second with a tool call, and one under way. */
const conversation = [
	said("first"),
	answered(thinking(1), text("one")),
	said("second"),
	answered(thinking(2), toolUse("a")),
	toolResult("a"),
	answered(thinking(3), text("two")),
	said("third"),
	answered(thinking(4), toolUse("b")),
	toolResult("b"),
];

describe("trimEndedThinking", () => {
	it("leaves out every ended turn's thinking and keeps the turn under way whole", () => {
		const trimmed = trimEndedThinking({ model: "m", messages: conversation });

		expect(trimmed?.blocks).toBe(3);
		const messages = sent(trimmed);
		expect(messages[1]).toEqual(answered(text("one")));
		expect(messages[3]).toEqual(answered(toolUse("a")));
		expect(messages[5]).toEqual(answered(text("two")));
		expect(messages[7], "the turn under way").toEqual(conversation[7]);
		expect(trimmed?.payload.model, "the rest of the request").toBe("m");
	});

	it("cuts at the same place on every request of a turn, so only the turn just ended is new", () => {
		const first = trimEndedThinking({ messages: conversation });
		const next = trimEndedThinking({
			messages: [
				...conversation,
				answered(thinking(5), text("three")),
				said("fourth"),
			],
		});
		const firstSent = sent(first);
		const nextSent = sent(next);

		expect(
			nextSent.slice(0, 7),
			"the prefix before the turn just ended",
		).toEqual(firstSent.slice(0, 7));
		expect(nextSent[7], "the turn just ended, now trimmed").toEqual(
			answered(toolUse("b")),
		);
	});

	it("gives a message that held only thinking a word, since the API refuses one empty", () => {
		const trimmed = trimEndedThinking({
			messages: [said("a"), answered(thinking(1)), said("b")],
		});

		expect(sent(trimmed)[1]).toEqual(answered(text("(no text)")));
	});

	it("keeps the turn under way whole when words arrive beside a tool's result", () => {
		const trimmed = trimEndedThinking({
			messages: [
				said("a"),
				answered(thinking(1), text("one")),
				said("b"),
				answered(thinking(2), toolUse("x")),
				toolResult("x"),
				said("a peer's delivery"),
			],
		});

		expect(trimmed?.blocks, "only the first turn's").toBe(1);
		expect(sent(trimmed)[3]).toEqual(answered(thinking(2), toolUse("x")));
	});

	it("reads the system markers pi-ai puts among a turn's messages as part of it", () => {
		const marker = { role: "system", content: [] };
		const trimmed = trimEndedThinking({
			messages: [
				said("a"),
				marker,
				answered(thinking(1), text("one")),
				said("b"),
				marker,
				answered(thinking(2), toolUse("x")),
				toolResult("x"),
				marker,
				said("a peer's delivery"),
			],
		});

		expect(trimmed?.blocks, "only the first turn's").toBe(1);
		expect(sent(trimmed)[5]).toEqual(answered(thinking(2), toolUse("x")));
	});

	// Anthropic looks for a cached prefix only at a breakpoint and 20
	// blocks before it, which a long turn of tool calls outruns.
	it("marks where the turn before the one under way opened, as pi marked it then", () => {
		const mark = { type: "ephemeral", ttl: "1h" };
		const last = {
			role: "user",
			content: [
				{
					type: "tool_result",
					tool_use_id: "b",
					content: "ok",
					cache_control: mark,
				},
			],
		};
		const trimmed = trimEndedThinking({
			messages: [...conversation.slice(0, -1), last],
		});

		expect(sent(trimmed)[2], "the second turn's opening words").toEqual({
			role: "user",
			content: [{ ...text("second"), cache_control: mark }],
		});
		expect(sent(trimmed)[6], "the turn under way's own words").toEqual(
			said("third"),
		);
	});

	it("adds no breakpoint where pi put none, or where four are already set", () => {
		const mark = { type: "ephemeral" };
		const marked = (n: number) =>
			Array.from({ length: n }, () => ({
				type: "text",
				text: "s",
				cache_control: mark,
			}));
		const last = {
			role: "user",
			content: [{ ...text("fourth"), cache_control: mark }],
		};

		expect(
			sent(trimEndedThinking({ messages: conversation }))[2],
			"no breakpoint of pi's to copy",
		).toEqual(said("second"));
		expect(
			sent(
				trimEndedThinking({
					system: marked(3),
					messages: [...conversation.slice(0, 6), last],
				}),
			)[2],
			"four already",
		).toEqual(said("second"));
	});

	it("leaves out redacted thinking as well", () => {
		const trimmed = trimEndedThinking({
			messages: [
				said("a"),
				answered({ type: "redacted_thinking", data: "x" }, text("one")),
				said("b"),
			],
		});

		expect(trimmed?.blocks).toBe(1);
	});

	it("changes nothing in a first turn, or a request that isn't one of messages", () => {
		expect(
			trimEndedThinking({
				messages: [
					said("a"),
					answered(thinking(1), toolUse("a")),
					toolResult("a"),
				],
			}),
		).toBeUndefined();
		expect(trimEndedThinking({ input: [] })).toBeUndefined();
		expect(trimEndedThinking("not a request")).toBeUndefined();
	});
});
