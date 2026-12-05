/** A reply that answered its person while no window showed it. */

import { describe, expect, it } from "vitest";
import {
	ANSWERS_WITHIN_MS,
	answeredLine,
	answersLine,
	freshAnswering,
	heard,
} from "../../../extensions/away-workflow/answered.ts";

describe("the reply that answers a line its person wrote", () => {
	it("is the next to settle within the hour, and only that one", () => {
		const memory = freshAnswering();
		expect(answersLine(memory, 0), "no line").toBe(false);

		heard(memory, 0);
		expect(answersLine(memory, ANSWERS_WITHIN_MS - 1), "within it").toBe(true);
		expect(answersLine(memory, ANSWERS_WITHIN_MS - 1), "the one after").toBe(
			false,
		);
	});

	it("is none an hour past the line, which is then answered all the same", () => {
		const memory = freshAnswering();
		heard(memory, 0);

		expect(answersLine(memory, ANSWERS_WITHIN_MS), "an hour on").toBe(false);
		expect(answersLine(memory, ANSWERS_WITHIN_MS), "and after").toBe(false);
	});

	it("counts from their latest line, whatever order they are taken in", () => {
		const memory = freshAnswering();
		heard(memory, 30 * 60_000);
		heard(memory, 0);

		expect(
			answersLine(memory, 80 * 60_000),
			"fifty minutes past the later line",
		).toBe(true);
	});

	it("is listed by its last line", () => {
		expect(answeredLine("Looked.\n\nThe build is green.\n")).toBe(
			"Answered you: The build is green.",
		);
	});
});
