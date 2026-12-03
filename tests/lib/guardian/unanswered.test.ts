import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { approvalUnder, askedUnguarded } from "../../../lib/guardian/apply.ts";
import {
	declareGuard,
	restoreSessionModes,
	setConfiguredModes,
} from "../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import {
	type AskInTime,
	askInTime,
	TAKEN_BACK_AFTER_MS,
} from "../../../lib/guardian/unanswered.ts";
import {
	comeBack,
	goAway,
	heldCalls,
	resetAway,
} from "../../../lib/internal/away/state.ts";
import type { PromptCloser } from "../../../lib/ui/types.ts";

const GUARD = "t-send";
const MINUTE = 60 * 1000;

let reports: GuardReport[];

beforeEach(() => {
	vi.useFakeTimers();
	// A room's refusals say more; these are a desk's but where a case says.
	vi.stubEnv("MYCELIUM_WORKER_SOCKET", undefined);
	restoreSessionModes({});
	setConfiguredModes({});
	resetAway();
	reports = [];
	setGuardReportSink((report) => reports.push(report));
	declareGuard({
		name: GUARD,
		class: "approval",
		description: "",
		defaultMode: "block",
	});
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
	setGuardReportSink(undefined);
	resetAway();
});

/** The asker a blocking guard gives while the person is here. */
function asker(): AskInTime {
	const approval = approvalUnder(GUARD, "Send", () => "hi");
	if (approval.kind !== "ask") throw new Error(`it ${approval.kind}, not ask`);
	return approval.asked;
}

/** A panel on screen: the closer it was given, and how to answer it. */
interface Panel {
	closer(): PromptCloser;
	answer(value: string | null): void;
}

/**
 * A panel as the prompts are: it answers what it is told to, and null,
 * as Escape does, once its closer fires.
 */
function panel(): Panel & {
	show(closer: PromptCloser): Promise<string | null>;
} {
	let given: PromptCloser | undefined;
	let settle: (value: string | null) => void = () => {};
	return {
		show(closer) {
			given = closer;
			return new Promise((resolve) => {
				settle = resolve;
				closer.signal.addEventListener("abort", () => resolve(null));
			});
		},
		closer() {
			if (!given) throw new Error("the panel was never shown");
			return given;
		},
		answer: (value) => settle(value),
	};
}

describe("an approval panel the person answers", () => {
	it("answers what they picked, and reports nothing more", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		shown.answer("enter");

		expect(await asked).toEqual({ answer: "enter" });
		expect(reports, "nothing was held").toEqual([]);
	});

	it("answers their Escape as an answer, not as a panel taken back", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		shown.answer(null);

		expect(await asked).toEqual({ answer: null });
	});

	it("leaves no timer behind once it is answered", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		shown.answer("enter");
		await asked;

		expect(vi.getTimerCount(), "timers still set").toBe(0);
	});
});

describe("an approval panel nobody answers", () => {
	it("stands for ten minutes", async () => {
		const shown = panel();
		void asker()(shown.show);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS - 1);

		expect(TAKEN_BACK_AFTER_MS).toBe(10 * MINUTE);
		expect(shown.closer().signal.aborted, "taken back early").toBe(false);
	});

	it("is taken back then, and its call held with why", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		expect(shown.closer().signal.aborted, "still on screen").toBe(true);
		const outcome = await asked;
		if (!("held" in outcome)) throw new Error("it answered");
		expect(outcome.held).toContain(
			"Not done (Send): the t-send guard asked the person, and nobody answered its panel in ten minutes, so it was taken back. Nothing was sent.",
		);
		expect(outcome.held).toContain(
			"Do not make the call again until the person shows they are here",
		);
	});

	it("says so in its record and in the guard's report", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);
		await asked;

		expect(shown.closer().verdict).toContain(
			"taken back, unanswered for ten minutes",
		);
		expect(reports).toEqual([
			{ guard: GUARD, kind: "held", title: "Send, unanswered", body: "hi" },
		]);
	});

	it("keeps nothing for a return nobody left for", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);
		await asked;

		expect(heldCalls(), "held for an absence").toEqual([]);
	});

	it("asks for no keeping at all, since nobody left", async () => {
		const kept = vi.fn(() => "Held as #1");
		const shown = panel();
		const asked = askInTime({ title: "Send", heldAway: kept })(shown.show);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		expect(await asked).toMatchObject({
			held: expect.stringContaining("nobody answered its panel"),
		});
		expect(kept).not.toHaveBeenCalled();
	});

	it("is never approved by an answer that crosses its taking back", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);
		shown.answer("enter");

		expect(await asked).not.toHaveProperty("answer");
	});

	it("tells a session on a room to tell its orchestrator", async () => {
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", "/run/mycelium/worker.sock");
		const shown = panel();
		const asked = asker()(shown.show);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		expect(await asked).toMatchObject({
			held: expect.stringContaining("tell your orchestrator in one line"),
		});
	});
});

describe("an approval panel the person is reading", () => {
	it("starts its ten minutes again at each key they press", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		await vi.advanceTimersByTimeAsync(9 * MINUTE);
		shown.closer().touched?.();
		await vi.advanceTimersByTimeAsync(9 * MINUTE);

		expect(
			shown.closer().signal.aborted,
			"taken back 18 minutes in, 9 after a key",
		).toBe(false);

		await vi.advanceTimersByTimeAsync(MINUTE);
		expect(await asked, "ten minutes after the last key").toHaveProperty(
			"held",
		);
	});
});

describe("an approval panel standing when its session goes away", () => {
	it("is taken back at once, and its call held for their return", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		goAway("finish the plan");

		expect(shown.closer().signal.aborted, "still on screen").toBe(true);
		const outcome = await asked;
		if (!("held" in outcome)) throw new Error("it answered");
		expect(outcome.held).toContain("Held as #1 (Send): the user is away");
		expect(heldCalls().map((call) => call.title)).toEqual(["Send"]);
		expect(shown.closer().verdict).toContain("taken back, the person away");
	});

	it("stops listening for it once it is answered", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		shown.answer("enter");
		await asked;
		goAway();

		expect(heldCalls(), "a call that ran was held").toEqual([]);
		expect(shown.closer().signal.aborted, "an answered panel closed").toBe(
			false,
		);
	});

	it("isn't kept for a return they have already made", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		goAway("finish the plan");
		comeBack();

		expect(await asked).toMatchObject({
			held: expect.stringContaining(
				"the person went away while its panel stood",
			),
		});
		expect(heldCalls(), "held with nobody away").toEqual([]);
	});
});

describe("a gate that names no guard", () => {
	it("is taken back unanswered too, and reports nothing", async () => {
		const shown = panel();
		const asked = askedUnguarded("Post Remark")(shown.show);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		expect(await asked).toMatchObject({
			held: expect.stringContaining(
				"Not done (Post Remark): its gate asked the person, and nobody answered its panel in ten minutes",
			),
		});
		expect(reports).toEqual([]);
	});

	it("says the person went away, where that took it back", async () => {
		const shown = panel();
		const asked = askedUnguarded("Post Remark")(shown.show);
		goAway();

		expect(await asked).toMatchObject({
			held: expect.stringContaining(
				"the person went away while its panel stood",
			),
		});
	});
});
