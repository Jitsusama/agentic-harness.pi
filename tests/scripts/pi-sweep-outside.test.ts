/**
 * What pi-sweep asks of its one sweep: the quests on disk for claims, git
 * held to the fence, what it took dropped from the quests that listed it,
 * the providers its setting names loaded and named in its stamp only once
 * they judged, and no sweep at all where its answers couldn't be trusted.
 *
 * Long because every case drives the one run through the same mocked
 * sweep and quest store, hoisted for the whole file, which a second file
 * would have to copy and keep in step.
 */

import { execFileSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { liveQuestTrees } from "../../extensions/quest-workflow/claims.ts";
import type { SweepEnd } from "../../extensions/work-integration/sweep.ts";
import type { Exec } from "../../lib/core/exec/index.ts";
import type { TreeProvider } from "../../lib/core/work/broker.ts";
import { clearTreeProviders } from "../../lib/core/work/register.ts";
import type { SweepClaims } from "../../lib/core/work/sweep.ts";
import { IDLE_TAKES_PER_SWEEP } from "../../lib/core/work/sweep-idle.ts";
import type { Walked } from "../../lib/core/work/sweep-light.ts";
import {
	markSweeperHere,
	sweeperHereSince,
} from "../../lib/core/work/sweep-rest.ts";
import { readJourneyFile } from "../../lib/internal/quest/documents/journey.ts";
import { cutTreeDir } from "../../lib/internal/work-records.ts";
import {
	exitCodeOf,
	harnessFromHere,
	sweepOutside,
} from "../../scripts/pi-sweep.ts";

const SPENT = "/src/repo/.worktrees/spent";

/**
 * A sweep that left trees unjudged, in its journal's line. Its seconds
 * are the real clock's here; sweep-line.test.ts pins how they are said.
 */
const PARTLY_LINE = /^pi-sweep: sweep partly in \d+ s: took 1 tree, kept 0\n$/;

/** What the one sweep was given, and how the machine is steered. */
const seen = vi.hoisted(() => ({
	quests: "",
	unreadable: undefined as string | undefined,
	seesAll: true,
	listsFirst: true,
	releasing: false,
	/** What the sweep says of each tree's sessions as it calls a provider. */
	says: undefined as { ended: true } | undefined,
	trees: 1,
	partly: undefined as string | undefined,
	/** The ref and repository the taken tree's work went aside under. */
	aside: undefined as { aside: string; asideIn: string } | undefined,
	othersFailed: undefined as string | undefined,
	lockLost: false,
	left: undefined as number | undefined,
	/** Whether the run's cgroup holds it alone. */
	alone: false,
	idleMs: undefined as number | undefined,
	stopped: false,
	heldOnNoWord: false,
	stoodDown: undefined as string | undefined,
	runs: undefined as
		| undefined
		| ((deps: {
				standsDownFor?: () => string | undefined;
				walked?: (tree: Walked) => void;
				exec: Exec;
		  }) => Promise<void>),
	onCall: false as boolean | undefined,
	callTrouble: undefined as
		| undefined
		| { kind: "missing" | "refused" | "broken"; why: string },
	callAsks: 0,
	callAsked: [] as { args?: readonly string[]; timeoutMs?: number }[],
	rested: undefined as string | undefined,
	waitedMs: undefined as number | undefined,
	fails: undefined as string | undefined,
	claims: [] as SweepClaims[],
	rests: [] as (number | undefined)[],
	idleTakes: [] as (number | undefined)[],
	idleWithin: [] as (number | undefined)[],
	othersFirst: [] as (number | undefined)[],
	stopsJudgingAt: [] as (number | undefined)[],
	standsDownFor: [] as (undefined | (() => string | undefined))[],
	betweenIdleTakes: [] as (undefined | (() => Promise<void>))[],
	asksWithin: [] as (number | undefined)[],
	judgesWithin: [] as (number | undefined)[],
	betweenTrees: [] as (undefined | (() => Promise<void>))[],
	walked: [] as (undefined | ((tree: Walked) => void))[],
	treesDirs: [] as (string | undefined)[],
	execs: [] as Exec[],
	lockWaits: [] as (number | undefined)[],
	listsMerged: [] as boolean[],
	needsFolder: [] as { id: string; needs: boolean | undefined }[],
}));

vi.mock("../../extensions/quest-workflow/config.ts", () => ({
	questsRootNow: async () => {
		if (seen.unreadable !== undefined) throw new Error(seen.unreadable);
		return seen.quests;
	},
}));

vi.mock("../../extensions/work-integration/sweep.ts", async (original) => ({
	...(await original<object>()),
	seesEveryProcess: async () => seen.seesAll,
	listsFirstProcess: async () => seen.listsFirst,
}));

vi.mock("../../lib/core/work/sweep-tally.ts", async (original) => ({
	...(await original<object>()),
	aloneInCgroup: () => seen.alone,
}));

vi.mock("../../lib/internal/calls/probe.ts", () => ({
	askCall: async (asking: {
		args?: readonly string[];
		timeoutMs?: number;
		cannotAsk?: (trouble: { kind: string; why: string }) => void;
	}) => {
		seen.callAsks += 1;
		seen.callAsked.push({
			...(asking.args === undefined ? {} : { args: asking.args }),
			...(asking.timeoutMs === undefined
				? {}
				: { timeoutMs: asking.timeoutMs }),
		});
		if (seen.callTrouble !== undefined) asking.cannotAsk?.(seen.callTrouble);
		return seen.onCall;
	},
}));

vi.mock("../../lib/core/work/sweep.ts", () => ({
	sweepEndedTrees: async (deps: {
		claims: () => SweepClaims;
		restMs?: number;
		idleTakes?: number;
		idleWithinMs?: number;
		othersFirstWithinMs?: number;
		stopsJudgingAt?: number;
		standsDownFor?: () => string | undefined;
		betweenIdleTakes?: () => Promise<void>;
		asksWithinMs?: number;
		judgesWithinMs?: number;
		betweenTrees?: () => Promise<void>;
		walked?: (tree: Walked) => void;
		treesDir?: string;
		exec: Exec;
		providers: () => readonly TreeProvider[];
		lockWaitMs?: number;
		mergedHeads?: unknown;
	}) => {
		seen.lockWaits.push(deps.lockWaitMs);
		seen.listsMerged.push(deps.mergedHeads !== undefined);
		seen.claims.push(deps.claims());
		seen.rests.push(deps.restMs);
		seen.idleTakes.push(deps.idleTakes);
		seen.idleWithin.push(deps.idleWithinMs);
		seen.othersFirst.push(deps.othersFirstWithinMs);
		seen.stopsJudgingAt.push(deps.stopsJudgingAt);
		seen.standsDownFor.push(deps.standsDownFor);
		seen.betweenIdleTakes.push(deps.betweenIdleTakes);
		seen.asksWithin.push(deps.asksWithinMs);
		seen.judgesWithin.push(deps.judgesWithinMs);
		seen.betweenTrees.push(deps.betweenTrees);
		seen.walked.push(deps.walked);
		seen.treesDirs.push(deps.treesDir);
		seen.execs.push(deps.exec);
		if (seen.fails !== undefined) throw new Error(seen.fails);
		await seen.runs?.(deps);
		// As the library does: each provider that can is asked about a tree
		// of its own, and one that throws keeps it.
		for (const provider of deps.providers()) {
			seen.needsFolder.push({
				id: provider.id,
				needs: provider.releaseNeedsFolder,
			});
			for (let tree = 0; tree < seen.trees; tree++) {
				await provider.whyKept?.({} as never, seen.says).catch(() => undefined);
				if (seen.releasing) {
					await provider.release({} as never, seen.says).catch(() => undefined);
				}
			}
		}
		return {
			taken: [{ path: SPENT, branch: "spent", ...seen.aside }],
			refused: [],
			kept: [],
			dropped: [],
			branches: [],
			...(seen.partly === undefined ? {} : { idleUnjudged: seen.partly }),
			...(seen.othersFailed === undefined
				? {}
				: { othersUnjudged: seen.othersFailed, othersFirstMs: 1200 }),
			// As the sweep ends one whose lock went in the share: the idle
			// phase refused before its census.
			...(seen.lockLost
				? {
						lockLost: true as const,
						othersFirstMs: 1200,
						idleUnjudged: "another sweep took this one's lock",
					}
				: {}),
			...(seen.left === undefined ? {} : { idleLeft: seen.left }),
			...(seen.idleMs === undefined ? {} : { idleMs: seen.idleMs }),
			// As a run its moment stopped: some of each kind left for the next.
			...(seen.stopped
				? { endedLeft: 4, othersLeft: 2, idlePast: true as const }
				: {}),
			// As a run that couldn't say some trees' holders had ended.
			...(seen.heldOnNoWord ? { heldUntold: 5, heldUnseen: 2 } : {}),
			// As a run that stood down for an armed act, with what it left.
			...(seen.stoodDown === undefined
				? {}
				: { stoodDownFor: seen.stoodDown, endedLeft: 3 }),
			...(seen.waitedMs === undefined ? {} : { waitedMs: seen.waitedMs }),
			// As a run inside the rest another sweep's end left.
			...(seen.rested === undefined ? {} : { rested: seen.rested }),
		};
	},
}));

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "pi-sweep-outside-"));
	vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
	vi.stubEnv("XDG_DATA_HOME", join(root, "data"));
	// The quests' scratch is its own, as a session's TMPDIR may lie in the
	// real one, and a module there would be passed over.
	vi.stubEnv("XDG_CACHE_HOME", join(root, "cache"));
	seen.quests = join(root, "quests");
	mkdirSync(seen.quests);
	seen.unreadable = undefined;
	seen.seesAll = true;
	seen.listsFirst = true;
	seen.releasing = false;
	seen.says = undefined;
	seen.trees = 1;
	seen.partly = undefined;
	seen.aside = undefined;
	seen.othersFailed = undefined;
	seen.lockLost = false;
	seen.left = undefined;
	seen.alone = false;
	seen.idleMs = undefined;
	seen.stopped = false;
	seen.heldOnNoWord = false;
	seen.stoodDown = undefined;
	seen.runs = undefined;
	seen.onCall = false;
	seen.callTrouble = undefined;
	seen.callAsks = 0;
	seen.callAsked.length = 0;
	seen.rested = undefined;
	seen.waitedMs = undefined;
	seen.fails = undefined;
	seen.claims.length = 0;
	seen.needsFolder.length = 0;
	seen.rests.length = 0;
	seen.idleTakes.length = 0;
	seen.idleWithin.length = 0;
	seen.othersFirst.length = 0;
	seen.stopsJudgingAt.length = 0;
	seen.standsDownFor.length = 0;
	seen.betweenIdleTakes.length = 0;
	seen.asksWithin.length = 0;
	seen.judgesWithin.length = 0;
	seen.betweenTrees.length = 0;
	seen.walked.length = 0;
	seen.treesDirs.length = 0;
	seen.execs.length = 0;
	seen.lockWaits.length = 0;
	seen.listsMerged.length = 0;
});
afterEach(() => {
	clearTreeProviders();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
	rmSync(root, { recursive: true, force: true });
});

/** The work state folder the sweep's lock, stamp and log go in. */
function work(): string {
	return join(root, "state", "pi", "agentic-harness.pi", "work");
}

/** The quests store another realm, `work`, keeps on this machine. */
function otherRealmsQuests(): string {
	return join(
		root,
		"data",
		"pi",
		"agentic-harness.pi",
		"realms",
		"work",
		"quest-workflow",
		"quests",
	);
}

/** One quest on disk in `store`, active unless said, that lists `path`. */
function questListing(
	path: string,
	{
		store = seen.quests,
		id = "QEST-20260731-AAAAAA",
		status = "active",
	}: { store?: string; id?: string; status?: string } = {},
): void {
	mkdirSync(join(store, id), { recursive: true });
	writeFileSync(
		join(store, id, "README.md"),
		`---\nid: ${id}\nkind: quest\nstatus: ${status}\npriority: active\n` +
			"rank: 1\nstarted: 2026-07-31\nupdated: 2026-07-31\n" +
			`trees:\n  - path: ${path}\n    providerId: git-worktree\n` +
			`    repoRoot: ${path}\n    origin: scaffolded\n` +
			"---\n\n# Holding trees\n\n## Summary\n\nA quest with a tree.\n",
	);
}

/** The stamp the sweep left for the hosts, or nothing where it left none. */
function stamp(): unknown {
	try {
		return JSON.parse(readFileSync(join(work(), "sweep.lock.outside"), "utf8"));
	} catch {
		// No stamp, which is what several cases expect.
		return undefined;
	}
}

/** What the sweeper said of its start, or nothing where it said none. */
function word(): unknown {
	try {
		return JSON.parse(readFileSync(join(work(), "sweep.lock.sweeper"), "utf8"));
	} catch {
		// No word, which is what a case may expect.
		return undefined;
	}
}

/** The sweep log's lines, each as the object it was written from. */
function logLines(): Record<string, unknown>[] {
	return readFileSync(join(work(), "sweep.log"), "utf8")
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line) as Record<string, unknown>);
}

/**
 * A provider's source, which says whether its trees are spent as `judge`
 * and takes one as `take`.
 */
function providerSource(
	id: string,
	judge = "async () => undefined",
	take = "async () => {}",
): string {
	return (
		"{\n" +
		`\tid: ${JSON.stringify(id)},\n` +
		"\tspecificity: 10,\n" +
		"\tappliesTo: () => false,\n" +
		'\tensure: async () => ({ path: "" }),\n' +
		`\trelease: ${take},\n` +
		`\twhyKept: ${judge},\n` +
		"}"
	);
}

/** /proc/pressure/io on a disk with room, and on one stalled past the bar. */
const CALM =
	"some avg10=0.50 avg60=0.40 avg300=0.30 total=1\nfull avg10=0.20 avg60=0.10 avg300=0.10 total=1\n";
const STALLED =
	"some avg10=9.00 avg60=6.00 avg300=3.00 total=1\nfull avg10=7.93 avg60=5.46 avg300=2.00 total=1\n";

/**
 * A module whose default export is `give`, at a path of its own, with
 * node:fs as `fs` loaded with it, so no call waits on an import inside
 * a clock that times it.
 */
function module(name: string, give: string): string {
	const path = join(root, `${name}.mjs`);
	writeFileSync(
		path,
		`import * as fs from "node:fs";\nexport default ${give};\n`,
	);
	return path;
}

it("rests as a session's sweep does while a sweep of its own reached its end in the last two hours, and after none once it hasn't", async () => {
	// A session that still sweeps leaves the mark every sweep rests
	// after, and only this sweeper finishes removals a sweep stopped at:
	// resting on such marks for good, it would never sweep again.
	const stampPath = join(work(), "sweep.lock.outside");
	const run = () => sweepOutside({ env: {}, ioPressure: () => CALM });

	await run();
	await run();
	const longAgo = Date.now() / 1000 - 2 * 60 * 60 - 1;
	utimesSync(stampPath, longAgo, longAgo);
	await run();

	expect(
		seen.rests,
		"the rest each run asked for: none before its first sweep, ninety minutes after it, none once that is two hours old",
	).toEqual([undefined, 90 * 60 * 1000, undefined]);
});

it("claims the quests' trees on disk, rests as a session's sweep does, takes more idle snapshots than a host for a bounded time, and drops what it took", async () => {
	questListing(SPENT);

	// A sweep of its own reached its end a moment ago.
	mkdirSync(work(), { recursive: true });
	writeFileSync(
		join(work(), "sweep.lock.outside"),
		JSON.stringify({ judged: ["git-worktree"] }),
	);

	const ran = await sweepOutside({ env: {}, ioPressure: () => CALM });

	expect(ran, "how the run ended").toEqual({ end: "ran", troubles: [] });
	expect(seen.claims, "the claims the sweep was given").toEqual([
		{
			held: [],
			untilSpent: [SPENT],
			idleMayTake: [],
			claimedBy: new Map([[SPENT, ["QEST-20260731-AAAAAA"]]]),
		},
	]);
	expect(seen.rests, "the rest it was asked for").toEqual([90 * 60 * 1000]);
	expect(
		seen.idleTakes[0],
		"idle snapshots it may take, past a host's few, as it holds no host's thread",
	).toBeGreaterThan(IDLE_TAKES_PER_SWEEP);
	// At least a minute, as milliseconds, and less than the hour between
	// runs, so it neither ends at once nor runs into the next.
	expect(
		seen.idleWithin[0],
		"how long it may judge them for, so a loaded machine gets fewer",
	).toBeGreaterThanOrEqual(60 * 1000);
	expect(seen.idleWithin[0]).toBeLessThan(60 * 60 * 1000);
	// Other providers' ended trees get a share before the idle phase, so
	// a run whose idle phase spends its time still takes some of them.
	expect(
		seen.othersFirst[0],
		"the share other providers' trees get before the idle phase",
	).toBeGreaterThanOrEqual(60 * 1000);
	expect(seen.othersFirst[0]).toBeLessThan(60 * 60 * 1000);
	// A few minutes a run from when its turn came, whatever the backlog:
	// on 8 December one run walked 33 minutes, through its person's calls.
	expect(
		seen.judgesWithin[0],
		"how long it judges and takes for, from its turn",
	).toBe(5 * 60 * 1000);
	expect(
		seen.asksWithin[0],
		"how long it asks ended trees their status for, from its turn",
	).toBe(2 * 60 * 1000);
	expect(
		seen.othersFirst[0],
		"the other providers' share, inside the run's minutes",
	).toBeLessThan(5 * 60 * 1000);
	// The unit's two hours, less the 15 minutes its condition may wait for
	// room before this process starts and the 15 one call judged just
	// before it may take, so the run ends inside them, logged and stamped.
	expect(
		seen.stopsJudgingAt[0],
		"when it stops taking ended, idle and other providers' trees",
	).toBeGreaterThanOrEqual(30 * 60 * 1000);
	expect(seen.stopsJudgingAt[0]).toBeLessThanOrEqual(90 * 60 * 1000);
	// Minutes behind a host's sweep, yet well inside the unit's two hours.
	expect(
		seen.lockWaits[0],
		"how long it waits its turn for the lock",
	).toBeGreaterThanOrEqual(5 * 60 * 1000);
	expect(seen.lockWaits[0]).toBeLessThan(2 * 60 * 60 * 1000);
	expect(
		seen.listsMerged,
		"it alone lists the pull requests merged into trunk",
	).toEqual([true]);
	expect(
		seen.treesDirs[0],
		"where it finishes removals stopped part way, as it paces them: the broker's own trees",
	).toBe(cutTreeDir());
	// A gap of a second or more between removals, yet short enough that a
	// run's half hour still holds many takes.
	vi.useFakeTimers();
	try {
		let paused = true;
		const pausing = seen.betweenIdleTakes[0]?.().then(() => {
			paused = false;
		});
		await vi.advanceTimersByTimeAsync(999);
		expect(paused, "done pausing within a second").toBe(true);
		await vi.advanceTimersByTimeAsync(4001);
		expect(paused, "still pausing after five seconds").toBe(false);
		await pausing;
	} finally {
		vi.useRealTimers();
	}
	expect(
		liveQuestTrees(seen.quests),
		"the trees its quest still lists",
	).toEqual([]);
	expect(stamp(), "the stamp it left").toEqual({ judged: ["git-worktree"] });
});

it("pauses longer between idle takes while the disk stalls, by half a minute at most", async () => {
	questListing(SPENT);
	let read: () => string | undefined = () => STALLED;
	await sweepOutside({ env: {}, ioPressure: () => read() });

	vi.useFakeTimers();
	try {
		const pausedFor = async (): Promise<number> => {
			let ms = 0;
			let paused = true;
			const pausing = seen.betweenIdleTakes[0]?.().then(() => {
				paused = false;
			});
			while (paused && ms < 120_000) {
				await vi.advanceTimersByTimeAsync(1_000);
				ms += 1_000;
			}
			await pausing;
			return ms;
		};
		expect(await pausedFor(), "seconds paused while it stays stalled").toBe(
			32_000,
		);
		read = () => undefined;
		expect(await pausedFor(), "seconds paused when it can't be read").toBe(
			2_000,
		);
		read = () => "some avg10=9.00\nfull avg10=x\n";
		expect(await pausedFor(), "seconds paused when it can't be parsed").toBe(
			2_000,
		);
		let reads = 0;
		read = () => (reads++ < 2 ? STALLED : CALM);
		expect(await pausedFor(), "seconds paused once the stall eases").toBe(
			12_000,
		);
	} finally {
		vi.useRealTimers();
	}
});

it("claims the trees another realm's live quests list, and no sealed one's", async () => {
	const sealed = "/src/repo/.worktrees/sealed";
	questListing(SPENT, { store: otherRealmsQuests() });
	questListing(sealed, {
		store: otherRealmsQuests(),
		id: "QEST-20260731-BBBBBB",
		status: "concluded",
	});

	await sweepOutside({ env: {} });

	expect(seen.claims, "the claims the sweep was given").toEqual([
		{
			held: [],
			untilSpent: [SPENT],
			idleMayTake: [],
			claimedBy: new Map([[SPENT, ["QEST-20260731-AAAAAA"]]]),
		},
	]);
});

it("passes on to the idle rules a live quest's older tree here", async () => {
	// The repository's last tree counts as newest only while its folder stands.
	const trees = mkdtempSync(join(tmpdir(), "outside-trees-"));
	const older = join(trees, "older");
	const newest = join(trees, "newest");
	mkdirSync(older);
	mkdirSync(newest);
	const id = "QEST-20260731-AAAAAA";
	mkdirSync(join(seen.quests, id), { recursive: true });
	const tree = (path: string) =>
		`  - path: ${path}\n    providerId: git-worktree\n` +
		`    repoRoot: /src/repo\n    host: ${hostname()}\n    origin: scaffolded\n`;
	writeFileSync(
		join(seen.quests, id, "README.md"),
		`---\nid: ${id}\nkind: quest\nstatus: active\npriority: active\n` +
			"rank: 1\nstarted: 2026-07-31\nupdated: 2026-07-31\n" +
			`trees:\n${tree(older)}${tree(newest)}` +
			"---\n\n# Holding trees\n\n## Summary\n\nA quest with two trees.\n",
	);

	await sweepOutside({ env: {} });

	expect(seen.claims, "the claims the sweep was given").toEqual([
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

it("holds its git to the fence in every repository", async () => {
	vi.stubEnv("PI_SANDBOX", "off");
	const repository = realpathSync(mkdtempSync(join(tmpdir(), "unguarded-")));
	execFileSync("git", ["init", "-q", repository]);
	try {
		await sweepOutside({ env: {} });
		const said = await seen.execs[0]?.("git", ["-C", repository, "status"]);

		expect(said?.code, "git in a repository the fence doesn't guard").toBe(126);
	} finally {
		rmSync(repository, { recursive: true, force: true });
	}
});

it("loads the providers its setting names and names them in its stamp", async () => {
	const world = module("world", `() => [${providerSource("world-dev-tree")}]`);

	const ran = await sweepOutside({ env: { PI_SWEEP_PROVIDERS: world } });

	expect(ran.troubles, "what went wrong beside").toEqual([]);
	expect(stamp(), "the stamp it left").toEqual({
		judged: ["git-worktree", "world-dev-tree"],
	});
});

it("leaves out of its stamp a provider that couldn't judge a tree", async () => {
	const world = module(
		"world",
		`() => [${providerSource(
			"world-dev-tree",
			'async () => { throw new Error("no dev here"); }',
		)}]`,
	);
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: { PI_SWEEP_PROVIDERS: world } });

	expect(stamp(), "the stamp it left").toEqual({ judged: ["git-worktree"] });
	// Its trees stay this sweeper's: a session would judge them on a
	// thread that has a person waiting, which is worth more than they are.
	expect(word(), "what it said of its start").toEqual({
		loads: ["git-worktree", "world-dev-tree"],
	});
	expect(ran.troubles, "what went wrong beside").toEqual([
		"world-dev-tree couldn't judge or take every tree",
	]);
	expect(exitCodeOf(ran), "the code it exits with").toBe(1);
	expect(
		said.mock.calls.map((call) => String(call[0])),
		"what its unit's journal was told",
	).toContain(
		"pi-sweep: world-dev-tree couldn't judge or take every tree, so they wait for a run of it that can; sweep.log counts the commonest reasons kept and names each tree refused\n",
	);
});

it("stamps a provider whose one judging threw beside a keep of its that stood", async () => {
	// A tree kept after a slow judging is asked nothing by later runs, so
	// no call of its provider's answers for it: the keep that stands is
	// that answer, or one throwing tree would leave the provider out.
	const world = module(
		"world",
		`() => [${providerSource(
			"world-dev-tree",
			'async () => { throw new Error("no dev here"); }',
		)}]`,
	);
	vi.spyOn(process.stderr, "write").mockReturnValue(true);
	seen.runs = async (deps) => {
		deps.walked?.({
			path: "/trees/slow",
			passed: "an earlier sweep kept it after a slow judging",
			stoodFor: "world-dev-tree",
		});
	};

	const ran = await sweepOutside({ env: { PI_SWEEP_PROVIDERS: world } });

	expect(stamp(), "the stamp it left").toEqual({
		judged: ["git-worktree", "world-dev-tree"],
	});
	expect(ran.troubles, "what went wrong beside").toEqual([
		"world-dev-tree couldn't judge or take every tree",
	]);
});

it("asks a provider that hung nothing more that run", async () => {
	seen.trees = 3;
	const asked = join(root, "asked");
	const world = module(
		"world",
		`() => [${providerSource(
			"world-dev-tree",
			`async () => { fs.appendFileSync(${JSON.stringify(asked)}, "x"); return new Promise(() => {}); }`,
		)}]`,
	);

	await sweepOutside({ env: { PI_SWEEP_PROVIDERS: world }, callWithinMs: 50 });

	expect(readFileSync(asked, "utf8"), "each time it was asked").toBe("x");
});

it("asks a provider that threw for one tree about the rest, and stamps it", async () => {
	seen.trees = 3;
	const asked = join(root, "asked");
	const world = module(
		"world",
		`() => [${providerSource(
			"world-dev-tree",
			`async () => { const first = !fs.existsSync(${JSON.stringify(asked)}); fs.appendFileSync(${JSON.stringify(asked)}, "x"); if (first) throw new Error("one bad tree"); }`,
		)}]`,
	);

	const ran = await sweepOutside({ env: { PI_SWEEP_PROVIDERS: world } });

	expect(readFileSync(asked, "utf8"), "each time it was asked").toBe("xxx");
	expect(stamp(), "the stamp it left").toEqual({
		judged: ["git-worktree", "world-dev-tree"],
	});
	expect(ran.troubles, "what went wrong beside").toEqual([
		"world-dev-tree couldn't judge or take every tree",
	]);
	expect(exitCodeOf(ran), "the code it exits with").toBe(1);
});

it("stamps a provider that couldn't take one tree but took another", async () => {
	seen.releasing = true;
	seen.trees = 2;
	const took = join(root, "took");
	const world = module(
		"world",
		`() => [${providerSource(
			"world-dev-tree",
			undefined,
			`async () => { const first = !fs.existsSync(${JSON.stringify(took)}); fs.appendFileSync(${JSON.stringify(took)}, "x"); if (first) throw new Error("dev refused"); }`,
		)}]`,
	);

	const ran = await sweepOutside({ env: { PI_SWEEP_PROVIDERS: world } });

	expect(stamp(), "the stamp it left").toEqual({
		judged: ["git-worktree", "world-dev-tree"],
	});
	expect(exitCodeOf(ran), "the code it exits with").toBe(1);
});

it("leaves out of its stamp a provider that judged a tree but took none", async () => {
	seen.releasing = true;
	seen.trees = 2;
	const asked = join(root, "asked");
	const world = module(
		"world",
		`() => [${providerSource(
			"world-dev-tree",
			`async () => { const first = !fs.existsSync(${JSON.stringify(asked)}); fs.appendFileSync(${JSON.stringify(asked)}, "x"); if (first) throw new Error("one bad tree"); }`,
			'async () => { throw new Error("dev is gone"); }',
		)}]`,
	);

	const ran = await sweepOutside({ env: { PI_SWEEP_PROVIDERS: world } });

	expect(stamp(), "the stamp it left").toEqual({ judged: ["git-worktree"] });
	expect(exitCodeOf(ran), "the code it exits with").toBe(1);
});

it("puts no clock on taking a tree", async () => {
	seen.releasing = true;
	const world = module(
		"world",
		`() => [${providerSource(
			"world-dev-tree",
			undefined,
			// A take that outlasts the judging clock below, as dev's removal
			// of a large tree can.
			"() => new Promise((done) => setTimeout(done, 200))",
		)}]`,
	);

	const ran = await sweepOutside({
		env: { PI_SWEEP_PROVIDERS: world },
		callWithinMs: 20,
	});

	expect(ran.troubles, "what went wrong beside").toEqual([]);
	expect(stamp(), "the stamp it left").toEqual({
		judged: ["git-worktree", "world-dev-tree"],
	});
});

it("tells the sweep which providers' releases need the folder", async () => {
	// Lost in the watching, a failed release of a tree whose folder went
	// would stay stopped for good through a provider that can't finish it.
	const needs = module(
		"needs",
		`() => [{ ...${providerSource("needs-folder")}, releaseNeedsFolder: true }, ${providerSource("world-dev-tree")}]`,
	);

	const ran = await sweepOutside({ env: { PI_SWEEP_PROVIDERS: needs } });

	expect(ran.troubles, "what went wrong beside").toEqual([]);
	expect(
		seen.needsFolder.filter((one) => one.id !== "git-worktree"),
		"what each provider the sweep was given says of its release",
	).toEqual([
		{ id: "needs-folder", needs: true },
		{ id: "world-dev-tree", needs: undefined },
	]);
});

it("carries on to a provider what the sweep says of a tree's sessions, at its judging and its release", async () => {
	// Lost in the watching, World's provider would never be told a tree's
	// sessions ended, and so never free one that holds work.
	seen.releasing = true;
	seen.says = { ended: true };
	const heard = join(root, "heard");
	const hears = (at: string) =>
		`async (_, options) => { fs.appendFileSync(${JSON.stringify(heard)}, "${at} " + options?.ended + " " + (options?.signal instanceof AbortSignal) + "\\n"); }`;
	const world = module(
		"world",
		`() => [${providerSource("world-dev-tree", hears("judging"), hears("release"))}]`,
	);

	const ran = await sweepOutside({ env: { PI_SWEEP_PROVIDERS: world } });

	expect(ran.troubles, "what went wrong beside").toEqual([]);
	expect(readFileSync(heard, "utf8"), "what the provider was told").toBe(
		"judging true true\nrelease true true\n",
	);
});

it("counts a release that says the tree stands as answered, not as a tree it couldn't take", async () => {
	seen.releasing = true;
	const world = module(
		"world",
		`() => [${providerSource(
			"world-dev-tree",
			undefined,
			'async () => { throw Object.assign(new Error("its work was not put aside"), { treeStands: true }); }',
		)}]`,
	);

	const ran = await sweepOutside({ env: { PI_SWEEP_PROVIDERS: world } });

	expect(ran.troubles, "what went wrong beside").toEqual([]);
	expect(stamp(), "the stamp it left").toEqual({
		judged: ["git-worktree", "world-dev-tree"],
	});
});

it("counts a judging that throws so as one it couldn't make all the same", async () => {
	const world = module(
		"world",
		`() => [${providerSource(
			"world-dev-tree",
			'async () => { throw Object.assign(new Error("it stands"), { treeStands: true }); }',
		)}]`,
	);

	const ran = await sweepOutside({ env: { PI_SWEEP_PROVIDERS: world } });

	expect(stamp(), "the stamp it left").toEqual({ judged: ["git-worktree"] });
	expect(exitCodeOf(ran), "the code it exits with").toBe(1);
});

it("leaves out of its stamp a provider that couldn't take a tree", async () => {
	seen.releasing = true;
	const world = module(
		"world",
		`() => [${providerSource(
			"world-dev-tree",
			undefined,
			'async () => { throw new Error("dev is gone"); }',
		)}]`,
	);
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: { PI_SWEEP_PROVIDERS: world } });

	expect(stamp(), "the stamp it left").toEqual({ judged: ["git-worktree"] });
	expect(exitCodeOf(ran), "the code it exits with").toBe(1);
	// A failed take is logged under refused, by its tree, not as a reason kept.
	expect(
		said.mock.calls.map((call) => String(call[0])),
		"what its unit's journal was told",
	).toContain(
		"pi-sweep: world-dev-tree couldn't judge or take every tree, so they wait for a run of it that can; sweep.log counts the commonest reasons kept and names each tree refused\n",
	);
});

it("stops and leaves out of its stamp a provider whose judgement never settles", async () => {
	const stopped = join(root, "stopped");
	const world = module(
		"world",
		`() => [${providerSource(
			"world-dev-tree",
			`async (_held, options) => { options.signal.addEventListener("abort", () => fs.writeFileSync(${JSON.stringify(stopped)}, "")); return new Promise(() => {}); }`,
		)}]`,
	);

	const ran = await sweepOutside({
		env: { PI_SWEEP_PROVIDERS: world },
		callWithinMs: 50,
	});

	expect(ran.end, "how its sweep ended").toBe("ran");
	expect(stamp(), "the stamp it left").toEqual({ judged: ["git-worktree"] });
	expect(existsSync(stopped), "whether it was told to stop").toBe(true);
});

it("passes over a module whose provider's judgement is null", async () => {
	const world = module(
		"world",
		`() => [${providerSource("world-dev-tree", "null")}]`,
	);
	vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: { PI_SWEEP_PROVIDERS: world } });

	expect(ran.troubles, "what went wrong beside").toEqual([
		`${world}: it gave something that is no tree provider`,
	]);
	expect(stamp(), "the stamp it left").toEqual({ judged: ["git-worktree"] });
});

it("logs how many idle snapshots its time left, and how long their phase took, as a run that ran", async () => {
	// Its time stops only what lies past a host's share, so the hosts may
	// stand down as after any run that judged everything it was given. The
	// phase's own time tells a slow run's idle takes from what came before.
	seen.left = 3;
	seen.idleMs = 1234;

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how its sweep ended").toBe("ran");
	expect(exitCodeOf(ran), "the code the run exits with").toBe(0);
	expect(stamp(), "the stamp it left").toEqual({ judged: ["git-worktree"] });
	expect(logLines()[0], "the line it logged").toEqual(
		expect.objectContaining({ idleLeft: 3, idleMs: 1234 }),
	);
});

it("logs how many trees a run left held on no word of their holders", async () => {
	seen.heldOnNoWord = true;

	await sweepOutside({ env: {} });

	expect(logLines()[0], "the line it logged").toEqual(
		expect.objectContaining({ heldUntold: 5, heldUnseen: 2 }),
	);
});

it("logs what a run its moment stopped left for the next, stamped as a run that ran", async () => {
	// The next run goes on from what is left, so the stamp is written; the
	// line says how much was left, and that the idle phase stood down.
	seen.stopped = true;

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how its sweep ended").toBe("ran");
	expect(exitCodeOf(ran), "the code the run exits with").toBe(0);
	expect(stamp(), "the stamp it left").toEqual({ judged: ["git-worktree"] });
	expect(logLines()[0], "the line it logged").toEqual(
		expect.objectContaining({ endedLeft: 4, othersLeft: 2, idlePast: true }),
	);
});

// On 6 December a switch waited twice in one evening on a pass that
// read the disk for most of an hour.
it("doesn't sweep while an act is armed, saying which, and leaves no stamp but says it starts here", async () => {
	const armed = join(root, "armed");
	writeFileSync(armed, "switch 1796598316 the day's fixes\n");
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: { PI_SWEEP_ARMED: armed } });

	expect(ran.end, "how its sweep ended").toBe("skipped");
	expect(exitCodeOf(ran), "the code the run exits with").toBe(0);
	expect(seen.claims, "the sweeps it started").toHaveLength(0);
	expect(stamp(), "the stamp it left").toBeUndefined();
	// So no session sweeps in its place, however long the act stays armed.
	expect(word(), "what it said of its start").toEqual({
		loads: ["git-worktree"],
	});
	expect(
		sweeperHereSince(join(work(), "sweep.lock"), Date.now(), ["git-worktree"]),
		"how a session reads that word now",
	).toMatch(/^the sweeper outside the hosts started \d+ s ago$/);
	expect(logLines()[0], "the line it logged").toEqual(
		expect.objectContaining({
			stoodDownFor: "an armed switch (the day's fixes)",
		}),
	);
	expect(
		said.mock.calls.map(([line]) => String(line)),
		"what it said",
	).toEqual([
		"pi-sweep: didn't sweep: stood down for an armed switch (the day's fixes); a run after it sweeps\n",
	]);
});

// On 8 December a run read 53.8 GB in 33 minutes through the person's
// fourth call and into the fifth: it read room once, before it began.
it("doesn't sweep while the person is on a call, saying so, and leaves no stamp but says it starts here", async () => {
	seen.onCall = true;
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how its sweep ended").toBe("skipped");
	expect(exitCodeOf(ran), "the code the run exits with").toBe(0);
	expect(seen.claims, "the sweeps it started").toHaveLength(0);
	expect(stamp(), "the stamp it left").toBeUndefined();
	expect(word(), "what it said of its start").toEqual({
		loads: ["git-worktree"],
	});
	expect(logLines()[0], "the line it logged").toEqual(
		expect.objectContaining({ stoodDownFor: "a call the person is on" }),
	);
	expect(
		said.mock.calls.map(([line]) => String(line)),
		"what it said",
	).toEqual([
		"pi-sweep: didn't sweep: stood down for a call the person is on; a run after it sweeps\n",
	]);
});

it("asks of a call on this machine alone, giving the answer five seconds, and tells its sweep of none while none is on", async () => {
	vi.useFakeTimers();
	try {
		await sweepOutside({ env: {} });
		const asks = seen.standsDownFor[0];
		const asked = seen.callAsks;

		expect(asks?.(), "with no call on").toBeUndefined();
		expect(asked, "asks of the call before the sweep began").toBe(1);
		expect(seen.callAsked, "how it asked").toEqual([
			{ args: ["--here"], timeoutMs: 5_000 },
		]);
	} finally {
		vi.useRealTimers();
	}
});

it("asks of the call again every few seconds while its sweep runs, and no more once it has ended", async () => {
	vi.useFakeTimers();
	try {
		let during: string | undefined;
		let asksDuring = 0;
		seen.runs = async (deps) => {
			seen.onCall = true;
			await vi.advanceTimersByTimeAsync(5_000);
			asksDuring = seen.callAsks;
			during = deps.standsDownFor?.();
		};

		await sweepOutside({ env: {} });
		await vi.advanceTimersByTimeAsync(60_000);

		expect(asksDuring, "asks by five seconds into the sweep").toBe(2);
		expect(during, "what its sweep was told once a call began").toBe(
			"a call the person is on",
		);
		expect(seen.callAsks, "asks a minute after the run ended").toBe(2);
	} finally {
		vi.useRealTimers();
	}
});

it("says once a run that it can't ask about a call, and sweeps", async () => {
	seen.onCall = undefined;
	seen.callTrouble = {
		kind: "missing",
		why: "a-call-is-on isn't on the PATH",
	};
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);
	vi.useFakeTimers();
	try {
		seen.runs = async () => {
			await vi.advanceTimersByTimeAsync(15_000);
		};

		const ran = await sweepOutside({ env: {} });

		expect(ran.end, "how its sweep ended").toBe("ran");
		expect(seen.callAsks, "times it asked").toBeGreaterThan(1);
		expect(
			said.mock.calls
				.map(([line]) => String(line))
				.filter((line) => line.includes("call")),
			"what it said of the call",
		).toEqual([
			"pi-sweep: can't ask whether the person is on a call (a-call-is-on isn't on the PATH), so this run sweeps through one\n",
		]);
	} finally {
		vi.useRealTimers();
	}
});

it("says once a run that a call's answer never came, and sweeps", async () => {
	seen.onCall = undefined;
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);
	vi.useFakeTimers();
	try {
		seen.runs = async () => {
			await vi.advanceTimersByTimeAsync(15_000);
		};

		const ran = await sweepOutside({ env: {} });

		expect(ran.end, "how its sweep ended").toBe("ran");
		expect(seen.callAsks, "times it asked").toBeGreaterThan(1);
		expect(
			said.mock.calls
				.map(([line]) => String(line))
				.filter((line) => line.includes("call")),
			"what it said of the call",
		).toEqual([
			"pi-sweep: can't ask whether the person is on a call (a-call-is-on didn't say within 5 s), so this run sweeps through one\n",
		]);
	} finally {
		vi.useRealTimers();
	}
});

it("waits between trees only while the disk stalls, by half a minute at most", async () => {
	let read: () => string | undefined = () => STALLED;
	await sweepOutside({ env: {}, ioPressure: () => read() });

	vi.useFakeTimers();
	try {
		const pausedFor = async (): Promise<number> => {
			let ms = 0;
			let paused = true;
			const pausing = seen.betweenTrees[0]?.().then(() => {
				paused = false;
			});
			await vi.advanceTimersByTimeAsync(0);
			while (paused && ms < 120_000) {
				await vi.advanceTimersByTimeAsync(1_000);
				ms += 1_000;
			}
			await pausing;
			return ms;
		};
		expect(await pausedFor(), "seconds waited while it stays stalled").toBe(
			30_000,
		);
		read = () => CALM;
		expect(await pausedFor(), "seconds waited on a disk with room").toBe(0);
		read = () => undefined;
		expect(await pausedFor(), "seconds waited when it can't be read").toBe(0);
	} finally {
		vi.useRealTimers();
	}
});

it("says a line in its journal for each tree its sweep walks", async () => {
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);
	seen.runs = async (deps) => {
		deps.walked?.({ path: "/trees/one", said: "clean", ms: 84 });
		deps.walked?.({
			path: "/trees/two",
			passed:
				"its index is 546 MB, more than a sweep reads to judge one tree, so it is kept unjudged",
		});
	};

	await sweepOutside({ env: {} });

	expect(
		said.mock.calls.map(([line]) => String(line)).slice(0, 2),
		"what it said first",
	).toEqual([
		"pi-sweep: asked /trees/one: clean, in 84 ms\n",
		"pi-sweep: passed over /trees/two: its index is 546 MB, more than a sweep reads to judge one tree, so it is kept unjudged\n",
	]);
});

it("says in its journal where its sweep's reads went, by step", async () => {
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);
	seen.runs = async (deps) => {
		await deps.exec("git", ["--version"]);
	};

	await sweepOutside({ env: {} });

	expect(
		said.mock.calls
			.map(([line]) => String(line))
			.filter((line) => line.includes("its reads by step")),
		"what it said of its reads",
	).toEqual([
		expect.stringMatching(
			/^pi-sweep: sweep its reads by step: git 1 call \d+\.\d s/,
		),
	]);
});

it("says nothing of the reads of a run by hand, whose cgroup is its starter's", async () => {
	// A shell's cgroup holds whatever else the login runs, so its count
	// would lay other programs' reads on the sweep's steps.
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);
	seen.runs = async (deps) => {
		await deps.exec("git", ["--version"]);
	};

	const ran = await sweepOutside({ env: { PI_SWEEP_BY_HAND: "1" } });

	expect(ran.end, "how its sweep ended").toBe("ran");
	expect(
		said.mock.calls
			.map(([line]) => String(line))
			.filter((line) => line.includes("its reads by step")),
		"what it said of its reads",
	).toEqual([]);
	expect(
		said.mock.calls
			.map(([line]) => String(line))
			.filter((line) => line.includes("counts no reads")),
		"why it said nothing of them, once",
	).toEqual([
		"pi-sweep: sweep counts no reads by step: its cgroup holds other programs or cgroups, whose reads would be laid on its steps; a unit of its own gives the count\n",
	]);
});

it("says so where a run by hand's cgroup stopped being its own as it ran", async () => {
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);
	seen.alone = true;
	seen.runs = async (deps) => {
		await deps.exec("git", ["--version"]);
		seen.alone = false;
	};

	await sweepOutside({ env: { PI_SWEEP_BY_HAND: "1" } });

	expect(
		said.mock.calls
			.map(([line]) => String(line))
			.filter((line) => /reads by step|cgroup/.test(line)),
		"its reads, then that they may not be its own",
	).toEqual([
		expect.stringMatching(/^pi-sweep: sweep its reads by step: git 1 call /),
		"pi-sweep: sweep its cgroup held more than this run by its end, so the reads above may count another program's\n",
	]);
});

it("says where the reads went of a run by hand in a unit of its own", async () => {
	// A unit that starts the runner by hand, to take a backlog: its
	// cgroup holds the runner and what started it, and nothing else.
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);
	seen.alone = true;
	seen.runs = async (deps) => {
		await deps.exec("git", ["--version"]);
	};

	const ran = await sweepOutside({ env: { PI_SWEEP_BY_HAND: "1" } });

	expect(ran.end, "how its sweep ended").toBe("ran");
	expect(
		said.mock.calls
			.map(([line]) => String(line))
			.filter((line) => line.includes("its reads by step")),
		"what it said of its reads",
	).toEqual([
		expect.stringMatching(
			/^pi-sweep: sweep its reads by step: git 1 call \d+\.\d s/,
		),
	]);
});

it("says that a run rested after another sweep's end, and stamps nothing", async () => {
	seen.rested = "a sweep ended 2400 s ago";
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: {} });

	expect(ran, "how the run ended").toEqual({ end: "rested", troubles: [] });
	expect(stamp(), "the stamp it left").toBeUndefined();
	expect(
		said.mock.calls.map(([line]) => String(line)),
		"what its unit's journal was told",
	).toEqual([
		"pi-sweep: didn't sweep: a sweep ended 2400 s ago, and every sweep rests 90 minutes after one; a run after the rest sweeps\n",
	]);
});

it("logs and says what a run stood down for mid-pass, stamped as a run that ran", async () => {
	// The next run goes on from what is left, so the hosts needn't sweep.
	seen.stoodDown = "an armed switch (the day's fixes)";
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how its sweep ended").toBe("ran");
	expect(stamp(), "the stamp it left").toEqual({ judged: ["git-worktree"] });
	expect(logLines()[0], "the line it logged").toEqual(
		expect.objectContaining({
			stoodDownFor: "an armed switch (the day's fixes)",
			endedLeft: 3,
		}),
	);
	expect(
		said.mock.calls.map(([line]) => String(line)),
		"what it said",
	).toEqual([
		expect.stringMatching(
			/^pi-sweep: sweep ran in \d+ s: took 1 tree, kept 0, stood down for an armed switch \(the day's fixes\), leaving 3 ended trees\n$/,
		),
	]);
});

it("has its sweep ask, before each take, whether an act has been armed since", async () => {
	const armed = join(root, "armed");

	await sweepOutside({ env: { PI_SWEEP_ARMED: armed } });

	const asks = seen.standsDownFor[0];
	expect(asks?.(), "with nothing armed").toBeUndefined();
	writeFileSync(armed, "take 1796598316 a new node\n");
	expect(asks?.(), "once a take is armed").toBe("an armed take (a new node)");
});

it("leaves no stamp after a sweep that left idle snapshots unjudged", async () => {
	seen.partly = "the snapshots can't be listed";
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how its sweep ended").toBe("partly");
	expect(stamp(), "the stamp it left").toBeUndefined();
	expect(exitCodeOf(ran), "the code the run exits with").toBe(1);
	expect(
		said.mock.calls.map(([line]) => String(line)),
		"what it said",
	).toEqual([
		"pi-sweep: sweep left idle snapshots unjudged: the snapshots can't be listed\n",
		expect.stringMatching(PARTLY_LINE),
	]);
});

it("leaves no stamp after a sweep whose other providers' share failed, and logs the share", async () => {
	seen.othersFailed = "the disk is full";
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how its sweep ended").toBe("partly");
	expect(stamp(), "the stamp it left").toBeUndefined();
	expect(exitCodeOf(ran), "the code the run exits with").toBe(1);
	expect(
		said.mock.calls.map(([line]) => String(line)),
		"what it said",
	).toEqual([
		"pi-sweep: sweep left other providers' ended trees unjudged before the idle phase: the disk is full\n",
		expect.stringMatching(PARTLY_LINE),
	]);
	expect(logLines()[0], "the line it logged").toEqual(
		expect.objectContaining({
			othersUnjudged: "the disk is full",
			othersFirstMs: 1200,
		}),
	);
});

it("leaves no stamp after a sweep whose lock went in the other providers' share, and logs it", async () => {
	seen.lockLost = true;
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how its sweep ended").toBe("partly");
	expect(stamp(), "the stamp it left").toBeUndefined();
	expect(exitCodeOf(ran), "the code the run exits with").toBe(1);
	expect(
		said.mock.calls.map(([line]) => String(line)),
		"what it said",
	).toEqual([
		"pi-sweep: sweep left idle snapshots unjudged: another sweep took this one's lock\n",
		expect.stringMatching(PARTLY_LINE),
	]);
	expect(logLines()[0], "the line it logged").toEqual(
		expect.objectContaining({ lockLost: true, othersFirstMs: 1200 }),
	);
});

it("says in its journal why its sweep failed", async () => {
	seen.fails = "the records can't be read";
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how its sweep ended").toBe("failed");
	expect(stamp(), "the stamp it left").toBeUndefined();
	expect(exitCodeOf(ran), "the code the run exits with").toBe(1);
	expect(
		said.mock.calls.map(([line]) => String(line)),
		"what it said",
	).toEqual(["pi-sweep: sweep failed: the records can't be read\n"]);
});

it("says in its journal what a sweep that ran did, in one line", async () => {
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how its sweep ended").toBe("ran");
	expect(
		said.mock.calls.map(([line]) => String(line)),
		"what it said",
	).toEqual([
		expect.stringMatching(
			/^pi-sweep: sweep ran in \d+ s: took 1 tree, kept 0\n$/,
		),
	]);
});

// The runs of 5 December were each stopped at 80 minutes, and one that
// waits for the lock is the outside runner alone.
it("says in its journal that its moment stopped a run, and how long it waited its turn", async () => {
	seen.stopped = true;
	// Longer than the case runs, so its own time, the wait left out, is 0.
	seen.waitedMs = 1_200_000;
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	await sweepOutside({ env: {} });

	expect(
		said.mock.calls.map(([line]) => String(line)),
		"what it said",
	).toEqual([
		expect.stringMatching(
			/^pi-sweep: sweep ran in 0 s after waiting 1200 s: took 1 tree, kept 0, stopped judging at its moment, leaving 4 ended trees, 2 folders of other providers' trees, its idle phase\n$/,
		),
	]);
});

it("exits 0 only after a sweep that ran or met another's, with no trouble beside", () => {
	const code = (end: SweepEnd, troubles: string[] = []) =>
		exitCodeOf({ end, troubles });

	expect(
		{
			ran: code("ran"),
			skipped: code("skipped"),
			rested: code("rested"),
			partly: code("partly"),
			failed: code("failed"),
			troubled: code("ran", ["gone.mjs: no such file"]),
		},
		"the code each run exits with",
	).toEqual({
		ran: 0,
		skipped: 0,
		rested: 0,
		partly: 1,
		failed: 1,
		troubled: 1,
	});
});

it.each([
	["a work tree", () => join(work(), "trees", "someone")],
	[
		"a quest's scratch",
		() =>
			join(root, "cache", "pi", "agentic-harness.pi", "quest-workspace", "Q"),
	],
])(
	"passes over a module in %s, where a sandboxed command writes",
	async (_, folder) => {
		const planted = join(folder(), "providers.mjs");
		mkdirSync(folder(), { recursive: true });
		writeFileSync(
			planted,
			`export default () => [${providerSource("world-dev-tree")}];\n`,
		);
		vi.spyOn(process.stderr, "write").mockReturnValue(true);

		const ran = await sweepOutside({ env: { PI_SWEEP_PROVIDERS: planted } });

		expect(ran.troubles, "what went wrong beside").toEqual([
			`${planted}: it sits where a sandboxed command can write, and it would run outside the fence`,
		]);
		expect(stamp(), "the stamp it left").toEqual({ judged: ["git-worktree"] });
	},
);

it("passes over a module whole when it gives anything but providers", async () => {
	const mixed = module(
		"mixed",
		`() => [${providerSource("world-dev-tree")}, { id: "junk" }]`,
	);
	vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: { PI_SWEEP_PROVIDERS: mixed } });

	expect(ran.end, "how its sweep ended").toBe("ran");
	expect(ran.troubles, "what went wrong beside").toEqual([
		`${mixed}: it gave something that is no tree provider`,
	]);
	expect(stamp(), "the stamp it left").toEqual({ judged: ["git-worktree"] });
	expect(logLines()[0], "the line it logged first").toEqual(
		expect.objectContaining({ passedOver: ran.troubles }),
	);
});

it("passes over a module whose provider's judgement is no function", async () => {
	const garbled = module(
		"garbled",
		`() => [${providerSource("world-dev-tree", '"yes"')}]`,
	);
	vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: { PI_SWEEP_PROVIDERS: garbled } });

	expect(ran.troubles, "what went wrong beside").toEqual([
		`${garbled}: it gave something that is no tree provider`,
	]);
	expect(stamp(), "the stamp it left").toEqual({ judged: ["git-worktree"] });
});

it("passes over a module that won't load, one named by a relative path, and one that never settles", async () => {
	const world = module("world", `() => [${providerSource("world-dev-tree")}]`);
	const stuck = module("stuck", "() => new Promise(() => {})");
	const said = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({
		env: {
			PI_SWEEP_PROVIDERS: [
				join(root, "gone.mjs"),
				"world.mjs",
				stuck,
				world,
			].join(":"),
		},
		// Long enough that the module that loads is never cut off, however
		// busy the machine, and short for the one that never settles.
		loadWithinMs: 1000,
	});

	expect(
		ran.troubles.map((trouble) => trouble.split(": ")[0]),
		"the modules passed over",
	).toEqual([join(root, "gone.mjs"), "world.mjs", stuck]);
	expect(ran.troubles[1], "why the relative one was").toContain(
		"isn't an absolute path",
	);
	expect(ran.troubles[2], "why the one that never settled was").toContain(
		"gave nothing within 1 s",
	);
	expect(String(said.mock.calls[0]?.[0]), "what it said").toContain(
		"pi-sweep: passed over",
	);
	expect(stamp(), "the stamp it left").toEqual({
		judged: ["git-worktree", "world-dev-tree"],
	});
});

it("fails before sweeping when git won't run, and takes back its word that it starts here", async () => {
	// A sweeper that can't work in this place silences no session that can.
	markSweeperHere(join(work(), "sweep.lock"), Date.now() - 60_000, [
		"git-worktree",
	]);
	vi.stubEnv("PATH", join(root, "no-git"));
	const told = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how the run ended").toBe("failed");
	expect(seen.claims, "the sweeps it ran").toEqual([]);
	expect(stamp(), "the stamp it left").toBeUndefined();
	expect(word(), "what it says of its start").toBeUndefined();
	expect(told.mock.calls.join(""), "what it told the journal").toContain(
		"; it says nothing of starting here, so sessions sweep as they did\n",
	);
});

it("says a run that failed with its word unwritten leaves sessions sweeping", async () => {
	// A folder where the word goes, which no file can be renamed over.
	mkdirSync(join(work(), "sweep.lock.sweeper"), { recursive: true });
	rmSync(seen.quests, { recursive: true, force: true });
	const told = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how the run ended").toBe("failed");
	const journal = told.mock.calls.join("");
	expect(journal, "what it told the journal").toContain(
		"; it says nothing of starting here, so sessions sweep as they did",
	);
	expect(journal, "what it told the journal").not.toContain(
		"no session sweeps in its place",
	);
});

it("keeps in its word the providers of a module it passed over this once", async () => {
	markSweeperHere(join(work(), "sweep.lock"), Date.now() - 60_000, [
		"git-worktree",
		"world-dev-tree",
	]);
	vi.spyOn(process.stderr, "write").mockReturnValue(true);

	await sweepOutside({
		env: { PI_SWEEP_PROVIDERS: join(root, "gone.mjs") },
	});

	expect(word(), "what it says of its start").toEqual({
		loads: ["git-worktree", "world-dev-tree"],
	});
});

it("names only what it loads once it loads every module it is given", async () => {
	markSweeperHere(join(work(), "sweep.lock"), Date.now() - 60_000, [
		"git-worktree",
		"world-dev-tree",
	]);

	await sweepOutside({ env: {} });

	expect(word(), "what it says of its start").toEqual({
		loads: ["git-worktree"],
	});
});

it("says nothing of starting here where it is run by hand, and sweeps", async () => {
	const told = vi.spyOn(process.stderr, "write").mockReturnValue(true);
	// A sweep of its own reached its end a moment ago, which the
	// timer's run would rest after.
	mkdirSync(work(), { recursive: true });
	writeFileSync(
		join(work(), "sweep.lock.outside"),
		JSON.stringify({ judged: ["git-worktree"] }),
	);

	const ran = await sweepOutside({ env: { PI_SWEEP_BY_HAND: "1" } });

	expect(ran.end, "how its sweep ended").toBe("ran");
	expect(
		seen.rests,
		"the rest it was asked for: a person asked for this run, so none",
	).toEqual([undefined]);
	expect(word(), "what it says of its start").toBeUndefined();
	expect(stamp(), "the stamp of the sweep it ran").toEqual({
		judged: ["git-worktree"],
	});
	expect(exitCodeOf(ran), "the code it exits with").toBe(0);
	expect(told.mock.calls.join(""), "what it told the journal").toContain(
		"run by hand, so it says nothing of starting here",
	);
});

it("judges past a run's few minutes where it is run by hand, standing down as any run does", async () => {
	// On 9 December a machine's runs each judged for their five minutes
	// and left 70 ended worktrees and 232 other folders, 90 minutes
	// apart: a person who asks for the backlog gets it in one run.
	const told = vi.spyOn(process.stderr, "write").mockReturnValue(true);
	const armed = join(root, "armed");

	const ran = await sweepOutside({
		env: { PI_SWEEP_BY_HAND: "1", PI_SWEEP_ARMED: armed },
	});

	expect(ran.end, "how its sweep ended").toBe("ran");
	expect(seen.judgesWithin, "how long it judges for, from its turn").toEqual([
		undefined,
	]);
	expect(seen.asksWithin, "how long it asks trees their status for").toEqual([
		undefined,
	]);
	// Twenty of its eighty minutes, as the share was before a run had
	// five: a minute of them left hundreds unjudged on 1 December.
	expect(
		seen.othersFirst,
		"the share other providers' trees get before its idle phase",
	).toEqual([20 * 60 * 1000]);
	// What keeps it out of its person's way stays: it ends inside the
	// moment every run has, takes no more idle trees than any run, and
	// stands down for an armed act or a call begun since.
	expect(
		seen.stopsJudgingAt[0],
		"the moment past which it judges nothing more",
	).toBeLessThanOrEqual(90 * 60 * 1000);
	expect(seen.idleTakes, "the idle trees it may take").toEqual([200]);
	expect(seen.idleWithin, "how long its idle phase may run").toEqual([
		30 * 60 * 1000,
	]);
	const asks = seen.standsDownFor[0];
	expect(asks?.(), "with nothing armed and no call").toBeUndefined();
	writeFileSync(armed, "switch 1796598316 the day's fixes\n");
	expect(asks?.(), "once a switch is armed").toBe(
		"an armed switch (the day's fixes)",
	);
	expect(seen.betweenTrees[0], "what it waits on between trees").toEqual(
		expect.any(Function),
	);
	expect(seen.betweenIdleTakes[0], "its pause between idle takes").toEqual(
		expect.any(Function),
	);
	expect(told.mock.calls.join(""), "what it told the journal").toContain(
		"it judges past a run's 5 minutes, as a person asked for it",
	);
});

it("keeps a run's minutes where it is run by hand and can't ask whether its person is on a call", async () => {
	// The watch fails open, and the minutes were then all that ended a
	// run: on 8 December one read through its person's calls.
	const told = vi.spyOn(process.stderr, "write").mockReturnValue(true);
	seen.onCall = undefined;
	seen.callTrouble = {
		kind: "missing",
		why: "a-call-is-on isn't on the PATH",
	};

	const ran = await sweepOutside({
		env: { PI_SWEEP_BY_HAND: "1", PI_SWEEP_ARMED: join(root, "armed") },
	});

	expect(ran.end, "how its sweep ended").toBe("ran");
	expect(seen.judgesWithin, "how long it judges for, from its turn").toEqual([
		5 * 60 * 1000,
	]);
	expect(seen.asksWithin, "how long it asks trees their status for").toEqual([
		2 * 60 * 1000,
	]);
	expect(seen.othersFirst, "the other providers' first share").toEqual([
		60 * 1000,
	]);
	expect(seen.rests, "the rest it was asked for, as a run by hand").toEqual([
		undefined,
	]);
	expect(told.mock.calls.join(""), "what it told the journal").toContain(
		"it keeps a run's 5 minutes, though run by hand: it can't ask whether the person is on a call",
	);
});

it("keeps a run's minutes where it is run by hand with no place to look for an armed act", async () => {
	const told = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: { PI_SWEEP_BY_HAND: "1" } });

	expect(ran.end, "how its sweep ended").toBe("ran");
	expect(seen.judgesWithin, "how long it judges for, from its turn").toEqual([
		5 * 60 * 1000,
	]);
	expect(seen.asksWithin, "how long it asks trees their status for").toEqual([
		2 * 60 * 1000,
	]);
	expect(told.mock.calls.join(""), "what it told the journal").toContain(
		"it keeps a run's 5 minutes, though run by hand: it has no place to look for an armed act",
	);
});

it("says a sweeper starts here where its by-hand setting holds 0", async () => {
	vi.spyOn(process.stderr, "write").mockReturnValue(true);
	// A sweep of its own reached its end a moment ago, which a run
	// nobody asked for rests after.
	mkdirSync(work(), { recursive: true });
	writeFileSync(
		join(work(), "sweep.lock.outside"),
		JSON.stringify({ judged: ["git-worktree"] }),
	);

	const ran = await sweepOutside({ env: { PI_SWEEP_BY_HAND: "0" } });

	expect(ran.end, "how its sweep ended").toBe("ran");
	expect(word(), "what it says of its start").toBeDefined();
	expect(seen.rests, "the rest it was asked for").toEqual([90 * 60 * 1000]);
	expect(seen.judgesWithin, "how long it judges for, from its turn").toEqual([
		5 * 60 * 1000,
	]);
});

it("fails before sweeping when it can't see every process", async () => {
	seen.seesAll = false;
	vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how the run ended").toBe("failed");
	expect(word(), "what it says of its start").toBeUndefined();
	expect(seen.claims, "the sweeps it ran").toEqual([]);
	expect(logLines()[0]?.failed, "the line it logged").toBe(
		"it can't see every process on the machine",
	);
	expect(stamp(), "the stamp it left").toBeUndefined();
});

it("fails before sweeping when /proc hides the machine's first process", async () => {
	seen.listsFirst = false;
	vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how the run ended").toBe("failed");
	expect(seen.claims, "the sweeps it ran").toEqual([]);
	expect(logLines()[0]?.failed, "the line it logged").toBe(
		"it can't see every process on the machine",
	);
	expect(stamp(), "the stamp it left").toBeUndefined();
});

it("fails before sweeping when the config that says where the quests are won't load", async () => {
	seen.unreadable = "Could not parse package config";

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how the run ended").toBe("failed");
	expect(seen.claims, "the sweeps it ran").toEqual([]);
	expect(stamp(), "the stamp it left").toBeUndefined();
});

it("fails before sweeping when the quests aren't where the config says", async () => {
	rmSync(seen.quests, { recursive: true });

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how the run ended").toBe("failed");
	expect(seen.claims, "the sweeps it ran").toEqual([]);
	expect(logLines()[0]?.failed, "the line it logged").toBe(
		`the quests aren't at ${seen.quests}`,
	);
	expect(stamp(), "the stamp it left").toBeUndefined();
});

it("fails before sweeping when the quests can't be looked at", async () => {
	const locked = join(root, "locked");
	mkdirSync(join(locked, "quests"), { recursive: true });
	seen.quests = join(locked, "quests");
	chmodSync(locked, 0o000);
	try {
		const ran = await sweepOutside({ env: {} });

		expect(ran.end, "how the run ended").toBe("failed");
		expect(seen.claims, "the sweeps it ran").toEqual([]);
		expect(String(logLines()[0]?.failed), "the line it logged").toContain(
			"can't be looked at",
		);
	} finally {
		chmodSync(locked, 0o700);
	}
});

it("fails before sweeping when another realm's quests can't be listed", async () => {
	// Its trees are the machine's, so a store read as empty would have the
	// sweep take them as nobody's.
	const realm = otherRealmsQuests();
	mkdirSync(realm, { recursive: true });
	chmodSync(realm, 0o000);
	try {
		const ran = await sweepOutside({ env: {} });

		expect(ran.end, "how the run ended").toBe("failed");
		expect(seen.claims, "the sweeps it ran").toEqual([]);
		expect(String(logLines()[0]?.failed), "the line it logged").toContain(
			`the quests at ${realm} can't be looked at`,
		);
		expect(stamp(), "the stamp it left").toBeUndefined();
	} finally {
		chmodSync(realm, 0o700);
	}
});

it("has the quest that listed a tree journal where its work went aside", async () => {
	// The whole chain in the process that sweeps unattended: what the
	// sweep took, what its end says of it, and the quest's own Journey.
	questListing(SPENT);
	seen.aside = { aside: "refs/pi-aside/spent", asideIn: "/src/repo" };

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how the run ended").toBe("ran");
	const journey = readJourneyFile(
		join(seen.quests, "QEST-20260731-AAAAAA"),
	).join("\n");
	expect(journey).toContain(
		`took the ended tree at \`${SPENT}\` and put the work only it held aside under \`refs/pi-aside/spent\` in the repository at \`/src/repo\``,
	);
});

it("fails before sweeping when a quest can't be read for its claims", async () => {
	// The walk leaves such a quest out, so the trees it lists would go.
	questListing(SPENT);
	const quest = join(seen.quests, "QEST-20260731-AAAAAA");
	chmodSync(quest, 0o000);
	try {
		const ran = await sweepOutside({ env: {} });

		expect(ran.end, "how the run ended").toBe("failed");
		expect(seen.claims, "the sweeps it ran").toEqual([]);
		expect(String(logLines()[0]?.failed), "the line it logged").toContain(
			`the quest at ${quest} can't be read for its claims`,
		);
	} finally {
		chmodSync(quest, 0o700);
	}
});

it("fails before sweeping when a quest's README won't parse", async () => {
	// Its front matter may list any tree, and none of them can be read.
	const quest = join(seen.quests, "QEST-20260731-AAAAAA");
	mkdirSync(quest);
	writeFileSync(
		join(quest, "README.md"),
		"# A quest whose front matter went\n",
	);
	const told = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how the run ended").toBe("failed");
	expect(seen.claims, "the sweeps it ran").toEqual([]);
	expect(String(logLines()[0]?.failed), "the line it logged").toContain(
		`the quest at ${quest} can't be read for its claims: Front-matter invalid`,
	);
	// A host with a provider this sweeper doesn't load sweeps on, and
	// misses the same quest's claims.
	expect(told.mock.calls.join(""), "what it told the journal").toContain(
		"no session sweeps in its place while it starts here, so mend that; a host that sweeps beside it misses the same quests' claims",
	);
});

it("sweeps past a quest named apart from its id, and ones still being made", async () => {
	// The first is still read for its claims; the others list no trees.
	questListing(SPENT);
	renameSync(
		join(seen.quests, "QEST-20260731-AAAAAA"),
		join(seen.quests, "QEST-20260731-BBBBBB"),
	);
	mkdirSync(join(seen.quests, "QEST-20260731-CCCCCC"));
	mkdirSync(join(seen.quests, "QEST-20260731-DDDDDD"));
	writeFileSync(join(seen.quests, "QEST-20260731-DDDDDD", "README.md"), "");

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how the run ended").not.toBe("failed");
	expect(seen.claims, "the claims the sweep was given").toEqual([
		{
			held: [],
			untilSpent: [SPENT],
			idleMayTake: [],
			claimedBy: new Map([[SPENT, ["QEST-20260731-AAAAAA"]]]),
		},
	]);
});

it("fails before sweeping when the realms can't be listed", async () => {
	// A realms folder read as empty hides every other realm's quests.
	const realms = join(otherRealmsQuests(), "..", "..", "..");
	mkdirSync(otherRealmsQuests(), { recursive: true });
	chmodSync(realms, 0o000);
	try {
		const ran = await sweepOutside({ env: {} });

		expect(ran.end, "how the run ended").toBe("failed");
		expect(seen.claims, "the sweeps it ran").toEqual([]);
		expect(String(logLines()[0]?.failed), "the line it logged").toContain(
			`the realms at ${realms} can't be looked at`,
		);
	} finally {
		chmodSync(realms, 0o700);
	}
});

it("fails before sweeping when the realms folder is a link to nothing", async () => {
	// It may lead to realms elsewhere, whose quests would claim nothing.
	const realms = join(root, "data", "pi", "agentic-harness.pi", "realms");
	mkdirSync(join(realms, ".."), { recursive: true });
	symlinkSync(join(root, "realms-gone"), realms);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how the run ended").toBe("failed");
	expect(seen.claims, "the sweeps it ran").toEqual([]);
	expect(String(logLines()[0]?.failed), "the line it logged").toContain(
		`the realms at ${realms} can't be looked at`,
	);
});

it("says a README that won't parse, though another folder holds its id", async () => {
	// Nothing took its place: a README that won't parse is never indexed.
	questListing(SPENT);
	const broken = join(seen.quests, "QEST-20260731-AAAAAA");
	writeFileSync(
		join(broken, "README.md"),
		"# A quest whose front matter went\n",
	);
	questListing("/src/repo/.worktrees/copy", { id: "QEST-20260731-BBBBBB" });
	const copy = join(seen.quests, "QEST-20260731-BBBBBB", "README.md");
	writeFileSync(
		copy,
		readFileSync(copy, "utf8").replace(
			"id: QEST-20260731-BBBBBB",
			"id: QEST-20260731-AAAAAA",
		),
	);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how the run ended").toBe("failed");
	expect(String(logLines()[0]?.failed), "the line it logged").toContain(
		`the quest at ${broken} can't be read for its claims: Front-matter invalid`,
	);
});

it("fails before sweeping when another folder's README takes a quest's id", async () => {
	// The walk keeps one quest per id, so the other's trees would go.
	questListing(SPENT);
	questListing("/src/repo/.worktrees/copy", { id: "QEST-20260731-BBBBBB" });
	const copy = join(seen.quests, "QEST-20260731-BBBBBB", "README.md");
	writeFileSync(
		copy,
		readFileSync(copy, "utf8").replace(
			"id: QEST-20260731-BBBBBB",
			"id: QEST-20260731-AAAAAA",
		),
	);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how the run ended").toBe("failed");
	expect(seen.claims, "the sweeps it ran").toEqual([]);
	// Whichever folder the walk read last keeps the id; the reason names
	// the other folder's quest either way.
	expect(String(logLines()[0]?.failed), "the line it logged").toMatch(
		/can't be read for its claims: (the README at .* names its id|its README names another folder's quest)/,
	);
});

it("fails before sweeping when a quest's folder is a link to nothing", async () => {
	// It may lead to a quest elsewhere, so it isn't one being made.
	const quest = join(seen.quests, "QEST-20260731-AAAAAA");
	symlinkSync(join(root, "quest-gone"), quest);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how the run ended").toBe("failed");
	expect(String(logLines()[0]?.failed), "the line it logged").toContain(
		`the quest at ${quest} can't be read for its claims: it is a link`,
	);
});

it("fails before sweeping when a quest's folder is a link", async () => {
	// The walk doesn't follow it, so the trees it lists would go.
	const kept = join(root, "kept");
	questListing(SPENT, { store: kept });
	const quest = join(seen.quests, "QEST-20260731-AAAAAA");
	symlinkSync(join(kept, "QEST-20260731-AAAAAA"), quest);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how the run ended").toBe("failed");
	expect(String(logLines()[0]?.failed), "the line it logged").toContain(
		`the quest at ${quest} can't be read for its claims: it is a link`,
	);
});

it("fails before sweeping when a realm is reached through a link", async () => {
	// No realm's reading follows the link, so its quests would claim nothing.
	const kept = mkdtempSync(join(tmpdir(), "realm-kept-"));
	const realm = join(otherRealmsQuests(), "..", "..");
	mkdirSync(join(realm, ".."), { recursive: true });
	symlinkSync(kept, realm);
	try {
		const ran = await sweepOutside({ env: {} });

		expect(ran.end, "how the run ended").toBe("failed");
		expect(seen.claims, "the sweeps it ran").toEqual([]);
		expect(String(logLines()[0]?.failed), "the line it logged").toContain(
			"is a link",
		);
	} finally {
		rmSync(kept, { recursive: true, force: true });
	}
});

it("fails before sweeping when another realm's quests are a link to nothing", async () => {
	// The quests may stand where the link points once it's back.
	const store = otherRealmsQuests();
	mkdirSync(join(store, ".."), { recursive: true });
	symlinkSync(join(root, "unmounted"), store);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how the run ended").toBe("failed");
	expect(seen.claims, "the sweeps it ran").toEqual([]);
	expect(String(logLines()[0]?.failed), "the line it logged").toContain(
		`the quests aren't at ${store}`,
	);
});

/** What the hook for an install at /harness passed on to node's resolver. */
function resolvedFrom(specifier: string, parentURL: string | undefined) {
	const asks: { asked: string; context: Record<string, unknown> }[] = [];
	harnessFromHere("/harness")(
		specifier,
		{ parentURL, conditions: ["node"] },
		(asked: string, context?: Record<string, unknown>) => {
			asks.push({ asked, context: context ?? {} });
		},
	);
	expect(asks, "node is asked once").toHaveLength(1);
	return asks[0];
}

it("resolves this package, named from outside its install, as the install, keeping the rest of the context", () => {
	const module = "file:///packages/world/sweep-providers.ts";
	for (const specifier of [
		"agentic-harness.pi",
		"agentic-harness.pi/core/exec",
	]) {
		expect(resolvedFrom(specifier, module), specifier).toEqual({
			asked: specifier,
			context: {
				parentURL: "file:///harness/package.json",
				conditions: ["node"],
			},
		});
	}
	// No parent given: not the install's own, so bound as well.
	expect(
		resolvedFrom("agentic-harness.pi/core/work", undefined)?.context.parentURL,
	).toBe("file:///harness/package.json");
});

it("leaves the install's own imports, and every other package, to node", () => {
	const own = "file:///harness/extensions/work-integration/sweep.ts";
	expect(
		resolvedFrom("agentic-harness.pi/core/exec", own)?.context.parentURL,
		"the install naming itself",
	).toBe(own);
	// A folder beside the install whose name only starts as its does.
	expect(
		resolvedFrom(
			"agentic-harness.pi/core/exec",
			"file:///harness-copy/sweep-providers.ts",
		)?.context.parentURL,
		"a module in a folder beside the install",
	).toBe("file:///harness/package.json");
	const module = "file:///packages/world/sweep-providers.ts";
	for (const specifier of [
		"agentic-harness.pi-more",
		"@scope/agentic-harness.pi",
		"node:fs",
		"./room-provider.ts",
	]) {
		expect(resolvedFrom(specifier, module)?.context.parentURL, specifier).toBe(
			module,
		);
	}
});

it("says a word of its start it couldn't write, and sweeps", async () => {
	// A folder where the word goes, which no file can be renamed over.
	mkdirSync(join(work(), "sweep.lock.sweeper"), { recursive: true });
	const told = vi.spyOn(process.stderr, "write").mockReturnValue(true);

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how its sweep ended").toBe("ran");
	expect(ran.troubles, "what went wrong beside").toEqual([
		expect.stringMatching(/^couldn't say it starts here: /),
	]);
	expect(logLines()[0], "the first line it logged").toHaveProperty("unsaid");
	expect(
		String(told.mock.calls[0]?.[0]),
		"what it told the journal first",
	).toMatch(/^pi-sweep: couldn't say it starts here: /);
	expect(exitCodeOf(ran), "the code it exits with").toBe(1);
});

it("says a stamp it couldn't write", async () => {
	// A folder where the stamp goes, which no file can be renamed over.
	mkdirSync(join(work(), "sweep.lock.outside"), { recursive: true });

	const ran = await sweepOutside({ env: {} });

	expect(ran.end, "how its sweep ended").toBe("ran");
	expect(ran.troubles, "what went wrong beside").toHaveLength(1);
	expect(logLines().at(-1), "the last line it logged").toHaveProperty(
		"unstamped",
	);
});
