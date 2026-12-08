/**
 * A session's own hourly sweep is held as the outside runner's is: it
 * doesn't begin under a call, stands down for one begun since, and
 * asks and judges for minutes from its turn.
 *
 * On 8 December one session's sweep walked 564 trees for twenty
 * minutes, each status gigabytes of memory, and held a switch off its
 * quiet read.
 */
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { registerTreeSweeps } from "../../../extensions/work-integration/sweep.ts";
import { installTestHost } from "../../support/session-host.ts";

/** What each sweep was given, and what it does while it runs. */
interface Given {
	asksWithinMs?: number;
	judgesWithinMs?: number;
	walkFrom?: number;
	standsDownFor?: () => string | undefined;
}

const seen = {
	/** What `a-call-is-on` answers. */
	onCall: false as boolean | undefined,
	/** How many times it was asked. */
	callAsks: 0,
	/** What each sweep that ran was given. */
	given: [] as Given[],
	/** What a sweep does while it runs. */
	runs: undefined as undefined | ((deps: Given) => Promise<void>),
	/** Why a sweep says it stood down part way, where it does. */
	stoodDown: undefined as string | undefined,
};

vi.mock("../../../lib/internal/calls/probe.ts", () => ({
	askCall: async () => {
		seen.callAsks += 1;
		return seen.onCall;
	},
}));

vi.mock("../../../lib/core/work/sweep.ts", () => ({
	sweepEndedTrees: async (deps: Given) => {
		seen.given.push(deps);
		await seen.runs?.(deps);
		return {
			taken: [],
			refused: [],
			kept: [],
			dropped: [],
			branches: [],
			...(seen.stoodDown === undefined ? {} : { stoodDownFor: seen.stoodDown }),
		};
	},
}));

const FIRST_SWEEP_MS = 3 * 60 * 1000;

type Handler = (event: unknown, ctx: unknown) => unknown;

let root: string;
let host: ReturnType<typeof installTestHost>;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "sweep-session-bounds-"));
	vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
	vi.stubEnv("XDG_DATA_HOME", join(root, "data"));
	vi.stubEnv("PI_SWEEP_ARMED", join(root, "armed"));
	vi.useFakeTimers();
	seen.onCall = false;
	seen.callAsks = 0;
	seen.given.length = 0;
	seen.runs = undefined;
	seen.stoodDown = undefined;
	host = installTestHost();
});
afterEach(() => {
	host.dispose();
	vi.useRealTimers();
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

/** Start one session's sweeps and let the first one begin. */
async function firstSweep(): Promise<void> {
	const hooks = new Map<string, Handler[]>();
	registerTreeSweeps({
		on: (name: string, fn: Handler) =>
			hooks.set(name, [...(hooks.get(name) ?? []), fn]),
		events: createEventBus(),
	} as never);
	for (const fn of hooks.get("session_start") ?? []) {
		fn({ reason: "startup" }, { sessionManager: { getSessionId: () => "a" } });
	}
	await vi.advanceTimersByTimeAsync(FIRST_SWEEP_MS);
}

/** The lines of the sweep's log, as the extension writes it. */
function logLines(): Record<string, unknown>[] {
	const log = join(
		root,
		"state",
		"pi",
		"agentic-harness.pi",
		"work",
		"sweep.log",
	);
	try {
		return readFileSync(log, "utf8")
			.split("\n")
			.filter((line) => line !== "")
			.map((line) => JSON.parse(line) as Record<string, unknown>);
	} catch {
		return [];
	}
}

it("gives its sweep two minutes to ask and five to judge, from its turn", async () => {
	await firstSweep();

	expect(seen.given, "the sweeps it ran").toHaveLength(1);
	expect(
		seen.given[0]?.asksWithinMs,
		"how long it asks ended trees their status for",
	).toBe(2 * 60 * 1000);
	expect(
		seen.given[0]?.judgesWithinMs,
		"how long it judges and takes for",
	).toBe(5 * 60 * 1000);
});

it("begins each sweep's walk at a tree picked by chance, so no spacing of runs keeps one from its turn", async () => {
	const chance = vi.spyOn(Math, "random").mockReturnValue(0.25);
	try {
		await firstSweep();
	} finally {
		chance.mockRestore();
	}

	expect(seen.given[0]?.walkFrom, "the tree its walk begins at").toBe(
		Math.floor(0.25 * 2 ** 31),
	);
});

it("saves what a sweep that stood down part way learnt of the trees it asked", async () => {
	seen.stoodDown = "a call the person is on";
	// The folder a sweep's lock and log lie in, there before any save.
	const work = join(root, "state", "pi", "agentic-harness.pi", "work");
	mkdirSync(work, { recursive: true });

	await firstSweep();

	expect(
		existsSync(join(work, "sweep-status.json")),
		"whether its statuses were saved",
	).toBe(true);
});

it("logs once a run that a call's answer never came, and sweeps", async () => {
	seen.onCall = undefined;
	let ended: () => void = () => {};
	seen.runs = () =>
		new Promise((done) => {
			ended = done;
		});

	await firstSweep();
	await vi.advanceTimersByTimeAsync(15_000);
	ended();
	await vi.advanceTimersByTimeAsync(0);

	expect(seen.given, "the sweeps it ran").toHaveLength(1);
	expect(seen.callAsks, "times it asked").toBeGreaterThan(1);
	expect(
		logLines()
			.map((line) => line.callUnasked)
			.filter((why) => why !== undefined),
		"what it logged of the call",
	).toEqual(["a-call-is-on didn't say within 5 s"]);
});

it("doesn't sweep while the person is on a call, and says so in the sweep's log", async () => {
	seen.onCall = true;

	await firstSweep();

	expect(seen.given, "the sweeps it ran").toHaveLength(0);
	expect(logLines(), "what it logged").toEqual([
		expect.objectContaining({
			ms: 0,
			stoodDownFor: "a call the person is on",
		}),
	]);
});

it("stands its sweep down for a call begun since, asking every few seconds, and no more once it has ended", async () => {
	let ended: () => void = () => {};
	seen.runs = () =>
		new Promise((done) => {
			ended = done;
		});
	await firstSweep();
	const asks = seen.given[0]?.standsDownFor;

	expect(asks?.(), "with no call on").toBeUndefined();
	expect(seen.callAsks, "asks before the sweep began").toBe(1);

	seen.onCall = true;
	await vi.advanceTimersByTimeAsync(5_000);

	expect(seen.callAsks, "asks by five seconds into the sweep").toBe(2);
	expect(asks?.(), "what its sweep is told once a call began").toBe(
		"a call the person is on",
	);

	ended();
	await vi.advanceTimersByTimeAsync(0);
	await vi.advanceTimersByTimeAsync(60_000);

	expect(seen.callAsks, "asks a minute after the sweep ended").toBe(2);
});
