/**
 * Sweeping every quest's file of what waits on the person, so Needs You
 * shows only what someone can still hear him do.
 *
 * A session applied the daemon's verdicts and said whether it ran only
 * for its own quest, so a quest no session took up again kept what it
 * raised for good: on 3 December Needs You held an item the daemon had
 * found done a week before, two of quests concluded since, and five
 * whose sessions had long gone without saying so. Once in a while, one
 * session on the machine sweeps them all, as the looks clock asks hosts
 * about looks. A quest it couldn't sweep is named in the mark it leaves,
 * with why, so one whose lock always fails doesn't go unswept unseen.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isRecord } from "../../../lib/internal/record.ts";
import { writeWhole } from "../../../lib/internal/write-whole.ts";
import type { Census } from "../../../lib/mesh/liveness.ts";
import type { Presence, Presences } from "../../../lib/mesh/presence.ts";
import {
	everyWaitingOff,
	type Owner,
	sweepWaiting,
	sweptItems,
	verdictsFile,
	verdictsOff,
} from "../../../lib/mesh/waiting.ts";

/** How often the machine's files of what waits are swept, by any one session. */
export const SWEEP_EVERY_MS = 5 * 60_000;

/**
 * How long an item stands for a session the mesh has never heard of
 * before it counts as gone: a session publishes its presence as it
 * starts, so one with none this long after raising it is not on the mesh.
 */
export const UNHEARD_OWNER_MS = 10 * 60_000;

/** The mark of the last sweep, beside the files; a dot keeps the launcher off it. */
const SWEPT = ".swept";

/** A quest a sweep couldn't sweep, and why, as its mark says it. */
interface Unswept {
	readonly quest: string;
	readonly why: string;
}

/** What a sweep asks of the machine. */
export interface WaitsSweep {
	/** The folder of every quest's file. */
	readonly folder: string;
	/** This session, which takes the turn. */
	readonly session: string;
	readonly presences: Pick<Presences, "listed">;
	/** Which listed peers are gone. */
	judge(listed: readonly Presence[]): Promise<Census>;
	/** Whether a quest has concluded or been retired. */
	ended(quest: string): boolean;
	/** Run a change to a quest's file under that quest's lock. */
	locked<T>(quest: string, change: () => T): T;
}

/**
 * Sweep every quest's file, when it's this session's turn: what an
 * ended quest left goes, the daemon's verdicts apply, an item whose
 * session is gone says so, and one only the person settles waits later
 * while no session runs on its quest. Each file changed is read again
 * and written under its quest's lock; one whose lock or write fails is
 * left for the next sweep and named in this one's mark. Answers how many
 * files changed; none when it isn't this session's turn or nothing could
 * be read.
 */
export async function sweepWaits(
	sweep: WaitsSweep,
	now = Date.now(),
): Promise<number> {
	const every = await everyWaitingOff(sweep.folder);
	if (every.length === 0) return 0;
	if (!takeTurn(sweep.folder, sweep.session, now)) return 0;
	const [verdicts, heard] = await Promise.all([
		verdictsOff(verdictsFile(sweep.folder)),
		sweep.presences.listed(),
	]);
	// An empty listing is a read that found nothing, not every session gone.
	if (heard.length === 0) return 0;
	const { gone, present } = await sweep.judge(heard);
	const ended = new Set(gone.map((one) => one.session));
	const known = new Set(heard.map((one) => one.session));
	const running = new Set(present.flatMap((one) => one.quest ?? []));
	const goneOwner = (owner: Owner, raisedAt: string | undefined): boolean =>
		ended.has(owner.session) ||
		(!known.has(owner.session) &&
			raisedAt !== undefined &&
			Date.parse(raisedAt) <= now - UNHEARD_OWNER_MS);
	let changed = 0;
	const unswept: Unswept[] = [];
	for (const { quest, items } of every) {
		const judge = {
			ended: sweep.ended(quest),
			gone: goneOwner,
			carried: running.has(quest),
		};
		// Read whole first, so a file nothing changes is never locked.
		if (!sweptItems(quest, items, verdicts, judge).changed) continue;
		try {
			const wrote = sweep.locked(quest, () =>
				sweepWaiting(sweep.folder, quest, verdicts, judge, new Date(now)),
			);
			if (wrote) changed += 1;
		} catch (error) {
			// One quest's lock or write failing leaves it for the next
			// sweep, and stops none of the others (council 000016, D).
			unswept.push({
				quest,
				why: error instanceof Error ? error.message : String(error),
			});
		}
	}
	markSwept(sweep.folder, sweep.session, now, unswept);
	return changed;
}

/**
 * Take the turn to sweep, unless another session took it within
 * {@link SWEEP_EVERY_MS}. The mark taking it keeps what the last sweep
 * couldn't sweep, so a sweep that stops before it tries any quest (no
 * peers heard, a read refused) reads as no sweep at all, not a clean one.
 */
function takeTurn(folder: string, session: string, now: number): boolean {
	const mark = join(folder, SWEPT);
	let kept: Unswept[] = [];
	try {
		const read: unknown = JSON.parse(readFileSync(mark, "utf8"));
		const at = isRecord(read) ? read.at : undefined;
		if (typeof at === "number" && now - at < SWEEP_EVERY_MS && at <= now) {
			return false;
		}
		kept = unsweptIn(isRecord(read) ? read.unswept : undefined);
	} catch {
		// Never swept, or a mark being replaced: this session may sweep.
	}
	markSwept(folder, session, now, kept);
	return true;
}

/** The quests a mark names as unswept, each with a reason. */
function unsweptIn(listed: unknown): Unswept[] {
	if (!Array.isArray(listed)) return [];
	return listed.flatMap((one: unknown) =>
		isRecord(one) &&
		typeof one.quest === "string" &&
		typeof one.why === "string"
			? [{ quest: one.quest, why: one.why }]
			: [],
	);
}

/** Mark a sweep by `session` at `now`, naming what it couldn't sweep. */
function markSwept(
	folder: string,
	session: string,
	now: number,
	unswept: readonly Unswept[] = [],
): void {
	const mark = {
		at: now,
		session,
		...(unswept.length > 0 ? { unswept } : {}),
	};
	writeWhole(join(folder, SWEPT), `${JSON.stringify(mark)}\n`);
}
