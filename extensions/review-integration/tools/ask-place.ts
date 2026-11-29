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

import type { EventBus } from "@earendil-works/pi-coding-agent";
import {
	type FailingStart,
	failPlace,
	type Owed,
	takePlace,
} from "../../../lib/core/review/ask/start-spacing.ts";
import { sayLineNotice } from "../../../lib/internal/session/line-notice.ts";
import { councilStartsPath, sessionKey } from "../engine.ts";
import { isWorldWork } from "./ask-line.ts";
import type { AskParams, TakenPlace } from "./ask-round.ts";
import { type Answer, messageOf } from "./shared.ts";

/** Whom a call's round is owed to, as the line keeps it. */
export function owedOf(params: AskParams): Owed | undefined {
	const owed = params.owed;
	if (owed === undefined || owed.asker.trim() === "") return undefined;
	return {
		asker: owed.asker.trim(),
		...(owed.question === undefined ? {} : { question: owed.question }),
		...(owed.promised === undefined ? {} : { promisedBy: owed.promised }),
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

/** Takes the round's place in the line, answering the round holding it. */
export async function takeAskPlace(
	round: FailingStart,
	path: string = councilStartsPath(),
): Promise<FailingStart> {
	const held = await takePlace(path, {
		by: round.by,
		change: round.change,
		leads: await isWorldWork(round.change),
		...(round.kind === undefined ? {} : { kind: round.kind }),
		...(round.owed === undefined ? {} : { owed: round.owed }),
	});
	return { ...round, held };
}

/** What the round's wait keeps of its place, and how it tells a late promise. */
export function placeForWait(round: FailingStart, bus: EventBus): TakenPlace {
	return {
		...(round.held === undefined ? {} : { held: round.held }),
		...(round.owed === undefined ? {} : { owed: round.owed }),
		onLate: async (owed) => {
			sayLineNotice(bus, {
				asker: owed.asker,
				...(owed.question === undefined ? {} : { question: owed.question }),
				text: `the review round you asked for on ${round.change} has not opened by ${owed.promisedBy ?? "its promised time"}, the time it was promised by; it is still waiting in the start line.`,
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
 * Marks the round's start failed, telling whoever it is owed to once.
 * A line that can't be written is not the round's failure, so it is
 * swallowed: the caller still answers with why the round failed.
 */
export async function markFailed(
	round: FailingStart,
	said: string,
	bus: EventBus,
	path: string = councilStartsPath(),
): Promise<void> {
	try {
		const failed = await failPlace(path, round, said);
		const owed = failed?.owed;
		if (owed === undefined) return;
		sayLineNotice(bus, {
			asker: owed.asker,
			...(owed.question === undefined ? {} : { question: owed.question }),
			text: `the review round you asked for on ${failed?.change} failed before it opened: ${failed?.said}`,
		});
	} catch (error) {
		void messageOf(error);
	}
}
