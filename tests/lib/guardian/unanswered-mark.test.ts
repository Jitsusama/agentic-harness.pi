/**
 * The mark a session keeps in the launcher while it refuses calls for
 * a panel left unanswered: the panel's own want ends with the panel,
 * so without it a person at work elsewhere has nothing saying this
 * session needs them. It comes down when they are seen, not at the
 * next call (the third round on #2733).
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { approvalUnder } from "../../../lib/guardian/apply.ts";
import { declareGuard } from "../../../lib/guardian/policy.ts";
import { setGuardReportSink } from "../../../lib/guardian/report.ts";
import {
	resetUnanswered,
	settleUnanswered,
	TAKEN_BACK_AFTER_MS,
} from "../../../lib/guardian/unanswered.ts";
import {
	comeBack,
	goAway,
	hearLines,
	resetAway,
	sawTyping,
} from "../../../lib/internal/away/state.ts";
import { sessionWants } from "../../../lib/internal/session/wants.ts";
import { watchKeys } from "../../../lib/ui/dock.ts";

const GUARD = "t-mark";
const MINUTE = 60_000;
const FOCUS_LEAVING = "\x1b[O";

/** Stops the window's watch. */
let unwatch: () => void;
/** What the terminal sends the session's window. */
let heardInWindow: (data: string) => unknown;

/** Cases run, each a day on: the window's last key outlives a case. */
let cases = 0;

beforeEach(() => {
	vi.useFakeTimers();
	cases += 1;
	vi.setSystemTime(Date.UTC(2031, 5, cases));
	vi.stubEnv("MYCELIUM_WORKER_SOCKET", undefined);
	resetAway();
	setGuardReportSink(() => {});
	declareGuard({
		name: GUARD,
		class: "approval",
		description: "",
		defaultMode: "block",
	});
	// As away mode and the panel lifecycle do at a session's start.
	hearLines();
	unwatch = watchKeys(
		{
			hasUI: true,
			ui: {
				onTerminalInput: (heard: (data: string) => unknown) => {
					heardInWindow = heard;
					return () => {};
				},
			},
		} as unknown as ExtensionContext,
		settleUnanswered,
	);
});

afterEach(() => {
	unwatch();
	vi.useRealTimers();
	vi.unstubAllEnvs();
	setGuardReportSink(undefined);
	resetUnanswered();
	resetAway();
});

/** Asks under the guard with a panel nobody answers. */
function asked(): Promise<unknown> {
	const approval = approvalUnder(GUARD, "Send", () => "hi");
	if (approval.kind !== "ask") throw new Error(`it ${approval.kind}, not ask`);
	return approval.asked((closer) => {
		closer.shown?.();
		return new Promise<null>((resolve) => {
			closer.signal.addEventListener("abort", () => resolve(null));
		});
	});
}

/** A panel raised and left for its ten minutes. */
async function leftUnanswered(): Promise<void> {
	const first = asked();
	await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);
	await first;
}

/** Whether the launcher is told this session waits on the person. */
const marked = () => sessionWants().stands?.("approval");

describe("a session refusing calls for a panel left unanswered", () => {
	it("stays marked as wanting the person for as long as it refuses", async () => {
		expect(marked(), "before any panel").toBe(false);
		await leftUnanswered();
		expect(marked(), "its panel's own want ended with the panel").toBe(true);

		await asked();

		expect(marked(), "after a call it refused").toBe(true);
	});

	it.each([
		["a key is pressed in the window", () => heardInWindow("a")],
		["they type a line", () => sawTyping(new Date())],
		[
			"they end an absence, wherever they said so",
			() => {
				goAway("finish the plan");
				comeBack();
			},
		],
	])("loses the mark once %s, before any call asks again", async (_, seen) => {
		await leftUnanswered();
		await vi.advanceTimersByTimeAsync(MINUTE);

		seen();

		expect(marked(), "with them back").toBe(false);
	});

	// A session that reloads onto this code keeps an older copy's wants,
	// which can't raise one beneath (the second round on #2751).
	it("is marked, and loses the mark, where its wants are an older copy's", async () => {
		const wants = sessionWants() as { raiseBeneath?: unknown };
		const beneath = wants.raiseBeneath;
		wants.raiseBeneath = undefined;
		try {
			await leftUnanswered();
			expect(marked(), "raised the older way").toBe(true);

			await vi.advanceTimersByTimeAsync(MINUTE);
			sawTyping(new Date());

			expect(marked(), "with them back").toBe(false);
		} finally {
			wants.raiseBeneath = beneath;
		}
	});

	it("keeps the mark for what the window hears that is no person", async () => {
		await leftUnanswered();
		await vi.advanceTimersByTimeAsync(MINUTE);

		heardInWindow(FOCUS_LEAVING);

		expect(marked(), "focus leaving is nobody arriving").toBe(true);
	});

	it("keeps the mark for a line typed before the panel went unanswered", async () => {
		const first = asked();
		await vi.advanceTimersByTimeAsync(MINUTE);
		sawTyping(new Date());
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);
		await first;

		expect(marked(), "an earlier line is nobody back").toBe(true);
	});

	// Words from the launcher count from when they were written, and a
	// session parked or restarting takes them late.
	it("keeps the mark for words written before the panel went unanswered and taken after", async () => {
		await leftUnanswered();
		await vi.advanceTimersByTimeAsync(MINUTE);

		sawTyping(new Date(Date.now() - 20 * MINUTE));

		expect(marked(), "words from before are nobody back").toBe(true);
	});
});
