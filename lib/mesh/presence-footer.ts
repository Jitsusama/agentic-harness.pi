/**
 * The footer a presence holds: the parts of its session's one line
 * along the bottom, each with the rank it gives way by, so a window
 * that frames the session draws the one line itself
 * (lib/internal/session/footer.ts says why).
 *
 * A reader of another program takes this shape as a whole and drops a
 * footer that strays from it, so what is said here never strays: a
 * part that can't be said rightly is left out, and a side holds no
 * more parts than the shape allows, those that would give way first
 * left out first. A part is a session's own words, an extension's
 * status among them, so each is held to one line of bounded length
 * with its credentials out of sight, as a strip's line is
 * (presence-strip.ts).
 */

import { isRecord } from "../internal/record.ts";
import { scrubSecrets } from "../internal/secrets/secrets.ts";
import type { SaidFooter, SaidPart } from "../internal/session/footer.ts";
import { oneLine } from "./one-line.ts";

/** The most characters of a part a presence holds, the mark of a cut among them. */
export const FOOTER_PART_CHARS = 80;

/** The most parts a side holds. */
export const FOOTER_SIDE_PARTS = 12;

/** The most parts of a side read at all. Not held to yet. */
export const FOOTER_PARTS_READ = FOOTER_SIDE_PARTS * 4;

/** The longest part read at all. Not held to yet. */
export const FOOTER_READ_CHARS = FOOTER_PART_CHARS * 8;

/** The greatest rank a part may say. */
export const FOOTER_RANK_MOST = 255;

/** What stands at the end of a part that was cut. */
const CUT = "...";

/** One part as a presence holds it. */
export interface FooterPart {
	readonly text: string;
	/** A whole number from 0 to {@link FOOTER_RANK_MOST}; the greatest gives way first. */
	readonly rank: number;
}

/** The footer as a presence holds it. */
export interface Footer {
	/** Whether its pi draws the line itself, so no other should. */
	readonly drawn: boolean;
	readonly left: readonly FooterPart[];
	readonly right: readonly FooterPart[];
}

/** A part's words on one line, its secrets out of sight, cut to what a presence holds. */
function held(text: string): string {
	const each = [...oneLine(scrubSecrets(text).text)];
	return each.length > FOOTER_PART_CHARS
		? `${each.slice(0, FOOTER_PART_CHARS - CUT.length).join("")}${CUT}`
		: each.join("");
}

/** Whether `rank` is one a part may say. */
function isRank(rank: unknown): rank is number {
	return (
		typeof rank === "number" &&
		Number.isInteger(rank) &&
		rank >= 0 &&
		rank <= FOOTER_RANK_MOST
	);
}

/**
 * A side's parts as a presence holds them, in the order said: each
 * with words and a rank that read, and no more than a side holds,
 * those that give way first left out, the later first among alike.
 */
function side(parts: readonly unknown[]): FooterPart[] {
	const read: FooterPart[] = [];
	for (const part of parts) {
		if (!isRecord(part) || typeof part.text !== "string") continue;
		const text = held(part.text);
		if (text !== "" && isRank(part.rank)) read.push({ text, rank: part.rank });
	}
	while (read.length > FOOTER_SIDE_PARTS) {
		let first = 0;
		for (const [at, part] of read.entries()) {
			if (part.rank >= (read[first]?.rank ?? 0)) first = at;
		}
		read.splice(first, 1);
	}
	return read;
}

/** The footer a presence says for `said`. */
export function footerToSay(said: SaidFooter): Footer {
	return {
		drawn: said.drawn,
		left: side(said.left satisfies readonly SaidPart[]),
		right: side(said.right),
	};
}

/** The footer a presence read from disk says, held to its shape, or none. */
export function footerSaid(value: unknown): { footer?: Footer } {
	if (!isRecord(value) || typeof value.drawn !== "boolean") return {};
	if (!(Array.isArray(value.left) && Array.isArray(value.right))) return {};
	return {
		footer: {
			drawn: value.drawn,
			left: side(value.left),
			right: side(value.right),
		},
	};
}
