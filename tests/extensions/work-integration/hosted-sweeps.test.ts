/**
 * Two conversations in one host each keep their own tree sweeps, and a
 * host's sweep stands down where a sweeper outside the hosts sweeps.
 */
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
	registerTreeSweeps,
	sweepLockPath,
} from "../../../extensions/work-integration/sweep.ts";
import { ambientSession } from "../../../lib/core/session/index.ts";
import type { TreeProvider } from "../../../lib/core/work/broker.ts";
import {
	clearTreeProviders,
	registerTreeProvider,
} from "../../../lib/core/work/register.ts";
import {
	markSweeperHere,
	markSweptOutside,
} from "../../../lib/core/work/sweep-rest.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import { installTestHost } from "../../support/session-host.ts";

/** Which conversation each sweep ran as. */
const sweptAs: (string | undefined)[] = [];

/** How far past its start, on the awake clock, each sweep stops judging. */
const judgesFor: (number | undefined)[] = [];

/** What each sweep was told to stand down for, asked as it ran. */
const stoodDownFor: (string | undefined)[] = [];

// No call is on: the machine's own program is never asked.
vi.mock("../../../lib/internal/calls/probe.ts", () => ({
	askCall: async () => false,
}));

vi.mock("../../../lib/core/work/sweep.ts", () => ({
	sweepEndedTrees: async (deps: {
		stopsJudgingAt?: number;
		standsDownFor?: () => string | undefined;
	}) => {
		sweptAs.push(ambientSession());
		const armed = deps.standsDownFor?.();
		stoodDownFor.push(armed);
		judgesFor.push(
			deps.stopsJudgingAt === undefined
				? undefined
				: deps.stopsJudgingAt - performance.now(),
		);
		return {
			taken: [],
			refused: [],
			kept: [],
			...(armed === undefined ? {} : { stoodDownFor: armed }),
		};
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

/** Lay the armed file, dated by the clock the sweeps read. */
function layArmed(file: string): void {
	writeFileSync(file, "switch 1796598316 the day's fixes\n");
	utimesSync(file, Date.now() / 1000, Date.now() / 1000);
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
	clearTreeProviders();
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

/** A provider other than git's, which says whether its trees are spent. */
function providerJudging(id: string): TreeProvider {
	return {
		id,
		specificity: 10,
		appliesTo: () => false,
		ensure: async () => ({ path: "" }),
		release: async () => {},
		whyKept: async () => undefined,
	};
}

it("stands a host's sweep down for two hours after a sweep outside the hosts", async () => {
	// A minute before the host starts, so no sweep lands on the hold's edge.
	markSweptOutside(sweepLockPath(), Date.now() - 60 * 1000, ["git-worktree"]);

	loaded()("session_start", "a");
	await after(FIRST_SWEEP_MS);
	expect(sweptAs, "the sweeps a host started beside one outside").toEqual([]);

	// Its hourly sweeps come 60 and 120 minutes after it starts, 61 and 121
	// after the stamp: only the second is past the two hours.
	await after(2 * SWEEP_EVERY_MS);
	expect(sweptAs, "the sweeps a host started once the hold ran out").toEqual([
		"a",
	]);
});

it("never sweeps in a host where the sweeper outside has started, though none of its runs reached its end", async () => {
	// As where an armed act stood every run of it down for a night.
	markSweeperHere(sweepLockPath(), Date.now() - 60 * 1000, ["git-worktree"]);

	loaded()("session_start", "a");
	await after(12 * SWEEP_EVERY_MS);

	expect(sweptAs, "the sweeps a host started in twelve hours").toEqual([]);
});

it("says in the sweep's log, once for the machine, that it stands down for a sweeper none of whose sweeps reached its end", async () => {
	markSweeperHere(sweepLockPath(), Date.now() - 60 * 1000, ["git-worktree"]);
	const hook = loaded();

	hook("session_start", "a");
	hook("session_start", "b");
	await after(FIRST_SWEEP_MS);

	expect(sweptAs, "the sweeps the host started").toEqual([]);
	const lines: unknown[] = readFileSync(
		join(stateDir("work"), "sweep.log"),
		"utf8",
	)
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line));
	expect(lines, "what two conversations standing down logged").toMatchObject([
		{
			unsweptOutside: true,
			sweptOutsideLast: null,
			stoodDownFor: expect.stringContaining(
				"the sweeper outside the hosts started",
			),
		},
	]);
});

it("says nothing of it in the log while a sweep outside reached its end within the day", async () => {
	markSweeperHere(sweepLockPath(), Date.now() - 60 * 1000, ["git-worktree"]);
	markSweptOutside(sweepLockPath(), Date.now() - 3 * SWEEP_EVERY_MS, [
		"git-worktree",
	]);

	loaded()("session_start", "a");
	await after(FIRST_SWEEP_MS);

	expect(sweptAs, "the sweeps the host started").toEqual([]);
	expect(
		existsSync(join(stateDir("work"), "sweep.log")),
		"a sweep log, which only a line would have made",
	).toBe(false);
});

it("sweeps in a host with a provider the sweeper outside doesn't load", async () => {
	registerTreeProvider(providerJudging("world-dev-tree"));
	markSweeperHere(sweepLockPath(), Date.now() - 60 * 1000, ["git-worktree"]);

	loaded()("session_start", "a");
	await after(FIRST_SWEEP_MS);

	expect(sweptAs, "the sweeps a host with World's provider started").toEqual([
		"a",
	]);
});

it("sweeps in a host with a provider the sweep outside didn't judge", async () => {
	registerTreeProvider(providerJudging("world-dev-tree"));
	markSweptOutside(sweepLockPath(), Date.now() - 60 * 1000, ["git-worktree"]);

	loaded()("session_start", "a");
	await after(FIRST_SWEEP_MS);

	expect(sweptAs, "the sweeps a host with World's provider started").toEqual([
		"a",
	]);
});

it("has a host's sweep stand down for an act the machine has armed", async () => {
	const armed = join(root, "armed");
	vi.stubEnv("PI_SWEEP_ARMED", armed);
	const hook = loaded();
	hook("session_start", "a");
	await after(FIRST_SWEEP_MS);
	layArmed(armed);
	await after(SWEEP_EVERY_MS);

	expect(stoodDownFor, "the first sweep and the hourly one").toEqual([
		undefined,
		"an armed switch (the day's fixes)",
	]);
});

it("keeps the statuses it remembered where a host's sweep stood down, saving them over", async () => {
	const armed = join(root, "armed");
	vi.stubEnv("PI_SWEEP_ARMED", armed);
	layArmed(armed);
	const remembered = join(stateDir("work"), "sweep-status.json");
	const dirty = JSON.stringify({
		"/trees/one": { seen: "1:2", at: Date.now(), stdout: " M a\n" },
	});
	mkdirSync(stateDir("work"), { recursive: true });
	writeFileSync(remembered, dirty);
	const hook = loaded();
	hook("session_start", "a");
	await after(FIRST_SWEEP_MS);

	expect(stoodDownFor, "the first sweep").toEqual([
		"an armed switch (the day's fixes)",
	]);
	expect(readFileSync(remembered, "utf8"), "what it remembered").toBe(dirty);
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
