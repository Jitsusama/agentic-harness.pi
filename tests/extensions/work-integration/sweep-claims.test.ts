/**
 * The unattended sweep holds every live quest's trees only until spent,
 * what else claims a tree for good, and tells holders what it took.
 *
 * Long because every case here drives the one stand-in sweep this file
 * sets up, its claims, rests and execs together, and a split would copy
 * that stand-in into each file it made.
 */
import { execFileSync, spawn } from "node:child_process";
import {
	closeSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	openSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { answerTreeClaims } from "../../../extensions/quest-workflow/claims.ts";
import {
	judgedProviders,
	registerTreeSweeps,
	sweepAndLog,
	useSigns,
} from "../../../extensions/work-integration/sweep.ts";
import type { Exec } from "../../../lib/core/exec/index.ts";
import {
	lockBusyMessage,
	lockHeldMessage,
} from "../../../lib/core/internal/file-lock.ts";
import type { TreeProvider } from "../../../lib/core/work/broker.ts";
import { seesEveryProcess } from "../../../lib/core/work/busy-among.ts";
import {
	type SweptTrees,
	type TreeClaims,
	WORK_TREE_CLAIMS,
	WORK_TREES_SWEPT,
} from "../../../lib/core/work/index.ts";
import {
	clearTreeProviders,
	registerTreeProvider,
} from "../../../lib/core/work/register.ts";
import type { SweepClaims } from "../../../lib/core/work/sweep.ts";
import { installTestHost } from "../../support/session-host.ts";

/** The claims each sweep was given. */
const given: SweepClaims[] = [];

/** The rest each sweep was asked to keep. */
const rests: (number | undefined)[] = [];

/** The exec each sweep was given to run git with. */
const execs: Exec[] = [];

/** The trees the next sweep keeps, and why, as the library says. */
const keeps: { path: string; why: string }[] = [];

/** The idle takes and time each sweep was given, which a host leaves as the library's. */
const idleAsks: {
	takes?: number;
	within?: number;
	paused: boolean;
	finishes: boolean;
}[] = [];

/**
 * Why the next sweep does nothing, when it should, as the library says,
 * or the error it fails with.
 */
const idle: {
	rested?: string;
	skipped?: string;
	failed?: string;
	partly?: string;
	/** The run takes no tree and only deletes a settled branch. */
	takesNone?: boolean;
	/** How many kept idle trees the run passed over unjudged. */
	stood?: number;
	/** What the node's word of sessions kept, as the run counted it. */
	node?: Record<string, number | string>;
	/** How many idle trees of each of three kinds its time left unjudged. */
	left?: number;
	/** How many trees git or a provider wouldn't remove. */
	refuses?: number;
	/** What else the run's outcome holds, as the library fills it. */
	more?: Record<string, unknown>;
} = {};

// No call is on: the machine's own program is never asked.
vi.mock("../../../lib/internal/calls/probe.ts", () => ({
	askCall: async () => false,
}));

vi.mock("../../../lib/core/work/sweep.ts", () => ({
	sweepEndedTrees: async (deps: {
		claims: SweepClaims | (() => SweepClaims | Promise<SweepClaims>);
		restMs?: number;
		idleTakes?: number;
		idleWithinMs?: number;
		betweenIdleTakes?: () => Promise<void>;
		treesDir?: string;
		exec: Exec;
	}) => {
		rests.push(deps.restMs);
		idleAsks.push({
			takes: deps.idleTakes,
			within: deps.idleWithinMs,
			paused: deps.betweenIdleTakes !== undefined,
			finishes: deps.treesDir !== undefined,
		});
		execs.push(deps.exec);
		if (idle.failed !== undefined) throw new Error(idle.failed);
		const none = {
			taken: [],
			refused: [],
			kept: [],
			dropped: [],
			branches: [],
		};
		// As the library does: claims are asked only by a sweep that runs.
		if (idle.rested !== undefined) return { ...none, rested: idle.rested };
		if (idle.skipped !== undefined) return { ...none, skipped: idle.skipped };
		given.push(
			typeof deps.claims === "function" ? await deps.claims() : deps.claims,
		);
		return {
			...none,
			// One taken with its branch, one with its branch deleted too, and a
			// branch deleted with no tree.
			taken: idle.takesNone
				? []
				: [
						{
							path: "/src/repo/.worktrees/spent",
							branch: "spent",
							why: "its sessions ended",
						},
						{
							path: "/src/repo/.worktrees/merged",
							branch: "merged",
							branchGone: true,
							why: "its sessions ended",
						},
					],
			branches: [
				{
					checkout: "/src/repo",
					went: [{ branch: "settled", commit: "c0ffee" }],
				},
			],
			kept: [...keeps],
			...idle.more,
			...(idle.partly === undefined ? {} : { idleUnjudged: idle.partly }),
			...(idle.stood === undefined ? {} : { idleStood: idle.stood }),
			...(idle.node === undefined ? {} : { node: idle.node }),
			...(idle.left === undefined
				? {}
				: {
						idleLeft: idle.left,
						idleWorktreesLeft: idle.left,
						idleProvidedLeft: idle.left,
					}),
			...(idle.refuses === undefined
				? {}
				: {
						refused: Array.from({ length: idle.refuses }, (_, at) => ({
							path: `/t/refused-${at}`,
							why: "git wouldn't remove it",
						})),
					}),
		};
	},
}));

/** The sweep's log, as the extension writes it under the stubbed state. */
function sweepLog(): string {
	return join(root, "state", "pi", "agentic-harness.pi", "work", "sweep.log");
}

const FIRST_SWEEP_MS = 3 * 60 * 1000;

type Handler = (event: unknown, ctx: unknown) => unknown;

let root: string;
let host: ReturnType<typeof installTestHost>;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "sweep-claims-"));
	vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
	vi.stubEnv("XDG_DATA_HOME", join(root, "data"));
	vi.useFakeTimers();
	given.length = 0;
	rests.length = 0;
	execs.length = 0;
	idleAsks.length = 0;
	delete idle.rested;
	delete idle.skipped;
	delete idle.failed;
	delete idle.partly;
	delete idle.takesNone;
	delete idle.stood;
	delete idle.node;
	delete idle.left;
	delete idle.refuses;
	delete idle.more;
	keeps.length = 0;
	host = installTestHost();
});
afterEach(() => {
	clearTreeProviders();
	host.dispose();
	vi.useRealTimers();
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

/** Start one session's sweeps on the bus and let the first one run. */
async function sweepOn(events: ReturnType<typeof createEventBus>) {
	const hooks = new Map<string, Handler[]>();
	registerTreeSweeps({
		on: (name: string, fn: Handler) =>
			hooks.set(name, [...(hooks.get(name) ?? []), fn]),
		events,
	} as never);
	for (const fn of hooks.get("session_start") ?? []) {
		fn({ reason: "startup" }, { sessionManager: { getSessionId: () => "a" } });
	}
	await vi.advanceTimersByTimeAsync(FIRST_SWEEP_MS);
}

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

/** A quests root holding one active quest that lists `path`. */
function liveQuestListing(path: string): string {
	const quests = join(root, "quests");
	const id = "QEST-20260731-AAAAAA";
	mkdirSync(join(quests, id), { recursive: true });
	writeFileSync(
		join(quests, id, "README.md"),
		`---\nid: ${id}\nkind: quest\nstatus: active\npriority: active\n` +
			"rank: 1\nstarted: 2026-07-31\nupdated: 2026-07-31\n" +
			`trees:\n  - path: ${path}\n    providerId: git-worktree\n` +
			`    repoRoot: ${path}\n    origin: scaffolded\n` +
			"---\n\n# Holding trees\n\n## Summary\n\nA quest with a tree.\n",
	);
	return quests;
}

it("holds a live quest's tree only until spent", async () => {
	// A hosted conversation's folder counts as in use by the host's
	// roster, below, so its quest's claim needn't hold its tree for good.
	const events = createEventBus();
	const tree = "/src/repo/.worktrees/hosted";
	answerTreeClaims({ events } as never, liveQuestListing(tree));

	await sweepOn(events);
	// The quest answers once its tree is signed afresh, off the thread.
	await vi.waitFor(() => expect(given, "claims given").toHaveLength(1));

	expect(given, "the claims the sweep was given").toEqual([
		{
			held: [],
			untilSpent: [tree],
			idleMayTake: [],
			// The quest that lists it, for a tree its node says lesser.
			claimedBy: new Map([[tree, ["QEST-20260731-AAAAAA"]]]),
		},
	]);
});

it("passes on to the idle rules a live quest's older tree here", async () => {
	const events = createEventBus();
	const quests = join(root, "quests");
	const id = "QEST-20260731-AAAAAA";
	// The repository's last tree counts as newest only while its folder stands.
	const older = join(root, "trees", "older");
	const newest = join(root, "trees", "newest");
	mkdirSync(older, { recursive: true });
	mkdirSync(newest, { recursive: true });
	mkdirSync(join(quests, id), { recursive: true });
	const tree = (path: string) =>
		`  - path: ${path}\n    providerId: git-worktree\n` +
		`    repoRoot: /src/repo\n    host: ${hostname()}\n    origin: scaffolded\n`;
	writeFileSync(
		join(quests, id, "README.md"),
		`---\nid: ${id}\nkind: quest\nstatus: active\npriority: active\n` +
			"rank: 1\nstarted: 2026-07-31\nupdated: 2026-07-31\n" +
			`trees:\n${tree(older)}${tree(newest)}` +
			"---\n\n# Holding trees\n\n## Summary\n\nA quest with two trees.\n",
	);
	answerTreeClaims({ events } as never, quests);

	await sweepOn(events);
	await vi.waitFor(() => expect(given, "claims given").toHaveLength(1));

	expect(given, "the claims the sweep was given").toEqual([
		{
			held: [],
			untilSpent: [older, newest],
			idleMayTake: [older],
			claimedBy: new Map([
				[older, [id]],
				[newest, [id]],
			]),
		},
	]);
});

it("counts a hosted conversation's folder as in use, though its host stands elsewhere", async () => {
	// The sweep took QCXZEB's folder while its host held it open, as no
	// process's working folder named it and its tree's record no session.
	const rosters = join(
		root,
		"state",
		"pi",
		"agentic-harness.pi",
		"host-rosters",
	);
	mkdirSync(rosters, { recursive: true });
	const folder = "/src/repo/.worktrees/hosted";
	writeFileSync(
		join(rosters, "work-background.json"),
		JSON.stringify({
			v: 1,
			key: "work-background",
			sessions: [
				{
					sessionId: "01a1b8be-44ff-77aa-be03-5ca923cefb70",
					file: "/home/someone/.pi/sessions/hosted.jsonl",
					cwd: folder,
					attended: false,
					since: "2026-11-11T00:30:00.000Z",
				},
			],
		}),
	);

	const folders = (await useSigns().sessionFolders?.()) ?? [];

	expect(folders, "the folders live sessions work in").toContain(folder);
});

it("carries this machine's own sign of a session ended, which keeps one it holds no log of", async () => {
	const unheard = "a-session-no-log-here-was-ever-named-for";

	const said = await useSigns().notEndedHere?.([unheard]);

	expect(
		typeof said?.get(unheard),
		"the sign is there, and says why such a session isn't counted ended",
	).toBe("string");
});

// Only where every process is seen, as the fence's own namespace isn't,
// nor a /proc that hides the machine's first process.
it.runIf((await seesEveryProcess()) && existsSync("/proc/1"))(
	"says which trees a process works in or holds a file open in, from the kernel's own links",
	async () => {
		// The kernel names real paths, so the trees are named by theirs.
		const trees = realpathSync(root);
		const [worked, opened, free] = ["worked", "opened", "free"].map((name) => {
			const tree = join(trees, name);
			mkdirSync(tree);
			return tree;
		});
		writeFileSync(join(opened ?? "", "held.txt"), "open\n");
		const held = openSync(join(opened ?? "", "held.txt"), "r");
		const sitting = spawn("sleep", ["60"], { cwd: worked, stdio: "ignore" });
		try {
			const busy = await useSigns().busyAmong?.([
				worked ?? "",
				opened ?? "",
				free ?? "",
			]);

			expect(
				[...(busy ?? [])].sort(),
				"the trees a process works in or holds a file open in",
			).toEqual([opened, worked].sort());
		} finally {
			sitting.kill();
			closeSync(held);
		}
	},
);

it("asks every sweep to rest 90 minutes after any sweep ends", async () => {
	await sweepOn(createEventBus());

	expect(rests, "the rest each sweep was asked for").toEqual([90 * 60 * 1000]);
	expect(
		idleAsks,
		"a host's sweep, on its thread, keeps the library's few idle takes and finishes no stopped removals",
	).toEqual([
		{ takes: undefined, within: undefined, paused: false, finishes: false },
	]);
});

it("names git's provider and each that says whether a tree is spent", () => {
	registerTreeProvider(providerJudging("world-dev-tree"));
	registerTreeProvider({ ...providerJudging("mute"), whyKept: undefined });
	// As a provider from another package, whose types nothing checked, may.
	registerTreeProvider({
		...providerJudging("garbled"),
		whyKept: "yes" as never,
	});

	expect(judgedProviders(), "the providers a sweep here judges").toEqual([
		"git-worktree",
		"world-dev-tree",
	]);
});

it("says how each sweep ended", async () => {
	const asks = { claimed: () => ({ held: [], untilSpent: [] }), swept() {} };
	const said: Record<string, string> = { ran: await sweepAndLog(asks) };
	for (const why of ["partly", "rested", "skipped", "failed"] as const) {
		delete idle.rested;
		delete idle.skipped;
		delete idle.failed;
		delete idle.partly;
		idle[why] = "not now";

		said[why] = await sweepAndLog(asks);
	}

	expect(said, "how each sweep said it ended").toEqual({
		ran: "ran",
		partly: "partly",
		rested: "rested",
		skipped: "skipped",
		failed: "failed",
	});
});

/** What a runner with a journal of its own is told of one sweep. */
async function toldOf(): Promise<string[]> {
	const told: string[] = [];
	await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept() {},
		told: (why) => told.push(why),
	});
	return told;
}

// On 5 December a runner's journal held nothing of runs 80 minutes
// long: what each did was only in a log one seat could read.
it("tells a runner what each sweep did in one line of counts", async () => {
	keeps.push(
		{ path: "/t/a", why: "a session holds it" },
		{ path: "/t/b", why: "it has changes" },
		{ path: "/t/c", why: "it has changes" },
	);
	idle.left = 4;
	idle.refuses = 2;

	expect(await toldOf()).toEqual([
		"ran in 0 s: took 2 trees, kept 3 (2 because it has changes), was refused 2, left 12 idle unjudged",
	]);
});

it("says how long the sweep took, and still tells holders where its runner takes no line", async () => {
	const forgotten: string[][] = [];
	await sweepAndLog({
		claimed: () => {
			vi.advanceTimersByTime(90_600);
			return { held: [], untilSpent: [] };
		},
		swept: (taken) => void forgotten.push([...taken]),
		told(why) {
			throw new Error(`no journal for: ${why}`);
		},
	});

	expect(forgotten).toHaveLength(1);
	expect(JSON.parse(readFileSync(sweepLog(), "utf8").trim())).toMatchObject({
		ms: 90_600,
	});
});

it("tells a runner of a sweep that found another running, and nothing of one that rested", async () => {
	idle.skipped = "another sweep holds the lock";
	expect(await toldOf()).toEqual([
		"skipped in 0 s: another sweep holds the lock",
	]);

	delete idle.skipped;
	idle.rested = "one ended a minute ago";
	expect(await toldOf()).toEqual([]);
});

it("tells a runner why a sweep failed or left trees unjudged, beside what it did", async () => {
	idle.partly = "the machine can't say which processes hold trees";
	expect(await toldOf()).toEqual([
		"left idle snapshots unjudged: the machine can't say which processes hold trees",
		"partly in 0 s: took 2 trees, kept 0",
	]);

	delete idle.partly;
	idle.failed = "the records folder refuses writes";
	expect(await toldOf()).toEqual(["failed: the records folder refuses writes"]);
});

it("counts each reason naming its tree's branch, lock or folder as one reason, and names what a lock kept", async () => {
	// Eight reasons commoner than these, as a sweep on 23 November kept 643
	// trees for eight, so a reason told apart by its path or pid is never
	// counted among the commonest, and a tree kept for its lock went unseen.
	for (const [count, why] of [9, 8, 7, 6, 5, 4, 3, 3].entries()) {
		for (let one = 0; one < why; one++) {
			keeps.push({ path: `/t/${count}-${one}`, why: `reason ${count}` });
		}
	}
	// In the lock's own words, from a records folder with a space in it, and
	// once from a holder that wrote no pid.
	const locked = [101, 102, 103, 104, undefined].map((pid) => ({
		path: `/t/locked-${pid}`,
		why: lockHeldMessage(`/state dir/trees/locked-${pid}.lock`, pid),
	}));
	keeps.push(...locked);
	// As the World provider says of a tree whose src git can't read.
	for (const tree of ["a", "b", "c", "d", "e"]) {
		keeps.push({
			path: `/t/${tree}`,
			why: `git can't read /world/trees/${tree}/src`,
		});
	}
	for (const branch of ["one", "two", "three", "four", "five", "six"]) {
		keeps.push({
			path: `/t/branch-${branch}`,
			why: `nothing holds it, but someone/${branch} is not contained in trunk, so it is either a squash merge or the only copy of that work`,
		});
	}

	await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept() {},
	});

	const line = JSON.parse(readFileSync(sweepLog(), "utf8").trim()) as {
		keptFor: Record<string, number>;
		held: { path: string; why: string }[];
	};
	expect(line.keptFor, "the commonest reasons kept").toEqual({
		"reason 0": 9,
		"reason 1": 8,
		"reason 2": 7,
		"reason 3": 6,
		"nothing holds it, but its branch is not contained in trunk, so it is either a squash merge or the only copy of that work": 6,
		"reason 4": 5,
		"its record's lock was held for over 10s by a process still running": 5,
		"git can't read its folder": 5,
	});
	expect(line.held, "the trees a lock kept, and which lock").toEqual(locked);
});

it("says how many kept idle trees it passed over unjudged", async () => {
	idle.stood = 828;

	await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept() {},
	});

	const line = JSON.parse(readFileSync(sweepLog(), "utf8").trim()) as {
		idleStood?: number;
	};
	expect(line.idleStood, "the kept trees it passed over").toBe(828);
});

it("says how many of the other providers' trees stood on a slow keep", async () => {
	idle.more = { othersStood: 3 };

	await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept() {},
	});

	const line = JSON.parse(readFileSync(sweepLog(), "utf8").trim()) as {
		othersStood?: number;
	};
	expect(line.othersStood, "the trees asked nothing again").toBe(3);
});

it("says what the node's word of sessions kept, and why it wasn't read", async () => {
	idle.node = {
		runs: 2,
		parked: 0,
		carried: 1,
		marked: 1,
		unknownAsBefore: 3,
		unread: "no node's socket stands on this machine",
	};

	await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept() {},
	});

	const line = JSON.parse(readFileSync(sweepLog(), "utf8").trim()) as {
		node?: Record<string, number | string>;
	};
	expect(line.node, "the node's keeps, as the run counted them").toEqual(
		idle.node,
	);
});

it("writes each take's reason into its line, as the sweep gave it", async () => {
	await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept() {},
	});

	const line = JSON.parse(readFileSync(sweepLog(), "utf8").trim()) as {
		taken: unknown[];
	};
	expect(line.taken).toEqual([
		{
			path: "/src/repo/.worktrees/spent",
			branch: "spent",
			why: "its sessions ended",
		},
		{
			path: "/src/repo/.worktrees/merged",
			branch: "merged",
			branchGone: true,
			why: "its sessions ended",
		},
	]);
});

it("says which kinds of refusal kept the trees pi's git wouldn't run in, and the slowest turn", async () => {
	idle.more = {
		gitWouldntRun: [
			{
				path: "/t/linked",
				said: "/t/linked's .git is a link, which pi won't follow outside the sandbox: git would run whatever settings it leads to.",
			},
		],
		othersFirstSlowest: { path: "/world/trees/big", ms: 98_000 },
	};

	await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept() {},
	});

	const line = JSON.parse(readFileSync(sweepLog(), "utf8").trim()) as {
		keptForGit: unknown;
		othersFirstSlowest: unknown;
	};
	expect(line.keptForGit, "the kinds of refusal").toEqual({
		"its .git is a link, which pi won't follow outside the sandbox: git would run whatever settings it leads to":
			{ count: 1, first: "/t/linked" },
	});
	expect(line.othersFirstSlowest, "the slowest turn").toEqual({
		path: "/world/trees/big",
		ms: 98_000,
	});
});

it("says which share of the ended trees led, and how long each step before the idle phase took", async () => {
	// On 9 December a run took none of 232 folders and nothing written
	// said what had spent its five minutes before them.
	idle.more = {
		ledBy: "others",
		stepsMs: { held: 40, listed: 900, ended: 240_000 },
	};

	await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept() {},
	});

	const line = JSON.parse(readFileSync(sweepLog(), "utf8").trim()) as {
		ledBy: unknown;
		stepsMs: unknown;
	};
	expect(line.ledBy, "the share that led").toBe("others");
	expect(line.stepsMs, "the steps' times").toEqual({
		held: 40,
		listed: 900,
		ended: 240_000,
	});
});

it("says what each step and share read off disk, in megabytes, and how long the passes after the idle phase took", async () => {
	// On 11 December a run's line timed 124.7 s of its 256.3 s and
	// counted its reads only around git: 4085 MB fell in no step.
	idle.more = {
		readBytes: {
			before: 0,
			othersFirst: 2082 * 1024 * 1024,
			ended: 600 * 1024,
			afterIdle: 1465 * 1024 * 1024 + 1,
		},
		afterIdleMs: 49_775,
		rootsMs: 1200,
	};

	await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept() {},
	});

	const line = JSON.parse(readFileSync(sweepLog(), "utf8").trim()) as {
		readMb: unknown;
		afterIdleMs: unknown;
		rootsMs: unknown;
	};
	expect(line.readMb, "megabytes by step and share").toEqual({
		before: 0,
		othersFirst: 2082,
		ended: 1,
		afterIdle: 1465,
	});
	expect(line.afterIdleMs, "the pass after the idle phase").toBe(49_775);
	expect(line.rootsMs, "the idle roots dropped").toBe(1200);
});

it("says that who led could not be written, and why", async () => {
	idle.more = { ledBy: "others", ledUnwritten: "EISDIR: a folder stands" };

	await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept() {},
	});

	const line = JSON.parse(readFileSync(sweepLog(), "utf8").trim()) as {
		ledUnwritten: unknown;
	};
	expect(line.ledUnwritten, "why the turn went unwritten").toBe(
		"EISDIR: a folder stands",
	);
});

it("names at most ten trees a lock kept, the first ten it met", async () => {
	const locked = Array.from({ length: 12 }, (_, pid) => ({
		path: `/t/locked-${pid}`,
		why: lockHeldMessage(`/state/trees/locked-${pid}.lock`, pid),
	}));
	keeps.push(...locked);

	await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept() {},
	});

	const line = JSON.parse(readFileSync(sweepLog(), "utf8").trim()) as {
		keptFor: Record<string, number>;
		held: { path: string; why: string }[];
	};
	expect(line.held, "the trees named").toEqual(locked.slice(0, 10));
	expect(
		line.keptFor[
			"its record's lock was held for over 10s by a process still running"
		],
		"every tree a lock kept, counted",
	).toBe(12);
});

it("counts the trees a busy lock kept as one reason, and names them with the held", async () => {
	const busy = [3, 17, 40].map((hands) => ({
		path: `/t/busy-${hands}`,
		why: lockBusyMessage(`/state dir/trees/busy-${hands}.lock`, hands),
	}));
	keeps.push(...busy);

	await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept() {},
	});

	const line = JSON.parse(readFileSync(sweepLog(), "utf8").trim()) as {
		keptFor: Record<string, number>;
		held: { path: string; why: string }[];
	};
	expect(line.held, "the trees a busy lock kept").toEqual(busy);
	expect(
		line.keptFor[
			"its record's lock changed hands for 60s without the sweep getting a turn"
		],
		"every tree a busy lock kept, as one reason",
	).toBe(3);
});

it("still says a sweep ran when forgetting what it took throws", async () => {
	const end = await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept() {
			throw new Error("no quests to write");
		},
	});

	expect(end, "how the sweep said it ended").toBe("ran");
	expect(readFileSync(sweepLog(), "utf8"), "the sweep's log").toContain(
		'"why":"no quests to write"',
	);
});

it("ends only once whoever listed what it took has forgotten it", async () => {
	// A sweep outside the hosts exits when its sweep ends, so one that
	// didn't wait would leave its quests listing trees that are gone.
	vi.useRealTimers();
	const order: string[] = [];
	await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept: async () => {
			// A real wait, as a quest's write takes, so forgetting settles
			// only after the sweep would have ended had it not waited.
			await new Promise((settled) => setTimeout(settled, 20));
			order.push("forgotten");
		},
	});
	order.push("ended");

	expect(order, "what happened first").toEqual(["forgotten", "ended"]);
});

it("says how many it couldn't tell when forgetting fails later", async () => {
	vi.useRealTimers();
	const end = await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept: async () => {
			// A real wait, so the failure comes after the sweep's own line.
			await new Promise((settled) => setTimeout(settled, 20));
			throw new Error("a quest's folder was locked");
		},
	});

	expect(end, "how the sweep said it ended").toBe("ran");
	expect(readFileSync(sweepLog(), "utf8"), "the sweep's log").toContain(
		'"unforgotten":2,"unforgottenBranches":2,"why":"a quest\'s folder was locked"',
	);
});

it("holds its git to the fence in every repository only when asked", async () => {
	vi.stubEnv("PI_SANDBOX", "off");
	const repository = realpathSync(mkdtempSync(join(tmpdir(), "unguarded-")));
	execFileSync("git", ["init", "-q", repository]);
	const asks = { claimed: () => ({ held: [], untilSpent: [] }), swept() {} };
	try {
		await sweepAndLog(asks);
		await sweepAndLog({ ...asks, fencedGit: true });
		const [plain, fenced] = await Promise.all(
			execs.map((exec) => exec("git", ["-C", repository, "status"])),
		);

		expect(plain?.code, "git in it for a host's sweep").toBe(0);
		expect(fenced?.code, "git in it for the sweep outside").toBe(126);
	} finally {
		rmSync(repository, { recursive: true, force: true });
	}
});

it("writes no line for a sweep that rested", async () => {
	idle.rested = "a sweep ended 60 s ago";

	await sweepOn(createEventBus());

	expect(existsSync(sweepLog()), "a log written for a sweep that rested").toBe(
		false,
	);
});

it("asks nobody for claims when it rests or another sweep holds the lock", async () => {
	// Asking makes each quest sign its whole tree on a host's thread, and
	// sixty conversations' first sweeps asking at once held the background
	// host past its watchdog on 18 November, though all but one skipped.
	let asked = 0;
	for (const why of ["rested", "skipped"] as const) {
		delete idle.rested;
		delete idle.skipped;
		idle[why] = "not now";
		const events = createEventBus();
		events.on(WORK_TREE_CLAIMS, () => {
			asked++;
		});

		await sweepOn(events);
	}

	expect(rests, "the sweeps that were started").toHaveLength(2);
	expect(asked, "times a sweep that didn't run asked for claims").toBe(0);
});

it("says when another sweep held the lock", async () => {
	idle.skipped = "another sweep is running, pid 4242";

	await sweepOn(createEventBus());

	expect(readFileSync(sweepLog(), "utf8")).toContain(
		'"skipped":"another sweep is running, pid 4242"',
	);
});

it("says what it took to whoever listed it", async () => {
	const events = createEventBus();
	events.on(WORK_TREE_CLAIMS, (data) => {
		(data as TreeClaims).paths.push("/src/repo/.worktrees/kept");
	});
	const heard: string[] = [];
	const branchesGone: string[] = [];
	events.on(WORK_TREES_SWEPT, (data) => {
		heard.push(...(data as SweptTrees).paths);
		branchesGone.push(...((data as SweptTrees).branchesGone ?? []));
	});

	await sweepOn(events);

	expect(given, "the claims the sweep was given").toEqual([
		{
			held: ["/src/repo/.worktrees/kept"],
			untilSpent: [],
			idleMayTake: [],
			claimedBy: new Map(),
		},
	]);
	expect(heard, "what holders heard was taken").toEqual([
		"/src/repo/.worktrees/spent",
		"/src/repo/.worktrees/merged",
	]);
	expect(branchesGone, "the branches holders heard went").toEqual([
		"merged",
		"settled",
	]);
});

it("tells holders the ref and the repository of each tree whose work it put aside", async () => {
	idle.more = {
		taken: [
			{ path: "/src/repo/.worktrees/spent", why: "its sessions ended" },
			{
				path: "/src/repo/.worktrees/left-work",
				why: "its sessions ended",
				aside: "refs/pi-aside/left-work",
				asideIn: "/src/repo",
			},
		],
	};
	const events = createEventBus();
	const heard: SweptTrees[] = [];
	events.on(WORK_TREES_SWEPT, (data) => {
		heard.push(data as SweptTrees);
	});
	const told: unknown[][] = [];

	await sweepOn(events);
	await sweepAndLog({
		claimed: () => ({ held: [], untilSpent: [] }),
		swept: (...all) => void told.push(all),
	});

	const asides = [
		{
			path: "/src/repo/.worktrees/left-work",
			ref: "refs/pi-aside/left-work",
			checkout: "/src/repo",
		},
	];
	expect(heard.map((one) => one.asides)).toEqual([asides]);
	expect(told.map((all) => all[2])).toEqual([asides]);
});

it("tells holders of work put aside from a tree whose leftovers then wouldn't go", async () => {
	idle.more = {
		refused: [
			{
				path: "/src/repo/.worktrees/left-over",
				why: "its folder couldn't be removed; its work is held by refs/pi-aside/left-over",
				aside: "refs/pi-aside/left-over",
				asideIn: "/src/repo",
			},
		],
	};
	const events = createEventBus();
	const heard: SweptTrees[] = [];
	events.on(WORK_TREES_SWEPT, (data) => {
		heard.push(data as SweptTrees);
	});

	await sweepOn(events);

	expect(heard.map((one) => one.asides)).toEqual([
		[
			{
				path: "/src/repo/.worktrees/left-over",
				ref: "refs/pi-aside/left-over",
				checkout: "/src/repo",
			},
		],
	]);
});

it("tells holders of no work put aside where a run put none", async () => {
	const events = createEventBus();
	const heard: SweptTrees[] = [];
	events.on(WORK_TREES_SWEPT, (data) => {
		heard.push(data as SweptTrees);
	});

	await sweepOn(events);

	expect(heard.map((one) => one.asides)).toEqual([[]]);
});

it("tells holders of a branch it deleted in a run that took no tree, so an alias left by an earlier take goes", async () => {
	idle.takesNone = true;
	const events = createEventBus();
	const branchesGone: string[] = [];
	events.on(WORK_TREES_SWEPT, (data) => {
		branchesGone.push(...((data as SweptTrees).branchesGone ?? []));
	});

	await sweepOn(events);

	expect(branchesGone, "the branches holders heard went").toEqual(["settled"]);
});
