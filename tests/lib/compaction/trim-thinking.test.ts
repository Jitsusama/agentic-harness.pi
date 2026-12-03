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
