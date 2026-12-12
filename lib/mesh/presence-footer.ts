/**
 * The footer a presence holds. Not built yet: the tests beside this
 * say what it is to do.
 */

import type { SaidFooter } from "../internal/session/footer.ts";

/** The most characters of a part a presence holds, the mark of a cut among them. */
export const FOOTER_PART_CHARS = 80;

/** The most parts a side holds. */
export const FOOTER_SIDE_PARTS = 12;

/** The greatest rank a part may say. */
export const FOOTER_RANK_MOST = 255;

/** One part as a presence holds it. */
export interface FooterPart {
	readonly text: string;
	readonly rank: number;
}

/** The footer as a presence holds it. */
export interface Footer {
	readonly drawn: boolean;
	readonly left: readonly FooterPart[];
	readonly right: readonly FooterPart[];
}

/** The footer a presence says for `said`. */
export function footerToSay(_said: SaidFooter): Footer {
	return { drawn: true, left: [], right: [] };
}

/** The footer a presence read from disk says, held to its shape, or none. */
export function footerSaid(_value: unknown): { footer?: Footer } {
	return {};
}
