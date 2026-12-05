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
	it("is the next to settle within the eight hours, and only that one", () => {
		const memory = freshAnswering();
		expect(ANSWERS_WITHIN_MS, "a working day").toBe(8 * 60 * 60 * 1000);
		expect(answersLine(memory, 0), "no line").toBe(false);

		heard(memory, 0);
		expect(answersLine(memory, ANSWERS_WITHIN_MS - 1), "within it").toBe(true);
		expect(answersLine(memory, ANSWERS_WITHIN_MS - 1), "the one after").toBe(
			false,
		);
	});

	it("is none eight hours past the line, which is then answered all the same", () => {
		const memory = freshAnswering();
		heard(memory, 0);

		expect(answersLine(memory, ANSWERS_WITHIN_MS), "eight hours on").toBe(
			false,
		);
		expect(answersLine(memory, ANSWERS_WITHIN_MS), "and after").toBe(false);
	});

	it("counts from their latest line, whatever order they are taken in", () => {
		const hour = 60 * 60_000;
		for (const lines of [
			[hour, 0],
			[0, hour],
		]) {
			const memory = freshAnswering();
			for (const at of lines) heard(memory, at);

			expect(
				answersLine(memory, ANSWERS_WITHIN_MS + hour - 1),
				`within eight hours of the later of ${lines.join(" and ")}`,
			).toBe(true);
		}
		const memory = freshAnswering();
		heard(memory, 0);
		expect(
			answersLine(memory, ANSWERS_WITHIN_MS + hour - 1),
			"and past eight of the earlier alone",
		).toBe(false);
	});

	it("is listed by its last line", () => {
		expect(answeredLine("Looked.\n\nThe build is green.\n")).toBe(
			"Answered you: The build is green.",
		);
	});
});
