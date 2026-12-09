/**
 * The marker at the last request's end and the thinking trim's own
 * share one request: the trim goes first, and the two together never
 * pass the four markers a request may carry.
 */

import { describe, expect, it } from "vitest";
import { endOf, withLastEnd } from "../../../lib/compaction/last-end.ts";
import { trimEndedThinking } from "../../../lib/compaction/trim-thinking.ts";

const MARK = { type: "ephemeral", ttl: "1h" };
const text = (words: string) => ({ type: "text", text: words });
const thinking = (n: number) => ({
	type: "thinking",
	thinking: "",
	signature: `sig-${n}`,
});
const toolUse = (id: string) => ({
	type: "tool_use",
	id,
	name: "bash",
	input: {},
});
const result = (id: string, marker?: unknown) => ({
	type: "tool_result",
	tool_use_id: id,
	content: "ok",
	...(marker === undefined ? {} : { cache_control: marker }),
});
const user = (...content: unknown[]) => ({ role: "user", content });
const answered = (...content: unknown[]) => ({ role: "assistant", content });
const prompt = { ...text("the prompt"), cache_control: MARK };

/** The second turn's first tool call, as its request went. */
const before = {
	system: [prompt],
	messages: [
		user(text("first")),
		answered(thinking(1), text("one")),
		user(text("second")),
		answered(thinking(2), toolUse("a")),
		user(result("a", MARK)),
	],
};

/** The third turn under way, the first two ended. */
const now = (system: unknown[]) => ({
	system,
	messages: [
		...before.messages.slice(0, 4),
		user(result("a")),
		answered(thinking(3), text("two")),
		user(text("third")),
		answered(thinking(4), toolUse("b")),
		user(result("b", MARK)),
	],
});

const markersIn = (payload: unknown) =>
	JSON.stringify(payload).split('"cache_control"').length - 1;

describe("a request the thinking trim marked first", () => {
	it("takes the last end's marker in the slot left, four in all", () => {
		const trimmed = trimEndedThinking(now([prompt]))?.payload;
		expect(markersIn(trimmed), "the prompt's, the trim's and pi's").toBe(3);

		const sent = withLastEnd(trimmed, endOf(before));

		expect(sent?.messages, "where the request before ended").toMatchObject({
			4: user(result("a", MARK)),
		});
		expect(markersIn(sent)).toBe(4);
	});

	it("is left alone where the trim took the fourth", () => {
		const trimmed = trimEndedThinking(
			now([{ ...text("who"), cache_control: MARK }, prompt]),
		)?.payload;
		expect(markersIn(trimmed), "two prompts', the trim's and pi's").toBe(4);

		expect(withLastEnd(trimmed, endOf(before))).toBeUndefined();
	});
});
