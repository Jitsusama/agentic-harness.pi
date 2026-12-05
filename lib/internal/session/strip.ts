/**
 * A session's strip, said on the bus so its presence can hold it.
 *
 * The strip is the three lines pinned above a session's input: what
 * last landed, what it does now and what it waits on (the standing
 * widget keeps them). Joel asked "where are we at" of three windows 28
 * to 34 times each in a fortnight to 5 December, and at each ask the
 * strip he could have read was in that window alone. Said here each
 * time it changes and as the session starts, the mesh keeps it in the
 * session's presence, where whoever reads presences can read every
 * window's lines and their age without opening one.
 *
 * Whoever keeps the strip says it whole each time, so a line taken
 * away is heard as gone, and names its session, as a session's waits
 * are said (lib/jobs/waits.ts): a mesh that hears a strip takes it only
 * for the session it speaks for, so one started again in the same
 * process never shows the session before it.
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

/** One saying of a strip: whose it is, and the lines that stand. */
export interface StripSaid {
	readonly session: string;
	readonly strip: SaidStrip;
}

/** Say `session`'s strip as it stands now. */
export function sayStrip(
	bus: Pick<EventBus, "emit"> | undefined,
	session: string,
	strip: SaidStrip,
): void {
	const said: StripSaid = { session, strip };
	bus?.emit(SESSION_STRIP, said);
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

/** Hear each session's strip each time it is said. Returns a disposer. */
export function onStrip(
	bus: EventBus,
	listener: (said: StripSaid) => void,
): () => void {
	return bus.on(SESSION_STRIP, (data) => {
		if (!isRecord(data) || typeof data.session !== "string") return;
		const strip = stripFrom(data.strip);
		if (strip !== undefined) listener({ session: data.session, strip });
	});
}
