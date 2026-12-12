/**
 * Which roster rounds still run on this machine, and what their young
 * ones keep back from its reading of memory.
 *
 * A machine's memory reads only as it stands: a round's reviewers load
 * a minute or more after it starts, so a reading taken beside a round
 * just started leaves out what that round is about to take. On 30
 * November the desktop had no reading of what a round just started would
 * take. So Linux's `MemAvailable` is read once
 * {@link ROUND_TAKES_BYTES} is kept back for each round not yet settled
 * ({@link keptForYoung}, 85PKB2, 1 December). A round settles
 * {@link SETTLED_AFTER_MS} in, or sooner once each running reviewer's
 * own process has run {@link LOADED_AFTER_MS}, as its lease says.
 *
 * Until 4 December 2026 a Mac also held a start while other rounds ran
 * there, by a count and by its free memory. The person ruled every
 * such wait out that day, so nothing here holds a start any more: the
 * reading only says, in a round's answer, what the machine was short
 * of as the round started.
 *
 * A round takes its start, then builds its tree again and writes its
 * ledger, which for a World change can take a minute or more, and its
 * folder comes only with its first reviewer. So a start claims its
 * round under {@link STARTS_CLAIMED} as it takes it, and the claim
 * counts as a young round until its own round's folder comes: the round
 * names its run in the claim before it asks its first reviewer, and the
 * folder of that name answers it, never another round's. A claim whose
 * process is gone, or whose round still has no folder
 * {@link STARTING_FOR_MS} after, has failed before its reviewers and
 * counts no more, which is also how a claim its round never named ends;
 * a round that gives its start back drops its claim.
 *
 * A round is read from the folders its reviewers leave under the
 * transcripts' `runs`, judged by the same supervisor lease the collect
 * path reads, so a round counts as running exactly while a collect
 * would refuse it. A judge and an audit ask one participant each and
 * are not counted. A retry asks one reviewer into a roster round's
 * folder, and does count while it runs inside that round's look back,
 * since its reviewer loads here like any other. So does a round whose
 * reviewers run on another machine: its supervisors run here, and
 * nothing on disk says where a reviewer's model ran.
 */

import { randomUUID } from "node:crypto";
import {
	mkdir,
	readdir,
	readFile,
	rename,
	stat,
	unlink,
	writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { rosterStartOf } from "../../lib/core/review/ask/start-spacing.ts";
import type { KeptBack } from "../../lib/internal/machine/room.ts";
import {
	askedOnceWithTicks,
	type TickFacts,
	tickFacts,
} from "../../lib/internal/process-ticks.ts";
import { isRecord } from "../../lib/internal/record.ts";
import { ReviewerArtifactsStore } from "../../lib/subagent/artifacts.ts";
import {
	type LeaseRecord,
	STARTING_FOR_MS,
	supervisorStanding,
} from "../../lib/subagent/lease.ts";

/**
 * How long a round may hold a Mac's starts, however its supervisors
 * stand. A round's reviewers start together, and the longest wall on
 * the work Mac's rosters is 90 minutes, so a round older than two hours
 * has ended or wedged: a supervisor alive past its own wall would
 * otherwise hold every Mac round behind it. Reading every round on
 * disk would cost a look for nothing besides.
 */
export const RUNNING_LOOK_BACK_MS = 2 * 60 * 60_000;

/**
 * How long a round runs before its reviewers have surely loaded: they
 * load a minute or more after it starts, so by three minutes they
 * have, and the memory reading includes what they take. A round
 * younger than this has its share kept back from the reading.
 */
export const SETTLED_AFTER_MS = 3 * 60_000;

/**
 * How long a reviewer's own process runs before it has loaded: a pi
 * reads its extensions and session in seconds, so a round each of
 * whose running reviewers has run this long is settled before
 * {@link SETTLED_AFTER_MS}, and the next reading counts what it takes.
 */
export const LOADED_AFTER_MS = 60_000;

/**
 * What a round's reviewers take once they have loaded: 3 to 4 GB, as
 * the work Mac reads them (1OGSE7), so the most of that.
 */
export const ROUND_TAKES_BYTES = 4 * 1024 ** 3;

/**
 * The folder under the transcripts where a start claims its
 * round until the round's own folder comes.
 */
export const STARTS_CLAIMED = "starting";

/**
 * How far ahead of a look a claim may say it was taken and still count:
 * a clock read a moment apart in two processes, never more. A claim
 * further ahead was written by a clock that has since gone back, or by
 * nothing that claims starts, and would otherwise hold every start for
 * as long as it stayed ahead.
 */
export const CLAIM_AHEAD_MS = 5_000;

/** A start a round claimed, as its file says it. */
interface Claim {
	readonly file: string;
	readonly at: number;
	readonly pid: number;
	readonly change: string;
	/** The run its round named, once it named one. */
	readonly runId?: string;
}

/** A start claimed, which its round names and drops. */
export interface ClaimedStart {
	/** Drops the claim, for a round that gives its start back. */
	readonly drop: () => Promise<void>;
	/** Ties the claim to the run its round opened, whose folder answers it. */
	readonly named: (runId: string) => Promise<void>;
}

/**
 * Claims a roster round's start on `change` under `stateDir`, taken at
 * `now` by the process `pid`, so the starts after it count the round
 * before its folder comes. Written whole or not at all, so no look
 * reads half a claim.
 */
export async function claimRosterStart(
	stateDir: string,
	change: string,
	now: number = Date.now(),
	pid: number = process.pid,
): Promise<ClaimedStart> {
	const folder = join(stateDir, STARTS_CLAIMED);
	await mkdir(folder, { recursive: true });
	const file = join(folder, `${now}-${pid}-${randomUUID()}.json`);
	const said = { at: now, pid, change };
	await writeWhole(file, said);
	return {
		drop: () => forget(file),
		named: (runId) => writeWhole(file, { ...said, runId }),
	};
}

/**
 * Writes `said` to `file` through a file beside it renamed over it, so
 * a look reads the old claim or the new one and never a part.
 */
async function writeWhole(file: string, said: object): Promise<void> {
	const written = `${file}.${randomUUID()}.writing`;
	try {
		await writeFile(written, JSON.stringify(said));
		await rename(written, file);
	} catch (error) {
		await forget(written);
		throw error;
	}
}

/** A round still running here, and how many of its reviewers are yet to answer. */
export interface RunningRound {
	readonly runId: string;
	readonly reviewersRunning: number;
	/** How long it has run, so a wait behind a wedged round shows as one. */
	readonly runningMs?: number;
	/**
	 * How long the youngest of its running reviewers' processes has run,
	 * when each lease names its process's start; absent while any is yet
	 * to start or says nothing of it.
	 */
	readonly reviewersUpMs?: number;
}

/**
 * Whether `round`'s reviewers have loaded, so the memory reading counts
 * what they take: once it is {@link SETTLED_AFTER_MS} in, or once each
 * running reviewer's process has run {@link LOADED_AFTER_MS}. A round
 * whose age is unknown reads as young, to keep back rather than guess.
 */
function settled(round: RunningRound): boolean {
	if ((round.runningMs ?? 0) >= SETTLED_AFTER_MS) return true;
	return (
		round.reviewersUpMs !== undefined && round.reviewersUpMs >= LOADED_AFTER_MS
	);
}

/**
 * What Linux keeps back from `MemAvailable` for the rounds in `running`
 * not yet settled, {@link ROUND_TAKES_BYTES} each, since the reading may
 * leave their reviewers out; nothing when every round has settled.
 */
export function keptForYoung(
	running: readonly RunningRound[],
): KeptBack | undefined {
	const young = running.filter((round) => !settled(round));
	const [only] = young;
	if (only === undefined) return undefined;
	return {
		gib: (young.length * ROUND_TAKES_BYTES) / BYTES_PER_GIB,
		for:
			young.length === 1
				? `${only.runId}, whose reviewers may not have loaded`
				: `${young.length} rounds whose reviewers may not have loaded (${young.map((round) => round.runId).join(", ")})`,
	};
}

const BYTES_PER_GIB = 1024 ** 3;

/**
 * Every roster round under `stateDir` that still runs on this machine,
 * newest first, or none. A round whose folder holds no reviewer yet
 * counts as running while it is young, as a supervisor's own missing
 * lease does, since its reviewers are being handed out; so does a start
 * claimed whose round's folder is yet to come.
 */
export async function rosterRoundsRunning(
	stateDir: string,
	facts: TickFacts = tickFacts,
	now: number = Date.now(),
): Promise<RunningRound[]> {
	const store = new ReviewerArtifactsStore(stateDir);
	// One process listing for every reviewer this look reads, not one each.
	const once = askedOnceWithTicks(facts);
	// One listing for the whole look: a folder that comes after it counts
	// by its claim, and one before it by itself, never neither.
	const listed = await namesIn(store.runsDir);
	const recent = listed
		.map((name) => ({ name, at: rosterStartOf(name) }))
		.filter(
			(run): run is { name: string; at: number } =>
				run.at !== undefined && now - run.at < RUNNING_LOOK_BACK_MS,
		)
		.sort((a, b) => b.at - a.at);
	const running: RunningRound[] = [];
	for (const run of recent) {
		const round = await stillRunning(store, run, once, now);
		if (round !== undefined) running.push(round);
	}
	const folders = new Set(listed);
	for (const claim of await claimsStanding(stateDir, folders, facts, now)) {
		running.push({
			runId: `a round on ${claim.change} taking its start`,
			reviewersRunning: 0,
			// No reviewer of a claimed round has loaded, however long ago
			// it was taken, so it keeps its share back until its folder
			// comes or the claim ends.
			runningMs: 0,
		});
	}
	return running.sort((a, b) => (a.runningMs ?? 0) - (b.runningMs ?? 0));
}

/**
 * The claims under `stateDir` whose process still runs and whose round
 * may yet leave its folder, oldest first; the rest are removed: those
 * whose round's folder is among `folders`, which counts the round from
 * then on, and those that can't be read as a claim once a round would
 * have left its folder.
 */
async function claimsStanding(
	stateDir: string,
	folders: ReadonlySet<string>,
	facts: TickFacts,
	now: number,
): Promise<Claim[]> {
	const folder = join(stateDir, STARTS_CLAIMED);
	let names: string[];
	try {
		names = await readdir(folder);
	} catch {
		// No folder yet means no start has been claimed here.
		return [];
	}
	const standing: Claim[] = [];
	for (const name of names) {
		const file = join(folder, name);
		if (name.endsWith(".writing")) {
			// A claim being written; one left by a write that died goes
			// once a round would have left its folder.
			if (await olderThan(file, STARTING_FOR_MS, now)) await forget(file);
			continue;
		}
		const claim = await claimIn(file);
		if (claim === undefined) {
			if (await olderThan(file, STARTING_FOR_MS, now)) await forget(file);
			continue;
		}
		const answered = claim.runId !== undefined && folders.has(claim.runId);
		if (
			answered ||
			claim.at > now + CLAIM_AHEAD_MS ||
			!facts.alive(claim.pid) ||
			now - claim.at >= STARTING_FOR_MS
		) {
			await forget(file);
			continue;
		}
		standing.push(claim);
	}
	return standing.sort((a, b) => a.at - b.at);
}

/** The claim `file` holds, or nothing when it can't be read as one. */
async function claimIn(file: string): Promise<Claim | undefined> {
	try {
		const said: unknown = JSON.parse(await readFile(file, "utf8"));
		if (!isRecord(said)) return undefined;
		const { at, pid, change, runId } = said;
		if (typeof at !== "number" || !Number.isFinite(at)) return undefined;
		// A pid of zero or less names a process group to kill(2), never one
		// process, so no claim a start wrote holds one.
		if (typeof pid !== "number" || !Number.isInteger(pid) || pid <= 0) {
			return undefined;
		}
		return {
			file,
			at,
			pid,
			change: typeof change === "string" ? change : "a change",
			...(typeof runId === "string" && runId !== "" ? { runId } : {}),
		};
	} catch {
		// Unreadable, or removed by another look: not a claim to count.
		return undefined;
	}
}

/**
 * Whether `file` was last written at least `ms` before `now`; false
 * when it can't be read, as when another look removed it.
 */
async function olderThan(
	file: string,
	ms: number,
	now: number,
): Promise<boolean> {
	try {
		return now - (await stat(file)).mtimeMs >= ms;
	} catch {
		return false;
	}
}

/** Removes `file`, which another look may already have removed. */
async function forget(file: string): Promise<void> {
	try {
		await unlink(file);
	} catch {
		// Gone already, as another look or the round's own drop left it.
	}
}

/** The round `run` as its reviewers stand, when it still runs here. */
async function stillRunning(
	store: ReviewerArtifactsStore,
	run: { readonly name: string; readonly at: number },
	once: TickFacts,
	now: number,
): Promise<RunningRound | undefined> {
	const { reviewersDir } = store.rootPaths(run.name);
	const reviewers = await namesIn(reviewersDir);
	const runningMs = now - run.at;
	if (reviewers.length === 0) {
		const starting = await youngerThan(
			reviewersDir,
			run.at,
			STARTING_FOR_MS,
			now,
		);
		return starting
			? { runId: run.name, reviewersRunning: 0, runningMs }
			: undefined;
	}
	let reviewersRunning = 0;
	const upFor: (number | undefined)[] = [];
	for (const reviewerId of reviewers) {
		const standing = await supervisorStanding(
			store,
			run.name,
			reviewerId,
			once,
			now,
		);
		if (standing.kind === "running" || standing.kind === "starting") {
			reviewersRunning += 1;
			upFor.push(
				standing.kind === "running"
					? await processUpMs(store, run.name, reviewerId, now)
					: undefined,
			);
		}
	}
	if (reviewersRunning === 0) return undefined;
	// A council asks its lead alone, and those sharing its request once
	// the lead first responds (council.ts), so one reviewer asked says
	// nothing of when the round's load is over: its processes count once
	// two are asked. That holds for a roster of one model, as rounds run;
	// one of several asks the others beside the lead, and nothing here
	// says how many it has, so it may read settled sooner.
	const reviewersUpMs = reviewers.length >= 2 ? youngestUp(upFor) : undefined;
	return reviewersUpMs === undefined
		? { runId: run.name, reviewersRunning, runningMs }
		: { runId: run.name, reviewersRunning, runningMs, reviewersUpMs };
}

/** How long a reviewer's own process has run, as its lease says, if it says. */
async function processUpMs(
	store: ReviewerArtifactsStore,
	runId: string,
	reviewerId: string,
	now: number,
): Promise<number | undefined> {
	const { leasePath } = store.paths(runId, reviewerId);
	const lease = await store.readJson<LeaseRecord>(leasePath).catch(() => null);
	const started = lease?.childStartedAt;
	return typeof started === "number" ? now - started : undefined;
}

/** The least of `upFor`, or nothing when any is unknown. */
function youngestUp(
	upFor: readonly (number | undefined)[],
): number | undefined {
	let least: number | undefined;
	for (const up of upFor) {
		if (up === undefined) return undefined;
		least = least === undefined ? up : Math.min(least, up);
	}
	return least;
}

/** The folder names in `folder`, or none when it can't be read. */
async function namesIn(folder: string): Promise<string[]> {
	try {
		const entries = await readdir(folder, { withFileTypes: true });
		return entries.filter((entry) => entry.isDirectory()).map((e) => e.name);
	} catch {
		// No folder yet means no round, or no reviewer, has started there.
		return [];
	}
}

/**
 * Whether a round's folder is younger than `windowMs`: its reviewers'
 * folder when it has one, else the start its name says.
 */
async function youngerThan(
	folder: string,
	startedAt: number,
	windowMs: number,
	now: number,
): Promise<boolean> {
	let since = startedAt;
	try {
		const { birthtimeMs, mtimeMs } = await stat(folder);
		since = birthtimeMs > 0 ? birthtimeMs : mtimeMs;
	} catch {
		// No reviewers' folder yet: the name's start is all there is.
	}
	return now - since < windowMs;
}
