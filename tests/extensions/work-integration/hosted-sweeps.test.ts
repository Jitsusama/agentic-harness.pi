/** Two conversations in one host each keep their own tree sweeps. */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { registerTreeSweeps } from "../../../extensions/work-integration/sweep.ts";
import { ambientSession } from "../../../lib/core/session/index.ts";
import { installTestHost } from "../../support/session-host.ts";

/** Which conversation each sweep ran as. */
const sweptAs: (string | undefined)[] = [];

/** How far past its start, on the awake clock, each sweep stops judging. */
const judgesFor: (number | undefined)[] = [];

/** What each sweep was told to stand down for, asked as it ran. */
const stoodDownFor: (string | undefined)[] = [];

vi.mock("../../../lib/core/work/sweep.ts", () => ({
	sweepEndedTrees: async (deps: {
		stopsJudgingAt?: number;
		standsDownFor?: () => string | undefined;
	}) => {
		sweptAs.push(ambientSession());
		stoodDownFor.push(deps.standsDownFor?.());
		judgesFor.push(
			deps.stopsJudgingAt === undefined
				? undefined
				: deps.stopsJudgingAt - performance.now(),
		);
		return { taken: [], refused: [], kept: [] };
	},
}));

const FIRST_SWEEP_MS = 3 * 60 * 1000;
const SWEEP_EVERY_MS = 60 * 60 * 1000;

/**
 * The longest a host's sweep may judge: inside the half hour the sweep
 * outside the hosts waits for the lock, with room for its last take.
 */
const HOST_JUDGES_AT_MOST_MS = 20 * 60 * 1000;

type Handler = (event: unknown, ctx: unknown) => unknown;

let root: string;
let host: ReturnType<typeof installTestHost>;

/** The extension's hooks, called as a host calls them for one conversation. */
function loaded() {
	const hooks = new Map<string, Handler[]>();
	registerTreeSweeps({
		on: (name: string, fn: Handler) =>
			hooks.set(name, [...(hooks.get(name) ?? []), fn]),
		events: createEventBus(),
	} as never);
	const ctx = (id: string) => ({ sessionManager: { getSessionId: () => id } });
	return (name: string, id: string) => {
		for (const fn of hooks.get(name) ?? []) fn({ reason: "startup" }, ctx(id));
	};
}

/** Let the timers fire and each sweep's log line be written. */
async function after(ms: number): Promise<void> {
	await vi.advanceTimersByTimeAsync(ms);
}

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "hosted-sweeps-"));
	vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
	vi.stubEnv("XDG_DATA_HOME", join(root, "data"));
	vi.useFakeTimers();
	sweptAs.length = 0;
	judgesFor.length = 0;
	stoodDownFor.length = 0;
	host = installTestHost();
});
afterEach(() => {
	host.dispose();
	vi.useRealTimers();
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

it("sweeps each conversation as itself, B's start and close leaving A's", async () => {
	const hook = loaded();
	hook("session_start", "a");
	hook("session_start", "b");
	await after(FIRST_SWEEP_MS);
	expect([...sweptAs].sort()).toEqual(["a", "b"]);

	hook("session_shutdown", "b");
	sweptAs.length = 0;
	await after(SWEEP_EVERY_MS);

	expect(sweptAs).toEqual(["a"]);
});

it("has a host's sweep stand down for an act the machine has armed", async () => {
	const armed = join(root, "armed");
	vi.stubEnv("PI_SWEEP_ARMED", armed);
	const hook = loaded();
	hook("session_start", "a");
	await after(FIRST_SWEEP_MS);
	writeFileSync(armed, "switch 1796598316 the day's fixes\n");
	await after(SWEEP_EVERY_MS);

	expect(stoodDownFor, "the first sweep and the hourly one").toEqual([
		undefined,
		"an armed switch (the day's fixes)",
	]);
});

it("bounds each of a host's sweeps from its own start, inside the outside run's wait", async () => {
	// The awake clock is faked too, so a bound fixed once, as the session
	// or the module began, reads as long past by the hourly sweep.
	vi.useFakeTimers({
		toFake: [
			"setTimeout",
			"clearTimeout",
			"setInterval",
			"clearInterval",
			"Date",
			"performance",
		],
	});
	const hook = loaded();
	hook("session_start", "a");
	await after(FIRST_SWEEP_MS);
	await after(SWEEP_EVERY_MS);

	expect(judgesFor, "the first sweep and the hourly one").toHaveLength(2);
	for (const bound of judgesFor) {
		expect(
			bound !== undefined && bound > 0 && bound <= HOST_JUDGES_AT_MOST_MS,
			`each host's sweep should stop judging within ${HOST_JUDGES_AT_MOST_MS} ms of its ` +
				`own start, but one was given ${bound} ms`,
		).toBe(true);
	}
});
