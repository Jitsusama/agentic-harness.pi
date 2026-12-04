/**
 * A session nothing watches: no window's keys and no line listened for.
 * The person could never be seen there, so a panel left unanswered
 * refuses nothing after it; each call asks, and waits its own ten
 * minutes (the third round on #2733).
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { approvalUnder } from "../../../lib/guardian/apply.ts";
import { declareGuard } from "../../../lib/guardian/policy.ts";
import { setGuardReportSink } from "../../../lib/guardian/report.ts";
import {
	resetUnanswered,
	TAKEN_BACK_AFTER_MS,
} from "../../../lib/guardian/unanswered.ts";
import { hearLines, resetAway } from "../../../lib/internal/away/state.ts";
import { sessionWants } from "../../../lib/internal/session/wants.ts";
import { keysWatched, watchKeys } from "../../../lib/ui/dock.ts";
import type { PromptCloser } from "../../../lib/ui/types.ts";

const GUARD = "t-unseen";

/** Stops the window's watch a case started. */
let unwatch: (() => void) | undefined;

/** Watches a window that hears nothing, as the panel lifecycle does. */
function watchWindow(): void {
	unwatch = watchKeys({
		hasUI: true,
		ui: { onTerminalInput: () => () => {} },
	} as unknown as ExtensionContext);
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(Date.UTC(2031, 5, 1));
	vi.stubEnv("MYCELIUM_WORKER_SOCKET", undefined);
	setGuardReportSink(() => {});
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
	resetUnanswered();
	resetAway();
	unwatch?.();
	unwatch = undefined;
});

/** Asks under the guard with a panel nobody answers, and says what it was given. */
function asked(): { closer?: PromptCloser; answer: Promise<unknown> } {
	const approval = approvalUnder(GUARD, "Send", () => "hi");
	if (approval.kind !== "ask") throw new Error(`it ${approval.kind}, not ask`);
	const made: { closer?: PromptCloser; answer: Promise<unknown> } = {
		answer: Promise.resolve(),
	};
	made.answer = approval.asked((closer) => {
		made.closer = closer;
		closer.shown?.();
		return new Promise<null>((resolve) => {
			closer.signal.addEventListener("abort", () => resolve(null));
		});
	});
	return made;
}

describe("a panel left unanswered where nothing could see the person", () => {
	it("is taken back all the same, and the next call's panel is shown", async () => {
		const first = asked();
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);
		expect(await first.answer).toEqual({
			takenBack: expect.stringContaining("nobody answered its panel"),
		});

		const second = asked();

		expect(second.closer, "refused with no way to be seen").toBeDefined();
		expect(second.closer?.signal.aborted, "its panel taken down").toBe(false);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);
		expect(await second.answer).toEqual({
			takenBack: expect.stringContaining("nobody answered its panel"),
		});
	});

	it("marks the session as wanting nobody, since it refuses nothing", async () => {
		const first = asked();
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);
		await first.answer;

		expect(sessionWants().stands?.("approval"), "marked for nobody").toBe(
			false,
		);
	});
});

describe("a panel left unanswered where one thing alone could see the person", () => {
	it.each([
		["its window's keys are watched", watchWindow],
		["its lines are listened for", hearLines],
	])("refuses the next call where %s", async (_, seenBy) => {
		seenBy();
		const first = asked();
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);
		await first.answer;

		const second = asked();

		expect(await second.answer).toEqual({
			takenBack: expect.stringContaining("hasn't been seen here since"),
		});
		expect(second.closer, "a panel for nobody").toBeUndefined();
	});

	// The second round on #2751: the lines half of this had a case, the
	// keys half none.
	it("counts no watch of a window pi draws to no terminal", () => {
		unwatch = watchKeys({
			hasUI: true,
			mode: "rpc",
			ui: { onTerminalInput: () => () => {} },
		} as unknown as ExtensionContext);

		expect(keysWatched(), "an rpc session's watch").toBe(false);
	});

	it("asks again once its lines are no longer listened for", async () => {
		hearLines();
		const first = asked();
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);
		await first.answer;
		hearLines(false);

		expect(asked().closer, "refused with no way to be seen").toBeDefined();
	});

	it("asks again once the window's watch has stopped", async () => {
		watchWindow();
		const first = asked();
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);
		await first.answer;
		unwatch?.();

		expect(asked().closer, "refused with no way to be seen").toBeDefined();
	});
});
