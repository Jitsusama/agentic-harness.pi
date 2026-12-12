/**
 * A session's footer, said on the bus so its presence can hold it.
 * Not built yet: the tests beside this say what it is to do.
 */

import type { EventBus } from "@earendil-works/pi-coding-agent";

/** Said on the bus with the footer as it stands. */
export const SESSION_FOOTER = "session:footer:v1";

/** One part of a footer: its words, and its rank among the parts. */
export interface SaidPart {
	readonly text: string;
	readonly rank: number;
}

/** The footer as said: whether pi draws it itself, and each side's parts in order. */
export interface SaidFooter {
	readonly drawn: boolean;
	readonly left: readonly SaidPart[];
	readonly right: readonly SaidPart[];
}

/** One saying of a footer: whose it is, and how it stands. */
export interface FooterSaid {
	readonly session: string;
	readonly footer: SaidFooter;
}

/** Say `session`'s footer as it stands now. */
export function sayFooter(
	_bus: Pick<EventBus, "emit"> | undefined,
	_session: string,
	_footer: SaidFooter,
): void {}

/** Hear each session's footer each time it is said. Returns a disposer. */
export function onFooter(
	_bus: EventBus,
	_listener: (said: FooterSaid) => void,
): () => void {
	return () => {};
}
