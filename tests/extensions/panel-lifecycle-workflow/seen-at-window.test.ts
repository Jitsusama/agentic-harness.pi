/**
 * The window's watch is what sees the person at a session: it says that
 * the window is watched, and tells what a panel left unanswered began
 * that somebody is there, at the key and not at the next call.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import panelLifecycle from "../../../extensions/panel-lifecycle-workflow/index.ts";
import { withSession } from "../../../lib/core/session/index.ts";
import { approvalUnder } from "../../../lib/guardian/apply.ts";
import { declareGuard } from "../../../lib/guardian/policy.ts";
import { setGuardReportSink } from "../../../lib/guardian/report.ts";
import {
	resetUnanswered,
	TAKEN_BACK_AFTER_MS,
} from "../../../lib/guardian/unanswered.ts";
import { sessionWants } from "../../../lib/internal/session/wants.ts";
import { keysWatched } from "../../../lib/ui/dock.ts";
import { installTestHost } from "../../support/session-host.ts";

const GUARD = "t-window";

type Handler = (event: unknown, ctx: unknown) => unknown;

/** The extension on a window, and what that window is made to hear. */
function activate() {
	const handlers = new Map<string, Handler>();
	let hear: (data: string) => unknown = () => undefined;
	const ctx = {
		hasUI: true,
		sessionManager: { getSessionId: () => "live" },
		ui: {
			onTerminalInput: (heard: (data: string) => unknown) => {
				hear = heard;
				return () => {};
			},
		},
	};
	panelLifecycle({
		on: (name: string, handler: Handler) => handlers.set(name, handler),
		registerShortcut: () => {},
	} as unknown as ExtensionAPI);
	return {
		fire: (name: string) => handlers.get(name)?.({}, ctx),
		hears: (data: string) => hear(data),
	};
}

/** A panel raised and left for its ten minutes. */
async function leftUnanswered(): Promise<void> {
	const approval = approvalUnder(GUARD, "Send", () => "hi");
	if (approval.kind !== "ask") throw new Error(`it ${approval.kind}, not ask`);
	const asked = approval.asked((closer) => {
		closer.shown?.();
		return new Promise<null>((resolve) => {
			closer.signal.addEventListener("abort", () => resolve(null));
		});
	});
	await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);
	await asked;
}

let window: ReturnType<typeof activate>;

/** Cases run, each a day on: the window's last key outlives a case. */
let cases = 0;

beforeEach(() => {
	vi.useFakeTimers();
	cases += 1;
	vi.setSystemTime(Date.UTC(2031, 5, cases));
	vi.stubEnv("MYCELIUM_WORKER_SOCKET", undefined);
	setGuardReportSink(() => {});
	declareGuard({
		name: GUARD,
		class: "approval",
		description: "",
		defaultMode: "block",
	});
	window = activate();
});

afterEach(async () => {
	await window.fire("session_shutdown");
	vi.useRealTimers();
	vi.unstubAllEnvs();
	setGuardReportSink(undefined);
	resetUnanswered();
});

describe("a session's window", () => {
	it("is watched from the session's start to its end", async () => {
		expect(keysWatched(), "before it started").toBe(false);

		await window.fire("session_start");
		expect(keysWatched(), "once started").toBe(true);

		await window.fire("session_shutdown");
		expect(keysWatched(), "once ended").toBe(false);
	});

	it("says the person is back at the key they press, after a panel went unanswered", async () => {
		await window.fire("session_start");
		await leftUnanswered();
		expect(sessionWants().stands?.("approval"), "while refusing").toBe(true);
		await vi.advanceTimersByTimeAsync(60_000);

		window.hears("a");

		expect(sessionWants().stands?.("approval"), "with them back").toBe(false);
	});

	it("says so under a host, where the key comes with no conversation around it", async () => {
		const host = installTestHost();
		const marked = () =>
			withSession("live", () => sessionWants().stands?.("approval"));
		try {
			await withSession("live", async () => {
				await window.fire("session_start");
				await leftUnanswered();
			});
			expect(marked(), "while refusing").toBe(true);
			await vi.advanceTimersByTimeAsync(60_000);

			window.hears("a");

			expect(marked(), "with them back").toBe(false);
			await withSession("live", () => window.fire("session_shutdown"));
		} finally {
			host.dispose();
		}
	});
});
