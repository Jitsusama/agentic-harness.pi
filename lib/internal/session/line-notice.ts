/**
 * A start-line notice: said on pi's event bus when a review round owed
 * to another session failed to start or started past the time its start
 * was promised by, so the mesh can tell that session without the review
 * extension importing it.
 *
 * On 27 November fourteen booked rounds never started and nobody was
 * told, and on 29 November a promised start was kept only in the notes
 * of the session that made it. The line now keeps whom a start is owed
 * to (lib/core/review/ask/start-spacing.ts) and says each failure or
 * missed promise here, once.
 */

import type { EventBus } from "@earendil-works/pi-coding-agent";

/** Said on the bus when a round owed to another session failed or is late. */
export const LINE_NOTICE = "review:line-notice:v1";

/** What `LINE_NOTICE` carries. */
export interface LineNotice {
	/** Who to tell, as their mesh address. */
	readonly asker: string;
	/** The id of the question that asked for the round, to answer. */
	readonly question?: string;
	/** What to tell them, one line. */
	readonly text: string;
}

/** Say a start-line notice for an asker. */
export function sayLineNotice(bus: EventBus, notice: LineNotice): void {
	bus.emit(LINE_NOTICE, notice);
}

/** Hear each start-line notice. Returns a disposer. */
export function onLineNotice(
	bus: EventBus,
	listener: (notice: LineNotice) => void,
): () => void {
	return bus.on(LINE_NOTICE, (data) => {
		if (isLineNotice(data)) listener(data);
	});
}

function isLineNotice(data: unknown): data is LineNotice {
	if (typeof data !== "object" || data === null) return false;
	const { asker, question, text } = data as Record<string, unknown>;
	return (
		typeof asker === "string" &&
		asker !== "" &&
		typeof text === "string" &&
		(question === undefined || typeof question === "string")
	);
}
