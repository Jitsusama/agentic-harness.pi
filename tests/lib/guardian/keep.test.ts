import { beforeEach, describe, expect, it, vi } from "vitest";
import { forgetRedirects, keepUnder } from "../../../lib/guardian/apply.ts";
import {
	declareGuard,
	restoreSessionModes,
	setConfiguredModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";

const refused = {
	title: "Thrown Away",
	reason: "this can't be brought back",
	gives: "What this gives: no work goes with no copy kept.",
	blocked: "Switch the guard off to run it as it is.",
};
const copy = {
	call: "keep && throw",
	title: "Keeps a copy first",
	body: "a copy is kept before it runs",
};

let seen: GuardReport[] = [];
beforeEach(() => {
	restoreSessionModes({});
	setConfiguredModes({});
	forgetRedirects();
	seen = [];
	setGuardReportSink((report) => seen.push(report));
	declareGuard({
		name: "t-keep",
		class: "safety",
		description: "keeps a copy where it can",
		defaultMode: "redirect",
	});
});

describe("a guard over what can't be brought back", () => {
	it("sends the call that keeps a copy under redirect, the person shown it", () => {
		expect(keepUnder("t-keep", refused, () => copy)).toEqual({
			kept: "keep && throw",
		});
		expect(seen).toEqual([
			{
				guard: "t-keep",
				kind: "fixed",
				title: "Keeps a copy first",
				body: "a copy is kept before it runs",
			},
		]);
	});

	it("refuses every time under redirect where no copy can be kept, saying what that gives", () => {
		const first = keepUnder("t-keep", refused, () => undefined);
		const second = keepUnder("t-keep", refused, () => undefined);

		expect(first).toEqual({
			refusal: {
				block: true,
				reason:
					"this can't be brought back\nWhat this gives: no work goes with no copy kept.",
			},
		});
		// Sent again it would lose the same work: a repeat is no yes.
		expect(second).toEqual(first);
		expect(seen.map(({ kind, title }) => [kind, title])).toEqual([
			["refused", "Thrown Away"],
			["refused", "Thrown Away"],
		]);
	});

	it("refuses under block without trying to keep, naming the way past", () => {
		const keep = vi.fn(() => copy);
		setSessionMode("t-keep", "block");

		expect(keepUnder("t-keep", refused, keep)).toEqual({
			refusal: {
				block: true,
				reason:
					"this can't be brought back\nSwitch the guard off to run it as it is.",
			},
		});
		expect(keep).not.toHaveBeenCalled();
		expect(seen.map(({ kind }) => kind)).toEqual(["refused"]);
	});

	it("lets the call run as written once switched off, the person told", () => {
		const keep = vi.fn(() => copy);
		setSessionMode("t-keep", "off");

		expect(keepUnder("t-keep", refused, keep)).toEqual({});
		expect(keep).not.toHaveBeenCalled();
		expect(seen).toEqual([
			{
				guard: "t-keep",
				kind: "waved",
				title: "Thrown Away",
				body: "this can't be brought back",
			},
		]);
	});
});
