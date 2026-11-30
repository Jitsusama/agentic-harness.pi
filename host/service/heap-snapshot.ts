/**
 * A heap snapshot of the process a conversation runs in, written when
 * someone asks for one, so what a long-lived child holds can be named by
 * what retains it rather than guessed from its size. The two children
 * 3PXQTB and A2VLJN measured on 27 November held about 300 MiB of old
 * space beyond their whole history and extensions, and nothing else in a
 * running child can be read for it: children run with SIGUSR1 off, so no
 * inspector can be opened in one.
 *
 * Writing one stops the process's thread for as long as V8 walks its
 * heap, seconds for a heap of hundreds of MiB, so it is refused while the
 * conversation is busy, and the journal says how long each one took. A
 * snapshot holds every string the process holds, its environment's keys
 * among them, so it is written owner-only, in a hidden folder, `.raw`,
 * that only its owner can enter, inside a folder only its owner can
 * enter, and the journal names who asked for it, as the asker named
 * itself, so each copy of those secrets has someone to answer for it.
 *
 * Once written, the request is answered with the raw file, where its
 * summary will be and whether the raw file is kept, and the snapshot is
 * summed by type, figures only (heap-summary.ts), into an owner-only
 * `.summary.json` beside `.raw`, so whoever asked reads that and never
 * needs to open the raw file. The sum runs in a node process of its own
 * rather than a worker thread, so the conversation's thread, which
 * already paused once for the write, never pauses for it, and none of
 * its memory is the conversation's process's to hold or give back. The
 * journal says when the summary is written and how long it took, or why
 * it failed, in which case the raw file stays and why is written where
 * the summary would be, so whoever waits for it stops waiting. A sum
 * that ends without writing its summary has failed too.
 *
 * The agent fence hides `.raw` from every command it runs
 * (data/fence-hidden.json), so a fenced asker can neither read the raw
 * file nor remove it, though the summary beside it stays readable. So
 * the host removes the raw file itself once its summary is written,
 * unless its asker asked to keep it (`keepRaw`) for a retainers read,
 * which only a reader outside the fence can open. The list names paths
 * from the home folder, so it hides `.raw` only where the host's state
 * lies in `~/.local/state`; under an `XDG_STATE_HOME` elsewhere it is
 * not hidden. The fence hides only a folder there as a command starts,
 * so the supervising host makes `.raw` as it starts (keepSwept), before
 * any session runs one.
 *
 * Whatever is left past SNAPSHOT_KEPT_MS, a raw file kept or never
 * summed or a summary, is removed by a sweep: as each new snapshot
 * starts, and in the host that supervises the children as it starts and
 * every SWEEP_EVERY_MS (keepSwept, which run.ts starts), since a child
 * may end long before its snapshot's time is up. So one forgotten goes
 * within SWEEP_EVERY_MS of its time while a host runs, rather than being
 * kept for good. A sweep that can't read a folder or remove a file says
 * why in the journal and goes on, so it never stops a snapshot. One
 * whose write fails is removed at once, since a partial file is no
 * snapshot at all.
 */

import {
	chmodSync,
	existsSync,
	mkdirSync,
	readdirSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { writeHeapSnapshot } from "node:v8";
import { stateDir } from "../../lib/internal/paths.ts";
import { askedBy, hostRefusal } from "./dispatch.ts";
import { sumApart } from "./heap-sum-apart.ts";
import { writeSumFailure } from "./heap-summary.ts";

/** Only the owner may enter the folders snapshots are written in. */
const OWNER_ONLY_FOLDER = 0o700;
/** Only the owner may read a snapshot, which holds the process's secrets. */
const OWNER_ONLY_FILE = 0o600;
const BYTES_PER_MIB = 1024 * 1024;
const MS_PER_MINUTE = 60_000;
/** How long a snapshot or summary is kept before a sweep removes it. */
export const SNAPSHOT_KEPT_MS = 2 * 60 * 60 * 1000;
/** How often a running host sweeps, so a file past its time goes with no snapshot asked for. */
export const SWEEP_EVERY_MS = 10 * 60 * 1000;
/** The hidden folder, inside the snapshot folder, that raw snapshots go in. */
export const RAW_FOLDER = ".raw";
const SNAPSHOT_SUFFIX = ".heapsnapshot";
const SUMMARY_SUFFIX = ".summary.json";

/** Where a host writes heap snapshots' summaries, and their raw files in its RAW_FOLDER, unless told. */
export function snapshotFolder(): string {
	return join(stateDir("host-service"), "heap-snapshots");
}

/** What a snapshot's asker asked for, beyond which conversation. */
export interface SnapshotAsked {
	/** Who asked, as it named itself, for the journal. */
	readonly by?: string | undefined;
	/** Keep the raw file once summed, for a retainers read; removed once summed otherwise. */
	readonly keepRaw?: boolean | undefined;
}

/** What a snapshot wrote, as the request is answered. */
export interface Snapshot {
	readonly sessionId: string;
	/** The raw snapshot, in the snapshot folder's RAW_FOLDER. */
	readonly file: string;
	/** Where its summary will be written, once summed. */
	readonly summary: string;
	/** Whether the raw file is kept once summed, as asked, rather than removed. */
	readonly keepsRaw: boolean;
	readonly bytes: number;
	readonly tookMs: number;
}

/** How a snapshot is made: where, by what, and what the journal hears. */
export interface SnapshotPlaces {
	readonly folder?: string;
	/** Writes the snapshot to the file named; V8's own unless given. */
	readonly write?: (file: string) => void;
	/**
	 * Sums the raw snapshot into the summary file named, settling once it
	 * has, saying through `told` how it ran when not as asked;
	 * heap-sum-apart.ts's sumApart, in a process of its own, unless given.
	 */
	readonly sum?: (
		raw: string,
		into: string,
		told: { readonly say?: (line: string) => void },
	) => Promise<void>;
	readonly now?: () => Date;
	readonly clock?: () => number;
	readonly say?: (line: string) => void;
}

/**
 * Write a heap snapshot of this process for `sessionId`, which it runs
 * in `state`, as the caller named `asked.by` asked, and answer where it
 * went, where its summary will be and whether its raw file is kept;
 * refused while that conversation is busy, since the write stops its
 * thread. The sum starts once the snapshot is written and runs on after
 * the answer, removing the raw file once summed unless `asked.keepRaw`.
 */
export function snapshotHeap(
	sessionId: string,
	state: string,
	asked: SnapshotAsked,
	places: SnapshotPlaces = {},
): Snapshot {
	if (state === "busy")
		throw hostRefusal(
			"busy",
			`Conversation ${sessionId} is busy, and a heap snapshot stops its thread while it is written; ask again once it is idle`,
		);
	const folder = places.folder ?? snapshotFolder();
	const raws = makeOwnerOnly(folder);
	const now = places.now?.() ?? new Date();
	sweep(folder, now, places.say);
	const stamp = now.toISOString().replaceAll(":", "-");
	const file = join(raws, `${sessionId}-${stamp}${SNAPSHOT_SUFFIX}`);
	const summary = join(folder, `${sessionId}-${stamp}${SUMMARY_SUFFIX}`);
	// Made owner-only before V8 writes into it, which keeps a file's mode,
	// so its privacy rests on this rather than on what mode a Node makes
	// one with (24 makes it owner-only); and never over one already there.
	writeFileSync(file, "", { mode: OWNER_ONLY_FILE, flag: "wx" });
	const askedFor = `asked by ${askedBy(asked.by)}`;
	const clock = places.clock ?? Date.now;
	const started = clock();
	try {
		(places.write ?? ((into) => writeHeapSnapshot(into)))(file);
	} catch (error) {
		rmSync(file, { force: true });
		places.say?.(
			`A heap snapshot of conversation ${sessionId}'s process, ${askedFor}, failed after ${clock() - started} ms, and its partial file was removed: ${reasonOf(error)}`,
		);
		throw error;
	}
	const tookMs = clock() - started;
	const bytes = statSync(file).size;
	places.say?.(
		`Wrote a heap snapshot of conversation ${sessionId}'s process, ${Math.round(bytes / BYTES_PER_MIB)} MiB, to ${file}, ${askedFor}; its thread stopped for ${tookMs} ms`,
	);
	const keepsRaw = asked.keepRaw === true;
	sumInBackground(file, summary, keepsRaw, places);
	return { sessionId, file, summary, keepsRaw, bytes, tookMs };
}

/**
 * Sum `file` into `summary` without waiting, then remove `file` unless
 * `keepsRaw`, saying in the journal when it is written, how long it took
 * and what became of the raw file, or why the sum failed, which leaves
 * the raw file where it is. A failure is written to `summary` too,
 * since its asker reads that and not the journal.
 */
function sumInBackground(
	file: string,
	summary: string,
	keepsRaw: boolean,
	places: SnapshotPlaces,
): void {
	const clock = places.clock ?? Date.now;
	const sum = places.sum ?? sumApart;
	const started = clock();
	// The answer goes first; a sum that throws as it starts fails as one
	// that rejects does, never in the request's own call.
	Promise.resolve()
		.then(() => sum(file, summary, { say: places.say }))
		.then(() => {
			if (!existsSync(summary))
				throw new Error("it ended without writing its summary");
		})
		.then(
			() => {
				const summed = `Summed heap snapshot ${file} into ${summary} in ${clock() - started} ms`;
				// Removed whether or not a journal hears of it.
				const fate = keepsRaw ? keptRaw() : removedRaw(file);
				places.say?.(`${summed}, ${fate}`);
			},
			(error: unknown) => {
				const reason = reasonOf(error);
				const unsaid = sayFailure(reason, summary);
				places.say?.(
					`Heap snapshot ${file} could not be summed after ${clock() - started} ms, so the raw file stays until the sweep, once ${SNAPSHOT_KEPT_MS / MS_PER_MINUTE} minutes old: ${reason}${unsaid}`,
				);
			},
		);
}

/** What became of a raw file kept once summed, as its asker asked. */
function keptRaw(): string {
	return `keeping the raw file, as its asker asked, until the sweep, once ${SNAPSHOT_KEPT_MS / MS_PER_MINUTE} minutes old`;
}

/**
 * Remove the raw `file`, now summed, answering what became of it: one
 * that can't be removed stays for the sweep, and the journal says why.
 */
function removedRaw(file: string): string {
	try {
		rmSync(file, { force: true });
		return "and removed the raw file";
	} catch (error) {
		return `but the raw file could not be removed, so it stays until the sweep, once ${SNAPSHOT_KEPT_MS / MS_PER_MINUTE} minutes old: ${reasonOf(error)}`;
	}
}

/**
 * Write why a sum failed where its summary would be, answering what the
 * journal adds: that a whole summary written as it ended stays, or that
 * even that can't be written, when its asker waits out its wait.
 */
function sayFailure(reason: string, summary: string): string {
	try {
		return writeSumFailure(reason, summary)
			? ""
			: `; its summary was written whole all the same, so it stays at ${summary}`;
	} catch (error) {
		return `; nor could it say so at ${summary}: ${reasonOf(error)}`;
	}
}

/** Why `error` happened, as a line for the journal. */
function reasonOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** How a host keeps the snapshot folder swept while it runs. */
export interface SweepPlaces {
	/** The folder swept; snapshotFolder() unless given. */
	readonly folder?: string;
	/** How often, in ms; SWEEP_EVERY_MS unless given. */
	readonly everyMs?: number;
	readonly now?: () => Date;
	readonly say?: (line: string) => void;
}

/**
 * Sweep the snapshot folder now and every `everyMs`, on a timer that
 * keeps no process alive, so a raw file or summary past its time goes
 * though no snapshot is asked for; answers how to stop.
 */
export function keepSwept(places: SweepPlaces = {}): () => void {
	const folder = places.folder ?? snapshotFolder();
	// The fence hides RAW_FOLDER only if it is there when a command
	// starts, so it is made before any session runs one, and made again
	// at each sweep, so one removed while the host runs is back within
	// SWEEP_EVERY_MS rather than at the next snapshot (F56 on #2504).
	const keepHidden = () => {
		try {
			makeOwnerOnly(folder);
		} catch (error) {
			places.say?.(
				`Could not make ${join(folder, RAW_FOLDER)} owner-only, so the agent fence may not hide it from a command started before it is made: ${reasonOf(error)}`,
			);
		}
	};
	const sweepNow = () => {
		keepHidden();
		sweep(folder, places.now?.() ?? new Date(), places.say);
	};
	sweepNow();
	const timer = setInterval(sweepNow, places.everyMs ?? SWEEP_EVERY_MS);
	timer.unref();
	return () => clearInterval(timer);
}

/**
 * Make `folder` and its RAW_FOLDER, owner-only, answering the raw
 * folder; mkdir leaves a folder already there as it stood, so each is
 * made owner-only after.
 */
function makeOwnerOnly(folder: string): string {
	const raws = join(folder, RAW_FOLDER);
	mkdirSync(raws, { recursive: true, mode: OWNER_ONLY_FOLDER });
	chmodSync(folder, OWNER_ONLY_FOLDER);
	chmodSync(raws, OWNER_ONLY_FOLDER);
	return raws;
}

/**
 * Remove every raw snapshot and summary under `folder` last written more
 * than SNAPSHOT_KEPT_MS before `now`, saying each. Only files named as a
 * snapshot or a summary are touched, so nothing else kept there is lost.
 * Raw snapshots are looked for beside the summaries too, where a host
 * from before RAW_FOLDER wrote them. A folder that isn't there holds
 * nothing to sweep; one that can't be read, or a file that can't be
 * removed, is said and passed over, so the sweep never throws.
 */
function sweep(
	folder: string,
	now: Date,
	say: ((line: string) => void) | undefined,
): void {
	const kinds = [
		{
			in: join(folder, RAW_FOLDER),
			suffix: SNAPSHOT_SUFFIX,
			what: "heap snapshot",
		},
		{ in: folder, suffix: SNAPSHOT_SUFFIX, what: "heap snapshot" },
		{ in: folder, suffix: SUMMARY_SUFFIX, what: "heap snapshot summary" },
		// What a sum killed as it wrote aside left, which nothing else
		// removes once its process is gone (F4/F18 on #2515).
		...["summed", "failed"].map((whom) => ({
			in: folder,
			suffix: `${SUMMARY_SUFFIX}.${whom}.partial`,
			what: "heap snapshot summary's partial file",
		})),
	];
	// Each folder is listed once, though two kinds are looked for in it.
	const listings = new Map<string, readonly string[]>();
	const listed = (inFolder: string): readonly string[] => {
		const held = listings.get(inFolder);
		if (held !== undefined) return held;
		let names: readonly string[] = [];
		try {
			names = readdirSync(inFolder);
		} catch (error) {
			if (codeOf(error) !== "ENOENT")
				say?.(
					`Could not look for heap snapshot files past their time in ${inFolder}, so none there was removed: ${reasonOf(error)}`,
				);
		}
		listings.set(inFolder, names);
		return names;
	};
	for (const kind of kinds) {
		for (const name of listed(kind.in)) {
			if (!name.endsWith(kind.suffix)) continue;
			const file = join(kind.in, name);
			try {
				// Its host, or another sweep, may remove it between the listing and here.
				const written = statSync(file, { throwIfNoEntry: false })?.mtimeMs;
				if (written === undefined) continue;
				if (now.getTime() - written <= SNAPSHOT_KEPT_MS) continue;
				rmSync(file, { force: true });
				say?.(
					`Removed ${kind.what} ${file}, written ${Math.round((now.getTime() - written) / MS_PER_MINUTE)} minutes ago`,
				);
			} catch (error) {
				say?.(
					`Could not remove ${kind.what} ${file}, though it may be past its time: ${reasonOf(error)}`,
				);
			}
		}
	}
}

/** The code a system call's error carries, such as ENOENT, or none. */
function codeOf(error: unknown): unknown {
	return typeof error === "object" && error !== null
		? Reflect.get(error, "code")
		: undefined;
}
