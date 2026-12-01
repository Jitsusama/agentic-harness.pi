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

import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { Job, Room } from "./job.ts";

/** The gate's queue folder, in the account's runtime folder. */
export const GATE_QUEUE = "world-walk-queue";

/** What a ticket holding the gate's turn is named with first. */
const HELD = "held.";

/** The parts of a ticket's name: its class, when it was placed, its pid. */
const TICKET_PARTS = 3;

/** The processes in the gate's line: those that wait, and those holding its turn. */
export interface GateLine {
	readonly waiting: readonly number[];
	readonly holding: readonly number[];
}

/**
 * The gate's line from the names in its queue folder. A name starting
 * with a dot is a ticket being written, and one not of a ticket's shape
 * is nobody's.
 */
export function gateLineOf(names: readonly string[]): GateLine {
	const waiting: number[] = [];
	const holding: number[] = [];
	for (const name of names) {
		if (name.startsWith(".")) continue;
		const held = name.startsWith(HELD);
		const parts = (held ? name.slice(HELD.length) : name).split(".");
		const pid = Number(parts.at(-1));
		if (parts.length !== TICKET_PARTS || !Number.isInteger(pid) || pid <= 1) {
			continue;
		}
		(held ? holding : waiting).push(pid);
	}
	return { waiting, holding };
}

/**
 * The gate's line in the runtime folder `runtime`, or nothing where it
 * keeps none there.
 */
export function gateLineIn(runtime: string | undefined): GateLine | undefined {
	if (runtime === undefined || runtime === "") return undefined;
	try {
		return gateLineOf(readdirSync(join(runtime, GATE_QUEUE)));
	} catch {
		// No folder is no line: every walk holds its place, as before the
		// gate kept one.
		return undefined;
	}
}

/** What the queue reads of a job's processes to place it in the gate's line. */
export interface LineReaders {
	/** The pid of the shell running job `id`, while it is known. */
	readonly shellOf: (id: string) => number | undefined;
	/** Whether `pid` is `shell` or a process `shell` started. */
	readonly startedBy: (pid: number, shell: number) => boolean;
}

/**
 * The jobs, each running walk marked `inGateLine` while a process its
 * shell started waits for the gate's turn and none holds it, with every
 * other's mark taken off; and how many of the gate's turns are held by a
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
	const inLine = new Set(
		walking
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
		jobs: jobs.map((job) => {
			if (inLine.has(job.id)) return { ...job, inGateLine: true as const };
			if (job.inGateLine === undefined) return job;
			const { inGateLine: _left, ...rest } = job;
			return rest;
		}),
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
		room: { ...room, walksOutside: placed.heldOutside },
	};
}
