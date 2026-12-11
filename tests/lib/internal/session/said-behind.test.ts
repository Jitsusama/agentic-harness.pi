/**
 * Words placed behind a line of the person's in what a request sends:
 * recorded by the line's time under one custom type, placed behind
 * that line alone, and taken up again from a session's entries.
 */

import { describe, expect, it } from "vitest";
import { automatedText } from "../../../../lib/internal/automated.ts";
import {
	NEAREST_NOTE,
	saidBehind,
} from "../../../../lib/internal/session/said-behind.ts";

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

	// A line a program sent under the person's name was read as theirs
	// until it was told apart, and sessions hold notes recorded for
	// such lines: each stays where its earlier requests had it.
	it("stay behind a program's line under the person's name that was recorded as theirs", () => {
		const behind = saidBehind("a-note");
		behind.read({ at: AT, says: "answer it first" });
		const line = user(
			"[Joel is asking from outside this window: answer first, in a line or two, then do what is asked.]\n\n[Automated message, no human input: the machine restarted, and this session was reopened.] Carry on.",
		);

		expect(behind.beside([line, answer])).toEqual([
			line,
			note("a-note", "answer it first"),
			answer,
		]);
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

	// pi calls each keeper as a request is made, in an order of its own.
	it("stand behind one line from two keepers in one order, whichever places first", () => {
		const nearest = saidBehind(NEAREST_NOTE);
		const other = saidBehind("another-note");
		nearest.read({ at: AT, says: "answer it first" });
		other.read({ at: AT, says: "then the standing" });
		const line = user("where are we at?");
		const after = { role: "assistant", content: [], timestamp: AT + 1 };
		const both = [
			line,
			note(NEAREST_NOTE, "answer it first"),
			note("another-note", "then the standing"),
			after,
		];

		expect(
			other.beside(nearest.beside([line, after] as never) ?? []),
			"the nearest placed first",
		).toEqual(both);
		expect(
			nearest.beside(other.beside([line, after] as never) ?? []),
			"the nearest placed last",
		).toEqual(both);
	});

	it("stands ahead of any note behind its line but the nearest", () => {
		const one = saidBehind("one-note");
		const other = saidBehind("another-note");
		one.read({ at: AT, says: "one" });
		other.read({ at: AT, says: "another" });
		const line = user("where are we at?");

		expect(other.beside(one.beside([line]) ?? [])).toEqual([
			line,
			note("another-note", "another"),
			note("one-note", "one"),
		]);
	});

	it("stands right behind its line where the nearest note is behind another", () => {
		const nearest = saidBehind(NEAREST_NOTE);
		const other = saidBehind("another-note");
		nearest.read({ at: AT - 5, says: "answer it first" });
		other.read({ at: AT, says: "then the standing" });
		const older = user("an older line", AT - 5);
		const line = user("where are we at?");

		expect(other.beside(nearest.beside([older, line]) ?? [])).toEqual([
			older,
			note(NEAREST_NOTE, "answer it first", AT - 5),
			line,
			note("another-note", "then the standing"),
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
