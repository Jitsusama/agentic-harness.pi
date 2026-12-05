/**
 * A session's strip, said on the bus so its presence can hold it.
 *
 * The strip is the three lines pinned above a session's input: what
 * last landed, what it does now and what it waits on (the standing
 * widget keeps them). Joel asked "where are we at" of three windows 28
 * to 34 times each in a fortnight to 5 December, and at each ask the
 * strip he could have read was in that window alone. Said here each
 * time it changes and as the session starts, the mesh keeps it in the
 * session's presence, where the launcher, cadence and the map read
 * every window's lines and their age without opening one.
 *
 * Whoever keeps the strip says it whole each time, so a line taken
 * away is heard as gone.
 */

import type { EventBus } from "@earendil-works/pi-coding-agent";
import { isRecord } from "../record.ts";

/** Said on the bus with the strip as it stands. */
export const SESSION_STRIP = "session:strip:v1";

/** The strip's lines, in the order it shows them. */
export const STRIP_PARTS = ["landed", "now", "waitingOn"] as const;

/** One of the strip's lines by name. */
export type StripPart = (typeof STRIP_PARTS)[number];

/** One line as said: its words and when they were said, in milliseconds. */
export interface SaidLine {
	readonly text: string;
	readonly at: number;
}

/** The strip as said: each line that stands. */
export type SaidStrip = Readonly<Partial<Record<StripPart, SaidLine>>>;

/** Say the strip as it stands now. */
export function sayStrip(
	bus: Pick<EventBus, "emit"> | undefined,
	strip: SaidStrip,
): void {
	bus?.emit(SESSION_STRIP, strip);
}

/** The lines of `data` that read as lines, or nothing when it is no strip. */
function stripFrom(data: unknown): SaidStrip | undefined {
	if (!isRecord(data)) return undefined;
	const read: Partial<Record<StripPart, SaidLine>> = {};
	for (const part of STRIP_PARTS) {
		const line = data[part];
		if (
			isRecord(line) &&
			typeof line.text === "string" &&
			typeof line.at === "number" &&
			Number.isFinite(line.at)
		) {
			read[part] = { text: line.text, at: line.at };
		}
	}
	return read;
}

/** Hear the strip each time it is said. Returns a disposer. */
export function onStrip(
	bus: EventBus,
	listener: (strip: SaidStrip) => void,
): () => void {
	return bus.on(SESSION_STRIP, (data) => {
		const strip = stripFrom(data);
		if (strip !== undefined) listener(strip);
	});
}
