import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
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
	resetUnanswered,
	TAKEN_BACK_AFTER_MS,
} from "../../../lib/guardian/unanswered.ts";
import {
	comeBack,
	goAway,
	heldCalls,
	resetAway,
	sawTyping,
} from "../../../lib/internal/away/state.ts";
import { watchKeys } from "../../../lib/ui/dock.ts";
import type { PromptCloser } from "../../../lib/ui/types.ts";

const GUARD = "t-send";
const MINUTE = 60 * 1000;

let reports: GuardReport[];
/** Every panel a case showed, answered when it ends so none lingers. */
let panels: Panel[];
/** How many cases have started. */
let cases = 0;

beforeEach(() => {
	vi.useFakeTimers();
	// The window's last key outlives a case, so each starts a day after
	// the one before, where a key pressed in that one is long past.
	cases += 1;
	vi.setSystemTime(Date.UTC(2031, 0, cases));
	panels = [];
	// A room's refusals say more; these are a desk's but where a case says.
	vi.stubEnv("MYCELIUM_WORKER_SOCKET", undefined);
	restoreSessionModes({});
	setConfiguredModes({});
	resetAway();
	resetUnanswered();
	reports = [];
	setGuardReportSink((report) => reports.push(report));
	declareGuard({
		name: GUARD,
		class: "approval",
		description: "",
		defaultMode: "block",
	});
});

afterEach(async () => {
	// A panel left standing would hear the next case's going away.
	for (const one of panels) one.answer(null);
	await vi.advanceTimersByTimeAsync(0);
	vi.useRealTimers();
	vi.unstubAllEnvs();
	setGuardReportSink(undefined);
	resetAway();
	resetUnanswered();
});

/** The asker a blocking guard gives while the person is here. */
function asker(): AskInTime {
	const approval = approvalUnder(GUARD, "Send", () => "hi");
	if (approval.kind !== "ask") throw new Error(`it ${approval.kind}, not ask`);
	return approval.asked;
}

/** A panel: the closer it was given, and how to answer it. */
interface Panel {
	show(closer: PromptCloser): Promise<string | null>;
	closer(): PromptCloser;
	answer(value: string | null): void;
	/** Gives a panel that waited its turn the screen. */
	reach(): void;
}

/**
 * A panel as the prompts are: it says when it has the screen, answers
 * what it is told to, and null, as Escape does, once its closer fires.
 * One that is `waiting` stands behind another until it is reached.
 */
function panel(waiting?: "waiting"): Panel {
	let given: PromptCloser | undefined;
	let settle: (value: string | null) => void = () => {};
	const made: Panel = {
		show(closer) {
			given = closer;
			return new Promise((resolve) => {
				settle = resolve;
				closer.signal.addEventListener("abort", () => resolve(null));
				if (waiting === undefined) closer.shown?.();
			});
		},
		closer() {
			if (!given) throw new Error("the panel was never shown");
			return given;
		},
		answer: (value) => settle(value),
		reach: () => given?.shown?.(),
	};
	panels.push(made);
	return made;
}

/** A key pressed in the session's window, beside any panel. */
function pressKeyInWindow(): void {
	let hear: (data: string) => unknown = () => undefined;
	const stop = watchKeys({
		hasUI: true,
		ui: {
			onTerminalInput: (heard: (data: string) => unknown) => {
				hear = heard;
				return () => {};
			},
		},
	} as unknown as ExtensionContext);
	hear("a");
	stop();
}

/** A panel left alone until it is taken back. */
async function leftUnanswered(): Promise<void> {
	const asked = asker()(panel().show);
	await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);
	await asked;
	reports = [];
}

describe("an approval panel the person answers", () => {
	it("answers what they picked, and reports nothing more", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		shown.answer("enter");

		expect(await asked).toEqual({ answer: "enter" });
		expect(reports, "nothing was refused").toEqual([]);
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

	it("is taken back then, and its call refused with why", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		expect(shown.closer().signal.aborted, "still on screen").toBe(true);
		const outcome = await asked;
		if (!("takenBack" in outcome)) throw new Error("it answered");
		expect(outcome.takenBack).toContain(
			"Not done (Send): the t-send guard asked the person, and nobody answered its panel in ten minutes, so it was taken back. Nothing was sent.",
		);
		expect(outcome.takenBack).toContain(
			"Do not make the call again until the person shows they are here",
		);
	});

	it("says so in its record and in the guard's report, which promises no hold", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);
		await asked;

		expect(shown.closer().verdict).toContain(
			"taken back, unanswered for ten minutes",
		);
		expect(reports).toEqual([
			{ guard: GUARD, kind: "unanswered", title: "Send", body: "hi" },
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
			takenBack: expect.stringContaining("nobody answered its panel"),
		});
		expect(kept).not.toHaveBeenCalled();
	});

	it("is never approved by an answer that crosses its taking back", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		// The answer is given, and the time runs out before it is taken.
		shown.answer("enter");
		vi.advanceTimersByTime(TAKEN_BACK_AFTER_MS);

		expect(await asked).toEqual({
			takenBack: expect.stringContaining("nobody answered its panel"),
		});
	});

	it("stays unanswered, and unheld, when the session goes away as it is taken back", async () => {
		const asked = asker()(panel().show);
		vi.advanceTimersByTime(TAKEN_BACK_AFTER_MS);
		goAway("finish the plan");

		expect(await asked).toEqual({
			takenBack: expect.stringContaining(
				"nobody answered its panel in ten minutes",
			),
		});
		expect(heldCalls(), "held for a going that came after").toEqual([]);
	});

	it("tells a session on a room to tell its orchestrator", async () => {
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", "/run/mycelium/worker.sock");
		const shown = panel();
		const asked = asker()(shown.show);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		expect(await asked).toMatchObject({
			takenBack: expect.stringContaining("tell your orchestrator in one line"),
		});
	});
});

describe("an approval panel that waits its turn behind another", () => {
	it("isn't taken back for the time it waited", async () => {
		const queued = panel("waiting");
		void asker()(queued.show);
		await vi.advanceTimersByTimeAsync(3 * TAKEN_BACK_AFTER_MS);

		expect(queued.closer().signal.aborted, "taken back unseen").toBe(false);
	});

	it("stands its ten minutes from when it has the screen", async () => {
		const queued = panel("waiting");
		const asked = asker()(queued.show);
		await vi.advanceTimersByTimeAsync(9 * MINUTE);
		queued.reach();
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS - 1);

		expect(queued.closer().signal.aborted, "taken back early").toBe(false);

		await vi.advanceTimersByTimeAsync(1);
		expect(await asked, "ten minutes on screen").toHaveProperty("takenBack");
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
			"takenBack",
		);
	});

	it("stands while they type beside it, in the editor it is docked over", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		await vi.advanceTimersByTimeAsync(9 * MINUTE);
		pressKeyInWindow();
		await vi.advanceTimersByTimeAsync(10 * MINUTE - 1);

		expect(
			shown.closer().signal.aborted,
			"taken back within ten minutes of a key in its window",
		).toBe(false);

		await vi.advanceTimersByTimeAsync(1);
		expect(await asked, "ten minutes after that key").toHaveProperty(
			"takenBack",
		);
	});

	it("takes a key stamped ahead of the clock, as one set back leaves it, for no key", async () => {
		pressKeyInWindow();
		vi.setSystemTime(Date.now() - 60 * MINUTE);
		const asked = asker()(panel().show);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		expect(
			await asked,
			"stood for the hour the clock went back",
		).toHaveProperty("takenBack");
	});
});

describe("a call that would ask, after a panel went unanswered", () => {
	it("is refused at once, its panel never shown", async () => {
		await leftUnanswered();
		const show = vi.fn(panel().show);

		expect(await asker()(show)).toEqual({
			takenBack: expect.stringContaining(
				"Not done (Send): the t-send guard didn't ask: a panel here went unanswered for ten minutes, and nobody has pressed a key or typed a line since. Nothing was sent.",
			),
		});
		expect(show, "a panel for nobody").not.toHaveBeenCalled();
		expect(reports).toEqual([
			{
				guard: GUARD,
				kind: "unanswered",
				title: "Send, not shown: nobody here since the last went unanswered",
				body: "hi",
			},
		]);
	});

	it("has its panel taken back as it gets the screen, where it was waiting", async () => {
		const first = panel();
		const queued = panel("waiting");
		void asker()(first.show);
		const asked = asker()(queued.show);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);
		queued.reach();

		expect(await asked).toEqual({
			takenBack: expect.stringContaining("the t-send guard didn't ask"),
		});
		expect(queued.closer().verdict).toContain(
			"nobody here since the last went unanswered",
		);
	});

	it("asks again once a key is pressed in the window", async () => {
		await leftUnanswered();
		await vi.advanceTimersByTimeAsync(MINUTE);
		pressKeyInWindow();
		const shown = panel();
		void asker()(shown.show);

		expect(shown.closer().signal.aborted, "refused with them there").toBe(
			false,
		);
	});

	it("asks again once the person types a line", async () => {
		await leftUnanswered();
		await vi.advanceTimersByTimeAsync(MINUTE);
		sawTyping(new Date());
		const shown = panel();
		void asker()(shown.show);

		expect(shown.closer().signal.aborted, "refused with them there").toBe(
			false,
		);
	});

	it("is refused still for a key pressed before the panel went unanswered", async () => {
		pressKeyInWindow();
		await vi.advanceTimersByTimeAsync(MINUTE);
		await leftUnanswered();
		const show = vi.fn(panel().show);
		await asker()(show);

		expect(show, "a panel for nobody").not.toHaveBeenCalled();
	});
});

describe("an approval panel standing when its session goes away", () => {
	it("is taken back at once, and its call held for their return", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		goAway("finish the plan");

		expect(shown.closer().signal.aborted, "still on screen").toBe(true);
		const outcome = await asked;
		if (!("takenBack" in outcome)) throw new Error("it answered");
		expect(outcome.takenBack).toContain("Held as #1 (Send): the user is away");
		expect(heldCalls().map((call) => call.title)).toEqual(["Send"]);
		expect(shown.closer().verdict).toContain("taken back, the person away");
		expect(reports.map((report) => report.kind)).toEqual(["held"]);
	});

	it("is held, not approved, by an answer that crosses their going", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		shown.answer("enter");
		goAway("finish the plan");

		expect(await asked).toEqual({
			takenBack: expect.stringContaining("Held as #1 (Send)"),
		});
	});

	it("is held without a panel when they are away as it is asked for", async () => {
		const asked = asker();
		goAway("finish the plan");
		const show = vi.fn(panel().show);

		expect(await asked(show)).toEqual({
			takenBack: expect.stringContaining("Held as #1 (Send)"),
		});
		expect(show, "a panel for nobody").not.toHaveBeenCalled();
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

	it("isn't kept for a return they have already made, and says no hold", async () => {
		const shown = panel();
		const asked = asker()(shown.show);
		goAway("finish the plan");
		comeBack();

		expect(await asked).toMatchObject({
			takenBack: expect.stringContaining(
				"they went away while its panel stood",
			),
		});
		expect(heldCalls(), "held with nobody away").toEqual([]);
		expect(reports).toEqual([
			{
				guard: GUARD,
				kind: "unanswered",
				title: "Send, the person away",
				body: "hi",
			},
		]);
	});
});

describe("a gate that names no guard", () => {
	it("is taken back unanswered too, and reports nothing", async () => {
		const shown = panel();
		const asked = askedUnguarded("Post Remark")(shown.show);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		expect(await asked).toMatchObject({
			takenBack: expect.stringContaining(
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
			takenBack: expect.stringContaining(
				"they went away while its panel stood",
			),
		});
	});
});
