/**
 * World's push gate's own line of walks, as the queue reads it, so a walk
 * waiting there holds none of the places walks wait for here.
 *
 * Run as an agent's `git`, the gate has every fetch, pull, gc and repack
 * of a repository that borrows World's objects wait for its one turn,
 * through a ticket in `world-walk-queue` in the runtime folder
 * (world-push-gate's queue.rs): named `class.placed.pid` while it waits,
 * renamed `held.` and that once it holds the turn. A walk given its place
 * here then waits there, mapping no packs, yet holding one of the places
 * (needs.ts's `WALKS_AT_ONCE`): from 19:50 to 21:41 on 30 November both
 * were held by fetches of single branches that ran to the gate's 30
 * minutes, while 46 walks waited over 10 minutes behind them and a fetch
 * of main waited 4,773 s. A fenced command's runtime folder is its own,
 * so the gate keeps it a line of one and its ticket never shows here:
 * such a walk holds its place as before.
 */

import {
	closeSync,
	constants,
	fstatSync,
	lstatSync,
	openSync,
	readdirSync,
	readSync,
} from "node:fs";
import { isAbsolute, join } from "node:path";
import { startTicksFromProcSync } from "../process-ticks.ts";
import type { Job, Room } from "./job.ts";

/** The gate's queue folder, in the account's runtime folder. */
export const GATE_QUEUE = "world-walk-queue";

/** What a ticket holding the gate's turn is named with first. */
const HELD = "held.";

/** A ticket's name, `class.placed.pid`, as queue.rs writes it. */
const TICKET = /^(?:held\.)?[012]\.\d+\.(\d+)$/;

/** The first pid a ticket's waiter can have: init's is 1. */
const FIRST_WAITER = 2;

/**
 * The most of a ticket's file read. queue.rs writes `pid start who`, a
 * pid, a tick count and a short name, well under this; a file larger is
 * none the gate wrote, and reading it whole would be reading what anyone
 * put there.
 */
const TICKET_BYTES = 256;

/** The processes in the gate's line: those that wait, and those holding its turn. */
export interface GateLine {
	readonly waiting: readonly number[];
	readonly holding: readonly number[];
	/**
	 * When the newest live held ticket was renamed held, in epoch
	 * milliseconds, as its ctime says: the gate takes its turn by that
	 * rename and writes a ticket only as it is placed (queue.rs), so it is
	 * when that walk began. Left out where no held ticket's time reads.
	 */
	readonly turnSince?: number;
}

/**
 * The gate's line from the names in its queue folder, of the tickets
 * whose waiter `lives`. A name being written starts with a dot, so is
 * none of a ticket's shape, and nor is anything else in the folder.
 */
export function gateLineOf(
	names: readonly string[],
	lives: (name: string, pid: number) => boolean = () => true,
): GateLine {
	const waiting: number[] = [];
	const holding: number[] = [];
	for (const name of names) {
		const pid = Number(TICKET.exec(name)?.[1]);
		if (!Number.isSafeInteger(pid) || pid < FIRST_WAITER) continue;
		if (!lives(name, pid)) continue;
		(name.startsWith(HELD) ? holding : waiting).push(pid);
	}
	return { waiting, holding };
}

/**
 * When the waiter a ticket names started, in ticks since boot, as its
 * file says (queue.rs: `pid start who`), or nothing where the file isn't
 * a ticket's. It is opened without waiting and read only as a regular
 * file, so nothing put there under a ticket's name holds the keep.
 */
function startSaid(path: string, pid: number): number | undefined {
	const fd = openSync(
		path,
		constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW,
	);
	try {
		if (!fstatSync(fd).isFile()) return undefined;
		const buffer = Buffer.alloc(TICKET_BYTES);
		const size = readSync(fd, buffer, 0, TICKET_BYTES, 0);
		if (size === TICKET_BYTES) return undefined;
		const [named, start] = buffer.toString("utf8", 0, size).trim().split(/\s+/);
		if (Number(named) !== pid || start === undefined) return undefined;
		return /^\d+$/.test(start) ? Number(start) : undefined;
	} finally {
		closeSync(fd);
	}
}

/**
 * Whether a ticket's waiter still runs. A ticket is left behind by a
 * waiter killed before it could take it away, and the gate drops it only
 * as another waiter looks, so one left while nobody else waits would
 * otherwise hold the turn for as long as it stays; a pid given since to
 * another process starts at another tick. Each side errs where it
 * spares memory: a waiting ticket counts only once shown live, since a
 * walk counted as waiting gives up its place, and a held one stays until
 * shown dead, since the turn it holds counts as a walk. A held ticket
 * whose pid runs nothing is dead whatever its file says, so one a
 * killed waiter left half written frees the turn.
 */
function ticketLives(
	said: () => number | undefined,
	held: boolean,
	startOf: (pid: number) => number | undefined,
	pid: number,
): boolean {
	let start: number | undefined;
	try {
		start = said();
	} catch {
		// A ticket gone between the listing and the read has taken its turn
		// or left the line; one that can't be read is judged unread.
		start = undefined;
	}
	if (!held) return start !== undefined && startOf(pid) === start;
	// A process's start can't be read at all where /proc can't, so a held
	// ticket is shown dead only where this process's own start reads.
	if (startOf(process.pid) === undefined) return true;
	const runs = startOf(pid);
	if (runs === undefined) return false;
	return start === undefined || runs === start;
}

/**
 * The gate's line in the runtime folder `runtime`, of the tickets whose
 * waiter still runs, as `startOf` says when each started in ticks since
 * boot; or nothing where it keeps none there, the folder isn't one a
 * path can name from anywhere, or it is no folder of this account's,
 * whose tickets anyone could have written.
 */
export function gateLineIn(
	runtime: string | undefined,
	startOf: (pid: number) => number | undefined = startTicksFromProcSync,
): GateLine | undefined {
	if (runtime === undefined || !isAbsolute(runtime)) return undefined;
	const folder = join(runtime, GATE_QUEUE);
	let names: string[];
	try {
		if (!ownFolder(runtime) || !ownFolder(folder)) return undefined;
		names = readdirSync(folder);
	} catch {
		// No folder is no line: every walk holds its place, as before the
		// gate kept one.
		return undefined;
	}
	const heldLive: string[] = [];
	const line = gateLineOf(names, (name, pid) => {
		const held = name.startsWith(HELD);
		const lives = ticketLives(
			() => startSaid(join(folder, name), pid),
			held,
			startOf,
			pid,
		);
		if (lives && held) heldLive.push(name);
		return lives;
	});
	const turnSince = newestChange(folder, heldLive);
	return turnSince === undefined ? line : { ...line, turnSince };
}

/** The newest ctime of `names` in `folder`, in epoch ms, of those that read. */
function newestChange(
	folder: string,
	names: readonly string[],
): number | undefined {
	let newest: number | undefined;
	for (const name of names) {
		try {
			const changed = lstatSync(join(folder, name)).ctimeMs;
			newest = Math.max(newest ?? changed, changed);
		} catch {
			// Gone since it was read: its turn is over, and gives no time.
		}
	}
	return newest;
}

/**
 * Whether `path` is a folder itself, not a link to one, that this
 * account owns and no other can write, since a ticket another account
 * wrote there would pass for the gate's; true where the platform names
 * no account, as Windows. The gate's own are 0700 and 0755.
 */
function ownFolder(path: string): boolean {
	const stat = lstatSync(path);
	if (!stat.isDirectory()) return false;
	if (process.getuid === undefined) return true;
	return stat.uid === process.getuid() && (stat.mode & OTHERS_WRITE) === 0;
}

/** The mode bits that let a group or anyone write a folder. */
const OTHERS_WRITE = 0o022;

/** What the queue reads of a job's processes to place it in the gate's line. */
export interface LineReaders {
	/** The pid of the shell running job `id`, while it is known. */
	readonly shellOf: (id: string) => number | undefined;
	/** Whether `pid` is `shell` or a process `shell` started. */
	readonly startedBy: (pid: number, shell: number) => boolean;
}

/**
 * The jobs, each running walk marked `inGateLine` while a process its
 * shell started waits for the gate's turn and none holds it, since the
 * jobs come from disk each keep and a mark is never written there; and
 * how many of the gate's turns are held by a
 * process no running walk started, as a terminal's own git or the gate's
 * own prefetch, each walking where the queue counts nothing.
 */
export function placedInGateLine(
	jobs: readonly Job[],
	line: GateLine,
	read: LineReaders,
): { readonly jobs: Job[]; readonly heldOutside: number } {
	const walking = jobs.flatMap((job) => {
		if (job.kind !== "world-walk" || job.started === undefined) return [];
		if (job.answered) return [];
		const shell = read.shellOf(job.id);
		return shell === undefined ? [] : [{ id: job.id, shell }];
	});
	const startedIn = (pids: readonly number[], shell: number) =>
		pids.some((pid) => read.startedBy(pid, shell));
	// With no live ticket holding the turn, as between one holder going
	// and the next taking it, one of those waiting walks at any moment, so
	// none is counted as waiting.
	const turnHeld = line.holding.length > 0;
	const inLine = new Set(
		walking
			.filter(() => turnHeld)
			.filter(
				({ shell }) =>
					startedIn(line.waiting, shell) && !startedIn(line.holding, shell),
			)
			.map(({ id }) => id),
	);
	const heldOutside = line.holding.filter(
		(pid) => !walking.some(({ shell }) => read.startedBy(pid, shell)),
	).length;
	return {
		jobs: jobs.map((job) =>
			inLine.has(job.id) ? { ...job, inGateLine: true as const } : job,
		),
		heldOutside,
	};
}

/** Where the queue reads the gate's line, and the processes to place in it. */
export interface LineSources {
	/** The gate's line, or nothing where it keeps none here. */
	readonly gateLine?: () => GateLine | undefined;
	readonly shellOf: LineReaders["shellOf"];
	readonly startedBy?: LineReaders["startedBy"];
}

/**
 * The jobs placed in the gate's line (`placedInGateLine`), and the room
 * with the gate's turns held outside the queue; both as they were where
 * the gate keeps no line here, or its processes can't be read.
 */
export function linedUp<R extends Room>(
	jobs: Job[],
	room: R,
	sources: LineSources,
): { readonly jobs: Job[]; readonly room: R } {
	const line = sources.gateLine?.();
	const { shellOf, startedBy } = sources;
	if (line === undefined || startedBy === undefined) return { jobs, room };
	const placed = placedInGateLine(jobs, line, { shellOf, startedBy });
	return {
		jobs: placed.jobs,
		room: {
			...room,
			walksOutside: placed.heldOutside,
			...(line.turnSince === undefined
				? {}
				: { gateTurnSince: line.turnSince }),
		},
	};
}
