import { describe, expect, it } from "vitest";
import { answerText } from "../../../extensions/secret-run-workflow/index.ts";

describe("what the agent hears of an answer", () => {
	it("says a yes's exit and masked output", () => {
		const text = answerText({
			state: "ran",
			exit: 0,
			output: "SECRET 12",
			cut: true,
			why: "",
		});

		expect(text).toContain("exited 0");
		expect(text).toContain("SECRET 12");
		expect(text).toContain("cut at its cap");
	});

	it("says a run stopped at its limit", () => {
		expect(
			answerText({
				state: "ran",
				exit: null,
				why: "stopped at the time limit",
			}),
		).toContain("stopped at its time limit");
	});

	it("says a no, and not to ask again", () => {
		const text = answerText({ state: "refused", why: "refused by Joel" });

		expect(text).toContain("Joel said no");
		expect(text).toContain("Don't ask again");
	});

	it("says a refusal at home before Joel saw a line as that, not as his no", () => {
		const text = answerText({
			state: "refused",
			why: "refused before it reached Joel: its command names gcloud, which changes a cloud",
		});

		expect(text).toBe(
			"The ask was refused before it reached Joel: its command names gcloud, which changes a cloud. Joel saw nothing of it.",
		);
	});

	it("says any other end and that nothing ran", () => {
		expect(
			answerText({ state: "expired", why: "nobody answered in 10 minutes" }),
		).toBe(
			"The ask ended expired: nobody answered in 10 minutes. Nothing ran.",
		);
	});

	it("says an ask home never filed as one Joel never saw", () => {
		expect(
			answerText({ state: "unasked", why: "the filing printed nothing" }),
		).toBe(
			"The ask never reached Joel: the filing printed nothing. Nothing ran.",
		);
	});

	it("doesn't say nothing ran of a stop, which can come after Joel's yes", () => {
		const text = answerText({
			state: "stopped",
			why: "stopped once Joel had said yes, with its command running; how that ended isn't known",
		});

		expect(text).toBe(
			"The ask ended stopped: stopped once Joel had said yes, with its command running; how that ended isn't known.",
		);
	});
});
