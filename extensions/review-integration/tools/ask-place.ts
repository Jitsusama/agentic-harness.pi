/**
 * A council's place in the machine's start line, taken at its ask.
 *
 * A round used to join the line only once its snapshot and diff were
 * read, so a round that failed reading them, or was refused before its
 * wait, left nothing behind: on 27 November fourteen booked rounds never
 * started, and nobody was told. Now the place is taken first, a start
 * that fails before it opens stays in the line marked failed with why,
 * and whoever the round is owed to is told once, when it fails or goes
 * past the time its start was promised by.
 */

import { randomUUID } from "node:crypto";
import type { EventBus } from "@earendil-works/pi-coding-agent";
import {
	type FailingStart,
	failPlace,
	leavePlace,
	type Owed,
	takePlace,
} from "../../../lib/core/review/ask/start-spacing.ts";
import { sayLineNotice } from "../../../lib/internal/session/line-notice.ts";
import { councilStartsPath, sessionKey } from "../engine.ts";
import { isWorldWork } from "./ask-line.ts";
import type { AskParams, TakenPlace } from "./ask-round.ts";
import { type Answer, messageOf } from "./shared.ts";

/**
 * A mesh address as a session is named on the mesh: letters and digits
 * only, which `owedOf` says in capitals, so a notice reaches the same
 * peer however the model cased it.
 */
const ADDRESS = /^[A-Za-z0-9]{4,16}$/;

/**
 * Why a call's `owed` can't be kept, or nothing when it can: an asker
 * that is no mesh address, or a promised time that is no time, would be
 * kept and then never told, so the call is refused instead.
 */
export function owedProblem(params: AskParams): string | undefined {
	const owed = params.owed;
	if (owed === undefined) return undefined;
	if (!ADDRESS.test(owed.asker.trim()))
		return `owed.asker must be the asker's mesh address, such as 5GV2AH; "${owed.asker}" is not one.`;
	if (
		owed.promised !== undefined &&
		!Number.isFinite(Date.parse(owed.promised))
	)
		return `owed.promised must be a time in ISO form, such as 2026-11-29T15:00:00-05:00; "${owed.promised}" is not one.`;
	return undefined;
}

/** Whom a call's round is owed to, as the line keeps it. */
export function owedOf(params: AskParams): Owed | undefined {
	const owed = params.owed;
	if (owed === undefined || owedProblem(params) !== undefined) return undefined;
	return {
		asker: owed.asker.trim().toUpperCase(),
		...(owed.question === undefined ? {} : { question: owed.question }),
		...(owed.promised === undefined
			? {}
			: { promisedBy: new Date(owed.promised).toISOString() }),
	};
}

/** What names a call's change before it is bound, for a start that failed binding. */
export function askedChange(params: AskParams): string {
	if (params.change !== undefined) return params.change;
	if (params.base !== undefined && params.head !== undefined)
		return `${params.base}..${params.head}`;
	return "the attached change";
}

/** The round a call asks for, before it has a place. */
export function roundOf(change: string, owed: Owed | undefined): FailingStart {
	return {
		by: sessionKey(),
		change,
		kind: "council",
		...(owed === undefined ? {} : { owed }),
	};
}

/** How many times taking a place is tried while the line's lock is busy. */
const PLACE_TRIES = 3;

/**
 * Takes the round's place in the line, answering the round holding it.
 * A line busy past a few tries, or one that can't be written, costs the
 * round only its early place: it is answered without one, and its wait
 * joins the line at its first look as a round always did, so a busy
 * line never refuses a round its wait would have taken.
 */
export async function takeAskPlace(
	round: FailingStart,
	path: string = councilStartsPath(),
	take: typeof takePlace = takePlace,
): Promise<FailingStart> {
	for (let tried = 1; tried <= PLACE_TRIES; tried += 1) {
		try {
			const held = await take(path, {
				by: round.by,
				change: round.change,
				leads: await isWorldWork(round.change),
				...(round.kind === undefined ? {} : { kind: round.kind }),
				...(round.owed === undefined ? {} : { owed: round.owed }),
			});
			return { ...round, held };
		} catch (error) {
			void messageOf(error);
		}
	}
	return round;
}

/**
 * Takes the round's early place back out of the line, for a round
 * stopped on purpose before it opened, which is no failed start.
 */
export async function leaveAskPlace(
	round: FailingStart,
	path: string = councilStartsPath(),
): Promise<void> {
	if (round.held === undefined) return;
	try {
		await leavePlace(path, round.held);
	} catch (error) {
		// Left in the line as reading: it holds nobody back, and goes when
		// this process does.
		void messageOf(error);
	}
}

/**
 * A place for a wait after the first, as after a room dropped: a fresh
 * ticket of its own, never the one the ask took, whose start may since
 * have been followed by another round's and would read as started. The
 * round is told the new place, so a start that fails after it is
 * judged by it rather than by the start the first wait gave back. Its
 * first start came, so no promise of one is told late again.
 */
export function placeAgain(place: TakenPlace | undefined): TakenPlace {
	if (place === undefined) return {};
	const { held, onLate: _told, ...rest } = place;
	if (held === undefined) return rest;
	const again = { id: randomUUID(), askedAt: held.askedAt };
	place.moved?.(again);
	return { ...rest, held: again };
}

/**
 * What the round's wait keeps of its place, how it tells a late
 * promise and another round whose process ended before it started, and
 * where it says a wait after the first holds its place.
 */
export function placeForWait(
	round: FailingStart,
	bus: EventBus,
	moved?: TakenPlace["moved"],
): TakenPlace {
	return {
		...(round.held === undefined ? {} : { held: round.held }),
		...(round.owed === undefined ? {} : { owed: round.owed }),
		...(moved === undefined ? {} : { moved }),
		onLate: async (owed) => {
			sayLineNotice(bus, {
				asker: owed.asker,
				...(owed.question === undefined ? {} : { question: owed.question }),
				text: `the review round you asked for on ${round.change} has not opened by ${owed.promisedBy ?? "its promised time"}, the time it was promised by; it is still waiting in the start line.`,
			});
		},
		onEnded: async (failed) => {
			const owed = failed.owed;
			if (owed === undefined) return;
			sayLineNotice(bus, {
				asker: owed.asker,
				...(owed.question === undefined ? {} : { question: owed.question }),
				text: `the review round you asked for on ${failed.change} failed before it opened: ${failed.said}`,
			});
		},
	};
}

/** Why an answer refused, or nothing when it didn't. */
export function refusalOf(answer: Answer): string | undefined {
	const details = answer.details as { error?: unknown } | undefined;
	return typeof details?.error === "string" ? details.error : undefined;
}

/**
 * Marks the round's start failed, telling whoever it is owed to once,
 * trying a busy line as often as a place is taken. A line that can't be
 * written is not the round's failure, so it is swallowed: the caller
 * still answers with why the round failed.
 */
export async function markFailed(
	round: FailingStart,
	said: string,
	bus: EventBus,
	path: string = councilStartsPath(),
	fail: typeof failPlace = failPlace,
): Promise<void> {
	for (let tried = 1; tried <= PLACE_TRIES; tried += 1) {
		let failed: Awaited<ReturnType<typeof failPlace>>;
		try {
			failed = await fail(path, round, said);
		} catch (error) {
			void messageOf(error);
			continue;
		}
		const owed = failed?.owed;
		if (failed === undefined || owed === undefined) return;
		try {
			sayLineNotice(bus, {
				asker: owed.asker,
				...(owed.question === undefined ? {} : { question: owed.question }),
				text: `the review round you asked for on ${failed.change} failed before it opened: ${failed.said}`,
			});
		} catch (error) {
			// Kept as failed all the same; a bus gone stale tells nobody.
			void messageOf(error);
		}
		return;
	}
}
