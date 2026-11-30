/**
 * What a hosted conversation's stop keeps, what its close for good ends,
 * and what a host restart would end of its background work. A stop short
 * of a close for good (a park, a host's stop, a release to another
 * holder, pi's replacement) keeps what its ended calls left running, as
 * plain pi does, noting it (left-running.ts) so every reap spares it for
 * a day; a close for good ends that too.
 */
import type { StampedEnding } from "../../lib/core/session/host.ts";
import { carryUnderWay } from "../../lib/internal/carry/under-way.ts";
import { carriedCalls } from "../../lib/internal/shell/kept.ts";
import { findJobHost } from "../../lib/jobs/host.ts";
import type { CarriedShells } from "./carried-shells.ts";
import { TableUnread } from "./darwin-process-table.ts";
import { isHeavy } from "./heavy.ts";
import { leftRunning, sparedUnder } from "./left-running.ts";
import type { EventBus } from "./pi-session.ts";
import {
	callsLeftRunning,
	markedByConversation,
	type ProcessTable,
	processTable,
	REAP_WAITED,
	reapLeftBehind,
	reapToolChildren,
} from "./tool-children.ts";

/** How a conversation stopped, as its release left it. */
export interface Stopped {
	readonly ending?: StampedEnding;
	readonly parking?: boolean;
	/**
	 * Its close hands it on, to pi's replacement in its seat or to another
	 * holder, so what its ended calls left is kept, as a stop keeps it.
	 */
	handsOn?: boolean;
}

/** A conversation's work as its job host holds it, while pi runs it. */
export interface Running {
	readonly runtime?: unknown;
	readonly bus: EventBus;
}

/** What a conversation's stop keeps and its close ends. */
export interface StopKeeping {
	/** End what this host's dead predecessors' tools left running, held or not. */
	reapEarlier(hostKey: string): Promise<void>;
	/**
	 * End what a conversation's tools left running, sparing what is carried
	 * or kept. Between `resuming` and `resumed`, the first reap of each
	 * conversation the start holds looks first at what one reading of the
	 * table, taken at the start's first such reap, named for it. A close's
	 * reap in `dropped` always reads the table for itself.
	 */
	reap(sessionId: string): Promise<void>;
	/**
	 * A start begins resuming the conversations it held, after
	 * `reapEarlier`: nothing of a held one runs in this host until pi builds
	 * it, which its first reap comes before, and the hosts whose tools left
	 * it processes have ended, so one reading of the table, however old,
	 * serves them all. That holds for processes marked honestly: this reap
	 * is tidying, never containment, since a tool may start one unmarked.
	 * A conversation the start doesn't hold (opened,
	 * adopted or pi's replacement) may have started tools since, so it
	 * reads the table for itself, as does every reap once a reading fails.
	 */
	resuming(held: Iterable<string>): void;
	/** The start is over: every reap reads the table for itself again. */
	resumed(): void;
	/** Keep or end what a released conversation's ended calls left, by how it stopped, then reap the rest. */
	afterRelease(sessionId: string, record: Stopped): Promise<void>;
	/** The service is releasing a conversation to another holder, so its close keeps what parks kept. */
	handsOn(sessionId: string): void;
	/** A parked conversation is dropped: closed for good, what its parks kept ends with it; released, it is kept. */
	dropped(sessionId: string): Promise<void>;
}

/** Keep what stops leave in the engine's state folder, saying in the journal what it keeps and ends. */
export function stopKeeping(options: {
	readonly stateDir: string;
	/** The folder what parks keep goes in at each use, rather than `stateDir`, as a child host keeps its own. */
	readonly keptIn?: () => string;
	readonly report: (error: unknown) => void;
	/**
	 * The process table every reap here reads, a conversation's, a
	 * start's of what an earlier host left, and a close's alike; Linux's
	 * /proc by default. A Mac has none, so none is reaped there.
	 */
	readonly table?: ProcessTable;
}): StopKeeping {
	const { report } = options;
	const table = options.table ?? processTable();
	// The start's one reading of the table, taken at the first reap of a
	// conversation it holds, and the held ones whose first reap hasn't had it.
	let start:
		| {
				scan?: Promise<Map<string, number[]>>;
				readonly unreaped: Set<string>;
				failed?: boolean;
		  }
		| undefined;
	// What parks kept of what ended calls left running is spared by every reap.
	const left = leftRunning(options);
	// Conversations the service is releasing to another holder, whose close keeps what parks kept.
	const handedOn = new Set<string>();
	// Conversations whose whole keep didn't land, which each reap tries
	// again before it ends anything, waiting while it still fails. Only
	// this host knows of them, so its restart lets the next host's start
	// end what they left.
	const keepOwed = new Set<string>();

	/** Keep a stopping conversation whole, owing the note where it didn't land; true where it did. */
	function keepWhole(sessionId: string): boolean {
		if (left.keepWhole(sessionId)) {
			keepOwed.delete(sessionId);
			return true;
		}
		keepOwed.add(sessionId);
		return false;
	}

	async function reap(sessionId: string): Promise<void> {
		if (keepOwed.has(sessionId) && !keepWhole(sessionId)) {
			report(`${REAP_WAITED} of ${sessionId}`);
			return;
		}
		await reapAmong(sessionId, await startScanFor(sessionId));
	}

	async function reapAmong(
		sessionId: string,
		among: readonly number[] | undefined,
	): Promise<void> {
		const reaped = await reapToolChildren(
			sessionId,
			table,
			left.spared(await carriedCalls(), sessionId),
			among,
		);
		// A close for good reaps its conversation's tools only this once.
		if (reaped.waited) report(`${REAP_WAITED} of ${sessionId}`);
	}

	/**
	 * What the start's reading named for a conversation it holds, on its
	 * first reap of the start; nothing for any other, or once it has had
	 * it, when what pi built since may have started more.
	 */
	async function startScanFor(
		sessionId: string,
	): Promise<readonly number[] | undefined> {
		const current = start;
		if (!current?.unreaped.delete(sessionId)) return undefined;
		current.scan ??= markedByConversation(table);
		try {
			return (await current.scan).get(sessionId) ?? [];
		} catch (error) {
			// Said once, by whichever reap hears it first: this reap and every
			// one after read the table for themselves, as outside a start.
			if (!current.failed) {
				current.failed = true;
				current.unreaped.clear();
				report(
					new Error(
						"The start's one reading of the process table failed, so each reap reads it for itself",
						{ cause: error },
					),
				);
			}
			return undefined;
		}
	}

	/** Spare no longer what a conversation closed for good kept, saying it in the journal; true when it kept any, or owed a keep. */
	function endKept(sessionId: string): boolean {
		const owed = keepOwed.delete(sessionId);
		const ended = left.closed(sessionId);
		if (ended > 0)
			report(
				`Ending at ${sessionId}'s close what ${ended} ended command${ended === 1 ? "" : "s"} left`,
			);
		return ended > 0 || owed;
	}

	/** Note what a stopped conversation's ended calls left running, saying it in the journal. */
	async function keepLeftRunning(
		sessionId: string,
		stop: "park" | "stop",
	): Promise<"kept" | "unread"> {
		// Where a look can't name by mark all a call left, as a loop asleep in
		// Apple's programs on a Mac, the stop keeps the whole conversation,
		// to its close or the day's end, rather than end what it couldn't see.
		// A note that didn't land keeps nothing, so its reap waits.
		if (table.marksHidden === true) {
			if (!keepWhole(sessionId)) return "unread";
			report(
				`Kept running through ${sessionId}'s ${stop} all it left, since this machine's process table can't name every process by its call`,
			);
			return "kept";
		}
		try {
			const marks = await callsLeftRunning(sessionId, table);
			if (marks.size === 0) return "kept";
			left.note(sessionId, marks);
			report(
				`Kept running through ${sessionId}'s ${stop} what ${marks.size} ended command${marks.size === 1 ? "" : "s"} left`,
			);
			return "kept";
		} catch (error) {
			// Unread for the moment, which calls left what isn't known, so the
			// stop keeps the whole conversation, which every later reap spares
			// to its close, the wake's and the next host's too, and its own
			// reap waits. Any other failure goes on, and its reap ends them as
			// before.
			if (error instanceof TableUnread) {
				if (!keepWhole(sessionId)) return "unread";
				report(
					`Kept running through ${sessionId}'s ${stop} all it left, since the process table failed to read for the moment`,
				);
				return "unread";
			}
			report(error);
			return "kept";
		}
	}

	return {
		async reapEarlier(hostKey) {
			// The whole key's, so every child's notes too, not only this host's.
			const spared = await sparedUnder(options.stateDir, await carriedCalls(), {
				report,
			});
			const reaped = await reapLeftBehind(hostKey, table, spared);
			if (reaped.waited) report(`${REAP_WAITED} under ${hostKey}`);
			if (reaped.groups.length > 0 || reaped.pids.length > 0)
				report(
					`Ended what an earlier host's tools left running: groups ${reaped.groups.join(", ") || "none"}, processes ${reaped.pids.join(", ") || "none"}`,
				);
		},

		reap,

		resuming(held) {
			start = { unreaped: new Set(held) };
		},

		resumed() {
			start = undefined;
		},

		async afterRelease(sessionId, record) {
			// Any stop short of a close for good, a park, a host's stop, a release
			// or pi's replacement, keeps what its ended calls left running, as
			// plain pi does; a close for good ends what its parks kept too.
			if (handedOn.delete(sessionId)) record.handsOn = true;
			if (record.ending === "closed" && !record.handsOn) endKept(sessionId);
			else if (
				(await keepLeftRunning(sessionId, record.parking ? "park" : "stop")) ===
				"unread"
			) {
				report(`${REAP_WAITED} of ${sessionId}`);
				return;
			}
			// The signal kills a tool's own group; a descendant that left it ends here.
			await reap(sessionId);
		},

		handsOn(sessionId) {
			handedOn.add(sessionId);
		},

		async dropped(sessionId) {
			// Closed for good while parked, what its parks kept ends with it,
			// as a running one's close ends it; released, it is kept. Either
			// way the start owes it no reap, so its close, or its first reap
			// once adopted back, reads the table for itself: a kept command may
			// have started more since the start's reading.
			start?.unreaped.delete(sessionId);
			if (!handedOn.delete(sessionId) && endKept(sessionId))
				try {
					await reap(sessionId);
				} catch (error) {
					// The close goes on; what the reap missed runs out the day it was kept for.
					report(error);
				}
		},
	};
}

/**
 * How much background work a conversation holds, as its job host counts
 * it; none while pi doesn't run it.
 */
export function backgroundIn(record: Running): number {
	if (!record.runtime) return 0;
	// job-workflow answers on the conversation's own bus; one from before
	// it could count says nothing, so it counts as holding work.
	const jobs = findJobHost(record.bus);
	return jobs ? (jobs.pending?.() ?? 1) : 0;
}

/**
 * What a host restart would end of a conversation's background work,
 * one line each, as its job host names it: every running job but a bash
 * call the restart can carry (fleets, codemode, review rounds, a call
 * that can't be kept), since only a call's shell is kept through the
 * host's stop. Where the host can keep none, bash calls too. Results
 * not yet said are carried in the conversation's log, so none holds it.
 * A job host from before `holds` says only how many it holds.
 */
export function restartEnds(
	record: Running,
	shells: CarriedShells,
	draining = false,
): string[] {
	if (!record.runtime) return [];
	const jobs = findJobHost(record.bus);
	if (!jobs) return [];
	if (!jobs.holds) {
		const pending = jobs.pending?.() ?? 1;
		return Array.from({ length: pending }, () => "a job");
	}
	const carriable = shells.keeps
		? (work: { kind: string }) => work.kind === "shell"
		: () => false;
	const held = jobs.holds(carriable);
	// A host draining holds its restart for a heavy run too, carried or not:
	// a stop that can't carry it, by hand or past systemd's limit, ends it.
	const heavy = draining
		? jobs
				.holds(() => false)
				.filter(
					(job) => isHeavy(job.label) && !held.some(({ id }) => id === job.id),
				)
		: [];
	return [...held, ...heavy].map(
		(job) => `${job.id} ${job.kind}: ${job.label}`,
	);
}

/**
 * The carry of a conversation's work a host restart would end, as a
 * line, or none. A carry ends its run first, so the conversation reads
 * as idle while it bundles, and its done file is written last: a restart
 * then loses the carry and leaves its node waiting
 * (lib/internal/carry/under-way.ts).
 */
export function carryEnds(sessionId: string): string[] {
	const to = carryUnderWay(sessionId);
	return to === undefined ? [] : [`a carry to ${to}`];
}

/** The heavy runs one conversation has going, carried or not, a line each. */
export function heavyIn(record: Running): string[] {
	if (!record.runtime) return [];
	const jobs = findJobHost(record.bus);
	if (!jobs?.holds) return [];
	return jobs
		.holds(() => false)
		.filter((job) => isHeavy(job.label))
		.map((job) => `${job.id} ${job.kind}: ${job.label}`);
}
