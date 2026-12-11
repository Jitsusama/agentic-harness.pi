import { describe, expect, it } from "vitest";
import { automatedText } from "../../../../lib/internal/automated.ts";
import {
	isPersonWords,
	userTextOf,
} from "../../../../lib/internal/session/driven.ts";

const user = (content: unknown) => ({
	type: "message",
	message: { role: "user", content },
});

describe("userTextOf", () => {
	it("reads a user message's text, parts joined, and nothing else", () => {
		expect(userTextOf(user("hi"))).toBe("hi");
		expect(
			userTextOf(
				user([
					{ type: "text", text: "one" },
					{ type: "image", data: "…" },
					{ type: "text", text: "two" },
				]),
			),
		).toBe("one  two");
		expect(
			userTextOf({
				type: "message",
				message: { role: "assistant", content: "x" },
			}),
		).toBeUndefined();
		expect(
			userTextOf({ type: "custom_message", content: "hold" }),
		).toBeUndefined();
		expect(userTextOf("nonsense")).toBeUndefined();
	});
});

describe("isPersonWords", () => {
	it("counts what a person wrote, a lone dot included, and not what the harness said", () => {
		expect(isPersonWords(user("ship it")), "typed words").toBe(true);
		expect(isPersonWords(user(".")), "a lone dot").toBe(true);
		expect(
			isPersonWords(user(automatedText("background work", "j1 exited 0"))),
			"the harness's own turn",
		).toBe(false);
		expect(
			isPersonWords(
				user(
					"[Joel is asking from outside this window: answer first, in a line or two, then do what is asked.]\n\n[Automated message, no human input: the machine restarted, and this session was reopened.] Carry on.",
				),
			),
			"a program's line under the person's name",
		).toBe(false);
		expect(
			isPersonWords(
				user(
					"[Joel is asking from outside this window: answer first, in a line or two, then do what is asked.]\n\nwhat does the header mean?",
				),
			),
			"the person's own words from outside the window",
		).toBe(true);
		expect(
			isPersonWords({
				type: "custom_message",
				customType: "mesh",
				content: "hi",
			}),
			"a peer's message",
		).toBe(false);
	});
});
