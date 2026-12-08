import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	forgetRedirects,
	mendUnder,
	refusalUnder,
	sayUnder,
} from "../../../lib/guardian/apply.ts";
import {
	declareGuard,
	guardMode,
	listGuards,
	parseGuardSection,
	restoreSessionModes,
	selectorKeys,
	setConfiguredModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	isGuardReport,
	reportGuard,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";

beforeEach(() => {
	restoreSessionModes({});
	setConfiguredModes({});
	setGuardReportSink(undefined);
	forgetRedirects();
});

describe("resolving a guard's mode", () => {
	it("uses the guard's own default when nothing says otherwise", () => {
		declareGuard({
			name: "t-commit",
			class: "approval",
			description: "",
			defaultMode: "redirect",
		});

		expect(guardMode("t-commit")).toBe("redirect");
	});

	it("lets config beat the default and a session override beat config", () => {
		declareGuard({
			name: "t-pr",
			class: "approval",
			description: "",
			defaultMode: "redirect",
		});

		setConfiguredModes({ "t-pr": "block" });
		expect(guardMode("t-pr")).toBe("block");

		setSessionMode("t-pr", "off");
		expect(guardMode("t-pr")).toBe("off");
	});

	it("keeps a pinned guard at its default whatever a session or config says", () => {
		declareGuard({
			name: "t-post",
			class: "approval",
			description: "",
			defaultMode: "block",
			groups: ["t-send"],
			pinned: true,
		});

		setConfiguredModes({ all: "off", approval: "off", "t-post": "off" });
		setSessionMode("t-send", "redirect");
		setSessionMode("t-post", "off");
		const listed = listGuards().find((g) => g.declaration.name === "t-post");
		expect(guardMode("t-post"), "a setting lowered a pinned guard").toBe(
			"block",
		);
		expect(listed?.source, "the list doesn't say it's pinned").toBe("pinned");
	});

	it("prefers the most specific key within a layer", () => {
		declareGuard({
			name: "t-history",
			class: "safety",
			description: "",
			defaultMode: "redirect",
			groups: ["t-git"],
		});

		setConfiguredModes({ all: "off", safety: "redirect", "t-git": "block" });
		expect(guardMode("t-history")).toBe("block");

		setConfiguredModes({ all: "off", safety: "redirect" });
		expect(guardMode("t-history")).toBe("redirect");

		setConfiguredModes({ all: "off" });
		expect(guardMode("t-history")).toBe("off");
	});

	it("lets a broad session override beat a narrow config setting", () => {
		// The session is what somebody asked for just now; config is what
		// they set up once. Now wins.
		declareGuard({
			name: "t-issue",
			class: "approval",
			description: "",
			defaultMode: "redirect",
		});
		setConfiguredModes({ "t-issue": "block" });
		setSessionMode("all", "off");

		expect(guardMode("t-issue")).toBe("off");
	});

	it("keeps a guard nobody declared blocking, as it did before the policy", () => {
		expect(guardMode("t-never-declared")).toBe("block");
	});

	it("says where each mode came from", () => {
		declareGuard({
			name: "t-say",
			class: "approval",
			description: "",
			defaultMode: "redirect",
		});
		setSessionMode("t-say", "block");

		const said = listGuards().find((g) => g.declaration.name === "t-say");
		expect(said?.source).toBe("session");
	});
});

describe("a guard that follows others", () => {
	beforeEach(() => {
		declareGuard({
			name: "t-panel-a",
			class: "approval",
			description: "",
			defaultMode: "redirect",
		});
		declareGuard({
			name: "t-panel-b",
			class: "approval",
			description: "",
			defaultMode: "redirect",
		});
		declareGuard({
			name: "t-chain",
			class: "form",
			description: "",
			defaultMode: "block",
			follows: ["t-panel-a", "t-panel-b"],
		});
	});

	it("stays out of the way while nothing it serves asks a person", () => {
		// It splits chained commands so a panel can read one at a time.
		// With no panel asking there is nothing for it to protect, so it
		// only reports, rather than refusing a chain nobody will review.
		expect(guardMode("t-chain")).toBe("off");
	});

	it("blocks once anything it serves blocks", () => {
		setSessionMode("t-panel-b", "block");

		expect(guardMode("t-chain")).toBe("block");
	});

	it("takes a setting of its own over what it follows", () => {
		setSessionMode("t-panel-b", "block");
		setSessionMode("t-chain", "off");

		expect(guardMode("t-chain")).toBe("off");
	});

	it("does not loop when two guards follow each other", () => {
		declareGuard({
			name: "t-loop-a",
			class: "form",
			description: "",
			defaultMode: "block",
			follows: ["t-loop-b"],
		});
		declareGuard({
			name: "t-loop-b",
			class: "form",
			description: "",
			defaultMode: "block",
			follows: ["t-loop-a"],
		});

		expect(["block", "off"]).toContain(guardMode("t-loop-a"));
	});
});

describe("the keys a setting may use", () => {
	it("offers names, groups, classes and all", () => {
		declareGuard({
			name: "t-keyed",
			class: "form",
			description: "",
			defaultMode: "block",
			groups: ["t-keygroup"],
		});

		const keys = selectorKeys();
		for (const key of ["t-keyed", "t-keygroup", "form", "all"]) {
			expect(keys).toContain(key);
		}
	});
});

describe("the guards section of the package config", () => {
	it("reads no section as no settings", () => {
		expect(parseGuardSection(undefined)).toEqual({ ok: true, value: {} });
	});

	it("reads modes by key", () => {
		expect(
			parseGuardSection({ modes: { commit: "block", approval: "redirect" } }),
		).toEqual({ ok: true, value: { commit: "block", approval: "redirect" } });
	});

	it("reads the old report mode as off, which does what report did", () => {
		// Report let the call through and showed the person what it saw.
		// Off now does exactly that, so a config written for report keeps
		// behaving as its author meant.
		expect(parseGuardSection({ modes: { commit: "report" } })).toEqual({
			ok: true,
			value: { commit: "off" },
		});
	});

	it("reads the old report mode as off in a restored session", () => {
		declareGuard({
			name: "t-restored",
			class: "approval",
			description: "",
			defaultMode: "block",
		});
		restoreSessionModes({ "t-restored": "report" } as never);

		expect(guardMode("t-restored")).toBe("off");
	});

	it("refuses a mode it does not know rather than ignoring it", () => {
		const parsed = parseGuardSection({ modes: { commit: "ask" } });

		expect(parsed).toMatchObject({ ok: false });
		expect(!parsed.ok && parsed.error).toMatch(/modes\.commit/);
	});
});

describe("a refusal under the policy", () => {
	const refusal = { block: true as const, reason: "say it plainer" };

	beforeEach(() => {
		declareGuard({
			name: "t-prose",
			class: "form",
			description: "",
			defaultMode: "block",
		});
	});

	it("refuses when the guard blocks", () => {
		expect(refusalUnder("t-prose", refusal, "Prose")).toEqual(refusal);
	});

	it("refuses the first time under redirect, saying how to go ahead anyway", () => {
		// A call waved through unseen taught the agent nothing, so it made
		// the same mistake again. The refusal is what it learns from.
		setSessionMode("t-prose", "redirect");

		const first = refusalUnder("t-prose", refusal, "Prose");

		expect(first && "block" in first && first.reason).toMatch(
			/^say it plainer\n\n.*same call again, unchanged/s,
		);
	});

	it("lets the same call through when it comes back unchanged, as an override", () => {
		// A guard can be wrong. Making the same call again is the agent
		// saying it is sure, so a wrong guard cannot corner it, and the
		// report shows the person each time that happened.
		const seen: GuardReport[] = [];
		setGuardReportSink((report) => seen.push(report));
		setSessionMode("t-prose", "redirect");

		refusalUnder("t-prose", refusal, "Prose", "git commit -m x");
		const again = refusalUnder("t-prose", refusal, "Prose", "git commit -m x");

		expect(again).toBeUndefined();
		expect(seen).toEqual([
			{
				guard: "t-prose",
				kind: "refused",
				title: "Prose",
				body: "say it plainer",
			},
			{
				guard: "t-prose",
				kind: "overridden",
				title: "Prose",
				body: "say it plainer",
			},
		]);
	});

	it("refuses a changed call afresh", () => {
		setSessionMode("t-prose", "redirect");

		refusalUnder("t-prose", refusal, "Prose", "git commit -m x");

		expect(
			refusalUnder("t-prose", refusal, "Prose", "git commit -m y"),
		).toBeDefined();
	});

	it("knows a call again by the key it is given, when its reason moves between tries", () => {
		// A reason naming who is busy changes in seconds, while the call
		// and what it was refused for stay the same.
		setSessionMode("t-prose", "redirect");
		const busy = { block: true as const, reason: "EWUL44 (busy) is there" };
		const idle = { block: true as const, reason: "EWUL44 (idle) is there" };

		refusalUnder("t-prose", busy, "Prose", "same", "reboot:optimus");

		expect(
			refusalUnder("t-prose", idle, "Prose", "same", "reboot:optimus"),
		).toBeUndefined();
	});

	it("still tells a changed call from the first by its subject, under a key", () => {
		setSessionMode("t-prose", "redirect");

		refusalUnder("t-prose", refusal, "Prose", "first", "reboot:optimus");

		expect(
			refusalUnder("t-prose", refusal, "Prose", "second", "reboot:optimus"),
		).toBeDefined();
	});

	it("spends an override once, so the mistake made later is said again", () => {
		setSessionMode("t-prose", "redirect");

		refusalUnder("t-prose", refusal, "Prose", "same");
		refusalUnder("t-prose", refusal, "Prose", "same");

		expect(refusalUnder("t-prose", refusal, "Prose", "same")).toBeDefined();
	});

	it("counts each refusal it returns, under block and under redirect", () => {
		// What a guard stopped is counted beside what it let through, so a
		// guard that fires and saves nothing shows in its own log.
		const seen: GuardReport[] = [];
		setGuardReportSink((report) => seen.push(report));

		refusalUnder("t-prose", refusal, "Prose", "blocked");
		setSessionMode("t-prose", "redirect");
		refusalUnder("t-prose", refusal, "Prose", "redirected");

		expect(seen.map((report) => report.kind)).toEqual(["refused", "refused"]);
	});

	it("never lets a blocking guard's refusal through on a retry", () => {
		refusalUnder("t-prose", refusal, "Prose", "same");

		expect(refusalUnder("t-prose", refusal, "Prose", "same")).toEqual(refusal);
	});

	it("reports the reason and lets it through when the guard is off", () => {
		// Off is the person saying stay out of the way, not stay silent:
		// what the guard saw still reaches the transcript.
		const seen: GuardReport[] = [];
		setGuardReportSink((report) => seen.push(report));
		setSessionMode("t-prose", "off");

		expect(refusalUnder("t-prose", refusal, "Prose")).toBeUndefined();
		expect(seen).toEqual([
			{
				guard: "t-prose",
				kind: "waved",
				title: "Prose",
				body: "say it plainer",
			},
		]);
	});
});

describe("a guard that can mend the call itself", () => {
	const refusal = { block: true as const, reason: "unread" };

	beforeEach(() => {
		declareGuard({
			name: "t-mend",
			class: "safety",
			description: "mends what it can",
			defaultMode: "redirect",
		});
	});

	it("mends under redirect, reporting what it fixed and refusing nothing", () => {
		const seen: GuardReport[] = [];
		setGuardReportSink((report) => seen.push(report));

		expect(mendUnder("t-mend", refusal, "Write", () => "kept a copy")).toEqual({
			mended: "kept a copy",
		});
		expect(seen).toEqual([
			{ guard: "t-mend", kind: "fixed", title: "Write", body: "kept a copy" },
		]);
	});

	it("refuses under redirect when it can't mend", () => {
		const verdict = mendUnder("t-mend", refusal, "Write", () => undefined);

		expect(verdict.mended).toBeUndefined();
		expect(verdict.refusal?.reason).toMatch(/^unread\n\n/);
	});

	it("refuses under block without trying, and mends nothing off", () => {
		const mend = vi.fn(() => "kept a copy");
		setSessionMode("t-mend", "block");
		expect(mendUnder("t-mend", refusal, "Write", mend)).toEqual({ refusal });
		setSessionMode("t-mend", "off");
		expect(mendUnder("t-mend", refusal, "Write", mend)).toEqual({});
		expect(mend).not.toHaveBeenCalled();
	});

	it("passes a call with nothing to refuse untouched", () => {
		const mend = vi.fn(() => "kept a copy");

		expect(mendUnder("t-mend", undefined, "Write", mend)).toEqual({});
		expect(mend).not.toHaveBeenCalled();
	});

	it("lets a call run under redirect, reporting nothing until it is said", () => {
		// A guard with later checks behind it says only once they have
		// let the call through, or it reports a call that never ran.
		const seen: GuardReport[] = [];
		setGuardReportSink((report) => seen.push(report));

		const verdict = sayUnder("t-mend", refusal, "Write", "wrote past the path");

		expect(verdict.refusal).toBeUndefined();
		expect(seen, "before it is said").toEqual([]);
		expect(verdict.say?.()).toBe("wrote past the path");
		expect(seen).toEqual([
			{
				guard: "t-mend",
				kind: "said",
				title: "Write",
				body: "wrote past the path",
			},
		]);
	});

	it("refuses under block with nothing to say, and says nothing off", () => {
		setSessionMode("t-mend", "block");
		expect(sayUnder("t-mend", refusal, "Write", "wrote")).toEqual({ refusal });
		setSessionMode("t-mend", "off");
		expect(sayUnder("t-mend", refusal, "Write", "wrote")).toEqual({});
		expect(sayUnder("t-mend", undefined, "Write", "wrote")).toEqual({});
	});
});

describe("reports", () => {
	it("are dropped when nothing listens", () => {
		expect(() =>
			reportGuard({ guard: "t", kind: "shown", title: "x" }),
		).not.toThrow();
	});

	it("read back from stored data", () => {
		expect(
			isGuardReport({ guard: "commit", kind: "shown", title: "x" }),
			"a shown report reads back as one",
		).toBe(true);
		expect(
			isGuardReport({ guard: "commit", kind: "overridden", title: "x" }),
			"an overridden report reads back as one",
		).toBe(true);
		expect(
			isGuardReport({ guard: "commit", kind: "unanswered", title: "x" }),
			"a report of a panel nobody answered reads back as one, or it is never drawn",
		).toBe(true);
		expect(
			isGuardReport({ guard: "commit", kind: "maybe", title: "x" }),
			"a report of an unknown kind does not read back as one",
		).toBe(false);
	});
});
