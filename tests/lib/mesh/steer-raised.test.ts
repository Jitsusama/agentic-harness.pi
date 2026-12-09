/**
 * The raising an answer steer names: read as a count, as none where the
 * writer says none, and as no raising at all where it is neither.
 */

import { describe, expect, it } from "vitest";
import { NO_RAISING } from "../../../lib/internal/session/wants.ts";
import { steerFrom } from "../../../lib/mesh/steer.ts";

describe("the raising an answer names", () => {
	it("reads which raising an answer names, and none where it names none", () => {
		const want = "question@2026-11-12T06:00:00.000Z";
		const answer = (raised: unknown) =>
			steerFrom(
				JSON.stringify({ act: "answer", want, value: "keep", raised }),
				"f",
			);

		expect(answer(4), "a raising named").toMatchObject({
			act: "answer",
			given: { value: "keep" },
			raised: 4,
		});
		// A writer with nothing to name leaves the key out, or says null.
		for (const none of [undefined, null]) {
			const read = answer(none);
			expect(read, `none named: ${String(none)}`).toMatchObject({
				act: "answer",
				given: { value: "keep" },
			});
			expect(read, `none named: ${String(none)}`).not.toHaveProperty("raised");
		}
	});

	it("reads which showing an answer to a look names, as it does a want's", () => {
		const answer = (raised: unknown) =>
			steerFrom(
				JSON.stringify({
					act: "answer",
					look: "0123456789abcdef",
					value: "keep",
					raised,
				}),
				"f",
			);

		expect(answer(2), "a showing named").toMatchObject({
			act: "answer",
			look: "0123456789abcdef",
			given: { value: "keep" },
			raised: 2,
		});
		expect(answer(undefined), "none named").not.toHaveProperty("raised");
		expect(answer("2"), "no count").toMatchObject({ raised: NO_RAISING });
	});

	// Council 000065: dropped as no act, such an answer's words were then
	// read as a talk and started a run, and its writer was told nothing.
	it("keeps an answer naming what is no count as an answer to no raising, its words dropped", () => {
		const want = "question@2026-11-12T06:00:00.000Z";
		for (const none of ["4", 0, -2, 2.5, {}]) {
			const read = steerFrom(
				JSON.stringify({
					act: "answer",
					want,
					value: "keep",
					raised: none,
					text: "hi",
				}),
				"f",
			);

			expect(read, `no count: ${JSON.stringify(none)}`).toMatchObject({
				act: "answer",
				want,
				given: { value: "keep" },
				raised: NO_RAISING,
				text: "",
			});
		}
	});
});
