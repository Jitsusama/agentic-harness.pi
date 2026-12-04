/**
 * Words placed behind a line of the person's in what a request sends:
 * recorded by the line's time under one custom type, placed behind
 * that line alone, and taken up again from a session's entries.
 */

import { describe, expect, it } from "vitest";
import { automatedText } from "../../../../lib/internal/automated.ts";
import { saidBehind } from "../../../../lib/internal/session/said-behind.ts";

const AT = Date.UTC(2026, 11, 4, 19, 30);
const user = (content: string, timestamp = AT) =>
	({ role: "user", content, timestamp }) as const;
const answered = (timestamp: number) =>
	({ role: "assistant", content: [], timestamp }) as never;
const answer = answered(AT + 1);
const note = (customType: string, says: string, at = AT) => ({
	role: "custom",
	customType,
	content: says,
	display: false,
	timestamp: at,
});

describe("words placed behind a line", () => {
	it("stand right behind the line they were recorded for, and no other", () => {
		const behind = saidBehind("a-note");
		behind.read({ at: AT, says: "answer it first" });
		const earlier = user("earlier", AT - 60_000);
		const line = user("where are we at?");

		expect(behind.beside([earlier, line, answer])).toEqual([
			earlier,
			line,
			note("a-note", "answer it first"),
			answer,
		]);
	});

	it("answer nothing where a request holds no recorded line, so it is sent as it is", () => {
		const behind = saidBehind("a-note");
		behind.read({ at: AT, says: "answer it first" });

		expect(behind.beside([user("another", AT + 5), answer])).toBeUndefined();
	});

	it("pass over a message of the same time that isn't the person's own words", () => {
		const behind = saidBehind("a-note");
		behind.read({ at: AT, says: "answer it first" });

		expect(
			behind.beside([user(automatedText("a mesh note", "main moved"))]),
		).toBeUndefined();
		expect(
			behind.beside([answered(AT)]),
			"an answer made in the same millisecond",
		).toBeUndefined();
	});

	it("are taken up from a session's entries of its own type alone, as recorded", () => {
		const behind = saidBehind("a-note");
		const line = user("where are we at?");
		behind.read({ at: AT - 1, says: "forgotten at a restore" });

		behind.restore([
			{ type: "custom", customType: "a-note", data: { at: AT, says: "kept" } },
			{
				type: "custom",
				customType: "another-note",
				data: { at: AT, says: "another's" },
			},
			{ type: "custom", customType: "a-note", data: { at: "then", says: 1 } },
			{ type: "message", message: line },
		]);

		expect(behind.beside([line])).toEqual([line, note("a-note", "kept")]);
		expect(behind.beside([user("older", AT - 1)])).toBeUndefined();
	});

	it("stand behind one line from two keepers, each under its own type", () => {
		const first = saidBehind("first-note");
		const second = saidBehind("second-note");
		first.read({ at: AT, says: "one" });
		second.read({ at: AT, says: "two" });
		const line = user("where are we at?");

		const once = first.beside([line]) ?? [];

		expect(second.beside(once)).toEqual([
			line,
			note("second-note", "two"),
			note("first-note", "one"),
		]);
	});

	it("reads a line whose content is in parts", () => {
		const behind = saidBehind("a-note");
		behind.read({ at: AT, says: "answer it first" });
		const line = {
			role: "user",
			content: [{ type: "text", text: "where are we at?" }],
			timestamp: AT,
		} as never;

		expect(behind.beside([line])).toEqual([
			line,
			note("a-note", "answer it first"),
		]);
	});
});
