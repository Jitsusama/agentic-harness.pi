/**
 * A session's standing: what last landed, what it does now and what it
 * waits on, each line with the time it was said, kept as entries on the
 * session so a park, a rejoin or a reload replays the latest.
 */

/** One line of the standing, and when it was said. */
export interface StandingLine {
	readonly text: string;
	/** When it was said, in milliseconds since the epoch. */
	readonly at: number;
}

/** The three lines, any of which may be unsaid. */
export interface Standing {
	readonly landed?: StandingLine;
	readonly now?: StandingLine;
	readonly waitingOn?: StandingLine;
}

/** The three lines' names, in the order they are shown. */
export const STANDING_PARTS = ["landed", "now", "waitingOn"] as const;

/** One of the standing's lines, by name. */
export type StandingPart = (typeof STANDING_PARTS)[number];

/** The custom entry each change of the standing is kept as. */
export const STANDING_ENTRY = "standing";

/** What a call says of each line: new words, "" to clear it, or nothing to keep it. */
export type StandingSaid = Partial<Record<StandingPart, string>>;

/**
 * The standing after a call: each line it says is stamped `now`, each it
 * says as empty is cleared, and each it leaves out stays as it was, time
 * and all.
 */
export function standingAfter(
	before: Standing,
	said: StandingSaid,
	now: number,
): Standing {
	const after: Partial<Record<StandingPart, StandingLine>> = {};
	for (const part of STANDING_PARTS) {
		const words = said[part];
		if (words === undefined) {
			const kept = before[part];
			if (kept) after[part] = kept;
			continue;
		}
		const text = oneLine(words);
		if (text !== "") after[part] = { text, at: now };
	}
	return after;
}

/**
 * Words on one line, since the strip shows each part on one row, with
 * every control and format character (an escape, a bell, a bidi or
 * zero-width mark) read as a space, so nothing a call says drives the
 * terminal or reorders the row (council 000072, E).
 */
export function oneLine(words: string): string {
	return words
		.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ")
		.replace(/\s+/g, " ")
		.trim();
}

/**
 * The latest standing kept among `entries`, a session branch's, or none.
 * The latest entry is the standing, readable or not, so a cleared one is
 * never brought back from an older entry.
 */
export function standingOf(entries: readonly unknown[]): Standing | undefined {
	for (let at = entries.length - 1; at >= 0; at--) {
		const entry = entries[at];
		if (
			typeof entry === "object" &&
			entry !== null &&
			"type" in entry &&
			entry.type === "custom" &&
			"customType" in entry &&
			entry.customType === STANDING_ENTRY &&
			"data" in entry
		) {
			return readStanding(entry.data);
		}
	}
	return undefined;
}

/** A kept standing, keeping only the lines that read as lines. */
function readStanding(data: unknown): Standing | undefined {
	if (typeof data !== "object" || data === null) return undefined;
	const read: Partial<Record<StandingPart, StandingLine>> = {};
	for (const part of STANDING_PARTS) {
		const line: unknown = Reflect.get(data, part);
		if (isLine(line)) {
			// Kept by an earlier install, or written by hand: held to one row
			// as a call's words are, since it is drawn the same way.
			const text = oneLine(line.text);
			if (text !== "") read[part] = { text, at: line.at };
		}
	}
	return read;
}

/** Whether `value` is a line as the standing keeps one. */
function isLine(value: unknown): value is StandingLine {
	return (
		typeof value === "object" &&
		value !== null &&
		"text" in value &&
		typeof value.text === "string" &&
		"at" in value &&
		typeof value.at === "number" &&
		Number.isFinite(value.at)
	);
}

/** Whether the standing says anything at all. */
export function saysAnything(standing: Standing | undefined): boolean {
	return STANDING_PARTS.some((part) => standing?.[part] !== undefined);
}
