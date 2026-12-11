/**
 * Away mode is what hears the person's lines at a session: it says so
 * from its start, and tells what a panel left unanswered began that
 * somebody is there, at the line and not at the next call.
 */

import { rmSync } from "node:fs";
import {
	createEventBus,
	type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import awayWorkflow from "../../../extensions/away-workflow/index.ts";
import { approvalUnder } from "../../../lib/guardian/apply.ts";
import { declareGuard } from "../../../lib/guardian/policy.ts";
import { setGuardReportSink } from "../../../lib/guardian/report.ts";
import {
	resetUnanswered,
	TAKEN_BACK_AFTER_MS,
} from "../../../lib/guardian/unanswered.ts";
import { machineAwayPath } from "../../../lib/internal/away/machine.ts";
import { linesHeard, resetAway } from "../../../lib/internal/away/state.ts";
import { PERSON_TALKED } from "../../../lib/internal/priority/typed.ts";
import { keptWantsDir } from "../../../lib/internal/session/kept-wants.ts";
import {
	forgetWants,
	sessionWants,
} from "../../../lib/internal/session/wants.ts";

const GUARD = "t-lines";

type Handler = (event: unknown, ctx: unknown) => unknown;

/** The extension on a session at a desk, or one pi draws no terminal for. */
function activate(mode?: string) {
	const handlers = new Map<string, Handler[]>();
	const events = createEventBus();
	const entries: unknown[] = [];
	const ctx = {
		hasUI: true,
		...(mode === undefined ? {} : { mode }),
		cwd: "/work/live",
		isIdle: () => true,
		sessionManager: {
			getBranch: () => entries,
			getEntries: () => entries,
			getSessionId: () => "live",
		},
		ui: {
			setStatus: () => {},
			notify: () => {},
			theme: { fg: (_colour: string, text: string) => text },
		},
	};
	awayWorkflow({
		events,
		on: (name: string, handler: Handler) => {
			handlers.set(name, [...(handlers.get(name) ?? []), handler]);
		},
		registerCommand: () => {},
		registerTool: () => {},
		sendMessage: () => {},
		appendEntry: () => {},
	} as unknown as ExtensionAPI);
	return {
		events,
		fire: async (name: string, event: unknown = {}) => {
			for (const handler of handlers.get(name) ?? []) await handler(event, ctx);
		},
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

/** Whether the launcher is told this session waits on the person. */
const marked = () => sessionWants().stands?.("approval");

let session: ReturnType<typeof activate>;

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(Date.UTC(2031, 5, 1));
	// A room's sessions start away; this one is at a desk.
	vi.stubEnv("MYCELIUM_WORKER_SOCKET", undefined);
	forgetWants();
	// What an earlier case's session kept is not this one's.
	rmSync(keptWantsDir(), { recursive: true, force: true });
	resetAway();
	rmSync(machineAwayPath(), { force: true });
	setGuardReportSink(() => {});
	declareGuard({
		name: GUARD,
		class: "approval",
		description: "",
		defaultMode: "block",
	});
	session = activate();
});

afterEach(async () => {
	await session.fire("session_shutdown");
	vi.useRealTimers();
	vi.unstubAllEnvs();
	setGuardReportSink(undefined);
	resetUnanswered();
	resetAway();
	rmSync(machineAwayPath(), { force: true });
});

describe("a session's lines", () => {
	it("are listened for from the session's start", async () => {
		expect(linesHeard(), "before it started").toBe(false);

		await session.fire("session_start");

		expect(linesHeard(), "once started").toBe(true);
	});

	// The round on #2751: words that come another way are never a line
	// typed, so such a session would refuse with nothing able to end it.
	it("aren't listened for where pi draws no terminal to type them at", async () => {
		const spoken = activate("rpc");

		await spoken.fire("session_start");

		expect(linesHeard(), "once started").toBe(false);
		await spoken.fire("session_shutdown");
	});

	// The second round on #2751: what an earlier start said outlives a
	// reload, so each start says it both ways.
	it("stop being listened for once the session starts again with no terminal", async () => {
		await session.fire("session_start");
		const spoken = activate("rpc");

		await spoken.fire("session_start");

		expect(linesHeard(), "started again as rpc").toBe(false);
		await spoken.fire("session_shutdown");
	});

	it.each([
		[
			"typed in its window",
			() => session.fire("input", { text: "morning", source: "interactive" }),
		],
		[
			"said to it from the launcher",
			() =>
				session.events.emit(PERSON_TALKED, { at: new Date().toISOString() }),
		],
	])(
		"say the person is back when %s, after a panel went unanswered",
		async (_, line) => {
			await session.fire("session_start");
			await leftUnanswered();
			expect(marked(), "while refusing").toBe(true);
			await vi.advanceTimersByTimeAsync(60_000);

			await line();

			expect(marked(), "with them back").toBe(false);
		},
	);
});
