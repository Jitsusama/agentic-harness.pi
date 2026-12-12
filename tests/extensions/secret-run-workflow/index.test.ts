import { describe, expect, it } from "vitest";
import {
	answerText,
	noKept,
} from "../../../extensions/secret-run-workflow/index.ts";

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

		expect(text).toBe(
			"Joel said no. Don't ask again for this; say in words what you need it for, or do the work another way.",
		);
	});

	// Until 12 December 2026 every refusal but one made on the way home
	// was told as "Joel said no (WHY)", so the daemon's own refusal of an
	// ask he never saw stopped work on a word he never gave.
	it.each([
		["an item the daemon doesn't list", "not listed"],
		["a manager that isn't running", "1Password isn't running"],
		["what is no ask", "not an ask: it names no item"],
	])("says the daemon's refusal of %s as one Joel never saw", (_what, why) => {
		const text = answerText({ state: "refused", why });

		expect(text).toBe(
			`The ask was refused before it reached Joel: ${why}. Joel saw nothing of it.`,
		);
	});

	it("says a refusal with no why as one Joel never saw, and that none was given", () => {
		const text = answerText({ state: "refused", why: "" });

		expect(text).toBe(
			"The ask was refused before it reached Joel, and what refused it said nothing of why. Joel saw nothing of it. Tell your orchestrator, as a finding, that a secret ask was refused with no reason given.",
		);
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

describe("what a session holds for the hour", () => {
	const WHAT = '["op://Work/Registry/token",["true"]]';

	it("keeps Joel's own no to what was asked, from when it was answered", () => {
		expect(
			noKept({ state: "refused", why: "refused by Joel" }, WHAT, 1_000),
		).toEqual({ what: WHAT, at: 1_000 });
	});

	it.each([
		["the daemon's refusal, unseen by him", "refused", "not listed"],
		[
			"a refusal on the way to his machine",
			"refused",
			"refused before it reached Joel: nothing answers asks here",
		],
		["a refusal that says nothing of why", "refused", ""],
		["an ask that ran", "ran", ""],
		["an ask that ran out", "expired", "nobody answered in 10 minutes"],
	])("keeps nothing for %s", (_what, state, why) => {
		expect(noKept({ state, why }, WHAT, 1_000)).toBeUndefined();
	});
});
