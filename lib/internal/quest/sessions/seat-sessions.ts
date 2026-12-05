/**
 * A room's own sessions of a quest, kept beside its README rather than
 * in it.
 *
 * A quest shared with a room is one record on two machines, and a file
 * both changed is not merged: the node keeps the room's copy beside
 * home's (`README.md.from-<room>`). A seat that loaded its quest wrote
 * its session into the README's front matter while home's moved on, so
 * from its first minute the two READMEs stood apart, and no tick or
 * section the seat wrote afterwards ever showed at home (KP0L6A
 * fff68980, 5 December). The Journey left the README for a file a
 * machine for the same reason.
 *
 * So a room writes no session into a README. What it would have written
 * goes to `attachments/sessions-from-<machine>.json`, which only this
 * machine writes: each session the README doesn't hold as this machine
 * now has it, and the id of each the README holds that this machine
 * took out. Every reader on the room lays that over the README's own
 * list, so a quest reads there as it would have with the README
 * written. The README's list is read as it stands and never rewritten.
 *
 * A machine a person sits at keeps writing the README, as the programs
 * that read its `sessions:` there expect (cadence reads it for which
 * sessions to revive and which to leave idle).
 */

import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ATTACHMENTS_FOLDER } from "../../../core/internal/quest/record.ts";
import type { QuestSession } from "../../../quest/types.ts";
import { onRoom } from "../../away/room.ts";
import { thisMachine } from "../../machine/machine.ts";
import { isRecord } from "../../record.ts";
import {
	sessionsFromPlain,
	sessionsToPlain,
	writtenAlike,
} from "../documents/frontmatter.ts";
import { atomicWriteFile } from "../io.ts";

/** The most of a seat's file that is read: past it, it reads as none. */
const READ_MOST_BYTES = 1024 * 1024;

/** What a machine keeps of a quest's sessions beside its README. */
export interface SeatSessions {
	/** Each session the README doesn't hold as this machine has it. */
	readonly sessions: readonly QuestSession[];
	/** The id of each session the README holds that this machine took out. */
	readonly gone: readonly string[];
}

/** Whether this machine keeps its sessions beside a quest's README: a room does. */
export function seatKeepsSessions(
	env: NodeJS.ProcessEnv = process.env,
): boolean {
	return onRoom(env);
}

/** Where `machine` keeps its sessions of the quest at `questDir`. */
export function seatSessionsPath(
	questDir: string,
	machine: string = thisMachine(),
): string {
	return join(questDir, ATTACHMENTS_FOLDER, `sessions-from-${machine}.json`);
}

/**
 * What this machine keeps beside the README at `questDir`, or nothing
 * where it keeps none, or what lies there can't be read as one: a file
 * cut short or written by something else is a seat with no sessions of
 * its own, which the next write replaces.
 */
export function readSeatSessions(
	questDir: string,
	machine: string = thisMachine(),
): SeatSessions | undefined {
	const path = seatSessionsPath(questDir, machine);
	let text: string;
	try {
		if (statSync(path).size > READ_MOST_BYTES) return undefined;
		text = readFileSync(path, "utf8");
	} catch {
		// None kept, or one that can't be read: the README's list stands.
		return undefined;
	}
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		return undefined;
	}
	if (!isRecord(value)) return undefined;
	const gone = Array.isArray(value.gone)
		? value.gone.filter((id): id is string => typeof id === "string")
		: [];
	return { sessions: sessionsFromPlain(value.sessions), gone };
}

/**
 * A README's sessions with what this machine keeps beside it laid over:
 * each the machine took out left out, each it holds otherwise read as it
 * holds it, in the README's order, then those the README never held.
 */
export function withSeatSessions(
	readme: readonly QuestSession[],
	seat: SeatSessions | undefined,
): QuestSession[] {
	if (!seat) return [...readme];
	const gone = new Set(seat.gone);
	const own = new Map(seat.sessions.map((session) => [session.id, session]));
	const held = new Set(readme.map((session) => session.id));
	return [
		...readme
			.filter((session) => !gone.has(session.id))
			.map((session) => own.get(session.id) ?? session),
		...seat.sessions.filter((session) => !held.has(session.id)),
	];
}

/**
 * What this machine must keep beside a README holding `readme` for the
 * quest to read as `next`: each of `next` the README doesn't hold
 * written alike, and the id of each the README holds that `next` lacks.
 */
export function seatSessionsFor(
	readme: readonly QuestSession[],
	next: readonly QuestSession[],
): SeatSessions {
	const held = new Map(readme.map((session) => [session.id, session]));
	const kept = new Set(next.map((session) => session.id));
	return {
		sessions: next.filter((session) => {
			const there = held.get(session.id);
			return there === undefined || !writtenAlike(there, session);
		}),
		gone: readme.map((session) => session.id).filter((id) => !kept.has(id)),
	};
}

/** Whether two of them would be written alike. */
function keptAlike(one: SeatSessions, other: SeatSessions): boolean {
	return textOf(one) === textOf(other);
}

/** A seat's sessions as its file holds them. */
function textOf(seat: SeatSessions): string {
	return `${JSON.stringify(
		{ sessions: sessionsToPlain(seat.sessions), gone: [...seat.gone] },
		null,
		"\t",
	)}\n`;
}

/**
 * Keep `seat` beside the README at `questDir`, under the quest's lock
 * its caller holds. Nothing is written where the file already says it,
 * nor where there is nothing to keep and no file yet, so a quest a seat
 * only read gains no file. Answers whether it wrote.
 */
export function keepSeatSessions(
	questDir: string,
	seat: SeatSessions,
	machine: string = thisMachine(),
): boolean {
	const before = readSeatSessions(questDir, machine);
	if (before ? keptAlike(before, seat) : nothingKept(seat)) return false;
	atomicWriteFile(seatSessionsPath(questDir, machine), textOf(seat));
	return true;
}

/** Whether a seat keeps nothing: no session of its own and none taken out. */
function nothingKept(seat: SeatSessions): boolean {
	return seat.sessions.length === 0 && seat.gone.length === 0;
}

/**
 * The sessions of the quest at `questDir` as this machine reads them:
 * `readme`'s, with its own laid over where it keeps them beside.
 */
export function sessionsRead(
	questDir: string,
	readme: readonly QuestSession[],
	env: NodeJS.ProcessEnv = process.env,
): QuestSession[] {
	if (!seatKeepsSessions(env)) return [...readme];
	return withSeatSessions(readme, readSeatSessions(questDir));
}
